// IMMA News Editorial Studio — the publisher. Runs in GitHub Actions (.github/workflows/cms-publish.yml).
//
// For each queued job it: downloads the approved article's images and makes web sizes, writes
// content/articles/<slug>.json (or removes it when unpublishing), rebuilds the site with the normal
// build, checks the result, commits and pushes to main, waits until GitHub Pages serves the new
// version, and reports every step back to the Studio. Nothing is reported as published until the
// live page shows this exact revision.
//
// Environment: CMS_PUBLISH_KEY (GitHub secret), JOB (optional job id), CMS_DRY_RUN=1 for local tests
// (no git push, no live check), CMS_SITE (default https://immanews.com).
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const U = require(path.join(ROOT, "story-url.js"));
const T = require(path.join(ROOT, "taxonomy.js"));

const sb = {}; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8") + ";this.SUPABASE = SUPABASE;", sb);
const API = process.env.CMS_API || sb.SUPABASE.url, ANON = process.env.CMS_ANON || sb.SUPABASE.anonKey;
const KEY = process.env.CMS_PUBLISH_KEY || "";
const SITE = process.env.CMS_SITE || "https://immanews.com";
const DRY = process.env.CMS_DRY_RUN === "1";
const CONTENT = path.join(ROOT, "content", "articles");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(name, args) {
  const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const report = (job, step, message = "", extra = {}) => {
  console.log(`[${job.id.slice(0, 8)}] ${step}${message ? ": " + message : ""}`);
  return rpc("cms_publisher_report", { p_key: KEY, p_job: job.id, p_step: step, p_message: message, p_final: extra.final || null,
    p_live_url: extra.url || null, p_live_path: extra.path || null, p_commit: extra.commit || null });
};
const git = (...args) => cp.execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
const nairobiIso = (d) => {
  const t = new Date(new Date(d).getTime() + 3 * 3600e3).toISOString().slice(0, 19);
  return t + "+03:00";
};
const LICENCE = { original: "Original IMMA News photograph", "public-domain": "Public domain", cc0: "CC0", "cc-by": "CC BY", "cc-by-sa": "CC BY-SA",
  commercial: "Licensed", permission: "Used with permission", "other-verified": "Licensed" };

// ---------- images ----------
async function makeImages(job, media) {
  let sharp;
  try { sharp = require("sharp"); } catch (e) { throw new Error("The image tool (sharp) is not installed in the publisher."); }
  const out = {};
  for (const m of media) {
    const asset = (job.assets || []).find((a) => a.id === m.id);
    if (!asset) throw new Error(`No download link for image "${m.title || m.file_name}". Press Retry to prepare a new one.`);
    const r = await fetch(asset.url);
    if (!r.ok) throw new Error(`Could not download image "${m.title || m.file_name}" (HTTP ${r.status}).`);
    const buf = Buffer.from(await r.arrayBuffer());
    const meta = await sharp(buf).metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format)) throw new Error(`"${m.title || m.file_name}" is not a JPG, PNG or WebP image.`);
    const name = `cms-${m.id.slice(0, 8)}`;
    for (const w of [480, 800, 1200, 1600]) {
      // never enlarge; strip hidden metadata (location etc.) by re-encoding
      await sharp(buf).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: w >= 1200 ? 80 : 78 }).toFile(path.join(ROOT, "images", "stories", `${name}-${w}.webp`));
    }
    out[m.id] = { src: `/images/stories/${name}-1600.webp`, w: meta.width, h: meta.height };
  }
  return out;
}

