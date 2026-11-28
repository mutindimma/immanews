// Saves the published TODAY IN HISTORY editions from Supabase, then rebuilds the site.
//
//   node tools/fetch_history.js
//
// Uses only the public anon key, so Supabase returns only editions that are published and whose
// date has arrived in Nairobi; drafts and future editions are never downloaded or committed.
// Writes history/today-in-history/editions.json and runs tools/build_articles.js.
// Run it after publishing an edition in history-admin.html (and each morning when an edition was
// scheduled ahead), then commit and push.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const sb = {}; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8") + ";this.SUPABASE = SUPABASE;", sb);
const { url, anonKey } = sb.SUPABASE;
const COLS = "edition_date,edition_no,slug,title,dek,seo_title,description,tags,author,sections,closing,sources,published_at,updated_at";

(async () => {
  const r = await fetch(`${url}/rest/v1/history_editions?select=${COLS}&order=edition_date.desc`, { headers: { apikey: anonKey, Authorization: "Bearer " + anonKey } });
  if (!r.ok) throw new Error(`history_editions: HTTP ${r.status} ${await r.text()}`);
  const editions = await r.json();
  const dir = path.join(ROOT, "history", "today-in-history");
  fs.mkdirSync(dir, { recursive: true });
  // Editions already on the site but not (yet) in Supabase are kept, so a sync can never silently
  // take a published edition down. Run with --prune to remove them on purpose.
  let local = [];
  try { local = JSON.parse(fs.readFileSync(path.join(dir, "editions.json"), "utf8")).editions || []; } catch (e) { /* first run */ }
  const missing = local.filter((l) => !editions.some((e) => e.slug === l.slug));
  if (missing.length && !process.argv.includes("--prune")) {
    console.warn(`Kept ${missing.length} edition(s) that are on the site but not published in Supabase: ${missing.map((m) => m.slug).join(", ")}.\n  Add them in history-admin.html (status: published), or run with --prune to remove them.`);
    editions.push(...missing);
    editions.sort((a, b) => b.edition_date.localeCompare(a.edition_date));
  }
  fs.writeFileSync(path.join(dir, "editions.json"), JSON.stringify({ note: "Published Today in History editions, saved from Supabase by tools/fetch_history.js. Do not edit by hand.", editions }, null, 1) + "\n");
  console.log(`saved ${editions.length} published edition(s)`);
  cp.execFileSync(process.execPath, [path.join(__dirname, "build_articles.js")], { stdio: "inherit" });
})().catch((e) => { console.error(e.message || e); process.exit(1); });
