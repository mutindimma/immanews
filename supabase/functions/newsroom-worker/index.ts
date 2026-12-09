// IMMA News autonomous newsroom: "newsroom-worker" Edge Function (Supabase, Deno).
//
// Called only by the database schedule (newsroom_tick, through pg_net) with the worker key kept in the
// vault; each call does one step of one story (see newsroom.js). Visitors and browsers cannot use it.
// Files: index.ts, newsroom.js, validate.js, writer.js (a copy of the AI Writer's core.js) and taxonomy.js,
// kept in step by tools/sync-newsroom-worker.js.
// Secrets (Supabase → Edge Functions → Secrets, already set for the Studio): GEMINI_API_KEY, CMS_GITHUB_TOKEN.
// Deploy with "Verify JWT" OFF: the worker key is checked against the vault instead.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { step } from "./newsroom.js";

function envKey(newName: string, legacyName: string): string {
  try { const all = JSON.parse(Deno.env.get(newName) || "{}"); const k = all.default || Object.values(all)[0]; if (typeof k === "string" && k) return k; } catch { /* not set */ }
  const legacy = Deno.env.get(legacyName);
  if (legacy) return legacy;
  throw new Error(`Supabase did not provide ${newName} or ${legacyName}.`);
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });
  const key = req.headers.get("x-newsroom-key") || "";
  let input: { job?: string };
  try { input = await req.json(); } catch { return reply(400, { error: "Bad request" }); }
  if (!/^[0-9a-f-]{36}$/i.test(String(input.job || ""))) return reply(400, { error: "Bad request" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: okKey } = await admin.rpc("newsroom_key_ok", { p_key: key });
  if (okKey !== true) return reply(403, { error: "Not authorised" });
  try {
    const out = await step(input.job as string, {
      rpc: (name: string, args: unknown) => admin.rpc(name, args),
      upload: (path: string, bytes: Uint8Array, type: string) => admin.storage.from("cms-media").upload(path, bytes, { contentType: type, upsert: false }),
      signedUrl: async (path: string) => { const { data, error } = await admin.storage.from("cms-media").createSignedUrl(path, 7200); if (error || !data) throw new Error("could not sign " + path); return data.signedUrl; },
      getPublishJob: (id: string) => admin.from("cms_publish_jobs").select("id,status,snapshot,assets").eq("id", id).single(),
      setPublishAssets: (id: string, assets: unknown) => admin.from("cms_publish_jobs").update({ assets }).eq("id", id),
      fetch: (u: string, o?: RequestInit) => fetch(u, o),
      sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
      geminiKey: (Deno.env.get("GEMINI_API_KEY") || "").trim(),
      githubToken: (Deno.env.get("CMS_GITHUB_TOKEN") || "").replace(/[\s​-‍⁠﻿]+/g, ""),
      githubRepo: Deno.env.get("CMS_GITHUB_REPO") || "mutindimma/immanews",
    });
    return reply(out.status, out.body);
  } catch (e) {
    console.error("newsroom-worker:", String((e as Error).message).slice(0, 300));
    return reply(500, { error: "Worker error" });
  }
});