// ---------- the article as the site's build expects it (the same fields as news.js) ----------
function storyFrom(job, images) {
  const a = job.snapshot.article, d = a.doc || {}, seo = d.seo || {};
  const media = Object.fromEntries((job.snapshot.media || []).map((m) => [m.id, m]));
  const fm = media[a.featured_media], first = a.first_published_at || job.snapshot.requested_at;
  let body = String(d.body_md || "").replace(/cms-media:([0-9a-f-]{36})/g, (x, id) => (images[id] ? images[id].src : x));
  if (/cms-media:/.test(body)) throw new Error("The article contains an image that is not in the media library.");
  // only the site's own copies of Media Library pictures may appear in a Studio article
  const foreign = [...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]).filter((u) => !/^\/images\/stories\/cms-[0-9a-f]{8}-1600\.webp$/.test(u));
  if (foreign.length) throw new Error(`The article contains a picture that is not from the Media Library (${foreign[0].slice(0, 80)}). Remove it, or add it through the Media Library with its licence.`);
  const credit = fm ? (fm.photographer || fm.copyright_holder) : "";
  const story = {
    cms: { id: a.id, revision: a.version },
    title: a.title.trim(), slug: a.slug, category: a.category,
    subcategory: a.subcategory || undefined,
    author: a.author_id || "desk",
    date: nairobiIso(first).slice(0, 10), published: nairobiIso(first),
    updated: a.live_path ? nairobiIso(job.snapshot.requested_at).slice(0, 10) : undefined,
    seoTitle: (seo.title || "").trim() || undefined,
    description: (seo.description || d.excerpt || d.subtitle || "").trim(),
    keywords: a.tags && a.tags.length ? a.tags : undefined,
    summary: (d.subtitle || d.excerpt || "").trim(),
    image: fm ? images[fm.id].src : undefined,
    imageAlt: fm ? fm.alt : undefined,
    caption: (d.image && d.image.caption) || (fm && fm.caption) || undefined,
    imageCredit: fm && credit ? { creditLabel: "Photo", credit: credit + (fm.attribution && fm.attribution !== credit ? `. ${fm.attribution}` : ""), source: fm.source_url || undefined,
      licence: LICENCE[fm.licence_type] || undefined, licenceUrl: fm.licence_url || undefined } : undefined,
    body,
    sources: (d.sources || []).filter((s) => s && s.name).map((s) => ({ name: String(s.name).trim(), url: /^https?:\/\//.test(s.url || "") ? s.url : undefined })),
    canonical: /^https:\/\//.test(seo.canonical || "") ? seo.canonical : undefined,
    noindex: seo.noindex ? true : undefined,
    socialTitle: (seo.social_title || "").trim() || undefined,
    socialDescription: (seo.social_description || "").trim() || undefined,
    socialImage: seo.social_media && images[seo.social_media] ? images[seo.social_media].src.replace("-1600.webp", "-1200.webp") : undefined,
    editorialNote: d.editorial_note || undefined,
    collection: ["Nairobi Watch", "Road to 2027"].includes(d.collection) ? d.collection : undefined,
  };
  const known = T.PILLARS.flatMap((p) => p.subs.flatMap((x) => x.cats));
  if (!known.includes(story.category)) throw new Error(`Unknown category "${story.category}".`);
  return JSON.parse(JSON.stringify(story));   // drop undefined fields
}

function checkBuilt(story, unpublish) {
  const rel = U.storyPath(story).replace(/^\//, "") + "index.html";
  const file = path.join(ROOT, rel);
  // A half-finished build must never go live: every generated page needs its header and footer
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name === "index.html" ? [path.join(d, e.name)] : [])) : []);
  const pages = [path.join(ROOT, "index.html"), ...["news", "education", "lifestyle"].flatMap((d) => walk(path.join(ROOT, d)))];
  const broken = pages.filter((f) => { const h = fs.readFileSync(f, "utf8"); return !h.includes("<!-- SITE-HEADER:START") || !h.includes("<!-- SITE-FOOTER:START"); });
  if (broken.length) throw new Error(`The build did not finish: ${broken.length} page(s) are missing the site header or footer (for example ${path.relative(ROOT, broken[0])}). Nothing was published.`);
  if (unpublish) { if (fs.existsSync(file)) throw new Error(`The page ${U.storyPath(story)} was not removed by the build.`); return; }
  if (!fs.existsSync(file)) throw new Error(`The build did not create ${U.storyPath(story)}.`);
  const html = fs.readFileSync(file, "utf8");
  const marker = `<meta name="imma-revision" content="${story.cms.id}:${story.cms.revision}">`;
  if (!html.includes(marker)) throw new Error("The built page does not carry this revision.");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  if (!html.includes(`<h1>${esc(story.title)}</h1>`)) throw new Error("The built page does not show the headline.");
  const a = html.indexOf("data-story-body");
  // the body ends at the sources section; an article without sources ends at the author box or the end of the
  // article (scanning further would reach the page's own scripts and stop a safe article)
  const ends = ['<section class="bf-sources"', '<aside class="author-box"', "</article>"].map((m) => html.indexOf(m, a)).filter((i) => i > a);
  const bodyHtml = html.slice(a, ends.length ? Math.min(...ends) : a + 400000);
  if (/<script|<iframe|<object|<embed|\son[a-z]+=|javascript:/i.test(bodyHtml.replace(/<script type="application\/json">[\s\S]*?<\/script>/g, ""))) throw new Error("Unsafe code was found in the article body; publication stopped.");
  const sm = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  if (!story.noindex && !sm.includes(SITE + U.storyPath(story))) throw new Error("The article is missing from the sitemap.");
  for (const f of fs.readdirSync(CONTENT).filter((x) => x.endsWith(".json"))) JSON.parse(fs.readFileSync(path.join(CONTENT, f), "utf8"));
}

