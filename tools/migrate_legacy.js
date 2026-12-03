// IMMA News — one-time migration of the hand-written articles in news.js into the Editorial Studio.
//
//   node tools/migrate_legacy.js --sql-only regenerates only the Studio records and inventory from the
//                                           migrated files (same ids); nothing else changes
//   node tools/migrate_legacy.js            writes content/articles/<slug>.json for every news.js story,
//                                           supabase/migrate-legacy.sql (the Studio records), and the
//                                           inventory report tools/migration-inventory.json
//
// Every original field is kept unchanged. Each file gains only:
//   cms: { id, revision: 1, legacy: true, order: <position in news.js> }
// "order" keeps the original running order, so homepages, lists and feeds come out identical.
// Nothing is invented: image credits and licences are copied only if they already exist.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..");
const U = require(path.join(ROOT, "story-url.js"));
const T = require(path.join(ROOT, "taxonomy.js"));
const SITE = "https://immanews.com";

// Image licence review: priorities and notes for the review queue in the Studio (Images → Licence review).
// Only facts already known are stated. "Free library" means the picture is served from images.unsplash.com/photo-…
// (Unsplash+ pictures are served from plus.unsplash.com/premium_photo-…); the photographer still has to be
// confirmed on the photo's own page before the licence is recorded.
const UNSPLASH = "Unsplash free-library address (not Unsplash+). Find the photo's page on Unsplash, confirm the photographer and the Unsplash Licence, then record it.";
const REVIEW = {
  "jose-chameleone-dies-voice-that-united-east-africa": { priority: 1, force: true,
    concern: "IMMA News graphic. Flagged until every visual component in it (including any photograph of the artist) is confirmed as owned by IMMA News or licensed.",
    action: "Confirm the sources of everything in the graphic and record them; otherwise replace or remove it." },
  "kws-ol-pejeta-rhino-count-17-deaths": { priority: 2, concern: UNSPLASH, action: "Record the licence once confirmed." },
  "huawei-guilty-trade-secrets-conspiracy": { priority: 3, concern: UNSPLASH + " Shows a company sign, which is normally acceptable in news use.", action: "Record the licence once confirmed." },
  "mirriam-cherop-wins-atapuerca-cross-country": { priority: 4, concern: UNSPLASH, action: "Record the licence once confirmed." },
  "kabras-sugar-beat-kcb-kenya-cup-opener": { priority: 5, concern: UNSPLASH, action: "Record the licence once confirmed." },
  "nairobi-building-collapses-nine-killed": { priority: 6, concern: UNSPLASH + " Sensitive story: keep the 'illustrative, not either site' caption.", action: "Record the licence once confirmed." },
  "hustler-fund-ksh5-billion-loan-limit-ksh150000": { priority: 7,
    concern: UNSPLASH + " It shows identifiable women at a tailoring school beside a government-loan story they are not part of.",
    action: "Replace with a picture without identifiable people (for example Kenyan shilling notes, a mobile-money screen, or a sewing machine and fabric)." },
  "medically-assisted-weight-loss-kenya": { priority: 8,
    concern: "Our own copy, credited in the caption to Thirdman / Pexels; its Pexels page and licence are not recorded. It shows an identifiable doctor and patient beside a weight-loss story. The two extra pictures (Unsplash and Pexels) have no recorded licence either.",
    action: "Replace with a neutral picture without an identifiable patient (for example a stethoscope and tape measure, or a balanced meal), and confirm or remove the two extra pictures." },
  "liverpool-beat-manchester-united-4-0": { priority: 9, concern: "Our own copy, credited in the caption to Antonio Ochoa / Pexels; its Pexels page and licence are not recorded.", action: "Find the Pexels page, confirm the Pexels Licence and record it." },
};
const DEFAULT_REVIEW = { priority: 10, concern: UNSPLASH, action: "Record the licence once confirmed." };

const dir = path.join(ROOT, "content", "articles");
const SQL_ONLY = process.argv.includes("--sql-only");
let stories;   // [{ s: original article, id, order }]
if (SQL_ONLY) {
  // regenerate the Studio records from the migrated files, keeping their ids (no files are changed)
  stories = fs.readdirSync(dir).filter((x) => x.endsWith(".json")).map((x) => JSON.parse(fs.readFileSync(path.join(dir, x), "utf8")))
    .filter((x) => x.cms && x.cms.legacy).sort((a, b) => a.cms.order - b.cms.order)
    .map((x) => { const s = Object.assign({}, x); delete s.cms; return { s, id: x.cms.id, order: x.cms.order }; });
} else {
  const src = fs.readFileSync(path.join(ROOT, "news.js"), "utf8");
  if (/^\/\/ GENERATED/m.test(src.slice(0, 400))) { console.error("news.js is already generated: the migration has been done. Use --sql-only to regenerate the Studio records."); process.exit(1); }
  const box = { window: {} }; vm.createContext(box);
  vm.runInContext(src + "\n;this.NEWS = NEWS;", box);
  const all = box.NEWS;
  const list = all.filter((s) => !s.url && s.title && s.date);
  if (list.length !== all.length) throw new Error("news.js contains entries that are not ordinary stories; stopping so nothing is lost.");
  stories = list.map((s, order) => ({ s, id: crypto.randomUUID(), order }));
}

