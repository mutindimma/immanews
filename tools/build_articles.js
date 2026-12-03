// Builds a real, crawlable page for every story in news.js, plus the search files
// Google News, Google Discover and AI search engines read.
//
//   node tools/build_articles.js
//
// Writes:
//   news/<section>/<slug>/index.html   one page per story (NewsArticle schema, meta, author box)
//   news/<section>/index.html          section pages (e.g. /news/kenya/) for internal linking
//   news/index.html                    all stories, newest first
//   news-sitemap.xml                   Google News sitemap: stories from the last 48 hours only
//   sitemap.xml                        story and section addresses (other entries are kept)
//   index.html / about.html            organisation schema and the hero image preload
// and then runs tools/build_footer.js so every new page gets the shared footer.
//
// Run it every time you add or edit a story. Pages for removed stories are deleted.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const U = require(path.join(ROOT, "story-url.js"));
const T = require(path.join(ROOT, "taxonomy.js"));   // News / Lifestyle / Education pillars (maps categories, never renames them)
const SITE = "https://immanews.com";
const NOW = new Date();

// ---------- data ----------
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, "news.js"), "utf8") + "\n;this.NEWS = NEWS;", sandbox);
// Drafts (drafts/*.js, ignored by git so they are never published) are included only in local
// preview builds:  IMMA_DRAFTS=1 node tools/build_articles.js   (run in a copy of the site)
if (process.env.IMMA_DRAFTS === "1" && fs.existsSync(path.join(ROOT, "drafts"))) {
  for (const f of fs.readdirSync(path.join(ROOT, "drafts")).filter((x) => x.endsWith(".js"))) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, "drafts", f), "utf8"), sandbox);
    console.log("PREVIEW BUILD: including draft", f);
  }
}
const SERIES_FILE = path.join(ROOT, "series-feed.js");
if (fs.existsSync(SERIES_FILE)) vm.runInContext(fs.readFileSync(SERIES_FILE, "utf8"), sandbox);
const NEWS = sandbox.NEWS;
const SERIES = (sandbox.window.SERIES_FEED || []).filter((s) => !s.draft);
const SERIES_INFO = sandbox.window.SERIES_INFO;
const AUTHORS = JSON.parse(fs.readFileSync(path.join(__dirname, "authors.json"), "utf8"));

const stories = NEWS.filter((s) => !s.url && s.title && s.date).sort((a, b) => (b.published || b.date).localeCompare(a.published || a.date));
const problems = [];
for (const s of stories) {
  if ((s.seoTitle || s.title).length > 60) problems.push(`seoTitle over 60 characters: ${s.title}`);
  if (s.description && s.description.length > 155) problems.push(`description over 155 characters: ${s.title}`);
  if (!s.slug) problems.push(`no slug (address made from the headline): ${s.title}`);
}
const paths = new Map();
for (const s of stories) {
  const p = U.storyPath(s);
  if (paths.has(p)) throw new Error(`Two stories share the address ${p}: give one a different slug.`);
  paths.set(p, s);
}