async function waitLive(story, unpublish, job) {
  const url = SITE + U.storyPath(story);
  const marker = `content="${story.cms.id}:${story.cms.revision}"`;
  const until = Date.now() + 14 * 60e3;
  let n = 0;
  while (Date.now() < until) {
    n++;
    try {
      const r = await fetch(`${url}?cms=${Date.now()}`, { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      if (unpublish ? r.status === 404 : r.ok && (await r.text()).includes(marker)) return url;
    } catch (e) { /* network blip: try again */ }
    if (n % 4 === 0) await report(job, "Deploying", `Waiting for GitHub Pages (${Math.round((Date.now() - until + 14 * 60e3) / 60e3)} min)…`);
    await sleep(15000);
  }
  throw new Error(unpublish ? "The page is still online after 14 minutes. GitHub Pages may be slow; press Retry or check GitHub Actions." : "The new version did not appear on immanews.com within 14 minutes. GitHub Pages may be slow; press Retry or check GitHub Actions.");
}

async function run(job) {
  const unpublish = job.action === "unpublish";
  const a = job.snapshot.article;
  const startHead = DRY ? null : git("rev-parse", "HEAD");
  try {
    fs.mkdirSync(CONTENT, { recursive: true });
    const file = path.join(CONTENT, `${a.slug}.json`);
    let story;
    if (unpublish) {
      if (!fs.existsSync(file)) throw new Error(`content/articles/${a.slug}.json is not on the site.`);
      story = JSON.parse(fs.readFileSync(file, "utf8"));
      story.cms.revision = a.version;
      fs.unlinkSync(file);
    } else {
      await report(job, "Processing images", `${(job.snapshot.media || []).length} photograph(s)`);
      const images = await makeImages(job, job.snapshot.media || []);
      story = storyFrom(job, images);
      fs.writeFileSync(file, JSON.stringify(story, null, 2) + "\n");
    }
    await report(job, "Building", "Article page, section pages, homepage, RSS and sitemap");
    try { cp.execFileSync(process.execPath, [path.join(__dirname, "build_articles.js")], { cwd: ROOT, stdio: "inherit" }); }
    catch (e) { cp.execFileSync(process.execPath, [path.join(__dirname, "build_articles.js")], { cwd: ROOT, stdio: "inherit" }); }
    await report(job, "Testing", "Checking the generated pages");
    checkBuilt(story, unpublish);

    let commit = "dry-run";
    if (!DRY) {
      await report(job, "Saving", "Committing to the website repository");
      git("config", "user.name", "IMMA Editorial Studio"); git("config", "user.email", "noreply@immanews.com");
      git("add", "-A");
      git("commit", "-q", "-m", `${unpublish ? "Unpublish" : a.live_path ? "Update" : "Publish"}: ${a.title.slice(0, 90)}\n\nEditorial Studio job ${job.id}, article ${a.id}, version ${a.version}.`);
      for (let i = 0; ; i++) {
        try { git("pull", "-q", "--rebase", "origin", "main"); git("push", "-q", "origin", "HEAD:main"); break; }
        catch (e) { if (i >= 3) throw new Error("Could not save to GitHub after several tries: " + String(e.message).slice(0, 200)); await sleep(5000 * (i + 1)); }
      }
      commit = git("rev-parse", "HEAD");
      await report(job, "Deploying", "Waiting for GitHub Pages to update immanews.com");
      await waitLive(story, unpublish, job);
    }
    const url = SITE + U.storyPath(story);
    await report(job, unpublish ? "Unpublished" : "Published", unpublish ? "The article has been removed from immanews.com" : url,
      { final: "done", url: unpublish ? null : url, path: unpublish ? null : U.storyPath(story), commit });
  } catch (e) {
    console.error(e);
    if (!DRY && startHead) { try { git("reset", "-q", "--hard", startHead); git("clean", "-qfd", "content", "images/stories"); } catch (x) { /* best effort */ } }
    await report(job, "Failed", String(e.message || e).slice(0, 1500), { final: "failed" }).catch((x) => console.error("report failed", x.message));
  }
}

(async () => {
  if (!KEY) throw new Error("CMS_PUBLISH_KEY is not set (GitHub → Settings → Secrets and variables → Actions).");
  const jobs = await rpc("cms_publisher_claim", { p_key: KEY, p_job: process.env.JOB || null });
  if (!jobs || !jobs.length) { console.log("No queued Editorial Studio jobs."); return; }
  for (const job of jobs) await run(job);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
