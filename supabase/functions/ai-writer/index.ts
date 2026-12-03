// IMMA News Editorial Studio: "ai-writer" Edge Function (Supabase, Deno).
//
// Turns an editor's request into a PRIVATE DRAFT using Google Gemini. It never publishes.
// The work itself is in core.js; this file handles the web request, sign-in and the Supabase clients.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY   the Gemini API key from a Google Cloud project with billing (paid tier)
// SUPABASE_URL and the project's API keys are provided by Supabase automatically.
// Deploy with "Verify JWT" OFF (like cms-publish): the database checks the editor's sign-in itself.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle } from "./core.js";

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
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const reply = (origin: string | null, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return reply(origin, 405, { error: "Method not allowed" });
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply(origin, 403, { error: "Origin not allowed" });
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return reply(origin, 401, { error: "Please sign in." });
  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply(origin, 400, { error: "Bad request" }); }

  const url = Deno.env.get("SUPABASE_URL")!;
  let asUser, admin;
  try {
    asUser = createClient(url, envKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    admin = createClient(url, envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  } catch (e) {
    console.error("ai-writer setup:", (e as Error).message);
    return reply(origin, 500, { error: "The AI Writer is not configured correctly." });
  }
  try {
    const out = await handle(input, {
      rpcUser: (name: string, args: unknown) => asUser.rpc(name, args),
      selectUser: (table: string, id: string) => asUser.from(table).select("id,title,doc").eq("id", id).maybeSingle(),
      rpcAdmin: (name: string, args: unknown) => admin.rpc(name, args),
      fetch: (u: string, o: RequestInit) => fetch(u, o),
      geminiKey: (Deno.env.get("GEMINI_API_KEY") || "").trim(),
    });
    if (out.status >= 400) console.error("ai-writer:", out.status, String((out.body as { error?: string }).error || "").slice(0, 300));
    return reply(origin, out.status, out.body);
  } catch (e) {
    // never log request contents or keys: only the error message
    console.error("ai-writer unexpected:", (e as Error).message);
    return reply(origin, 500, { error: "Something went wrong in the AI Writer. Nothing was published." });
  }
});