// ---------- helpers ----------
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const xml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const abs = (u) => !u ? "" : /^https?:/i.test(u) ? u : SITE + "/" + u.replace(/^\/+/, "");
const local = (u) => !u ? "" : /^https?:/i.test(u) ? u : "/" + u.replace(/^\/+/, "");
const longDate = (d) => new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
// Dates are given as written in news.js (a plain YYYY-MM-DD unless the story sets an exact
// `published` time), so no time of day is invented. `when` is only used for the 48-hour window.
const iso = (d) => d;
const when = (d) => new Date(d.length === 10 ? d + "T00:00:00+03:00" : d).getTime();
const plain = (md) => String(md).replace(/<[^>]+>/g, " ").replace(/[#*_`|>\[\]()-]+/g, " ").replace(/\s+/g, " ").trim();
const F_DEFAULTS = require(path.join(ROOT, "footer.js")).DEFAULTS;   // contact and social accounts
const words = (s) => plain(s.body || "").split(" ").filter(Boolean).length;
const sectionName = (cat) => T.label(cat);

// Image sizes from the photo libraries' own resizing; local files are used as they are.
const img = U.imageUrl;
function imageSet(s) {
  if (!s.image || /placeholder/.test(s.image)) return { src: SITE + "/images/og-image.png", w: 1200, h: 630, list: [SITE + "/images/og-image.png"], resizable: false };
  // Local photo sets have their own shape, so no cropped sizes are claimed for them
  // (imageSize: [width, height] states the real shape of a local set, e.g. a 1200 x 630 campaign banner)
  if (U.isLocalSet(s.image)) return { src: abs(img(s.image, 1600)), w: s.imageSize ? s.imageSize[0] : null, h: s.imageSize ? s.imageSize[1] : null, list: [abs(img(s.image, 1600))], resizable: false };
  const resizable = U.resizable(s.image);
  if (!resizable) return { src: abs(s.image), w: null, h: null, list: [abs(s.image)], resizable };
  return { src: img(s.image, 1600, 900), w: 1600, h: 900, list: [img(s.image, 1600, 900), img(s.image, 1600, 1200), img(s.image, 1200, 1200)], resizable };
}
// "Photo: Name / Unsplash." credits are not alt text; keep the description part only.
function altText(s) {
  if (s.imageAlt) return s.imageAlt;
  const c = String(s.caption || "").replace(/\s*Photo:.*$/i, "").replace(/^Illustrative image:\s*/i, "").trim();
  return c || "";
}

// ---------- story body ----------
function inline(t) {
  return esc(t)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (m, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ""}>${a}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}
// Editorial components, written into a markdown article. Each appears only when the article uses it:
//   ::: takeaways            ::: explainer What is X?     ::: timeline         ::: recipe Title
//   - point                  text…                        - **1963** event…    ### Ingredients / ### Method
//   :::                      :::                          :::                  :::
//   ::: faq   (### Question, then the answer)              ::: note Title (a short boxed note)
//   > A quotation            > — Name, role   (pull quote with attribution)
//   [[video:YOUTUBE_ID|Title]]   a YouTube video that loads only when played (privacy-enhanced)
//   [[gallery:a,b,c]]            photos from the article's "photos" list, as a gallery
const BOXES = { takeaways: "Key takeaways", explainer: "Explainer", timeline: "Timeline", recipe: "Recipe", faq: "Frequently asked questions", note: "Note" };
function components(src) {
  return String(src).replace(/\r/g, "")
    // ::: facts — "Label: value" lines shown as a compact key-facts list (status, deadline, level)
    .replace(/^:::[ \t]*facts[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm, (m, inner) => {
      const rows = inner.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
      return `\n\n<dl class="art-facts">${rows.map(([k, v]) => `<div><dt>${inline(k)}</dt><dd>${inline(v)}</dd></div>`).join("")}</dl>\n\n`;
    })
    // ::: checklist Title — "- item" lines become tick boxes (ticks are kept on the reader's device only)
    .replace(/^:::[ \t]*checklist[ \t]*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (m, title, inner) => {
      const heading = (title || "").trim() || "Checklist";
      const id = "ck-" + U.slugify(heading, 30);
      const items = inner.split("\n").map((l) => l.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean);
      return `\n\n<aside class="art-box art-box--checklist" aria-labelledby="${id}"><p class="art-box-h" id="${id}">${esc(heading)}</p><ul class="art-checklist" data-checklist="${id}">${items.map((x, i) => `<li><label><input type="checkbox" data-ck="${i}"> <span>${inline(x)}</span></label></li>`).join("")}</ul></aside>\n\n`;
    })
    .replace(/^:::[ \t]*(takeaways|explainer|timeline|recipe|faq|note)[ \t]*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (m, kind, title, inner) => {
    const heading = (title || "").trim() || BOXES[kind];
    let html = markdown(inner).replace(/<(\/?)h2>/g, "<$1h3>");   // headings inside a box are sub-headings
    if (kind === "faq") html = html.replace(/<h[23]>([\s\S]*?)<\/h[23]>/g, '<h3 class="art-faq-q">$1</h3>');
    return `\n\n<aside class="art-box art-box--${kind}"${kind === "timeline" ? "" : ""} aria-label="${esc(heading)}"><p class="art-box-h">${esc(heading)}</p>${html}</aside>\n\n`;
  });
}
function quoteBlock(lines) {
  const text = [], by = [];
  lines.forEach((l) => { const t = l.replace(/^>\s?/, ""); (/^(—|--|-)\s/.test(t) ? by : text).push(t.replace(/^(—|--|-)\s/, "")); });
  return `<blockquote class="art-quote"><p>${inline(text.join(" "))}</p>${by.length ? `<footer>— ${inline(by.join(" "))}</footer>` : ""}</blockquote>`;
}
function videoEmbed(id, title) {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return "";
  return `<figure class="art-video"><button type="button" class="art-video-play" data-yt="${esc(id)}" aria-label="Play video: ${esc(title || "video")}"><img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async"><span class="art-video-icon" aria-hidden="true"></span></button>${title ? `<figcaption><span class="bf-cap">${esc(title)}</span> <span class="bf-credit">Video: YouTube</span></figcaption>` : ""}</figure>`;
}
// The small Markdown subset the guides use: ### headings, lists, tables, bold/italic, links, <figure> blocks.
function markdown(src) {
  const out = [];
  const blocks = String(src).replace(/\r/g, "").split(/\n\s*\n/);
  for (let b of blocks) {
    b = b.trim();
    if (!b) continue;
    if (/^>/.test(b)) { out.push(quoteBlock(b.split("\n"))); continue; }
    let v;
    if ((v = /^\[\[video:([^|\]]+)(?:\|([^\]]*))?\]\]$/.exec(b))) { out.push(videoEmbed(v[1].trim(), (v[2] || "").trim())); continue; }
    if (/^</.test(b)) {   // HTML written into the story (photos): keep, but make images lazy and async
      out.push(b.replace(/<img(?![^>]*loading=)/g, '<img loading="lazy"').replace(/<img(?![^>]*decoding=)/g, '<img decoding="async"'));
      continue;
    }
    const lines = b.split("\n");
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      let m;
      if ((m = /^(#{2,4})\s+(.*)$/.exec(l))) { const n = Math.min(4, m[1].length === 4 ? 3 : 2); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
      if (/^\s*[-*]\s+/.test(l)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
        out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`); continue;
      }
      if (/^\s*\d+\.\s+/.test(l)) {
        const items = [];
        const start = parseInt(l, 10);
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+\.\s+/, ""));
        out.push(`<ol${start > 1 ? ` start="${start}"` : ""}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`); continue;
      }
      if (/^\|/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
        const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const hasSep = /^\|?\s*:?-{3,}/.test(rows[1] || "");
        // "---:" in the separator row right-aligns a column (figures, prices)
        const right = hasSep ? cells(rows[1]).map((c) => /^-{3,}:$/.test(c)) : [];
        const al = (j) => (right[j] ? ' class="num"' : "");
        const head = cells(rows[0]), body = rows.slice(hasSep ? 2 : 1).map(cells);
        // Wide text tables (4+ columns, no figures) become one card per row on phones; any table that
        // still scrolls can be reached and scrolled with the keyboard
        const stack = head.length >= 4 && !right.some(Boolean);
        const lab = (j) => ` data-label="${esc(String(head[j] || "").replace(/[*_]/g, ""))}"`;
        out.push(`<div class="art-table${stack ? " art-table--stack" : ""}" tabindex="0" role="region" aria-label="${esc(String(head[0] || "Table").replace(/[*_]/g, ""))} table"><table><thead><tr>${head.map((c, j) => `<th scope="col"${al(j)}>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c, j) => `<td${al(j)}${stack ? lab(j) : ""}>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      const para = [];
      while (i < lines.length && !/^(#{2,4}\s|\s*[-*]\s+|\s*\d+\.\s+|\|)/.test(lines[i])) para.push(lines[i++].trim());
      if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    }
  }
  return out.join("\n      ");
}
// News stories: paragraphs; a short "Heading: text" opener is bold (same as the homepage reader).
function paragraphs(body, extras = []) {
  const parts = String(body).replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => {
    if (/^>/.test(p)) return quoteBlock(p.split("\n"));   // a quotation
    const m = p.match(/^([A-Z][^:.\n]{2,70}):\s+([\s\S]+)$/);
    return m ? `<p><strong>${esc(m[1])}:</strong> ${esc(m[2])}</p>` : `<p>${esc(p)}</p>`;
  });
  extras.forEach((x, j) => {
    const at = Math.round(((j + 1) * parts.length) / (extras.length + 1));
    const src = U.resizable(x.image) ? img(x.image, 1200, 800) : local(x.image);
    const dims = U.resizable(x.image) && !U.isLocalSet(x.image) ? ' width="1200" height="800"' : "";
    parts[at - 1] += `
      <figure class="bf-figure">
        <img src="${esc(src)}" alt="${esc(altText(x))}" loading="lazy" decoding="async"${dims}>
        ${x.caption ? `<figcaption><span class="bf-cap">${esc(x.caption)}</span></figcaption>` : ""}
      </figure>`;
  });
  return parts.join("\n      ");
}

// ---------- organisation (one definition, referenced by @id everywhere) ----------
const ORG_ID = SITE + "/#organization";
const ORG = {
  "@type": "NewsMediaOrganization",
  "@id": ORG_ID,
  name: "IMMA News",
  alternateName: "IMMA News Kenya",
  url: SITE + "/",
  logo: { "@type": "ImageObject", "@id": SITE + "/#logo", url: SITE + "/images/imma-news-logo.png", width: 632, height: 462, caption: "IMMA News" },
  image: { "@id": SITE + "/#logo" },
  description: "IMMA News is a Kenyan digital publication based in Nairobi, covering Kenyan current affairs, public health, food and nutrition, and the public services Kenyans use every day.",
  slogan: "Inform. Inspire. Educate.",
  address: { "@type": "PostalAddress", addressLocality: "Nairobi", addressRegion: "Nairobi County", addressCountry: "KE" },
  areaServed: { "@type": "Country", name: "Kenya" },
  knowsLanguage: "en-KE",
  contactPoint: [{ "@type": "ContactPoint", contactType: "newsroom", telephone: "+254785887830", url: SITE + "/contact.html", areaServed: "KE", availableLanguage: ["English", "Swahili"] }],
  parentOrganization: { "@type": "Organization", name: "IMMA Media", url: SITE + "/about.html#imma-media" },
  publishingPrinciples: SITE + "/editorial-policy.html",
  ethicsPolicy: SITE + "/editorial-policy.html#ethics",
  verificationFactCheckingPolicy: SITE + "/fact-checking.html",
  correctionsPolicy: SITE + "/corrections.html",
  actionableFeedbackPolicy: SITE + "/corrections.html",
  unnamedSourcesPolicy: SITE + "/editorial-policy.html#sources",
  ownershipFundingInfo: SITE + "/about.html#imma-media",
  masthead: SITE + "/masthead.html"
};
const WEBSITE = {
  "@type": "WebSite", "@id": SITE + "/#website", url: SITE + "/", name: "IMMA News", inLanguage: "en-KE", publisher: { "@id": ORG_ID },
  potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: SITE + "/index.html?q={search_term_string}" }, "query-input": "required name=search_term_string" }
};

function author(s) {
  const id = s.author && AUTHORS[s.author] && AUTHORS[s.author].published !== false ? s.author : "desk";
  if (s.author && id !== s.author) problems.push(`author "${s.author}" not found or not published (used the Editorial Desk): ${s.title}`);
  const a = AUTHORS[id];
  const url = a.type === "Person" ? `${SITE}/authors/${id}/` : id === "living-desk" ? `${SITE}/news/living/` : id === "style-desk" ? `${SITE}/news/style/` : id === "business-desk" ? `${SITE}/news/business/` : id === "education-desk" ? `${SITE}/education/` : id === "features-desk" ? `${SITE}/news/` : id === "world-desk" ? `${SITE}/news/world/` : `${SITE}/masthead.html#editorial-desk`;
  return { id, ...a, url };
}
function authorLd(a) {
  const o = { "@type": a.type === "Person" ? "Person" : "Organization", name: a.name, url: a.url };
  if (a.type === "Person") {
    if (a.jobTitle) o.jobTitle = a.jobTitle;
    if (a.bio) o.description = a.bio;
    if (a.photo) o.image = abs(a.photo);
    if (a.knowsAbout && a.knowsAbout.length) o.knowsAbout = a.knowsAbout;
    if (a.credentials && a.credentials.length) o.hasCredential = a.credentials.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c }));
    if (a.sameAs && a.sameAs.length) o.sameAs = a.sameAs;
    o.worksFor = { "@id": ORG_ID };
  } else {
    o.parentOrganization = { "@id": ORG_ID };
  }
  return o;
}
function authorBox(a) {
  const pic = a.photo
    ? `<img class="ab-photo" src="${esc(local(a.photo))}" alt="${esc(a.name)}" width="88" height="88" loading="lazy" decoding="async">`
    : `<img class="ab-photo" src="/images/imma-news-emblem.png" alt="" width="88" height="88" loading="lazy" decoding="async">`;
  const creds = (a.credentials || []).filter(Boolean);
  const topics = (a.knowsAbout || []).filter(Boolean);
  const links = (a.sameAs || []).filter((u) => /^https:\/\//.test(u));
  return `
      <aside class="author-box" aria-labelledby="ab-name" itemscope itemtype="https://schema.org/${a.type === "Person" ? "Person" : "Organization"}">
        ${pic}
        <div class="ab-text">
          <p class="ab-kicker">About the ${a.type === "Person" ? "author" : "newsroom"}</p>
          <h2 class="ab-name" id="ab-name"><a href="${esc(a.url.replace(SITE, ""))}" itemprop="url"><span itemprop="name">${esc(a.name)}</span></a></h2>
          ${a.jobTitle ? `<p class="ab-role" itemprop="${a.type === "Person" ? "jobTitle" : "description"}">${esc(a.jobTitle)}</p>` : ""}
          ${a.bio ? `<p class="ab-bio">${esc(a.bio)}</p>` : ""}
          ${creds.length ? `<ul class="ab-creds" aria-label="Qualifications">${creds.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
          ${topics.length ? `<p class="ab-topics"><b>Covers:</b> ${topics.map(esc).join(" · ")}</p>` : ""}
          ${links.length ? `<p class="ab-links">${links.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener me">${esc(new URL(u).hostname.replace(/^www\./, ""))}</a>`).join("")}</p>` : ""}
          <p class="ab-policy">How we work: <a href="/editorial-policy.html">Editorial Policy</a> · <a href="/fact-checking.html">Fact-Checking</a> · <a href="/corrections.html">Corrections</a></p>
        </div>
      </aside>`;
}

// ---------- shared page parts ----------
const sections = [...new Set(stories.map((s) => s.category))];
const catbar = () => `<a class="chip" href="/">Home</a>` +
  sections.map((c) => `<a class="chip" href="${U.sectionPath(c)}">${esc(sectionName(c))}</a>`).join("") +
  (SERIES.length && SERIES_INFO ? `<a class="chip" href="${esc(SERIES_INFO.url)}">History &amp; Heritage</a>` : "");

function head({ title, description, url, image, imageAlt, imageW, imageH, type = "article", extra = "", ld, preload, noindex = false }) {
  return `<!doctype html>
<html lang="en-KE">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}">
  <link rel="canonical" href="${esc(url)}">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/icons/icon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/images/favicon.png">
  <link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon-180.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="alternate" type="application/rss+xml" title="IMMA News" href="/feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  ${preload || ""}
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,600;1,700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/pages.css">
  <link rel="stylesheet" href="/series.css">
  <link rel="stylesheet" href="/ads.css">
  <link rel="stylesheet" href="/footer.css">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="IMMA News">
  <meta property="og:locale" content="en_KE">
  <meta property="og:title" content="${esc(extra.ogTitle || title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(image)}">
  ${imageW ? `<meta property="og:image:width" content="${imageW}">\n  <meta property="og:image:height" content="${imageH}">` : ""}
  ${imageAlt ? `<meta property="og:image:alt" content="${esc(imageAlt)}">` : ""}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(extra.ogTitle || title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(image)}">
  ${imageAlt ? `<meta name="twitter:image:alt" content="${esc(imageAlt)}">` : ""}
  <meta name="theme-color" content="#1746C7">
  ${extra.meta || ""}
  <script type="application/ld+json">${json({ "@context": "https://schema.org", "@graph": ld })}</script>
</head>`;
}
const topbar = () => `
<body class="bf">
  <a class="skip-link" href="#main">Skip to the story</a>
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a href="/" class="logo" aria-label="IMMA News home"><img src="/images/imma-news-emblem.png" alt="" width="200" height="192"><span class="logo-text"><b>IMMA</b><i>NEWS</i></span></a>
      <form class="searchbox" action="/index.html" method="get" role="search">
        <input type="search" name="q" placeholder="Search the news" aria-label="Search the news">
        <button type="submit" aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/></svg></button>
      </form>
      <div class="top-links">
        <a href="/about.html">About Us</a>
        <a href="/advertise.html" class="adv-link">Advertise</a>
        <a href="/signin.html" data-auth-link>Sign in</a>
        <a href="/contact.html" class="pill">Contact</a>
      </div>
    </div>
    <nav class="catbar" aria-label="News sections"><div class="wrap catbar-inner">${catbar()}</div></nav>
  </header>`;
const FOOT = `
  <div class="wrap"><div class="ad-slot ad-slot--footer" data-ad-slot="footer_banner"><span class="ad-label">&nbsp;</span><div class="ad-frame"></div></div></div>

  <!-- SITE-FOOTER:START (generated by tools/build_footer.js from footer.js; do not edit here) -->
  <!-- SITE-FOOTER:END -->`;
const SCRIPTS = (inlineJs = "") => `
  <script src="/config.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js" defer></script>
  <script src="/auth.js" defer></script>
  <script src="/site.js" defer></script>
  <script src="/ads.js" defer></script>
  <script src="/directory-widget.js" defer></script>
  <script src="/footer.js"></script>${inlineJs}
</body>
</html>
`;

function card(s, { eager = false } = {}) {
  const has = s.image && !/placeholder/.test(s.image);
  const localSet = has && U.isLocalSet(s.image);
  const src = has ? (U.resizable(s.image) ? img(s.image, 480, 300) : localSet ? img(s.image, 480) : local(s.image)) : "/images/placeholder.svg";
  const srcset = has && U.resizable(s.image) ? ` srcset="${esc(img(s.image, 480, 300))} 480w, ${esc(img(s.image, 800, 500))} 800w" sizes="(max-width: 700px) 40vw, 260px"`
    : localSet ? ` srcset="${esc(img(s.image, 480))} 480w, ${esc(img(s.image, 800))} 800w" sizes="(max-width: 700px) 40vw, 260px"` : "";
  // Banners with words in them are shown whole (imageFit: "contain"), never cropped
  const fit = s.imageFit === "contain" ? ' class="fit-contain"' : "";
  return `
          <a class="bf-mini art-card" href="${esc(U.storyPath(s))}">
            <img src="${esc(src)}"${srcset}${fit} alt="" width="480" height="300" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
            <span><small>${esc(sectionName(s.category))} · <time datetime="${esc(s.date)}">${esc(longDate(s.date))}</time></small><b>${esc(s.title)}</b></span>
          </a>`;
}
// Related articles: scored on section, sub-section, pillar, keywords and shared headline words.
// Only genuinely related stories count; with fewer than three the section is not shown.
const STOP = new Set("about after again against also among another before being between could during every first from have into just kenya kenyan kenyans more most much other over said says should since some such than that their them then there these they this those through under until were what when where which while with without would your".split(" "));
const tokens = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").filter((w) => w.length > 4 && !STOP.has(w)));
function related(s) {
  const kw = new Set((s.keywords || []).map((k) => k.toLowerCase()));
  const words = tokens(s.title + " " + s.summary);
  const pillar = T.pillarOf(s.category).key, me = U.storyPath(s);
  const scored = stories.filter((o) => o !== s && U.storyPath(o) !== me).map((o) => {
    let score = 0;
    if (o.category === s.category) score += 5;
    if (s.subcategory && o.subcategory === s.subcategory) score += 2;
    if (T.pillarOf(o.category).key === pillar) score += 2;
    score += 3 * (o.keywords || []).filter((k) => kw.has(k.toLowerCase())).length;
    score += Math.min(3, [...tokens(o.title + " " + o.summary)].filter((w) => words.has(w)).length);
    return { o, score };
  }).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score || String(b.o.date).localeCompare(String(a.o.date)));
  const list = scored.slice(0, 4).map((x) => x.o);
  return list.length >= 3 ? list : [];
}
// Sharing: WhatsApp, Facebook, X, email and copy link (icons in the article header, labelled buttons at the end)
const SHARE_ICON = {
  whatsapp: '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3z" fill="currentColor"/>',
  facebook: '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v8h4v-8h3l1-4h-4V8.5a.5.5 0 0 1 .5-.5z" fill="currentColor"/>',
  x: '<path d="M3.5 3h5l4.2 5.9L17.8 3h2.6l-6.5 7.5L21 21h-5l-4.6-6.4L5.9 21H3.3l6.9-7.9z" fill="currentColor"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
};
function shareLinks(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title + " | IMMA News");
  return [
    ["WhatsApp", "whatsapp", `https://wa.me/?text=${t}%20${u}`],
    ["Facebook", "facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["X", "x", `https://x.com/intent/post?url=${u}&amp;text=${t}`],
    ["Email", "email", `mailto:?subject=${t}&amp;body=${t}%0A%0A${u}`]
  ];
}
const shareIcons = (url, title) => `<div class="art-share-mini" role="group" aria-label="Share this article">${shareLinks(url, title).map(([n, k, h]) =>
  `<a class="art-icon" href="${h}"${k === "email" ? "" : ' target="_blank" rel="noopener"'} aria-label="Share on ${n}${k === "email" ? "" : " (opens in a new tab)"}" title="${n}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SHARE_ICON[k]}</svg></a>`).join("")}<button type="button" class="art-icon" data-copy-link="${esc(url)}" aria-label="Copy link" title="Copy link"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SHARE_ICON.link}</svg></button></div>`;
const shareBar = (url, title) => `<div class="bf-share" id="share" role="group" aria-label="Share this article">
        <span>Share this article</span>
        ${shareLinks(url, title).map(([n, k, h]) => `<a class="bf-share-btn" href="${h}"${k === "email" ? "" : ' target="_blank" rel="noopener"'}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${SHARE_ICON[k]}</svg>${n}</a>`).join("")}
        <button type="button" class="bf-share-btn" data-copy-link="${esc(url)}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${SHARE_ICON.link}</svg>Copy link</button>
        <p id="copy-status" class="sr-only" role="status"></p>
      </div>`;
// Sidebar: the latest stories (not this one, not those already recommended below)
function latestList(s, skip) {
  const list = stories.filter((o) => o !== s && !skip.includes(o)).slice(0, 5);
  if (!list.length) return "";
  return `<section class="art-side-box art-latest" aria-labelledby="side-latest-h">
          <h2 id="side-latest-h">Latest News</h2>
          <ol>${list.map((o) => `<li><a href="${esc(U.storyPath(o))}">${esc(o.title)}</a><span>${esc(sectionName(o.category))} · <time datetime="${esc(o.date)}">${esc(longDate(o.date))}</time></span></li>`).join("")}</ol>
        </section>`;
}

// Related local businesses from the IMMA Business Directory (shown only when listings exist)
function dirWidget(s) {
  const t = (s.title + " " + (s.summary || "")).toLowerCase();
  let cats = null, title = "Discover Local Businesses";
  if (/meal|recipe|food|cook|bak|cake|nutrition|diet/.test(t)) { cats = "restaurants,bakeries,groceries"; title = "Local food businesses"; }
  else if (s.category === "Health") { cats = "clinics,pharmacies,wellness,fitness"; title = "Local health providers"; }
  else if (s.category === "Travel") { cats = "hotels,travel,transport"; title = "Hotels and travel services"; }
  else if (/school|education|university|college|exam/.test(t)) { cats = "schools"; title = "Schools and training"; }
  else if (/property|land|housing|rent|real estate/.test(t)) { cats = "real-estate,construction"; title = "Property services"; }
  else if (s.category === "Sports") { cats = "fitness"; title = "Gyms and sports"; }
  if (!cats) return "";
  return `
    <section class="wrap" data-bd-widget data-cats="${cats}" data-title="${esc(title)}" aria-label="${esc(title)}" hidden></section>`;
}

// ---------- IMMA Living: credited photographs and colour palettes ----------
// A photograph: { image, alt, caption, credit, source, licence, licenceUrl, portrait }
function creditLine(ph) {
  if (!ph || !ph.credit) return "";
  return `<span class="bf-credit">${esc(ph.creditLabel || "Photo")}: ${esc(ph.credit)}${ph.source ? `, <a href="${esc(ph.source)}" target="_blank" rel="noopener">original</a>` : ""}${ph.licence ? `. Licence: ${ph.licenceUrl ? `<a href="${esc(ph.licenceUrl)}" target="_blank" rel="noopener license">${esc(ph.licence)}</a>` : esc(ph.licence)}` : ""}.</span>`;
}
function photoFigure(ph) {
  if (!ph || !ph.image) return "";
  const src = U.resizable(ph.image) ? img(ph.image, 1200) : local(ph.image);
  const set = U.isLocalSet(ph.image) ? ` srcset="${[480, 800, 1200, 1600].map((w) => esc(img(ph.image, w)) + " " + w + "w").join(", ")}" sizes="(max-width: 860px) 100vw, 760px"` : "";
  return `<figure class="bf-figure lv-figure${ph.portrait ? " lv-figure--portrait" : ""}${ph.graphic ? " art-graphic" : ""}">
        <img src="${esc(src)}"${set} alt="${esc(ph.alt || "")}"${ph.size ? ` width="${ph.size[0]}" height="${ph.size[1]}"` : ""} loading="lazy" decoding="async">
        <figcaption>${ph.caption ? `<span class="bf-cap">${esc(ph.caption)}</span>` : ""}${creditLine(ph)}</figcaption>
      </figure>`;
}
// A deadline notice: { title, closes: "ISO time with offset", open: "text while open", closed: "text after", link, linkLabel }
function deadlineNotice(d) {
  if (!d || !d.closes) return "";
  const shut = Date.now() >= Date.parse(d.closes);
  const status = shut ? "Applications closed" : "Deadline approaching";
  const body = shut ? d.closed : d.open;
  return `<aside class="art-deadline${shut ? " is-closed" : ""}" role="note" aria-label="${esc(d.title)}" data-until="${shut ? "" : esc(d.closes)}" data-after-status="Applications closed" data-after="${esc(d.closed)}">
        <p class="art-deadline-status"><span class="art-deadline-dot" aria-hidden="true"></span><span data-deadline-status>${status}</span></p>
        <p class="art-deadline-title">${esc(d.title)}</p>
        <p class="art-deadline-text" data-deadline-text>${esc(body)}</p>${d.link ? `
        <p class="art-deadline-link"><a href="${esc(d.link)}" target="_blank" rel="noopener">${esc(d.linkLabel || "Official page")}<span class="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a></p>` : ""}
      </aside>`;
}
// A palette: { name, colours: [[name, "#RRGGBB"], ...] }; readers click a swatch to copy its code
function paletteCards(list) {
  if (!list || !list.length) return "";
  return `<div class="lv-palettes" role="list">${list.map((p) => `
        <div class="lv-palette" role="listitem">
          <h3>${esc(p.name)}</h3>${p.note ? `<p class="lv-palette-note">${esc(p.note)}</p>` : ""}
          <div class="lv-swatches">${p.colours.map(([n, hex]) => `<button type="button" class="lv-swatch" data-hex="${esc(hex)}"><span class="lv-chip" style="background:${esc(hex)}"></span><b><span class="sr-only">Copy </span>${esc(n)}</b> <code><span class="sr-only">colour code </span>${esc(hex)}</code></button>`).join("")}</div>
        </div>`).join("")}
      </div>
      <p class="lv-copy-status" role="status" aria-live="polite"></p>`;
}
// ---------- IMMA Style: capsule wardrobe, body-shape cards, typographic cover ----------
function capsuleGrid(list) {
  if (!list || !list.length) return "";
  return `<ol class="sty-capsule">${list.map((x, i) => `<li><span class="sty-num">${String(i + 1).padStart(2, "0")}</span><b>${esc(x)}</b></li>`).join("")}</ol>`;
}
function shapeCards(list) {
  if (!list || !list.length) return "";
  return `<div class="sty-shapes">${list.map((x) => `<div class="sty-shape"><h3>${esc(x.name)}</h3><p>${esc(x.text)}</p></div>`).join("")}</div>`;
}
function styleCover(s) {
  return `<div class="sty-cover" role="img" aria-label="${esc(s.title)}">
        <p class="sty-cover-mast">IMMA <span>STYLE</span></p>
        <p class="sty-cover-issue">${esc(s.subcategory || "")}${s.edition ? ` · Edition ${esc(s.edition)}` : ""} · ${esc(longDate(s.date))}</p>
        <p class="sty-cover-line">${esc(s.coverLine || s.title)}</p>
        <p class="sty-cover-tag">The art of being beautifully yourself.</p>
      </div>`;
}
const isLivingTitle = (s) => s.category === "IMMA Living" && / \| IMMA Living$/.test(s.seoTitle || "");

// ---------- story page ----------
function storyPage(s) {
  const p = U.storyPath(s), url = SITE + p;
  const a = author(s);
  const im = imageSet(s);
  const alt = altText(s);
  const desc = s.description || (s.summary.length > 155 ? s.summary.slice(0, 152).replace(/\s+\S*$/, "") + "…" : s.summary);
  const seo = s.seoTitle || s.title;
  const title = isLivingTitle(s) ? seo : (seo + " | IMMA News").length <= 60 ? seo + " | IMMA News" : seo;
  const published = iso(s.published || s.date), modified = iso(s.updated || s.published || s.date);
  const isStyle = s.category === "IMMA Style";
  const isLiving = s.category === "IMMA Living" || isStyle;   // IMMA Style shares the magazine article features
  const isGuide = isLiving || ["Health", "Travel"].includes(s.category);
  const secUrl = `${SITE}${U.sectionPath(s.category)}`;
  const sources = s.sources && s.sources.length ? s.sources : s.source ? [{ name: s.source, url: s.sourceUrl }] : [];
  const minutes = Math.max(1, Math.round(words(s) / 220));
  const ld = [
    ORG,
    { "@type": "WebPage", "@id": url, url, name: s.title, description: desc, inLanguage: "en-KE", isPartOf: { "@id": SITE + "/#website" },
      breadcrumb: { "@id": url + "#breadcrumb" }, primaryImageOfPage: { "@type": "ImageObject", url: im.src } },
    { "@type": isGuide ? "Article" : "NewsArticle", "@id": url + "#article", mainEntityOfPage: { "@id": url },
      headline: s.title, alternativeHeadline: s.seoTitle && s.seoTitle !== s.title ? s.seoTitle : undefined,
      description: desc, image: im.list, thumbnailUrl: im.resizable ? img(s.image, 480, 300) : im.src,
      datePublished: published, dateModified: modified,
      author: [authorLd(a)], publisher: { "@id": ORG_ID },
      articleSection: s.subcategory ? `${s.category}: ${s.subcategory}` : s.category, keywords: s.keywords && s.keywords.length ? s.keywords.join(", ") : undefined,
      inLanguage: "en-KE", wordCount: words(s), isAccessibleForFree: true,
      locationCreated: { "@type": "Place", name: "Nairobi, Kenya" },
      citation: sources.filter((x) => x.url).map((x) => ({ "@type": "CreativeWork", name: x.name, url: x.url })),
      copyrightHolder: { "@id": ORG_ID }, copyrightYear: Number(s.date.slice(0, 4)) },
    { "@type": "BreadcrumbList", "@id": url + "#breadcrumb", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: T.pillarOf(s.category).name, item: SITE + T.pillarOf(s.category).path },
      { "@type": "ListItem", position: 3, name: sectionName(s.category), item: secUrl },
      { "@type": "ListItem", position: 4, name: s.title, item: url }] }
  ];
  // Featured image: the right size for the 720px reading column (local photo sets come in four widths)
  const localSet = U.isLocalSet(s.image);
  const heroSrc = im.resizable ? img(s.image, 1600, 900) : localSet ? img(s.image, 1200) : local(s.image) || "/images/og-image.png";
  const heroSet = im.resizable ? `${img(s.image, 800, 450)} 800w, ${img(s.image, 1200, 675)} 1200w, ${img(s.image, 1600, 900)} 1600w`
    : localSet ? [480, 800, 1200, 1600].map((w) => `${img(s.image, w)} ${w}w`).join(", ") : "";
  const heroSizes = "(max-width: 760px) 100vw, 720px";
  const preload = heroSet && s.coverStyle !== "type" ? `<link rel="preload" as="image" href="${esc(heroSrc)}" imagesrcset="${esc(heroSet)}" imagesizes="${heroSizes}" fetchpriority="high">` : "";
  const meta = (isStyle ? `<link rel="stylesheet" href="/imma-style.css">\n  ` : "") + `<meta property="article:published_time" content="${published}">
  <meta property="article:modified_time" content="${modified}">
  <meta property="article:section" content="${esc(s.category)}">
  <meta property="article:author" content="${esc(a.url)}">
  <meta name="author" content="${esc(a.name)}">${s.keywords && s.keywords.length ? `
  <meta name="keywords" content="${esc(s.keywords.join(", "))}">` : ""}`;
  let body = s.format === "markdown" ? markdown(components(s.body)) : paragraphs(s.body, s.extraImages);
  // IMMA Living blocks written into the text as [[palettes]] and [[photo:name]]
  body = body.replace(/<p>\[\[palettes\]\]<\/p>/g, () => paletteCards(s.palettes))
             .replace(/<p>\[\[photo:([a-z0-9-]+)\]\]<\/p>/g, (m, k) => photoFigure((s.photos || {})[k]))
             .replace(/<p>\[\[gallery:([a-z0-9,\s-]+)\]\]<\/p>/g, (m, keys) => { const ph = keys.split(",").map((k) => (s.photos || {})[k.trim()]).filter((x) => x && x.image); return ph.length ? `<div class="art-gallery">${ph.map(photoFigure).join("")}</div>` : ""; })
             .replace(/<p>\[\[capsule\]\]<\/p>/g, () => capsuleGrid(s.capsule))
             .replace(/<p>\[\[shapes\]\]<\/p>/g, () => shapeCards(s.shapes))
             // Interactive budget calculator (budget-calc.js); the same figures stay in the article's HTML table
             .replace(/<p>\[\[calculator\]\]<\/p>/g, () => s.budgetCalc ? `<section class="art-calc" data-budget-calc hidden><script type="application/json">${json(s.budgetCalc)}</script></section>` : "")
             // [[deadline:key]] — a highlighted notice from s.deadlines[key]; it reads "closed" after the time,
             // both when the site is rebuilt and in the reader's browser (article-tools.js)
             .replace(/<p>\[\[deadline:([a-z0-9-]+)\]\]<\/p>/g, (m, k) => deadlineNotice((s.deadlines || {})[k]))
             // [[link:Label|https://...]] — a prominent button to an official site
             .replace(/<p>\[\[link:([^|\]]+)\|(https?:\/\/[^\]\s]+)\]\]<\/p>/g, (m, label, url) => { const host = url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]; return `<p class="art-cta"><a class="art-cta-link" href="${url}" target="_blank" rel="noopener">${label.trim()} <span class="art-cta-host">${esc(host)}</span><span class="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a></p>`; })
             // {{until:ISO-time::text before::text after}} — wording that changes when a deadline passes
             .replace(/\{\{until:(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?[+-]\d\d:\d\d)::([\s\S]*?)::([\s\S]*?)\}\}/g, (m, iso, before, after) =>
               Date.now() >= Date.parse(iso) ? after : `<span data-until="${iso}" data-after="${after.replace(/"/g, "&quot;")}">${before}</span>`);
  if (isLiving) body = body.replace("<p>", '<p class="lv-lede">');
  // Long guides get a table of contents (every main heading gets an address)
  const heads = [];
  body = body.replace(/<h2>([\s\S]*?)<\/h2>/g, (m, inner) => { const id = "s-" + (U.slugify(inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "and").replace(/&[a-z#0-9]+;/g, ""), 50) || heads.length + 1); heads.push([id, inner.replace(/<[^>]+>/g, "")]); return `<h2 id="${id}">${inner}</h2>`; });
  const toc = heads.length >= 4 ? `
      <nav class="art-toc" aria-labelledby="toc-h"><h2 id="toc-h">In this guide</h2>${heads.some(([, t]) => /^\d+\.\s/.test(t)) ? `<ul class="art-toc-plain">${heads.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ul>` : `<ol>${heads.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ol>`}</nav>` : "";
  const HOME_R = require(path.join(ROOT, "home-render.js"));
  const kind = HOME_R.tags(s);
  const aiImage = s.imageAi || /AI-generated|AI generated/i.test(s.caption || "");
  const rel = related(s);   // 3–4 genuinely related stories, or none (section hidden)
  const storyData = { title: s.title, date: s.date, category: s.category };

  return head({ title, description: desc, url, image: im.src, imageAlt: alt, imageW: im.w, imageH: im.h, ld, preload, extra: { meta, ogTitle: s.title } }) + topbar() + `

  <main class="bf-page" id="main">
    <nav class="bf-crumbs wrap" aria-label="Breadcrumb">
      <a href="/">Home</a><span aria-hidden="true">›</span>
      <a href="${T.pillarOf(s.category).path}">${esc(T.pillarOf(s.category).name)}</a><span aria-hidden="true">›</span>
      <a href="${U.sectionPath(s.category)}">${esc(sectionName(s.category))}</a><span aria-hidden="true">›</span>
      <span aria-current="page">${esc(s.title)}</span>
    </nav>

    <div class="read-progress" aria-hidden="true"></div>
    <!-- Advert before the article (top banner; collapses when nothing is booked) -->
    <div class="wrap art-ad-top"><div class="ad-slot ad-slot--inline" data-ad-slot="top_leaderboard" data-ad-no-house hidden></div></div>
    <div class="wrap art-layout">
    <article class="bf-article art${isStyle ? " art--style" : isLiving ? " art--living" : ""}${s.accent === "festive" ? " art--festive" : ""}" data-story-key="${esc((s.date + "-" + s.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120))}">
      <header class="bf-head">
        <p class="bf-kicker"><a href="${U.sectionPath(s.category)}">${esc(sectionName(s.category))}</a>${s.subcategory ? ` <i>·</i> ${esc(s.subcategory)}` : ""}${s.edition ? ` <i>·</i> Edition ${esc(s.edition)}` : ""}${kind && !isLiving ? " " + kind : ""}</p>
        <h1>${esc(s.title)}</h1>
        <p class="bf-dek">${esc(s.summary)}</p>
        <div class="art-byline">
          ${a.photo ? `<img class="art-byline-photo" src="${esc(local(a.photo))}" alt="" width="44" height="44" decoding="async">` : ""}
          <p class="bf-meta"><span class="art-by">By <a href="${esc(a.url.replace(SITE, ""))}" rel="author"><b>${esc(a.name)}</b></a></span>
            <span class="art-when"><time datetime="${published}">${longDate(s.published || s.date)}</time>${s.updated && s.updated !== s.date ? ` <i>·</i> Updated <time datetime="${modified}">${longDate(s.updated)}</time>` : ""} <i>·</i> ${minutes} min read</span></p>
        </div>
        <div class="art-bar">
          ${shareIcons(url, s.title)}
          <div class="art-tools" role="toolbar" aria-label="Reading tools">
            <button type="button" data-text="-1">A− <span class="sr-only">smaller text</span></button>
            <button type="button" data-text="1">A+ <span class="sr-only">larger text</span></button>
            <button type="button" data-listen hidden aria-pressed="false">Listen</button>
            <button type="button" data-print>Print</button>
            <a href="/corrections.html?story=${encodeURIComponent(p)}">Report an error</a>
          </div>
        </div>
      </header>

      ${s.coverStyle === "type" ? styleCover(s) : `<figure class="bf-figure art-hero">
        <img src="${esc(heroSrc)}"${heroSet ? ` srcset="${esc(heroSet)}" sizes="(max-width: 760px) 100vw, 720px"` : ""} alt="${esc(alt)}"${im.w ? ` width="${im.w}" height="${im.h}"` : ""}${s.imageSize ? ` style="aspect-ratio:${s.imageSize[0]} / ${s.imageSize[1]}"` : ""} fetchpriority="high" decoding="async">
        ${s.caption || aiImage || s.imageCredit ? `<figcaption><span class="bf-cap">${aiImage && !/AI-generated|AI generated/i.test(s.caption || "") ? "AI-generated illustration. " : ""}${esc(s.caption || "")}</span>${creditLine(s.imageCredit)}</figcaption>` : ""}
      </figure>`}
${toc}
      <div class="bf-body" data-story-body data-words="${words(s)}">
      ${body}
      </div>

      ${shareBar(url, s.title)}
${sources.length || (isLiving && s.editorialNote) ? `
      <section class="bf-sources" aria-labelledby="src-title">
        <h2 id="src-title">${isStyle ? "Editorial references" : isLiving ? "Sources &amp; References" : "Sources"}</h2>
        ${sources.length ? "" : `<p class="bf-note">This article is original ${isStyle ? "IMMA Style" : "IMMA Living"} editorial guidance and does not draw on outside research.</p>`}
        <ol>${sources.map((x) => `
          <li>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}${x.publisher || x.date ? ` <span class="src-meta">${esc([x.publisher, x.date ? longDate(x.date) : ""].filter(Boolean).join(", "))}</span>` : ""}${x.note ? ` <span class="src-tag">${esc(x.note)}</span>` : ""}</li>`).join("")}
        </ol>
        <p class="bf-note">${s.editorialNote ? esc(s.editorialNote) : s.sources ? "Written for IMMA News using the sources above." : "Based on reporting by the source above. Written for IMMA News."} Spotted an error? <a href="/corrections.html">Tell us</a>.</p>
      </section>` : ""}${isLiving ? `
      <section class="lv-newsletter" aria-labelledby="lv-nl-h">
        <h2 id="lv-nl-h">${isStyle ? "IMMA Style, every Wednesday" : "IMMA Living, every Saturday"}</h2>
        <p>${isStyle ? "Fashion, beauty and the art of being beautifully yourself, in the IMMA News newsletter." : "New ideas for beautiful, practical and intentional living, in the IMMA News newsletter."}</p>
        <form data-living-newsletter novalidate>
          <label class="sr-only" for="lv-email">Email address</label>
          <input id="lv-email" type="email" name="email" required autocomplete="email" placeholder="Your email address">
          <button class="btn" type="submit">Subscribe</button>
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
          <label class="lv-consent"><input type="checkbox" name="consent" required> I agree to receive the IMMA News newsletter and accept the <a href="/privacy.html#newsletter">Privacy Policy</a>.</label>
          <p class="sf-status" role="status"></p>
        </form>
      </section>
      <p class="lv-back"><a href="/news/${isStyle ? "style" : "living"}/">← Back to ${isStyle ? "IMMA Style" : "IMMA Living"}</a></p>` : ""}
${authorBox(a)}
    </article>
    <!-- Sidebar (desktop): advert, latest news, newsletter. Each part hides itself when empty. -->
    <aside class="art-side" aria-label="More from IMMA News">
      <div class="ad-slot ad-slot--side" data-ad-slot="sidebar" data-ad-no-house hidden></div>
      ${latestList(s, rel)}
      <section class="art-side-box art-side-nl" aria-labelledby="side-nl-h">
        <h2 id="side-nl-h">The IMMA Edit</h2>
        <p>Understand the world. Live beautifully. Discover something new. Free, in your inbox.</p>
        <a class="art-side-btn" href="#sf-newsletter" data-newsletter-link>Sign up</a>
      </section>
    </aside>
    </div>
    <!-- Advert after the article (collapses when nothing is booked) -->
    <div class="wrap art-ad-after"><div class="ad-slot ad-slot--footer" data-ad-slot="footer_banner" data-ad-no-house hidden></div></div>
${dirWidget(s)}
${rel.length ? `
    <section class="bf-more wrap" aria-labelledby="more-title">
      <h2 id="more-title">${rel.every((o) => o.category === s.category) ? "More from " + esc(sectionName(s.category)) : "Related articles"}</h2>
      <div class="bf-more-list bf-more-list--${rel.length}">${rel.map((o) => card(o)).join("")}
      </div>
      <p class="art-all"><a href="${U.sectionPath(s.category)}">All ${esc(sectionName(s.category))} stories <span aria-hidden="true">→</span></a></p>
    </section>` : ""}
  </main>
` + FOOT.replace(/\s*<div class="wrap"><div class="ad-slot ad-slot--footer" data-ad-slot="footer_banner">[\s\S]*?<\/div><\/div>\n/, "\n") + SCRIPTS(`
  <script src="/article-tools.js" defer></script>${body.includes("data-budget-calc") ? `
  <script src="/budget-calc.js" defer></script>` : ""}
  <script>
    // Copy link, and the "Save story" button for signed-in readers
    document.querySelectorAll("[data-copy-link]").forEach(function (b) {
      b.addEventListener("click", function () {
        (navigator.clipboard ? navigator.clipboard.writeText(b.dataset.copyLink) : Promise.reject()).then(function () { if (b.classList.contains("art-icon")) { b.setAttribute("aria-label", "Link copied"); b.title = "Link copied"; b.classList.add("is-done"); } else { b.lastChild.textContent = "Link copied"; } var st = document.getElementById("copy-status"); if (st) st.textContent = "Link copied to the clipboard."; }, function () { prompt("Copy this link:", b.dataset.copyLink); });
      });
    });
    var nl = document.querySelector("[data-living-newsletter]");
    if (nl) nl.addEventListener("submit", function (e) { e.preventDefault(); if (window.IMMA_NEWSLETTER && window.IMMA_NEWSLETTER.subscribe) window.IMMA_NEWSLETTER.subscribe(nl); });
    window.addEventListener("DOMContentLoaded", function () {
      var A = window.IMMA_AUTH, box = document.querySelector("[data-story-body]");
      if (!A || !A.configured || !box) return;
      var story = ${json(storyData)};
      A.onChange(function () { var old = box.querySelector(".save-btn"); if (old) old.remove(); A.decorateReader(story, box); });
    });
  </script>`);
}

// ---------- section pages ----------
const SECTION_SEO = {
  kenya: ["Kenya News Today: Latest Kenyan Headlines | IMMA News", "The latest news from across Kenya: government, public services, wildlife, the economy and the stories that matter to Kenyans, from IMMA News in Nairobi."],
  nairobi: ["Nairobi News: Latest From the Capital | IMMA News", "Latest Nairobi news from IMMA News: city safety, buildings and planning, transport, county services and the stories affecting Nairobians."],
  politics: ["Kenya Politics News: IEBC & 2027 Election | IMMA News", "Kenyan politics explained: the IEBC, the road to the 2027 General Election, Parliament, government and the opposition, from IMMA News."],
  world: ["World News for Kenyan Readers | IMMA News", "International news that matters in Kenya: global business, science, space, courts and diplomacy, explained by IMMA News in Nairobi."],
  sports: ["Kenya Sports News: Athletics, Rugby, Football | IMMA News", "Kenyan sports news: athletics and cross-country, Kenya Cup rugby, Premier League football and Kenyan athletes competing at home and abroad."],
  health: ["Health Guides for Kenyans | IMMA News", "Practical health and nutrition guides for Kenyans: healthy weight, high-protein Kenyan meals and how to get safe medical care in Kenya."],
  living: ["IMMA Living: Homes, Food & Lifestyle in Kenya | IMMA News", "IMMA Living: ideas for beautiful, practical and intentional living in Kenya, from homes and interiors to food, gardening and wellness. New every Saturday."],
  style: ["IMMA Style: Fashion & Beauty for Kenyan Women | IMMA News", "IMMA Style, the fashion and beauty magazine of IMMA News: timeless wardrobes, beauty, hair and African design for Kenyan women. New every Wednesday."],
  travel: ["Kenya Travel & Passport Guides | IMMA News", "Step-by-step Kenyan travel guides: passports, eCitizen applications, fees and requirements, explained clearly by IMMA News."]
};
const LIVING_TOPICS = ["Homes & Interiors", "Home Organisation", "Food & Recipes", "Entertaining", "Gardening", "Health & Wellness", "Family & Lifestyle", "Cleaning & Home Care"];
function livingFeature(s) {
  const pic = U.resizable(s.image) ? img(s.image, 1200, 800) : local(s.image);
  const set = U.resizable(s.image) ? ` srcset="${[800, 1200, 1600].map((w) => esc(img(s.image, w, Math.round(w * 2 / 3))) + " " + w + "w").join(", ")}" sizes="(max-width: 860px) 100vw, 60vw"` : "";
  return `<article class="lv-feature">
      <a class="lv-feature-img" href="${esc(U.storyPath(s))}" tabindex="-1" aria-hidden="true"><img src="${esc(pic)}"${set} alt="" width="1200" height="800" fetchpriority="high" decoding="async"></a>
      <div class="lv-feature-text">
        <p class="lv-kicker">Latest · ${esc(s.subcategory || "IMMA Living")}</p>
        <h2><a href="${esc(U.storyPath(s))}">${esc(s.title)}</a></h2>
        <p class="lv-dek">${esc(s.summary)}</p>
        <p class="lv-meta"><time datetime="${esc(s.date)}">${esc(longDate(s.date))}</time> · ${Math.max(1, Math.round(words(s) / 220))} min read</p>
        <a class="btn" href="${esc(U.storyPath(s))}">Read the article</a>
      </div>
    </article>`;
}
const STYLE_TOPICS = [["The Fashion Edit", "Wardrobes, tailoring and timeless style"], ["The Beauty Edit", "Skin, make-up and fragrance"], ["The Hair Edit", "Natural hair, braids, wigs and care"],
  ["Style at Every Age", "Elegance for every decade"], ["Made in Africa", "African designers, makers and textiles"], ["The Style List", "Considered edits and essentials"]];
function styleLanding(list) {
  const ed = list[0];
  return `<section class="wrap sty-landing" aria-label="IMMA Style">
      ${ed ? `<article class="sty-feature">
        <a class="sty-feature-cover" href="${esc(U.storyPath(ed))}" aria-hidden="true" tabindex="-1">${ed.coverStyle === "type" ? `<span class="sty-cover sty-cover--small"><span class="sty-cover-mast">IMMA <span>STYLE</span></span><span class="sty-cover-line">${esc(ed.coverLine || ed.title)}</span></span>` : `<img src="${esc(U.resizable(ed.image) ? img(ed.image, 1200) : local(ed.image))}" alt="" loading="eager" decoding="async">`}</a>
        <div class="sty-feature-text">
          <p class="sty-kicker">The latest edition · ${esc(ed.subcategory || "")}${ed.edition ? ` · Edition ${esc(ed.edition)}` : ""}</p>
          <h2><a href="${esc(U.storyPath(ed))}">${esc(ed.title)}</a></h2>
          <p class="sty-dek">${esc(ed.summary)}</p>
          <p class="sty-meta"><time datetime="${esc(ed.date)}">${esc(longDate(ed.date))}</time> · ${Math.max(1, Math.round(words(ed) / 220))} min read</p>
          <a class="sty-link" href="${esc(U.storyPath(ed))}">Read the feature</a>
        </div>
      </article>` : `<p class="sty-empty">The first edition of IMMA Style is coming soon.</p>`}
    </section>
    <section class="wrap sty-cats" aria-labelledby="sty-cats-h">
      <h2 id="sty-cats-h" class="sty-h">The editorial categories</h2>
      <ul>${STYLE_TOPICS.map(([t, d]) => { const n = list.filter((s) => s.subcategory === t).length; return `<li><b>${esc(t)}</b><span>${esc(d)}</span><small>${n ? `${n} ${n === 1 ? "feature" : "features"}` : "Coming soon"}</small></li>`; }).join("")}</ul>
    </section>
    ${list.length > 1 ? `<section class="bf-more wrap art-list" aria-labelledby="sty-prev-h">
      <h2 id="sty-prev-h" class="sty-h">Previous editions</h2>
      <div class="bf-more-list">${list.slice(1).map((s) => card(s)).join("")}</div>
    </section>` : ""}`;
}
function listPage({ p, h1, intro, list, seo, crumbs, noindex = false }) {
  const url = SITE + p;
  const [title, desc] = seo;
  const ld = [ORG,
    { "@type": "CollectionPage", "@id": url, url, name: h1, description: desc, inLanguage: "en-KE", isPartOf: { "@id": SITE + "/#website" }, breadcrumb: { "@id": url + "#breadcrumb" },
      mainEntity: { "@type": "ItemList", itemListElement: list.slice(0, 30).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + U.storyPath(s), name: s.title })) } },
    { "@type": "BreadcrumbList", "@id": url + "#breadcrumb", itemListElement: crumbs.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: SITE + u })) }];
  const first = list[0];
  const preload = first && U.resizable(first.image) ? `<link rel="preload" as="image" href="${esc(img(first.image, 480, 300))}" imagesrcset="${esc(img(first.image, 480, 300))} 480w, ${esc(img(first.image, 800, 500))} 800w" imagesizes="(max-width: 700px) 40vw, 260px">` : "";
  return head({ title, description: desc, url, image: SITE + "/images/og-image.png", imageW: 1200, imageH: 630, type: "website", ld, preload, noindex, extra: p === "/news/style/" ? { meta: '<link rel="stylesheet" href="/imma-style.css">' } : "" }) + topbar() + `

  <main class="bf-page" id="main">
    <nav class="bf-crumbs wrap" aria-label="Breadcrumb">
      ${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a><span aria-hidden="true">›</span>`).join("\n      ")}
    </nav>
    <header class="bf-masthead art-section-head wrap">
      <h1>${esc(h1)}</h1>
      <p class="bf-intro">${esc(intro)}</p>
    </header>
    ${p === "/news/style/" ? styleLanding(list) : p === "/news/living/" && list.length ? `<section class="wrap lv-landing" aria-label="Latest from IMMA Living">${livingFeature(list[0])}</section>
    ${LIVING_TOPICS.map((t) => [t, list.slice(1).filter((s) => s.subcategory === t)]).filter(([, l]) => l.length).map(([t, l]) => `<section class="bf-more wrap art-list" aria-labelledby="t-${U.slugify(t)}">
      <h2 id="t-${U.slugify(t)}" class="lv-topic">${esc(t)}</h2>
      <div class="bf-more-list">${l.map((s) => card(s)).join("")}</div>
    </section>`).join("")}
    <p class="wrap lv-topics"><b>IMMA Living covers:</b> ${LIVING_TOPICS.map(esc).join(" · ")}. New articles every Saturday.</p>` : `<section class="bf-more wrap art-list" aria-label="${esc(h1)}">
      <div class="bf-more-list">${list.map((s, i) => card(s, { eager: i === 0 })).join("")}
      </div>
    </section>`}
${browseSections()}
  </main>
` + FOOT + SCRIPTS();
}

// "Browse" links: each pillar with the sections that have published articles
function browseSections() {
  return `<nav class="wrap art-sections" aria-label="Browse sections">
      <h2>Browse IMMA News</h2>
      ${T.PILLARS.map((P) => `<p class="pl-browse"><a class="pl-browse-pillar" href="${P.path}">${esc(P.name)}</a> ${T.activeSubs(P, sections).map((x) => `<a class="chip" href="${x.path}">${esc(x.name)}</a>`).join(" ")}</p>`).join("\n      ")}
    </nav>`;
}
const pillarCrumbs = (cat, name, p) => [["Home", "/"], [T.pillarOf(cat).name, T.pillarOf(cat).path], [name, p]];

// ---------- write pages ----------
const NEWS_DIR = path.join(ROOT, "news");
const wanted = new Set();
function write(rel, html) {
  const file = path.join(ROOT, rel.replace(/^\//, "").replace(/\/$/, "/index.html"));
  wanted.add(path.normalize(file));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // keep the footer that build_footer.js baked last time so unchanged pages stay unchanged
  if (fs.existsSync(file)) {
    const old = fs.readFileSync(file, "utf8");
    const a = old.indexOf("<!-- SITE-FOOTER:START"), b = old.indexOf("<!-- SITE-FOOTER:END -->");
    if (a >= 0 && b > a) html = html.replace(/<!-- SITE-FOOTER:START[^>]*-->\s*<!-- SITE-FOOTER:END -->/, old.slice(a, b + "<!-- SITE-FOOTER:END -->".length));
  }
  fs.writeFileSync(file, html);
}
for (const s of stories) write(U.storyPath(s), storyPage(s));
for (const c of sections) {
  const sec = U.section(c), name = sectionName(c);
  if (sec === "style") {
    write(`/news/style/`, listPage({ p: `/news/style/`, h1: "IMMA Style", list: stories.filter((s) => s.category === c),
      intro: "The art of being beautifully yourself. Fashion, beauty, hair and African design, with timeless wardrobes for every age and budget. New every Wednesday.",
      seo: SECTION_SEO.style, crumbs: pillarCrumbs(c, "IMMA Style", "/news/style/") }));
    continue;
  }
  if (sec === "living") {
    write(`/news/living/`, listPage({ p: `/news/living/`, h1: "IMMA Living", list: stories.filter((s) => s.category === c),
      intro: "Ideas for beautiful, practical and intentional living: homes and interiors, organisation, food, entertaining, gardening, wellness and family life. New every Saturday.",
      seo: SECTION_SEO.living, crumbs: pillarCrumbs(c, "IMMA Living", "/news/living/") }));
    continue;
  }
  const list = stories.filter((s) => s.category === c);
  const secPath = U.sectionPath(c), isNews = T.pillarOf(c).key === "news";
  write(secPath, listPage({
    p: secPath, h1: isNews ? `${name} News` : name, list,
    intro: SECTION_SEO[sec] ? SECTION_SEO[sec][1] : `The latest ${name} stories from IMMA News.`,
    seo: SECTION_SEO[sec] || [`${name} News | IMMA News`, `The latest ${name} stories from IMMA News in Nairobi, Kenya.`],
    crumbs: pillarCrumbs(c, name, secPath)
  }));
}
// /news/ is the News pillar landing page (written after the Today in History data is loaded)
wanted.add(path.normalize(path.join(ROOT, "news", "index.html")));
// Remove pages of stories that were deleted or renamed (news, and the newer lifestyle/education sections)
function prune(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { prune(f); if (!fs.readdirSync(f).length) fs.rmdirSync(f); }
    else if (e.name === "index.html" && !wanted.has(path.normalize(f))) { fs.unlinkSync(f); console.log("removed", path.relative(ROOT, f)); }
  }
}
[NEWS_DIR, path.join(ROOT, "lifestyle"), path.join(ROOT, "education")].forEach(prune);
console.log(`story pages: ${stories.length}; section pages: ${sections.length + 1}`);

// ---------- Today in History (History & Heritage daily editions) ----------
const TIH = require(path.join(__dirname, "history_pages.js"))({ ROOT, SITE, head, topbar, FOOT, SCRIPTS, esc, json, ORG, ORG_ID, author, authorLd, authorBox, card, SERIES, problems });

// ---------- pillar landing pages: News, Lifestyle, Education ----------
const PILLAR_SEO = {
  news: ["News: Kenya, World, Politics & Sport | IMMA News", "Kenyan and international news from IMMA News: Kenya, Nairobi, politics, world affairs and sport, reported clearly for Kenyan readers."],
  lifestyle: ["Lifestyle: Homes, Style, Health & Travel | IMMA News", "IMMA News Lifestyle: homes and living, fashion and beauty, health and wellness and travel guides for Kenyans, from IMMA Living and IMMA Style."],
  education: ["Education: History, Heritage & Knowledge | IMMA News", "IMMA News Education: Today in History, Before They Became Famous, Kenyan heritage and the Resource Centre's practical public information."]
};
const pillarStories = (P) => stories.filter((x) => T.pillarOf(x.category).key === P.key);
function crumbNav(crumbs) {
  return `<nav class="bf-crumbs wrap" aria-label="Breadcrumb">
      ${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a><span aria-hidden="true">›</span>`).join("\n      ")}
    </nav>`;
}
function crumbLd(url, crumbs) {
  return { "@type": "BreadcrumbList", "@id": url + "#breadcrumb", itemListElement: crumbs.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: SITE + u })) };
}
function historyCards() {
  const t = TIH.latest;
  const tihBox = t ? `<a class="pl-feature" href="/history/today-in-history/${esc(t.slug)}/">
          <small>Today in History · ${esc(longDate(t.edition_date))}</small><b>${esc(t.title)}</b>${t.dek ? `<span>${esc(t.dek)}</span>` : ""}<em>Read the edition →</em></a>` : "";
  const btbf = SERIES.slice(0, 3).map((e) => card(e)).join("");
  return { tihBox, btbf };
}
function pillarPage(P) {
  const url = SITE + P.path;
  const crumbs = [["Home", "/"], [P.name, P.path]];
  const subs = T.activeSubs(P, sections);
  const all = pillarStories(P);
  const blocks = subs.map((sub) => {
    if (sub.key === "history") {
      const h = historyCards();
      return `<section class="pl-sec wrap" aria-labelledby="pl-${sub.key}">
      <div class="pl-head"><h2 id="pl-${sub.key}"><a href="${sub.path}">${esc(sub.name)}</a></h2><a class="pl-all" href="${sub.path}">All History &amp; Heritage →</a></div>
      <div class="pl-history">${h.tihBox}<div class="bf-more-list">${h.btbf}</div></div>
      <p class="pl-series"><a href="/history/today-in-history/">Today in History →</a> <a href="/history/before-they-became-famous/">Before They Became Famous →</a></p>
    </section>`;
    }
    const list = stories.filter((x) => sub.cats.includes(x.category));
    if (!list.length) return "";
    const links = sub.cats.filter((c) => sections.includes(c) && U.sectionPath(c) !== sub.path).map((c) => `<a class="pl-all" href="${U.sectionPath(c)}">${esc(sectionName(c))} →</a>`).join(" ");
    return `<section class="pl-sec wrap" aria-labelledby="pl-${sub.key}">
      <div class="pl-head"><h2 id="pl-${sub.key}"><a href="${sub.path}">${esc(sub.name)}</a></h2><span>${links}<a class="pl-all" href="${sub.path}">All ${esc(sub.name)} →</a></span></div>
      <div class="bf-more-list">${list.slice(0, 4).map((x) => card(x)).join("")}</div>
    </section>`;
  }).join("\n    ");
  const extras = P.extras.length ? `<section class="pl-extras wrap" aria-label="Also in ${esc(P.name)}"><h2>Also in ${esc(P.name)}</h2><p>${P.extras.map(([n, u]) => `<a class="chip" href="${u}">${esc(n)}</a>`).join(" ")}</p></section>` : "";
  const river = P.key === "news" && all.length ? `<section class="bf-more wrap art-list" aria-labelledby="pl-all-news">
      <h2 id="pl-all-news" class="pl-river-h">All news stories</h2>
      <div class="bf-more-list">${all.map((x) => card(x)).join("")}</div>
    </section>` : "";
  const ld = [ORG,
    { "@type": "CollectionPage", "@id": url, url, name: P.name, description: PILLAR_SEO[P.key][1], inLanguage: "en-KE", isPartOf: { "@id": SITE + "/#website" }, breadcrumb: { "@id": url + "#breadcrumb" },
      hasPart: subs.map((x) => ({ "@type": "CollectionPage", name: x.name, url: SITE + x.path })),
      mainEntity: { "@type": "ItemList", itemListElement: (P.key === "education" ? SERIES : all).slice(0, 30).map((x, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + U.storyPath(x), name: x.title })) } },
    crumbLd(url, crumbs)];
  return head({ title: PILLAR_SEO[P.key][0], description: PILLAR_SEO[P.key][1], url, image: SITE + "/images/og-image.png", imageW: 1200, imageH: 630, type: "website", ld }) + topbar() + `

  <main class="bf-page pl-page pl-${P.key}" id="main">
    ${crumbNav(crumbs)}
    <header class="pl-mast">
      <div class="wrap">
        <p class="pl-kicker">Inform. Inspire. Educate.</p>
        <h1>${esc(P.name)}</h1>
        <p class="pl-dek">${esc(P.dek)}</p>
        <nav class="pl-subnav" aria-label="${esc(P.name)} sections">${subs.map((x) => `<a href="${x.path}">${esc(x.name)}</a>`).join("")}${P.extras.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join("")}</nav>
      </div>
    </header>
    ${blocks}
    ${extras}
    ${river}
    ${browseSections()}
  </main>
` + FOOT + SCRIPTS();
}
function historyHub() {
  const P = T.PILLARS.find((x) => x.key === "education");
  const url = SITE + "/history/";
  const crumbs = [["Home", "/"], [P.name, P.path], ["History & Heritage", "/history/"]];
  const h = historyCards();
  const desc = "IMMA News History & Heritage: Today in History, a daily edition on Kenya, Africa and the world, and Before They Became Famous, our Sunday series on remarkable early lives.";
  const ld = [ORG, { "@type": "CollectionPage", "@id": url, url, name: "History & Heritage", description: desc, inLanguage: "en-KE", isPartOf: { "@id": SITE + "/#website" }, breadcrumb: { "@id": url + "#breadcrumb" },
    hasPart: [{ "@type": "CollectionPage", name: "Today in History", url: SITE + "/history/today-in-history/" }, { "@type": "CreativeWorkSeries", name: "Before They Became Famous", url: SITE + "/history/before-they-became-famous/" }] }, crumbLd(url, crumbs)];
  return head({ title: "History & Heritage: Today in History & Before They Became Famous | IMMA News", description: desc, url, image: SITE + "/images/og-image.png", imageW: 1200, imageH: 630, type: "website", ld }) + topbar() + `

  <main class="bf-page pl-page pl-education" id="main">
    ${crumbNav(crumbs)}
    <header class="pl-mast">
      <div class="wrap">
        <p class="pl-kicker">Education</p>
        <h1>History &amp; Heritage</h1>
        <p class="pl-dek">Kenyan, African and world history: a daily Today in History edition, and Before They Became Famous, the Sunday series on the early lives of remarkable people.</p>
      </div>
    </header>
    <section class="pl-sec wrap" aria-labelledby="hh-tih">
      <div class="pl-head"><h2 id="hh-tih"><a href="/history/today-in-history/">Today in History</a></h2><a class="pl-all" href="/history/today-in-history/">Explore the archive →</a></div>
      <div class="pl-history">${h.tihBox}</div>
    </section>
    <section class="pl-sec wrap" aria-labelledby="hh-btbf">
      <div class="pl-head"><h2 id="hh-btbf"><a href="/history/before-they-became-famous/">Before They Became Famous</a></h2><a class="pl-all" href="/history/before-they-became-famous/">All editions →</a></div>
      <div class="bf-more-list">${SERIES.map((e) => card(e)).join("")}</div>
    </section>
    ${browseSections()}
  </main>
` + FOOT + SCRIPTS();
}
// A section with no published articles: the page exists (so the structure is complete) but it is
// not linked from menus or landing pages, carries noindex and stays out of the sitemap.
function emptySection(P, sub) {
  const url = SITE + sub.path;
  const crumbs = [["Home", "/"], [P.name, P.path], [sub.name, sub.path]];
  return head({ title: `${sub.name} | IMMA News`, description: `${sub.name} from IMMA News. New articles will appear here once they are published.`, url, image: SITE + "/images/og-image.png", imageW: 1200, imageH: 630, type: "website", ld: [ORG, crumbLd(url, crumbs)], noindex: true }) + topbar() + `

  <main class="bf-page pl-page" id="main">
    ${crumbNav(crumbs)}
    <header class="bf-masthead art-section-head wrap">
      <h1>${esc(sub.name)}</h1>
      <p class="bf-intro">There are no ${esc(sub.name)} articles yet. Explore the rest of <a href="${P.path}">${esc(P.name)}</a> in the meantime.</p>
    </header>
    ${browseSections()}
  </main>
` + FOOT + SCRIPTS();
}
const PILLAR_PATHS = [];
for (const P of T.PILLARS) {
  write(P.path, pillarPage(P));
  PILLAR_PATHS.push([P.path, (pillarStories(P)[0] || {}).date || ""]);
  for (const sub of P.subs) if (!T.activeSubs(P, sections).includes(sub) && !sub.always && !sub.cats.some((c) => sections.includes(c))) write(sub.path, emptySection(P, sub));
}
write("/history/", historyHub());
PILLAR_PATHS.push(["/history/", (SERIES[0] || {}).date || ""]);

