// Outgoing IMMA News RSS 2.0 feeds and the public "Follow IMMA News" page (/rss/).
// Called by tools/build_footer.js (which every publishing build runs), so the feeds refresh
// whenever a story, Today in History edition or Before They Became Famous edition is published.
//
//   feed.xml                      all IMMA News articles (kept at its original address)
//   rss/<slug>.xml                one feed per editorial section
//   rss/index.html                the public subscription page
//
// Only publicly published content is included: news.js stories with their own IMMA page,
// published series editions (drafts excluded) and Today in History editions that are
// published and whose date has arrived in Nairobi. Images are listed only when the story
// records who took the photo; nothing else about third-party content is added.
"use strict";
const fs = require("fs"), path = require("path");

const SITE = "https://immanews.com";
const x = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");      // characters XML does not allow
const h = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const FEEDS = [
  { slug: "kenya", title: "Kenya News", desc: "News from across Kenya, including Nairobi and national politics.", page: "/news/kenya/", match: (i) => ["kenya", "nairobi", "politics"].includes(i.section) },
  { slug: "world", title: "World News", desc: "International news that matters to Kenyan readers.", page: "/news/world/", match: (i) => i.section === "world" },
  { slug: "business", title: "Business", desc: "Business, markets and the economy.", page: "/news/business/", match: (i) => i.section === "business" },
  { slug: "sports", title: "Sports", desc: "Kenyan and international sport.", page: "/news/sports/", match: (i) => i.section === "sports" },
  { slug: "technology", title: "Technology", desc: "Technology, innovation and digital life.", page: "/news/technology/", match: (i) => i.section === "technology" },
  { slug: "health", title: "Health", desc: "Health news and practical guides.", page: "/news/health/", match: (i) => i.section === "health" },
  { slug: "history-heritage", title: "History & Heritage", desc: "Today in History, Before They Became Famous and other history features.", page: "/history/today-in-history/", match: (i) => i.kind === "tih" || i.kind === "series" || i.category === "History & Heritage" },
  { slug: "today-in-history", title: "Today in History", desc: "A daily History & Heritage edition: what happened on this day in Kenya, Africa and the world.", page: "/history/today-in-history/", match: (i) => i.kind === "tih" },
  { slug: "before-they-became-famous", title: "Before They Became Famous", desc: "A signature IMMA News series on the early lives of remarkable people. New editions every Sunday.", page: "/history/before-they-became-famous/", match: (i) => i.kind === "series" },
  { slug: "education", title: "IMMA Education", desc: "Scholarships, schools, careers and learning for Kenyan students.", page: "/education/", match: (i) => ["Science & Discovery", "General Knowledge", "Schools & Universities", "Careers & Skills", "Scholarships", "Explainers"].includes(i.category) },
  { slug: "living", title: "IMMA Living", desc: "Homes, food, family and intentional living.", page: "/news/living/", match: (i) => i.section === "living" },
  { slug: "style", title: "IMMA Style", desc: "Fashion, beauty and personal style.", page: "/news/style/", match: (i) => i.section === "style" }
];

function nairobiToday() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); }
const rfc = (d) => new Date(d.length === 10 ? d + "T06:00:00+03:00" : d).toUTCString();

function photoFromCaption(caption) {
  const m = /Photo:\s*([^.]+?)\.?\s*$/.exec(String(caption || "").trim());
  return m ? m[1].trim() : "";
}