fs.mkdirSync(dir, { recursive: true });
const sqlRows = [], inventory = [];
const q = (v) => (v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'");
const j = (o) => q(JSON.stringify(o)) + "::jsonb";

for (const { s, id, order } of stories) {
  const slug = s.slug || U.slugify(s.title, 64);
  const file = path.join(dir, slug + ".json");
  const out = Object.assign({}, s, { slug, cms: { id, revision: 1, legacy: true, order } });
  if (!SQL_ONLY) {
    if (fs.existsSync(file)) throw new Error(`content/articles/${slug}.json already exists: refusing to overwrite (possible duplicate).`);
    fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  }

  const livePath = U.storyPath(s);
  // the featured photograph's credit, or (when the same file also appears in the article's gallery) the
  // credit and licence recorded there. Nothing is invented: without either, the photograph is "unverified".
  const gallery = Array.isArray(s.extraImages) ? s.extraImages : s.photos && typeof s.photos === "object" ? Object.values(s.photos) : [];
  const same = gallery.find((g) => g && g.image === s.image && g.credit && g.licence);
  const credit = s.imageCredit && typeof s.imageCredit === "object" && s.imageCredit.credit ? s.imageCredit
    : same ? { credit: same.credit, source: same.source, licence: same.licence, licenceUrl: same.licenceUrl } : null;
  const review = REVIEW[slug];
  const imageStatus = !s.image ? "none" : review && review.force ? "unverified" : credit ? "recorded" : "unverified";
  const sources = s.sources && s.sources.length ? s.sources : s.source ? [{ name: s.source, url: s.sourceUrl }] : [];
  const published = s.published || s.date + "T00:00:00+03:00";
  const r = imageStatus === "unverified" ? review || DEFAULT_REVIEW : null;
  const doc = {
    subtitle: s.summary || "", excerpt: "", body_md: s.body || "", format: s.format || "paragraphs",
    sources, seo: { title: s.seoTitle || "", description: s.description || "" },
    image: { caption: s.caption || "" }, editorial_note: s.editorialNote || "",
    // legacy: the original record; legacy_text: the same, as exact text (the database reorders the fields of
    // stored objects, and field order decides the order of galleries and palettes on the page)
    legacy: out, legacy_text: JSON.stringify(out), migrated: true,
    legacy_image: { status: imageStatus, src: s.image || "", alt: s.imageAlt || "", caption: s.caption || "", credit: credit || null,
      credit_from: credit ? (s.imageCredit && s.imageCredit.credit ? "article" : "gallery") : undefined,
      review: r ? { priority: r.priority, concern: r.concern, action: r.action } : undefined },
  };
  sqlRows.push(`(${q(id)}, ${q(slug)}, ${q(s.title)}, ${q(s.category)}, ${q(s.subcategory || "")}, ${q(T.pillarOf(s.category).key)}, ${q(s.author || "desk")}, ` +
    `array[${(s.keywords || []).map(q).join(", ")}]::text[], ${j(doc)}, 'published', 1, 1, ${q(livePath)}, ${q(SITE + livePath)}, ${q(published)}::timestamptz, ${q(published)}::timestamptz)`);
  inventory.push({ order, id, slug, title: s.title, date: s.date, category: s.category, author: s.author || "desk", path: livePath, format: s.format || "paragraphs",
    image: s.image || "", imageStatus, reviewPriority: r ? r.priority : null,
    specialFeatures: ["photos", "budgetCalc", "palettes", "capsule", "shapes", "deadlines", "extraImages", "coverStyle", "edition"].filter((k) => s[k] !== undefined) });
}

const ids = inventory.map((a) => q(a.id)).join(", ");
const sql = `-- IMMA News — Studio records for the ${inventory.length} articles migrated from news.js (generated by tools/migrate_legacy.js).
-- Safe to run twice: an article whose id or web address already exists is skipped (no duplicates).
-- Rollback (only these ${inventory.length} records): delete from public.cms_articles where id in (${ids}) and doc->>'migrated' = 'true';
insert into public.cms_articles (id, slug, title, category, subcategory, pillar, author_id, tags, doc, status, version, live_version, live_path, live_url, first_published_at, published_at)
values
${sqlRows.join(",\n")}
on conflict do nothing;
select count(*) as migrated_rows from public.cms_articles where doc->>'migrated' = 'true';
`;
fs.writeFileSync(path.join(ROOT, "supabase", "migrate-legacy.sql"), sql);
fs.writeFileSync(path.join(__dirname, "migration-inventory.json"), JSON.stringify({ migrated: inventory.length, articles: inventory }, null, 1) + "\n");

// news.js becomes a generated file (rewritten by every build from content/articles)
if (!SQL_ONLY) fs.writeFileSync(path.join(ROOT, "news.js"), "// GENERATED by tools/build_articles.js from content/articles/*.json. Do not edit: use the Editorial Studio.\nconst NEWS = [];\n");
console.log(`${SQL_ONLY ? "regenerated the Studio records for" : "migrated"} ${inventory.length} articles; ${inventory.filter((a) => a.imageStatus === "unverified").length} need image licence verification`);
