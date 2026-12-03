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
// SUPABASE_URL and the project's API keys are provided by Supabase automatically: the legacy
// SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY, or the newer SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS.
import { createClient } from "jsr:@supabase/supabase-js@2";

// Use whichever server keys this project provides (new-style keys first, then the legacy ones)
function envKey(newName: string, legacyName: string): string {
  try {
    const all = JSON.parse(Deno.env.get(newName) || "{}");
    const k = all.default || Object.values(all)[0];
    if (typeof k === "string" && k) return k;
  } catch { /* not set */ }
  const legacy = Deno.env.get(legacyName);
  if (legacy) return legacy;
  throw new Error(`Supabase did not provide ${newName} or ${legacyName} to this function.`);
}

const ALLOWED_ORIGINS = ["https://immanews.com", "https://www.immanews.com"];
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
  let asUser, admin;
  try {
    asUser = createClient(url, envKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    admin = createClient(url, envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  } catch (e) {
    console.error("cms-publish setup:", (e as Error).message);
    return reply(origin, 500, { error: "Publishing is not configured correctly: " + (e as Error).message });
  }
  const { data: jobId, error } = await asUser.rpc("cms_request_publish", { p_id: input.article_id, p_version: input.version, p_action: action });
  if (error) {
    const authProblem = error.code === "42501" || error.code === "28000" || /^PGRST3/.test(error.code || "");
    return reply(origin, authProblem ? 403 : 409, { error: authProblem && /^PGRST3/.test(error.code || "") ? "Please sign in." : error.message, code: error.code });
  }

  try {
    return await dispatch(origin, admin, jobId as string);
  } catch (e) {
    // Never leave a job stuck at "Queued": record the failure so the editor can retry
    console.error("cms-publish job", jobId, (e as Error).message);
    await admin.rpc("cms_fail_job", { p_job: jobId, p_message: "Publishing could not start: " + (e as Error).message }).then(() => {}, () => {});
    return reply(origin, 500, { error: "Publishing could not start: " + (e as Error).message, job: jobId });
  }
});

// After the database has accepted the request: prepare image links and start the GitHub publisher
// deno-lint-ignore no-explicit-any
async function dispatch(origin: string | null, admin: any, jobId: string): Promise<Response> {
  const { data: job, error: jobErr } = await admin.from("cms_publish_jobs").select("id,status,snapshot,assets").eq("id", jobId).single();
  if (jobErr || !job) throw new Error("could not read the publish job (" + (jobErr ? jobErr.message : "not found") + ")");
  if (job.status !== "queued") return reply(origin, 200, { job: jobId, already: true });   // a duplicate click: the first request is already running
  if (Array.isArray(job.assets) && job.assets.length) return reply(origin, 200, { job: jobId, already: true });

  // Signed links (2 hours) so the publisher can download the private originals
  const assets: { id: string; path: string; url: string }[] = [];
  for (const m of (job.snapshot?.media || []) as { id: string; path: string }[]) {
    const { data: s, error: e } = await admin.storage.from("cms-media").createSignedUrl(m.path, 7200);
    if (e || !s) throw new Error(`could not prepare the picture ${m.path} (${e?.message || "unknown error"})`);
    assets.push({ id: m.id, path: m.path, url: s.signedUrl });
  }
  const { error: upErr } = await admin.from("cms_publish_jobs").update({ assets }).eq("id", jobId);
  if (upErr) throw new Error("could not save the picture links (" + upErr.message + ")");

  // Start the publisher on GitHub
  // Pasting can add invisible characters (spaces, line breaks, zero-width marks): remove them
  const raw = Deno.env.get("CMS_GITHUB_TOKEN") || "";
  const token = raw.replace(/[\s​-‍⁠﻿]+/g, "");
  const repo = Deno.env.get("CMS_GITHUB_REPO") || "mutindimma/immanews";
  if (!token) throw new Error("the GitHub connection is not set up (CMS_GITHUB_TOKEN is missing in Supabase secrets)");
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) {
    const odd = [...new Set([...token].filter((c) => !/[A-Za-z0-9_]/.test(c)))].map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")).join(", ");
    console.error("cms-publish: CMS_GITHUB_TOKEN has the wrong shape", { length: token.length, starts: token.slice(0, 11), unexpected: odd });
    throw new Error(`the GitHub token saved in Supabase is incomplete or damaged (${token.length} characters${odd ? `, unexpected characters ${odd}` : ""}). Regenerate it on GitHub, copy it with GitHub's copy button, and save it again as CMS_GITHUB_TOKEN`);
  }
  const gh = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "imma-editorial-studio" },
    body: JSON.stringify({ ref: "main", inputs: { job: jobId } }),
  });
  if (gh.status !== 204) throw new Error(`GitHub refused to start the publisher (HTTP ${gh.status}). ${(await gh.text()).slice(0, 300)}`);
  console.log("cms-publish job", jobId, "dispatched to GitHub");
  return reply(origin, 200, { job: jobId });
}