function collect({ ROOT, NEWS, SERIES, AUTHORS }) {
  const U = require(path.join(ROOT, "story-url.js"));
  const who = (key, fallback) => (AUTHORS[key] && AUTHORS[key].name) || fallback;
  const abs = (u) => !u ? "" : /^https?:/i.test(u) ? u : SITE + "/" + String(u).replace(/^\/+/, "");
  const items = [];
  for (const s of NEWS.filter((n) => !n.url && n.title && n.date && n.slug !== undefined)) {
    let image = null;
    if (s.image) {
      if (s.imageCredit && typeof s.imageCredit === "object" && s.imageCredit.credit) image = { url: abs(U.imageUrl(s.image)), credit: s.imageCredit.credit, licence: s.imageCredit.licence, licenceUrl: s.imageCredit.licenceUrl };
      else if (photoFromCaption(s.caption)) image = { url: abs(U.imageUrl(s.image)), credit: photoFromCaption(s.caption) };
    }
    items.push({ kind: "news", title: s.title, link: SITE + U.storyPath(s), date: s.published || s.date, category: s.category, section: U.section(s.category),
      author: who(s.author, "IMMA News"), summary: s.summary || s.description, image });
  }
  for (const s of SERIES.filter((e) => !e.draft)) {
    const [credit, licence] = String(s.credit || "").split(" · ");
    items.push({ kind: "series", title: s.title, link: SITE + s.url, date: s.date, category: "Before They Became Famous", section: "history",
      author: "IMMA News Editorial Desk", summary: s.summary, image: s.image && credit ? { url: abs(s.image), credit, licence } : null });
  }
  const tihFile = path.join(ROOT, "history", "today-in-history", "editions.json");
  if (fs.existsSync(tihFile)) {
    const raw = JSON.parse(fs.readFileSync(tihFile, "utf8"));
    const eds = Array.isArray(raw) ? raw : raw.editions || [];
    const today = nairobiToday();
    for (const e of eds.filter((e) => e.status === "published" && e.edition_date <= today)) {
      items.push({ kind: "tih", title: e.title, link: `${SITE}/history/today-in-history/${e.slug}/`, date: e.edition_date, category: "Today in History", section: "history",
        author: who(e.author, "IMMA News"), summary: e.dek || e.description, image: null });
    }
  }
  return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function rss({ url, title, desc, link, items, year }) {
  const last = items.length ? rfc(items[0].date) : new Date(Date.UTC(year, 0, 1)).toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>${x(title)}</title>
  <link>${x(link)}</link>
  <atom:link href="${x(url)}" rel="self" type="application/rss+xml"/>
  <description>${x(desc)}</description>
  <language>en-ke</language>
  <copyright>© ${year} IMMA Media</copyright>
  <image><url>${SITE}/images/imma-news-emblem.png</url><title>${x(title)}</title><link>${x(link)}</link></image>
  <lastBuildDate>${last}</lastBuildDate>
  <ttl>60</ttl>
${items.map((i) => `  <item>
    <title>${x(i.title)}</title>
    <link>${x(i.link)}</link>
    <guid isPermaLink="true">${x(i.link)}</guid>
    <pubDate>${rfc(i.date)}</pubDate>
    <dc:creator>${x(i.author)}</dc:creator>
    <category>${x(i.category)}</category>
    <description>${x(i.summary)}</description>${i.image ? `
    <media:content url="${x(i.image.url)}" medium="image">
      <media:credit role="photographer">${x(i.image.credit)}</media:credit>${i.image.licence ? `
      <media:license${i.image.licenceUrl ? ` href="${x(i.image.licenceUrl)}"` : ""}>${x(i.image.licence)}</media:license>` : ""}
    </media:content>` : ""}
  </item>`).join("\n")}
</channel>
</rss>
`;
}

function page(feeds) {
  const card = (f) => `
        <li class="rss-feed">
          <div class="rss-feed-head">
            <h3>${h(f.title)}</h3>
            <span class="rss-n">${f.count ? `${f.count} ${f.count === 1 ? "article" : "articles"}` : "New feed: no articles yet"}</span>
          </div>
          <p>${h(f.desc)}</p>
          <div class="rss-copy">
            <label class="sr-only" for="rss-${h(f.slug)}">${h(f.title)} feed address</label>
            <input id="rss-${h(f.slug)}" type="text" readonly value="${h(f.url)}">
            <button type="button" class="btn" data-copy="${h(f.url)}">Copy</button>
            <a class="btn-outline" href="${h(f.path)}">View feed</a>
          </div>
        </li>`;
  const [all, ...rest] = feeds;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Follow IMMA News: RSS Feeds · IMMA News</title>
  <meta name="description" content="Follow IMMA News in any RSS reader: one feed for all our journalism, or individual feeds for Kenya, World, Sports, Health, History & Heritage, IMMA Living and IMMA Style.">
  <link rel="canonical" href="${SITE}/rss/">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/icons/icon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/images/favicon.png">
  <link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon-180.png">
  <link rel="manifest" href="/site.webmanifest">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Follow IMMA News">
  <meta property="og:description" content="Subscribe to IMMA News in your RSS reader.">
  <meta property="og:url" content="${SITE}/rss/">
  <meta property="og:image" content="${SITE}/images/og-image.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/pages.css">
  <link rel="stylesheet" href="/rss.css">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: "Follow IMMA News", url: SITE + "/rss/",
    description: "RSS feeds published by IMMA News.", isPartOf: { "@type": "WebSite", name: "IMMA News", url: SITE + "/" },
    breadcrumb: { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" }, { "@type": "ListItem", position: 2, name: "RSS feeds", item: SITE + "/rss/" }] } }).replace(/</g, "\\u003c")}</script>
</head>
<body>
  <header class="topbar"></header>
  <main id="main" class="rss-page">
    <section class="rss-hero">
      <div class="wrap">
        <nav class="rss-crumbs" aria-label="Breadcrumb"><a href="/index.html">Home</a> <span aria-hidden="true">›</span> <span aria-current="page">RSS feeds</span></nav>
        <p class="kicker">Follow IMMA News</p>
        <h1>Follow IMMA News</h1>
        <p class="rss-lead">Get every new IMMA News story the moment it is published, in the app you already use. Choose all of our journalism, or only the sections you care about.</p>
      </div>
    </section>
    <div class="wrap rss-body">
      <section aria-labelledby="rss-all">
        <h2 id="rss-all">Everything from IMMA News</h2>
        <ul class="rss-list rss-list--main">${card(all)}
        </ul>
      </section>
      <section aria-labelledby="rss-sections">
        <h2 id="rss-sections">Follow a section</h2>
        <ul class="rss-list">${rest.map(card).join("")}
        </ul>
      </section>
      <section class="rss-how" aria-labelledby="rss-how">
        <h2 id="rss-how">How to subscribe</h2>
        <ol>
          <li><b>Choose an RSS reader.</b> Many are free: Feedly and Inoreader work in any browser and on phones; NetNewsWire (iPhone, iPad, Mac), Thunderbird (Windows, Mac, Linux) and Feeder (Android) are free apps.</li>
          <li><b>Copy a feed address</b> above with the <i>Copy</i> button.</li>
          <li><b>Add it to your reader.</b> Look for “Add feed”, “Follow” or “Subscribe”, and paste the address.</li>
          <li><b>That's it.</b> New IMMA News stories appear in your reader automatically. You can unsubscribe in the reader at any time; we never see who subscribes.</li>
        </ol>
        <p class="rss-note">Our feeds contain each story's headline, a short summary written by IMMA News and a link to the full article on immanews.com. Photographs are listed only with their credit. You are welcome to read and share our feeds; republishing IMMA News articles requires permission (see our <a href="/terms.html">Terms of Use</a>).</p>
      </section>
    </div>
  </main>
  <footer class="footer"></footer>
  <script>
    document.querySelectorAll("[data-copy]").forEach(function (b) {
      b.addEventListener("click", function () {
        var url = b.getAttribute("data-copy"), input = b.parentNode.querySelector("input");
        var done = function () { b.textContent = "Copied ✓"; setTimeout(function () { b.textContent = "Copy"; }, 2200); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, function () { input.select(); });
        else { input.select(); try { document.execCommand("copy"); done(); } catch (e) {} }
      });
    });
  </script>
  <script src="/config.js"></script>
  <script src="/footer.js"></script>
</body>
</html>
`;
}

// Which feeds a page should advertise to browsers and feed readers (autodiscovery)
function feedsFor(rel) {
  const p = "/" + rel.replace(/\\/g, "/");
  const own = (slug) => FEEDS.find((f) => f.slug === slug);
  let extra = null;
  const m = /^\/news\/([^/]+)\//.exec(p);
  if (m) extra = { kenya: "kenya", nairobi: "kenya", politics: "kenya", world: "world", sports: "sports", health: "health", business: "business", technology: "technology", living: "living", style: "style" }[m[1]];
  if (p.startsWith("/education/")) extra = "education";
  if (p.startsWith("/history/today-in-history/")) extra = "today-in-history";
  if (p.startsWith("/history/before-they-became-famous/")) extra = "before-they-became-famous";
  const list = [{ title: "IMMA News", href: SITE + "/feed.xml" }];
  if (extra) list.push({ title: "IMMA News: " + own(extra).title, href: `${SITE}/rss/${extra}.xml` });
  return list;
}

function build({ ROOT, NEWS, SERIES }) {
  const AUTHORS = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "authors.json"), "utf8"));
  const year = new Date().getFullYear();
  const items = collect({ ROOT, NEWS, SERIES, AUTHORS });
  const dir = path.join(ROOT, "rss");
  fs.mkdirSync(dir, { recursive: true });
  const write = (file, s) => { const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null; if (before !== s) fs.writeFileSync(file, s); };
  const allItems = items.slice(0, 50);
  write(path.join(ROOT, "feed.xml"), rss({ url: SITE + "/feed.xml", title: "IMMA News", desc: "Kenya's news, insights and essential information from IMMA News, a publication of IMMA Media.", link: SITE + "/", items: allItems, year }));
  const meta = [{ slug: "all", title: "All IMMA News articles", desc: "Every story from IMMA News: news, features, History & Heritage, IMMA Living and IMMA Style.", url: SITE + "/feed.xml", path: "/feed.xml", count: allItems.length }];
  for (const f of FEEDS) {
    const list = items.filter(f.match).slice(0, 50);
    const link = list.length && fs.existsSync(path.join(ROOT, f.page.replace(/^\//, ""), "index.html")) ? SITE + f.page : SITE + "/news/";   // empty sections only have a hidden (noindex) page
    write(path.join(dir, f.slug + ".xml"), rss({ url: `${SITE}/rss/${f.slug}.xml`, title: `IMMA News: ${f.title}`, desc: f.desc, link, items: list, year }));
    meta.push({ slug: f.slug, title: f.title, desc: f.desc, url: `${SITE}/rss/${f.slug}.xml`, path: `/rss/${f.slug}.xml`, count: list.length });
  }
  // The page keeps its baked header and footer between builds: only the main content is replaced
  const pageFile = path.join(dir, "index.html");
  const fresh = page(meta);
  if (fs.existsSync(pageFile)) {
    const cur = fs.readFileSync(pageFile, "utf8");
    const a = cur.indexOf('<main id="main" class="rss-page">'), b = cur.indexOf("</main>", a);
    const fa = fresh.indexOf('<main id="main" class="rss-page">'), fb = fresh.indexOf("</main>", fa);
    if (a >= 0 && b > a) write(pageFile, cur.slice(0, a) + fresh.slice(fa, fb) + cur.slice(b));
    else write(pageFile, fresh);
  } else write(pageFile, fresh);
  console.log(`feeds: feed.xml (${allItems.length}) + ${FEEDS.length} section feeds in rss/ (${meta.slice(1).map((m) => m.slug + ":" + m.count).join(", ")})`);
  return meta;
}

module.exports = { build, feedsFor, FEEDS };
