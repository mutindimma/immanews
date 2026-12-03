// Tests for the migration of the earlier (news.js) articles into the Studio, and the image-licence rules.
//   node legacy.mjs <path-to-repo> <path-to-a-migrated-copy-of-the-site>
// The migrated copy is made by running tools/migrate_legacy.js in a copy of the site (never in the repository).
import fs from "fs";
import { createRequire } from "module";
import { makeDb, as } from "./db.mjs";
const [repo, copy] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const { storyFrom } = require(repo + "/tools/cms_publish.js");
const db = await makeDb(repo);
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); } };
const tryErr = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const full = { checklist: Object.fromEntries(["facts", "sources", "names_dates", "quotes", "originality", "copyright", "grammar", "headline", "seo", "final"].map((k) => [k, true])) };
const sql = fs.readFileSync(copy + "/supabase/migrate-legacy.sql", "utf8");
const files = Object.fromEntries(fs.readdirSync(copy + "/content/articles").map((f) => [f.replace(/\.json$/, ""), JSON.parse(fs.readFileSync(copy + "/content/articles/" + f, "utf8"))]));
const legacyFiles = Object.values(files).filter((s) => s.cms.legacy);

console.log("Studio records");
await db.exec(sql);
const n = async () => (await as(db, "editor2", "select count(*)::int n from cms_articles where doc->>'migrated' = 'true'")).rows[0].n;
ok("21 earlier articles inserted", (await n()) === 21 && legacyFiles.length === 21);
await db.exec(sql);
ok("running the script twice creates no duplicates", (await n()) === 21);
const rows = (await as(db, "editor2", "select * from cms_articles where doc->>'migrated' = 'true'")).rows;
ok("each record matches its file (address, title, date, category, author)", rows.every((r) => { const f = files[r.slug]; return f && f.cms.id === r.id && f.title === r.title && f.category === r.category &&
  (f.author || "desk") === r.author_id && r.live_path && r.status === "published" && r.doc.legacy.slug === r.slug; }));
ok("anonymous visitor cannot read them", (await tryErr(() => as(db, "anon", "select * from cms_articles"))) !== null);
ok("non-administrator sees none", (await as(db, "reader", "select count(*)::int n from cms_articles")).rows[0].n === 0);
ok("administrator without authenticator code sees none", (await as(db, "editor1", "select count(*)::int n from cms_articles")).rows[0].n === 0);

const row = (slug) => rows.find((r) => r.slug === slug);
const fieldsOf = (r, doc) => JSON.stringify({ slug: r.slug, title: r.title, category: r.category, subcategory: r.subcategory, author_id: r.author_id, tags: r.tags, featured_media: null, doc });
const saveApprove = async (r, v, doc, extra = {}) => {
  const s = (await as(db, "editor2", "select * from cms_save_article($1, $2, $3)", [r.id, v, JSON.stringify({ ...JSON.parse(fieldsOf(r, doc)), ...extra })])).rows[0];
  return (await as(db, "editor2", "select * from cms_workflow($1, $2, 'approve', $3)", [s.id, s.version, JSON.stringify(full)])).rows[0];
};
const job = async (id) => (await as(db, "service", "select * from cms_publish_jobs where id = $1", [id])).rows[0];

console.log("Image licence rules");
let r = row("hustler-fund-ksh5-billion-loan-limit-ksh150000");
ok("14 photographs flagged as unverified (13 without a licence + the Chameleone graphic)", rows.filter((x) => x.doc.legacy_image.status === "unverified").length === 14 && row("jose-chameleone-dies-voice-that-united-east-africa").doc.legacy_image.status === "unverified");
ok("every flagged photograph has a review priority and note", rows.filter((x) => x.doc.legacy_image.status === "unverified").every((x) => x.doc.legacy_image.review && x.doc.legacy_image.review.priority && x.doc.legacy_image.review.concern));
ok("a licence already recorded in the article's own gallery is recognised", row("quiet-luxury-wardrobe-kenya").doc.legacy_image.status === "recorded" && row("quiet-luxury-wardrobe-kenya").doc.legacy_image.credit.licence === "CC0 1.0");
ok("its photograph is flagged as unverified", r.doc.legacy_image.status === "unverified");
const edited = { ...r.doc, body_md: r.doc.body_md.replace(/\.(\s|$)/, ". (Corrected.)$1") };
let a = await saveApprove(r, 1, edited);
ok("editing and saving privately is allowed (live page untouched)", a.version === 2 && a.approved_version === 2 && a.live_version === 1 && a.live_path, JSON.stringify({ v: a.version, s: a.status, av: a.approved_version, lv: a.live_version }));
ok("an unchanged own IMMA graphic may be republished", !!(await (async () => { const g = row("study-abroad-2027-scholarships-kenyan-students"); const x = await saveApprove(g, 1, g.doc);
  return (await as(db, "editor2", "select cms_request_publish($1, 2, 'publish') j", [x.id])).rows[0].j; })()));
