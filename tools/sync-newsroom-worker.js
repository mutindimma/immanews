// Keeps the newsroom worker's copies in step with their originals (the Supabase dashboard deploys one
// function folder at a time, so the worker carries its own copies):
//   supabase/functions/newsroom-worker/writer.js   <- supabase/functions/ai-writer/core.js
//   supabase/functions/newsroom-worker/taxonomy.js <- taxonomy.js (pillars and categories)
//   node tools/sync-newsroom-worker.js           (write)   |   --check   (fail if out of date)
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), W = path.join(ROOT, "supabase", "functions", "newsroom-worker");
const T = require(path.join(ROOT, "taxonomy.js"));
const want = {
  "writer.js": "// COPY of supabase/functions/ai-writer/core.js (tools/sync-newsroom-worker.js). Do not edit here.\n" + fs.readFileSync(path.join(ROOT, "supabase", "functions", "ai-writer", "core.js"), "utf8").replace(/\r\n/g, "\n"),
  "taxonomy.js": "// GENERATED from taxonomy.js by tools/sync-newsroom-worker.js: the site's pillars and categories.\nexport const PILLARS = " +
    JSON.stringify(T.PILLARS.map((p) => ({ key: p.key, name: p.name, subs: p.subs.map((s) => ({ name: s.name, cats: s.cats })) })), null, 1) + ";\n",
};
let stale = [];
for (const [f, text] of Object.entries(want)) {
  const p = path.join(W, f);
  const cur = fs.existsSync(p) ? fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n") : "";
  if (cur !== text) { stale.push(f); if (!process.argv.includes("--check")) fs.writeFileSync(p, text); }
}
if (process.argv.includes("--check") && stale.length) { console.error("Out of date: " + stale.join(", ") + ". Run node tools/sync-newsroom-worker.js"); process.exit(1); }
console.log(stale.length ? "updated " + stale.join(", ") : "up to date");
