// IMMA News Editorial Studio — "cms-publish" Edge Function (Supabase, Deno).
//
// The only piece of code that holds the GitHub token. It:
//   1. checks the caller's sign-in token (administrator with a verified authenticator code),
//   2. asks the database to check and queue the publish/unpublish request (cms_request_publish),
//   3. attaches short-lived signed links to the article's private images,
//   4. starts the "Publish articles" GitHub Actions workflow for that job.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   CMS_GITHUB_TOKEN  fine-grained token for mutindimma/immanews: Actions read & write, Contents read
//   CMS_GITHUB_REPO   optional, defaults to "mutindimma/immanews"
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const ALLOWED_ORIGINS = ["https://immanews.com", "https://www.immanews.com", "http://localhost:8092"];
const WORKFLOW = "cms-publish.yml";

function cors(origin: string | null) {
  const o = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const reply = (origin: string | null, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return reply(origin, 405, { error: "Method not allowed" });
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply(origin, 403, { error: "Origin not allowed" });

  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return reply(origin, 401, { error: "Please sign in." });

  let input: { action?: string; article_id?: string; version?: number };
  try { input = await req.json(); } catch { return reply(origin, 400, { error: "Bad request" }); }
  const action = input.action;
  if (action !== "publish" && action !== "unpublish") return reply(origin, 400, { error: "Unknown action" });
  if (!/^[0-9a-f-]{36}$/i.test(String(input.article_id || "")) || !Number.isInteger(input.version)) return reply(origin, 400, { error: "Bad request" });

  const url = Deno.env.get("SUPABASE_URL")!;
  // As the signed-in editor: the database itself checks admin + MFA, the checklist and image licences
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: jobId, error } = await asUser.rpc("cms_request_publish", { p_id: input.article_id, p_version: input.version, p_action: action });
  if (error) return reply(origin, error.code === "42501" || error.code === "28000" ? 403 : 409, { error: error.message, code: error.code });

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: job, error: jobErr } = await admin.from("cms_publish_jobs").select("id,status,snapshot,assets").eq("id", jobId).single();
  if (jobErr || !job) return reply(origin, 500, { error: "Could not read the publish job." });
  if (job.status !== "queued") return reply(origin, 200, { job: jobId, already: true });   // a duplicate click: the first request is already running
  if (Array.isArray(job.assets) && job.assets.length) return reply(origin, 200, { job: jobId, already: true });

  // Signed links (2 hours) so the publisher can download the private originals
  const assets: { id: string; path: string; url: string }[] = [];
  for (const m of (job.snapshot?.media || []) as { id: string; path: string }[]) {
    const { data: s, error: e } = await admin.storage.from("cms-media").createSignedUrl(m.path, 7200);
    if (e || !s) { await admin.rpc("cms_fail_job", { p_job: jobId, p_message: `Could not prepare image ${m.path}: ${e?.message || "unknown error"}` }); return reply(origin, 500, { error: "Could not prepare the images.", job: jobId }); }
    assets.push({ id: m.id, path: m.path, url: s.signedUrl });
  }
  await admin.from("cms_publish_jobs").update({ assets }).eq("id", jobId);

  // Start the publisher on GitHub
  const token = Deno.env.get("CMS_GITHUB_TOKEN");
  const repo = Deno.env.get("CMS_GITHUB_REPO") || "mutindimma/immanews";
  if (!token) { await admin.rpc("cms_fail_job", { p_job: jobId, p_message: "The GitHub connection is not set up (CMS_GITHUB_TOKEN is missing in Supabase secrets)." }); return reply(origin, 500, { error: "Publishing is not set up yet: the GitHub token is missing.", job: jobId }); }
  const gh = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "imma-editorial-studio" },
    body: JSON.stringify({ ref: "main", inputs: { job: jobId } }),
  });
  if (gh.status !== 204) {
    const text = (await gh.text()).slice(0, 300);
    await admin.rpc("cms_fail_job", { p_job: jobId, p_message: `GitHub refused to start the publisher (HTTP ${gh.status}). ${text}` });
    return reply(origin, 502, { error: `GitHub refused to start the publisher (HTTP ${gh.status}).`, job: jobId });
  }
  return reply(origin, 200, { job: jobId });
});