ok("republishing with the unverified photograph is blocked", /IMAGE LICENCE/.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 2, 'publish')", [a.id]))));
a = await saveApprove(r, 2, { ...edited, legacy_image: { ...r.doc.legacy_image, status: "recorded", credit: { credit: "Someone" } } });
ok("an incomplete licence record is refused", /incomplete/.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 3, 'publish')", [a.id]))));
a = await saveApprove(r, 3, { ...edited, image_removed: true });
const j1 = (await as(db, "editor2", "select cms_request_publish($1, 4, 'publish') j", [a.id])).rows[0].j;
ok("urgent correction without the photograph can be published", !!j1);
let st = storyFrom(await job(j1), {});
const orig = files[r.slug];
ok("…and the republished article has no photograph", !st.image && !st.imageCredit && !st.imageAlt);
ok("…keeps its address, date, order and correction", st.slug === orig.slug && st.date === orig.date && st.published === orig.published && st.cms.order === orig.cms.order && st.body.includes("(Corrected.)") && st.cms.revision === 4);

r = row("kws-ol-pejeta-rhino-count-17-deaths");
a = await saveApprove(r, 1, { ...r.doc, legacy_image: { ...r.doc.legacy_image, status: "recorded", recorded_at: "2026-12-03T10:00:00Z", alt: r.doc.legacy_image.alt || "Rhino",
  credit: { creditLabel: "Photo", credit: "Test Photographer / Unsplash", licence: "Unsplash Licence", source: "https://unsplash.com/" } } });
const j2 = (await as(db, "editor2", "select cms_request_publish($1, 2, 'publish') j", [a.id])).rows[0].j;
ok("a recorded licence allows the original photograph", !!j2);
st = storyFrom(await job(j2), {});
ok("…shown with the recorded credit and licence", st.image === files[r.slug].image && st.imageCredit.credit === "Test Photographer / Unsplash" && st.imageCredit.licence === "Unsplash Licence");

r = row("medically-assisted-weight-loss-kenya");
a = await saveApprove(r, 1, { ...r.doc, image_removed: true });
st = storyFrom(await job((await as(db, "editor2", "select cms_request_publish($1, 2, 'publish') j", [a.id])).rows[0].j), {});
ok("removing pictures also drops extra pictures without a licence", !st.image && !st.extraImages && files[r.slug].extraImages.length === 2);

// replaced with a verified Media Library photograph
r = row("nairobi-building-collapses-nine-killed");
await as(db, "editor2", "insert into storage.objects (bucket_id, name) values ('cms-media', '2026/12/r.webp')");
const m = (await as(db, "editor2", "insert into cms_media (path, mime, size_bytes, width, height, title) values ('2026/12/r.webp', 'image/webp', 1000, 1600, 900, 'Replacement') returning *")).rows[0];
a = await saveApprove(r, 1, r.doc, { featured_media: m.id });
ok("a replacement with an unverified licence is blocked", /licence/i.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 2, 'publish')", [a.id]))));
await as(db, "editor2", "update cms_media set alt = 'Rescue workers', photographer = 'IMMA News', licence_type = 'original', verified_on = current_date where id = $1", [m.id]);
st = storyFrom(await job((await as(db, "editor2", "select cms_request_publish($1, 2, 'publish') j", [a.id])).rows[0].j), { [m.id]: { src: "/images/stories/cms-" + m.id.slice(0, 8) + "-1600.webp" } });
ok("a verified replacement is published with its credit", st.image.includes("cms-" + m.id.slice(0, 8)) && st.imageCredit.credit === "IMMA News" && st.imageAlt === "Rescue workers");

console.log("Unchanged articles come out identical");
const recorded = rows.filter((x) => x.doc.legacy_image.status !== "unverified");
// (the database stores keys in its own order, so compare with sorted keys)
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
let same = 0, diffs = [];
for (const x of recorded) {
  const s = storyFrom({ snapshot: { article: { ...x, version: 1 }, media: [], requested_at: "2026-12-03T10:00:00Z" } }, {});
  const o = files[x.slug];
  const keys = [...new Set([...Object.keys(s), ...Object.keys(o)])].filter((k) => k !== "updated" && JSON.stringify(s[k]) !== JSON.stringify(o[k]));
  if (keys.length) diffs.push(x.slug + ": " + keys.join(",")); else same++;
}
ok(`all ${recorded.length} articles without an unverified photograph are unchanged apart from the "updated" date (exact field order)`, !diffs.length, diffs.join(" | "));
const unver = rows.filter((x) => x.doc.legacy_image.status === "unverified" && x.slug !== "hustler-fund-ksh5-billion-loan-limit-ksh150000");
ok("the publisher also refuses an unverified photograph (second safeguard)", unver.every((x) => /no verified licence/.test((() => { try { storyFrom({ snapshot: { article: { ...x }, media: [], requested_at: "2026-12-03T10:00:00Z" } }, {}); return ""; } catch (e) { return e.message; } })())));
const bad = row("china-first-foreign-astronaut-pakistan-zeeshan-ali");
const badMsg = (() => { try { storyFrom({ snapshot: { article: { ...bad, doc: { ...bad.doc, image_removed: true, body_md: bad.doc.body_md + "\n\n![x](https://example.com/x.jpg)" } }, media: [], requested_at: "2026-12-03T10:00:00Z" } }, {}); return ""; } catch (e) { return e.message; } })();
ok("a new picture cannot be slipped into the text", /new picture/.test(badMsg));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