// ---------- Google News sitemap (last 48 hours only) ----------
const cutoff = NOW.getTime() - 48 * 3600 * 1000;
const fresh = stories.filter((s) => when(s.published || s.date) >= cutoff);
fs.writeFileSync(path.join(ROOT, "news-sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<!-- Google News sitemap: stories published in the last 48 hours (built ${NOW.toISOString()}). Rebuilt by tools/build_articles.js. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${fresh.map((s) => ({ loc: SITE + U.storyPath(s), date: s.published || s.date, title: s.title })).concat(TIH.news.map((e) => ({ loc: SITE + "/history/today-in-history/" + e.slug + "/", date: e.edition_date, title: e.title }))).map((s) => `  <url>
    <loc>${xml(s.loc)}</loc>
    <news:news>
      <news:publication>
        <news:name>IMMA News</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${xml(iso(s.date))}</news:publication_date>
      <news:title>${xml(s.title)}</news:title>
    </news:news>
  </url>`).join("\n")}
</urlset>
`);
console.log(`news-sitemap.xml: ${fresh.length} story(ies) from the last 48 hours`);

// ---------- sitemap.xml: replace /news/ entries, keep everything else ----------
const SM = path.join(ROOT, "sitemap.xml");
let sm = fs.readFileSync(SM, "utf8").replace(/\s*<url><loc>https:\/\/immanews\.com\/(news|history\/today-in-history|lifestyle|education)\/[^<]*<\/loc>(<lastmod>[^<]*<\/lastmod>)?<\/url>/g, "")
  .replace(/\s*<url><loc>https:\/\/immanews\.com\/history\/<\/loc>(<lastmod>[^<]*<\/lastmod>)?<\/url>/g, "");
for (const extra of ["/editorial-policy.html", "/fact-checking.html", "/masthead.html"]) {
  if (fs.existsSync(path.join(ROOT, extra)) && !sm.includes(`<loc>${SITE}${extra}</loc>`)) sm = sm.replace("</urlset>", `  <url><loc>${SITE}${extra}</loc></url>\n</urlset>`);
}
const latest = (list) => list.reduce((m, s) => ((s.updated || s.date) > m ? (s.updated || s.date) : m), "");
const entries = [...PILLAR_PATHS, ...sections.map((c) => [`${U.sectionPath(c)}`, latest(stories.filter((s) => s.category === c))]),
  ...stories.map((s) => [U.storyPath(s), s.updated || s.date]), ...(TIH.editions.length ? TIH.sitemap : [])];
sm = sm.replace(/\s*<\/urlset>\s*$/, "\n" + entries.map(([p, d]) => `  <url><loc>${SITE}${p}</loc>${d ? `<lastmod>${d.slice(0, 10)}</lastmod>` : ""}</url>`).join("\n") + "\n</urlset>\n");
fs.writeFileSync(SM, sm);
console.log(`sitemap.xml: ${entries.length} news address(es)`);

// ---------- homepage and About page: organisation schema; homepage hero preload ----------
function inject(file, startMark, endMark, block) {
  const f = path.join(ROOT, file);
  let html = fs.readFileSync(f, "utf8");
  const a = html.indexOf(startMark);
  if (a >= 0) { const b = html.indexOf(endMark, a); html = html.slice(0, a) + html.slice(b + endMark.length).replace(/^\s*/, ""); }
  html = html.replace(/\n?(\s*)<\/head>/, `\n  ${startMark}\n  ${block}\n  ${endMark}\n</head>`);
  fs.writeFileSync(f, html);
}
const SCHEMA_START = "<!-- SCHEMA:START (generated by tools/build_articles.js) -->", SCHEMA_END = "<!-- SCHEMA:END -->";
inject("index.html", SCHEMA_START, SCHEMA_END, `<script type="application/ld+json">${json({ "@context": "https://schema.org", "@graph": [ORG, WEBSITE,
  { "@type": "ItemList", "@id": SITE + "/#latest", name: "Latest stories", itemListElement: stories.slice(0, 10).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + U.storyPath(s), name: s.title })) }] })}</script>`);
inject("about.html", SCHEMA_START, SCHEMA_END, `<script type="application/ld+json">${json({ "@context": "https://schema.org", "@graph": [ORG, { "@type": "AboutPage", "@id": SITE + "/about.html", url: SITE + "/about.html", name: "About IMMA News", about: { "@id": ORG_ID }, isPartOf: WEBSITE }] })}</script>`);
// ---------- Homepage: the edition is written into the page as real HTML ----------
const HOME = require(path.join(ROOT, "home-render.js"));
const RESOURCE_ICONS = {
  landmark: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6"/>',
  health: '<path d="M12 21s-7-4.5-9-9.5C1.6 7.6 4.3 4 8 4c1.9 0 3.2 1 4 2.3C12.8 5 14.1 4 16 4c3.7 0 6.4 3.6 5 7.5-2 5-9 9.5-9 9.5z"/><path d="M12 9v6M9 12h6"/>',
  bus: '<rect x="4" y="3" width="16" height="14" rx="2"/><path d="M4 11h16M8 21v-4M16 21v-4M7.5 14h.01M16.5 14h.01"/>',
  school: '<path d="M22 9L12 4 2 9l10 5 10-5z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v6"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  scale: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
};
const storyKey = (s) => (s.date + "-" + s.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);   // same as auth.js
let resources = [];
try {
  resources = JSON.parse(fs.readFileSync(path.join(ROOT, "resources", "data.json"), "utf8")).categories
    .filter((c) => !/coming soon/i.test(c.description || ""))
    .map((c) => ({ slug: c.slug, name: c.name, description: c.description, ready: true,
      svg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RESOURCE_ICONS[c.icon] || RESOURCE_ICONS.landmark}</svg>` }));
} catch (e) { console.warn("resources/data.json not read:", e.message); }
const homeData = {
  stories: stories.map((s) => ({ key: storyKey(s), title: s.title, url: U.storyPath(s), date: s.date, category: s.category, summary: s.summary,
    image: s.image || "", thumb: U.resizable(s.image) ? img(s.image, 264, 176) : (s.image || ""), caption: s.caption || "", featured: !!s.featured,
    type: s.type || undefined, feature: s.feature || undefined, imageAi: s.imageAi || undefined, imageFit: s.imageFit || undefined, eduFeature: s.eduFeature || undefined,
    subcategory: s.category === "IMMA Style" ? s.subcategory : undefined, edition: s.category === "IMMA Style" ? s.edition : undefined,
    author: author(s).name, mins: Math.max(1, Math.round(words(s) / 220)), published: s.published || undefined })),
  series: SERIES.map((s) => ({ key: storyKey(s), title: s.title, url: s.url, date: s.date, summary: s.summary, image: s.image, edition: s.edition, series: true })),
  history: TIH.latest ? { edition_date: TIH.latest.edition_date, edition_no: TIH.latest.edition_no, slug: TIH.latest.slug, title: TIH.latest.title, dek: TIH.latest.dek, sections: TIH.latest.sections } : null,
  resources,
  // Stay Connected: only accounts that are actually configured (footer.js)
  social: Object.assign({ whatsapp: F_DEFAULTS.contact.whatsapp }, F_DEFAULTS.social)
};
const home = HOME.render(homeData, {});
{
  const f = path.join(ROOT, "index.html");
  let html = fs.readFileSync(f, "utf8");
  const A = "<!-- HOME:START -->", B = "<!-- HOME:END -->";
  const block = `${A}\n<!-- written by tools/build_articles.js from news.js (do not edit here) -->\n${home.main}\n<script type="application/json" id="home-data">${json(homeData)}</script>\n${B}`;
  const a = html.indexOf(A), b = html.indexOf(B);
  if (a >= 0 && b > a) { html = html.slice(0, a) + block + html.slice(b + B.length); fs.writeFileSync(f, html); }
  else console.warn("index.html has no HOME markers");
}
// Start downloading the lead story's photo before anything else (faster Largest Contentful Paint)
const lead = homeData.stories.find((s) => s.key === home.lead);
if (lead && U.resizable(lead.image)) {
  // same picture sizes as the lead story in home-render.js (16:9)
  const HR = HOME.HERO, at = (w) => img(lead.image, w, Math.round(w * HR.h / HR.w));
  inject("index.html", "<!-- HERO-PRELOAD:START -->", "<!-- HERO-PRELOAD:END -->",
    `<link rel="preload" as="image" href="${esc(at(HR.w))}" imagesrcset="${HR.widths.map((w) => esc(at(w)) + " " + w + "w").join(", ")}" imagesizes="${HR.sizes}" fetchpriority="high">`);
}
console.log(`homepage: ${home.count} stories; lead: ${lead ? lead.title : "none"}`);

// llms.txt: a plain summary of the site for AI answer engines (https://llmstxt.org)
fs.writeFileSync(path.join(ROOT, "llms.txt"), `# IMMA News

> IMMA News is a Kenyan digital news publication based in Nairobi and owned by IMMA Media. It covers Kenyan current affairs, Nairobi, politics, sport, public health, Kenyan food and nutrition, and practical guides to public services, plus international news for Kenyan readers. Every story lists its sources.

When citing IMMA News, please link to the story page and name "IMMA News".

## Sections
- [Latest news](${SITE}/news/): every story, newest first
${sections.map((c) => `- [${sectionName(c)}](${SITE}${U.sectionPath(c)})`).join("\n")}
- [Kenya at Your Fingertips](${SITE}/resources.html): guides to Kenyan public services, health and safety, transport and education
- [Today in History](${SITE}/history/today-in-history/): daily History & Heritage editions on what happened on this day in Kenya, Africa and the world

## Latest stories
${stories.slice(0, 20).map((s) => `- [${s.title}](${SITE}${U.storyPath(s)}): ${s.description || s.summary}`).join("\n")}

## Trust and policies
- [Editorial Policy](${SITE}/editorial-policy.html)
- [Fact-Checking Policy](${SITE}/fact-checking.html)
- [Corrections & Complaints](${SITE}/corrections.html)
- [Masthead and contacts](${SITE}/masthead.html)
- [About IMMA News and IMMA Media](${SITE}/about.html)

## Feeds
- [RSS](${SITE}/feed.xml)
- [Sitemap](${SITE}/sitemap.xml)
- [Google News sitemap](${SITE}/news-sitemap.xml)
`);

// HTML sitemap: the News list always matches the sections that have stories
{
  const f = path.join(ROOT, "sitemap.html");
  const html = fs.readFileSync(f, "utf8");
  const a = html.indexOf("<section><h2>News</h2>");
  if (a >= 0) {
    const b = html.indexOf("</section>", a) + "</section>".length;
    const list = `<section><h2>News</h2><ul><li><a href="/news/">Latest news</a></li>${sections.map((c) => `<li><a href="${U.sectionPath(c)}">${esc(sectionName(c))}</a></li>`).join("")}<li><a href="/feed.xml">RSS feed</a></li></ul></section>`;
    if (html.slice(a, b) !== list) fs.writeFileSync(f, html.slice(0, a) + list + html.slice(b));
  }
}

// ---------- shared footer, RSS feed ----------
if (!process.env.IMMA_NO_FOOTER) cp.execFileSync(process.execPath, [path.join(__dirname, "build_footer.js")], { stdio: "inherit" });
// the homepage's single stylesheet (after the footer step, which may update footer styles)
cp.execFileSync(process.execPath, [path.join(__dirname, "build_home_css.js")], { stdio: "inherit" });
if (problems.length) { console.warn("\nCheck these:"); problems.forEach((p) => console.warn("  - " + p)); }
