// Local stand-in for Supabase (test only): PostgREST subset, storage, auth user, and the cms-publish
// Edge Function, backed by PGlite running supabase/cms.sql. Serves the site's files from the repo.
import http from "http"; import fs from "fs"; import path from "path"; import crypto from "crypto"; import { spawn, execFileSync } from "child_process";
import { makeDb, ED } from "./db.mjs";
const [repo, testSite, port = "8094"] = process.argv.slice(2);
const db = await makeDb(repo);
// optional extra SQL to load after the schema (for example supabase/ai-writer.sql): SHIM_SEED=file1.sql;file2.sql
for (const f of (process.env.SHIM_SEED || "").split(";").filter(Boolean)) await db.exec(fs.readFileSync(f, "utf8"));
const ORIGIN = `http://localhost:${port}`;
const files = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "storage");
fs.mkdirSync(files, { recursive: true });
const tokens = new Map();
let publishKey = "", breakAssets = false;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".xml": "application/xml", ".md": "text/plain; charset=utf-8", ".jpg": "image/jpeg", ".ico": "image/x-icon" };
const claimsOf = (req) => { const t = (req.headers.authorization || "").replace(/^Bearer\s+/, ""); const p = t.split("."); if (p.length !== 3) return { role: "anon" }; try { return JSON.parse(Buffer.from(p[1], "base64url").toString()); } catch (e) { return { role: "anon" }; } };
async function asRole(c, fn) {
  const role = c.role === "authenticated" ? "authenticated" : c.role === "service_role" ? "postgres" : "anon";
  return db.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(c)]); await tx.query(`set local role ${role}`); return fn(tx); });
}
const send = (res, status, body, headers = {}) => { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", ...headers }); res.end(body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body)); };
const pgErr = (res, e) => send(res, e.code === "42501" ? 403 : 400, { code: e.code || "P0001", message: e.message, details: null, hint: null });
const readBody = (req) => new Promise((ok) => { const ch = []; req.on("data", (c) => ch.push(c)); req.on("end", () => ok(Buffer.concat(ch))); });
const ident = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error("bad identifier " + s), { code: "42602" }); return `"${s}"`; };
const procInfo = new Map();
async function rpc(c, fn, args) {
  if (!procInfo.has(fn)) { const r = await db.query("select prorettype::regtype::text t, proretset s from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace limit 1", [fn]); procInfo.set(fn, r.rows[0]); }
  const info = procInfo.get(fn);
  if (!info) throw Object.assign(new Error(`function ${fn} not found`), { code: "PGRST202" });
  const keys = Object.keys(args || {});
  const call = `public.${ident(fn)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(", ")})`;
  const vals = keys.map((k) => (args[k] === null || args[k] === undefined ? null : typeof args[k] === "object" ? JSON.stringify(args[k]) : String(args[k])));
  return asRole(c, async (tx) => {
    if (info.t === "void") { await tx.query(`select ${call}`, vals); return null; }
    const r = await tx.query(`select to_jsonb(x) j from ${call} x`, vals);
    const rows = r.rows.map((x) => x.j);
    if (info.s) return rows;
    const v = rows[0];
    return v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && fn in v ? v[fn] : v;
  });
}
function filters(q) {
  const where = [], vals = [];
  let order = "", limit = "";
  for (const [k, v] of q) {
    if (k === "select" || k === "columns") continue;
    if (k === "order") { order = " order by " + v.split(",").map((o) => { const [c, d] = o.split("."); return ident(c) + (d === "desc" ? " desc" : " asc"); }).join(", "); continue; }
    if (k === "limit") { limit = " limit " + Number(v); continue; }
    const m = /^(eq|neq|is|in|gt|lt)\.(.*)$/.exec(v);
    if (!m) continue;
    if (m[1] === "is") where.push(`${ident(k)} is ${m[2] === "null" ? "null" : "not null"}`);
    else if (m[1] === "in") { const list = m[2].replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")); where.push(`${ident(k)}::text = any ($${vals.length + 1}::text[])`); vals.push(list); }
    else { where.push(`${ident(k)}::text ${{ eq: "=", neq: "<>", gt: ">", lt: "<" }[m[1]]} $${vals.length + 1}`); vals.push(m[2]); }
  }
  return { where: where.length ? " where " + where.join(" and ") : "", vals, order, limit };
}
const cols = (q) => { const s = q.get("select") || "*"; return s === "*" ? "*" : s.split(",").map((c) => ident(c.trim())).join(", "); };
async function rest(req, res, table, q) {
  const c = claimsOf(req), single = /vnd\.pgrst\.object/.test(req.headers.accept || "");
  const out = (rows) => { if (single) { if (rows.length !== 1) return send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" }); return send(res, 200, rows[0]); } send(res, 200, rows); };
  try {
    if (req.method === "GET") { const f = filters(q); const r = await asRole(c, (tx) => tx.query(`select ${cols(q)} from public.${ident(table)}${f.where}${f.order}${f.limit}`, f.vals)); return out(r.rows); }
    const body = JSON.parse((await readBody(req)).toString() || "{}");
    if (req.method === "POST") {
      const rows = Array.isArray(body) ? body : [body]; const result = [];
      for (const row of rows) { const ks = Object.keys(row); const r = await asRole(c, (tx) => tx.query(`insert into public.${ident(table)} (${ks.map(ident).join(", ")}) values (${ks.map((_, i) => `$${i + 1}`).join(", ")}) returning *`, ks.map((k) => (row[k] !== null && typeof row[k] === "object" ? JSON.stringify(row[k]) : row[k])))); result.push(...r.rows); }
      return out(result);
    }
    if (req.method === "PATCH") {
      const f = filters(q); const ks = Object.keys(body);
      const set = ks.map((k, i) => `${ident(k)} = $${f.vals.length + i + 1}`).join(", ");
      const r = await asRole(c, (tx) => tx.query(`update public.${ident(table)} set ${set}${f.where} returning *`, [...f.vals, ...ks.map((k) => (body[k] !== null && typeof body[k] === "object" ? JSON.stringify(body[k]) : body[k]))]));
      return out(r.rows);
    }
  } catch (e) { return pgErr(res, e); }
  send(res, 405, { message: "method" });
}
async function sign(c, p) {
  const r = await asRole(c, (tx) => tx.query("select 1 from storage.objects where bucket_id = 'cms-media' and name = $1", [p]));
  if (!r.rows.length) return null;
  const t = crypto.randomBytes(12).toString("hex"); tokens.set(t, p);
  return `/object/sign/cms-media/${p}?token=${t}`;
}
async function publishFn(req, res) {
  const c = claimsOf(req); const input = JSON.parse((await readBody(req)).toString() || "{}");
  let job;
  try { job = await rpc(c, "cms_request_publish", { p_id: input.article_id, p_version: input.version, p_action: input.action }); }
  catch (e) { return send(res, 409, { error: e.message, code: e.code }); }
  const svc = { role: "service_role" };
  const j = (await asRole(svc, (tx) => tx.query("select * from cms_publish_jobs where id = $1", [job]))).rows[0];
  if (j.status !== "queued" || (j.assets || []).length) return send(res, 200, { job, already: true });
  const assets = [];
  for (const m of j.snapshot.media || []) { const s = await sign(svc, m.path); assets.push({ id: m.id, path: m.path, url: breakAssets ? ORIGIN + "/storage/v1/object/sign/cms-media/missing?token=bad" : ORIGIN + "/storage/v1" + s }); }
  await asRole(svc, (tx) => tx.query("update cms_publish_jobs set assets = $1 where id = $2", [JSON.stringify(assets), job]));
  // "dispatch the workflow": run the real publisher (dry run: no git push / live check) on a copy of the site
  const p = spawn(process.execPath, [path.join(testSite, "tools", "cms_publish.js")], { cwd: testSite, env: { ...process.env, CMS_API: ORIGIN, CMS_ANON: "anon-test-key", CMS_PUBLISH_KEY: publishKey, CMS_DRY_RUN: "1", JOB: job, CMS_SITE: "https://immanews.com" }, stdio: ["ignore", "pipe", "pipe"] });
  const log = fs.createWriteStream(path.join(files, "..", "publisher.log"), { flags: "a" });
  p.stdout.pipe(log); p.stderr.pipe(log);
  send(res, 200, { job });
}
// "ai-writer" Edge Function stand-in: the real core.js with SIMULATED Gemini replies and source pages
// (nothing leaves this computer). /__test/ai?reply=... chooses the next simulated reply.
let aiNext = "good";
const AI_PAGE = (t) => `<html><head><title>Official statement</title><meta property="article:published_time" content="2026-12-02"></head><body><p>${t.repeat(8)}</p></body></html>`;
const aiReply = (kind) => JSON.stringify(kind === "refuse" ? { refused: true, refusal_reason: "The sources do not give enough detail for an accurate article." } : {
  refused: false, headline: "Treasury says county allocations will be released by 15 December", subtitle: "The National Treasury set a date for county funds",
  excerpt: "County allocations will be released by 15 December, the Treasury said.",
  body_markdown: "The National Treasury said on 2 December 2026 that county allocations will be released by 15 December, according to [its statement](https://www.treasury.go.ke/press/budget-update).\n\n## What was announced\n\n" + "The statement gave the date and no further detail. ".repeat(12),
  sources: [{ name: "National Treasury", url: "https://www.treasury.go.ke/press/budget-update" }],
  claims: [{ claim: "Allocations by 15 December", source_url: "https://www.treasury.go.ke/press/budget-update", supported: "yes" }, { claim: "Counties welcomed the date", source_url: "", supported: "no" }],
  fact_check: { summary: "The date is in the Treasury statement; reactions are not.", unverified: ["Whether all 47 counties are included"], date_check: { event_date: "2 December 2026", source_published: "2 December 2026", is_current: true, note: "" } },
  seo: { title: "County allocations by 15 December", description: "The Treasury set 15 December for county allocations.", focus_keyword: "county allocations", tags: ["Treasury"] },
  image_suggestions: [{ description: "The Treasury building in Nairobi", where_to_look: "Wikimedia Commons", licence_note: "" }], sensitive: true, flags: [] });
async function aiFetch(url, opts = {}) {
  if (url.startsWith("https://generativelanguage.googleapis.com/")) {
    if (aiNext === "badkey") return new Response(JSON.stringify({ error: { code: 400, status: "INVALID_ARGUMENT", message: "API key not valid." } }), { status: 400 });
    const r = { candidates: [{ content: { parts: [{ text: aiReply(aiNext) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 2800, candidatesTokenCount: 1100, thoughtsTokenCount: 600, totalTokenCount: 4500 } };
    aiNext = "good";
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (/treasury\.go\.ke|health\.go\.ke|nation\.africa|kbc\.co\.ke/.test(url)) return new Response(AI_PAGE("The National Treasury said on 2 December 2026 that county allocations will be released by 15 December. "), { status: 200, headers: { "content-type": "text/html" } });
  return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
}
async function aiFn(req, res) {
  const c = claimsOf(req);
  const input = JSON.parse((await readBody(req)).toString() || "{}");
  const core = await import(new URL("file:///" + path.join(repo, "supabase", "functions", "ai-writer", "core.js").replace(/\\/g, "/")).href);
  const wrap = async (fn) => { try { return { data: await fn(), error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; } };
  const out = await core.handle(input, {
    rpcUser: (n, a) => wrap(() => rpc(c, n, a)), rpcAdmin: (n, a) => wrap(() => rpc({ role: "service_role" }, n, a)),
    selectUser: (t, id) => wrap(async () => (await asRole(c, (tx) => tx.query(`select id, title, doc from public.${ident(t)} where id = $1`, [id]))).rows[0] || null),
    fetch: aiFetch, geminiKey: "simulated-key", sleep: async () => {},
  });
  return send(res, out.status, out.body);
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, ORIGIN); const p = decodeURIComponent(u.pathname);
  try {
    if (req.method === "OPTIONS") return send(res, 204, undefined, { "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" });
    if (p === "/__test/exit") { send(res, 200, { ok: true }); setTimeout(() => process.exit(0), 100); return; }
    if (p === "/__test/key") { publishKey = (await readBody(req)).toString(); return send(res, 200, { ok: true }); }
    if (p === "/__test/break") { breakAssets = u.searchParams.get("on") === "1"; return send(res, 200, { ok: true }); }
    if (p === "/auth/v1/user") { const c = claimsOf(req); if (!c.sub) return send(res, 401, { message: "no user" }); const factors = c.sub === ED ? [{ id: "f-test", factor_type: "totp", status: "verified", friendly_name: "test" }] : []; return send(res, 200, { id: c.sub, email: c.email, aud: "authenticated", role: "authenticated", factors, app_metadata: {}, user_metadata: {} }); }
    if (p.startsWith("/auth/v1/logout")) return send(res, 204);
    if (p.startsWith("/rest/v1/rpc/")) { const body = JSON.parse((await readBody(req)).toString() || "{}"); try { return send(res, 200, await rpc(claimsOf(req), p.slice(13), body)); } catch (e) { return pgErr(res, e); } }
    if (p.startsWith("/rest/v1/")) return rest(req, res, p.slice(9), u.searchParams);
    if (p.startsWith("/functions/v1/cms-publish")) return publishFn(req, res);
    if (p.startsWith("/functions/v1/ai-writer")) return aiFn(req, res);
    if (p === "/__test/ai") { aiNext = u.searchParams.get("reply") || "good"; return send(res, 200, { ok: true }); }
    if (p.startsWith("/storage/v1/object/sign/cms-media")) {
      const rest = p.slice("/storage/v1/object/sign/cms-media".length).replace(/^\//, "");
      if (req.method === "GET") { const t = tokens.get(u.searchParams.get("token")); if (!t || t !== rest) return send(res, 400, { message: "bad token" }); res.writeHead(200, { "Content-Type": "image/webp" }); return res.end(fs.readFileSync(path.join(files, t.replace(/\//g, "_")))); }
      const body = JSON.parse((await readBody(req)).toString() || "{}"); const c = claimsOf(req);
      if (body.paths) return send(res, 200, await Promise.all(body.paths.map(async (x) => { const s = await sign(c, x); return { path: x, signedURL: s, error: s ? null : "not found" }; })));
      const s = await sign(c, rest); return s ? send(res, 200, { signedURL: s }) : send(res, 400, { message: "Object not found" });
    }
    if (p.startsWith("/storage/v1/object/cms-media/") && req.method === "POST") {
      const name = p.slice("/storage/v1/object/cms-media/".length); let buf = await readBody(req);
      const ct = req.headers["content-type"] || "";
      const bm = /boundary=(.+)$/.exec(ct);
      if (bm) {   // storage-js sends multipart form data: keep only the file part
        const parts = buf.toString("latin1").split("--" + bm[1]);
        const part = parts.find((x) => /Content-Type:\s*image\//i.test(x)) || parts.find((x) => /filename=/.test(x)) || "";
        const i = part.indexOf("\r\n\r\n");
        buf = Buffer.from(part.slice(i + 4, part.length - 2), "latin1");
      }
      try { await asRole(claimsOf(req), (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('cms-media', $1)", [name])); } catch (e) { return send(res, 403, { statusCode: "403", error: "Unauthorized", message: e.message }); }
      fs.writeFileSync(path.join(files, name.replace(/\//g, "_")), buf); return send(res, 200, { Key: "cms-media/" + name });
    }
    // static files from the repo
    let f = path.join(repo, p);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) return send(res, 404, "not found", { "Content-Type": "text/plain" });
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f));
  } catch (e) { console.error(e); send(res, 500, { message: e.message }); }
}).listen(Number(port), () => console.log("shim on", ORIGIN));
