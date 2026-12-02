// IMMA News — homepage renderer (2026 redesign: News · Lifestyle · Education).
// tools/build_articles.js uses it to write the homepage as real HTML (so readers without
// JavaScript and search engines see every story); script.js uses it again in the browser
// when administrators choose a different lead story, featured stories, labels or hidden sections.
// Only published content is used: an empty section is not shown at all, and nothing is made up.
//
// Page order: B Top Stories · (premium advert) · C Latest News · D News desks + election countdown
// · features · E IMMA Lifestyle · F IMMA Education · G Today in History · H Before They Became Famous
// · I Videos · J Resource Centre + Around the Web · Directory · K The IMMA Edit (newsletter).
// (A, the leaderboard advert, sits in index.html above the edition.)
(function (root) {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const U = isNode ? require("./story-url.js") : root.IMMA_URL;
  const TIH = isNode ? require("./today-history.js") : root.IMMA_TIH;
  const TAX = isNode ? require("./taxonomy.js") : root.IMMA_TAXONOMY;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shortDate = (d) => new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const ELECTION = Date.UTC(2027, 7, 10);   // Tuesday 10 August 2027 (IEBC)
  const daysToElection = () => { const n = new Date(Date.now() + 3 * 3600000); return Math.round((ELECTION - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86400000); };

  // Lead picture sizes (16:9), shared with the preload hint written by tools/build_articles.js
  const HERO = { widths: [480, 640, 800, 1200, 1600], w: 1200, h: 675, sizes: "(max-width: 700px) calc(100vw - 32px), (max-width: 900px) calc(100vw - 48px), 60vw" };

  const FEATURES = {
    "morning-brief": { name: "The IMMA Morning Brief", dek: "What Kenya needs to know this morning." },
    "kenya-explained": { name: "Kenya Explained", dek: "The issues behind the headlines, made clear." },
    "made-in-kenya": { name: "Made in Kenya", dek: "Kenyan makers, founders and the things they build." },
    "weekend-edition": { name: "The Weekend Edition", dek: "Longer reads for slower days." },
    "legends": { name: "Remembering the Legends", dek: "Lives that shaped music, business and film." }
  };
  // Keys administrators can hide (home-admin.js). The page order itself is fixed by the design;
  // a saved order still decides the order of the News desks (Kenya, World, Business, Sports).
  const DEFAULT_ORDER = ["latest", "kenya", "world", "business", "sports", "morning-brief", "kenya-explained", "legends", "tih", "videos", "btbf", "living", "style", "made-in-kenya", "weekend-edition", "resources", "directory", "newsletter"];
  // The major sections below Top Stories, in the approved default order. Administrators can
  // reorder and hide them (settings.blocks, settings.hidden); Top Stories always comes first.
  const BLOCKS = ["latest", "news", "features", "lifestyle", "education", "tih", "btbf", "videos", "useful", "directory", "newsletter"];
  const BLOCK_NAMES = {
    latest: "Latest News", news: "News (Kenya, World, Politics, Sports and more)", features: "Feature series (Morning Brief, Kenya Explained and others)",
    lifestyle: "IMMA Lifestyle", education: "IMMA Education", tih: "Today in History", btbf: "Before They Became Famous", videos: "Videos",
    useful: "Resource Centre and Around the Web", directory: "Business directory", newsletter: "The IMMA Edit (newsletter)"
  };
  const PRIORITIES = { news: "News", lifestyle: "Lifestyle", education: "Education", all: "All sections (newest first)" };
  // Saved order first (unknown keys ignored, new sections added in their default place). With no
  // saved order, a prioritised Lifestyle or Education section moves up to just after Latest News.
  function blockOrder(settings, priority) {
    const saved = ((settings && settings.blocks) || []).filter((k) => BLOCKS.includes(k));
    if (saved.length) return saved.concat(BLOCKS.filter((k) => !saved.includes(k)));
    const order = BLOCKS.slice();
    if (priority === "lifestyle" || priority === "education") { order.splice(order.indexOf(priority), 1); order.splice(order.indexOf("latest") + 1, 0, priority); }
    return order;
  }
  // The News columns, in the approved default order (taxonomy.js). A saved order (settings.order)
  // decides the order; columns it does not mention sit next to their nearest relative.
  const DESK_KEYS = ["world", "africa", "kenya", "politics", "business", "technology", "sports"];
  function deskOrder(settings) {
    const saved = ((settings && settings.order) || []).filter((k) => DESK_KEYS.includes(k));
    if (!saved.length) return DESK_KEYS.slice();
    const near = { politics: "kenya", africa: "world", technology: "business", kenya: "politics", world: "africa", business: "technology" };
    const rank = (k) => { const i = saved.indexOf(k); if (i >= 0) return i; const j = saved.indexOf(near[k]); return j >= 0 ? j + 0.5 : 100 + DESK_KEYS.indexOf(k); };
    return DESK_KEYS.slice().sort((a, b) => rank(a) - rank(b));
  }
  const TYPES = { analysis: "Analysis", opinion: "Opinion", sponsored: "Sponsored", guide: "Guide", explainer: "Explainer" };

  // What kind of piece this is, so readers can tell news from analysis, opinion and paid content
  const typeOf = (s) => s.type || (["Health", "Travel"].includes(s.category) ? "guide" : "news");
  function tags(s, opts = {}) {
    const t = typeOf(s), out = [];
    if (TYPES[t]) out.push(`<span class="tag tag--${t}">${TYPES[t]}</span>`);
    if (opts.ai !== false && (s.imageAi || /AI-generated|AI generated/i.test(s.caption || ""))) out.push('<span class="tag tag--ai">AI-generated image</span>');
    return out.join(" ");
  }
  const sectionLabel = (s) => s.series ? "History & Heritage" : TAX ? TAX.label(s.category) : (s.category === "International" ? "World" : s.category);
  const pillarKey = (s) => (TAX ? TAX.pillarOf(s.category).key : (["IMMA Living", "IMMA Style", "Health", "Travel"].includes(s.category) ? "lifestyle" : "news"));
  // The brand wordmarks of the two magazines keep their identity wherever they appear
  const BRANDS = { "IMMA Living": "LIVING", "IMMA Style": "STYLE" };
  const kicker = (s, extra) => {
    const brand = BRANDS[s.category] ? `<span class="hp-brand">IMMA <b>${BRANDS[s.category]}</b></span>` : `<span>${esc(sectionLabel(s))}</span>`;
    const t = tags(s);
    return `<p class="hp-kicker">${brand}${extra ? ` <span class="hp-kicker-sub">${esc(extra)}</span>` : ""}${t ? " " + t : ""}</p>`;
  };

  // Pictures: the right size for where they are shown, and alt text from the caption (credit removed).
  // A story without a photo gets a text-only card, never an empty box.
  const altOf = (s) => String(s.caption || "").replace(/\s*(Photo|Image|Picture)s?:\s.*$/i, "").replace(/\s+/g, " ").trim();
  function picture(s, cls, w, h, widths, sizes, o = {}) {
    if (!s.image) return "";
    const r = h / w;
    const localSet = U && U.isLocalSet && U.isLocalSet(s.image);
    const one = (x) => (U && U.resizable(s.image) ? U.imageUrl(s.image, x, Math.round(x * r)) : localSet ? U.imageUrl(s.image, x <= 480 ? 480 : x <= 800 ? 800 : 1200) : s.image);
    const set = (U && U.resizable(s.image)) || localSet ? [...new Set(widths.map((x) => one(x) + " " + (localSet ? (x <= 480 ? 480 : x <= 800 ? 800 : 1200) : x) + "w"))] : [];
    // Banners with words in them are shown whole (imageFit: "contain"), never cropped
    return `<div class="hp-pic ${cls}${s.imageFit === "contain" ? " hp-pic--contain" : ""}"><img src="${esc(one(w))}"${set.length > 1 ? ` srcset="${esc(set.join(", "))}" sizes="${sizes}"` : ""} alt="${esc(altOf(s))}" width="${w}" height="${h}"${o.eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"></div>`;
  }
  const meta = (s) => `<p class="hp-meta"><time datetime="${esc(s.date)}">${esc(shortDate(s.date))}</time></p>`;

  // A story card: the whole card is one link (the headline), so keyboard and screen-reader
  // users meet each story once.
  function card(s, o = {}) {
    const pic = o.image === false ? "" : picture(s, o.ratio || "hp-pic--43", ...(o.size || [600, 450]), o.widths || [240, 400, 600, 900], o.sizes || "(max-width: 700px) 120px, 25vw");
    return `<article class="hp-card${pic ? "" : " hp-card--text"}${o.cls ? " " + o.cls : ""}">
          ${pic}
          <div class="hp-card-text">${o.kicker === false ? "" : kicker(s, o.sub)}
          <h3 class="hp-h"><a href="${esc(s.url)}">${esc(s.title)}</a></h3>
          ${o.dek ? `<p class="hp-dek">${esc(s.summary)}</p>` : ""}
          ${o.meta === false ? "" : meta(s)}</div>
        </article>`;
  }
  const head = (id, title, link, linkText, o = {}) => `<div class="hp-head${o.cls ? " " + o.cls : ""}">
          <h2 id="h-${id}">${title}</h2>${o.dek ? `<p class="hp-head-dek">${esc(o.dek)}</p>` : ""}${link ? `<a class="hp-head-link" href="${esc(link)}">${esc(linkText)} <span aria-hidden="true">→</span></a>` : ""}
        </div>`;
  const chips = (pillar, categories, extra = []) => {
    if (!TAX) return "";
    const p = TAX.PILLARS.find((x) => x.key === pillar);
    const list = TAX.activeSubs(p, categories).map((s) => [s.name, s.path]).concat(extra);
    return list.length ? `<ul class="hp-chips" aria-label="${esc(p.name)} sections">${list.map(([n, u]) => `<li><a href="${esc(u)}">${esc(n)}</a></li>`).join("")}</ul>` : "";
  };

  /**
   * data: { stories: [...], series: [...], history, resources: [...], directory: true }
   * settings: { lead, featured: [], order: [], hidden: [], labels: {} }
   */
  function render(data, settings = {}) {
    const labels = settings.labels || {};
    const hidden = new Set(settings.hidden || []);
    const all = data.stories.map((s) => Object.assign({}, s, labels[s.key] ? { type: labels[s.key] } : {}))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const categories = [...new Set(all.map((s) => s.category))].concat((data.series || []).length ? ["History & Heritage"] : []);
    const byKey = (k) => all.find((s) => s.key === k);
    const news = all.filter((s) => pillarKey(s) === "news");
    const lifestyle = all.filter((s) => pillarKey(s) === "lifestyle"
      && !(hidden.has("living") && s.category === "IMMA Living") && !(hidden.has("style") && s.category === "IMMA Style"));
    const education = all.filter((s) => pillarKey(s) === "education");

    // ---- B Top Stories: one lead and three supporting stories ----
    // From News unless the editor chose to prioritise Lifestyle, Education or every section
    // (an empty pillar falls back to News, so Top Stories is never empty).
    const priority = PRIORITIES[settings.priority] ? settings.priority : "news";
    const byPillar = { news, lifestyle, education, all };
    const pool = byPillar[priority].length ? byPillar[priority] : (news.length ? news : all);
    const lead = byKey(settings.lead) || pool.find((s) => s.featured) || pool[0];
    if (!lead) return { main: '<div class="wrap"><p class="empty">Stories will appear here soon.</p></div>', count: 0 };
    const featured = (settings.featured || []).map(byKey).filter((s) => s && s !== lead);
    const support = featured.concat(pool.filter((s) => s !== lead && !featured.includes(s))).slice(0, 3);
    const top = [lead, ...support];
    const leadHtml = `<article class="hp-lead">
          ${picture(lead, "hp-pic--169", HERO.w, HERO.h, HERO.widths, HERO.sizes, { eager: true })}
          <div class="hp-lead-text">${kicker(lead)}
          <h3 class="hp-h hp-h--lead"><a href="${esc(lead.url)}">${esc(lead.title)}</a></h3>
          <p class="hp-dek hp-dek--lead">${esc(lead.summary)}</p>
          <p class="hp-meta">IMMA News · <time datetime="${esc(lead.date)}">${esc(shortDate(lead.date))}</time></p>
          ${lead.caption ? `<p class="hp-cap">${esc(lead.caption)}</p>` : ""}</div>
        </article>`;
    const topHtml = `<section class="hp-top" data-section="lead" aria-labelledby="h-top"><div class="wrap">
        <h2 class="hp-marker" id="h-top"><span>Top Stories</span></h2>
        <div class="hp-top-grid">
          ${leadHtml}
          ${support.length ? `<div class="hp-top-side" data-section="support">${support.map((s, i) => card(s, i === 0
            ? { cls: "hp-card--top", ratio: "hp-pic--169", size: [640, 360], widths: [240, 480, 640, 960], sizes: "(max-width: 900px) 160px, 36vw", dek: true }
            : { cls: "hp-card--row", size: [240, 180], widths: [240, 480], sizes: "120px" })).join("")}</div>` : ""}
        </div>
      </div></section>`;

    // ---- C Latest News: compact list, plus Most read and the sidebar adverts ----
    const latest = news.filter((s) => !top.includes(s)).slice(0, 6);
    const latestHtml = hidden.has("latest") ? "" : `<section class="hp-latest" data-section="latest" aria-labelledby="h-latest"><div class="wrap">
        ${head("latest", "Latest News", "/news/", "View all news")}
        <div class="hp-latest-grid">
          ${latest.length ? `<ol class="hp-river">${latest.map((s) => `<li class="hp-river-item">
            <article class="hp-card hp-card--river">
              ${picture(s, "hp-pic--43", 240, 180, [240, 480], "112px")}
              <div class="hp-card-text">${kicker(s)}<h3 class="hp-h"><a href="${esc(s.url)}">${esc(s.title)}</a></h3>${meta(s)}</div>
            </article></li>`).join("")}</ol>` : `<p class="empty">More news is on the way.</p>`}
          <aside class="hp-rail" aria-label="Most read and advertising">
            <section class="side-mod" data-trending hidden aria-labelledby="h-trend"><h2 id="h-trend">Most read</h2><ol class="trending"></ol><p class="trending-note">Based on readers' visits over the last 7 days.</p></section>
            <div class="ad-slot ad-slot--side" data-ad-slot="sidebar"><span class="ad-label">&nbsp;</span><div class="ad-frame"></div></div>
            <div class="ad-slot ad-slot--side-lg" data-ad-slot="sidebar_large" hidden></div>
          </aside>
        </div>
      </div></section>`;

    // ---- D News desks: one column per section that has stories (empty ones stay hidden) ----
    const DESKS = TAX ? TAX.PILLARS[0].subs.map((s) => ({ key: s.key, name: s.name, path: s.path, cats: s.cats }))
      : [{ key: "kenya", name: "Kenya", path: "/news/kenya/", cats: ["Kenya", "Nairobi"] }, { key: "world", name: "World", path: "/news/world/", cats: ["International"] }, { key: "sports", name: "Sports", path: "/news/sports/", cats: ["Sports"] }];
    const dOrder = deskOrder(settings);
    const desks = DESKS.filter((d) => !hidden.has(d.key))
      .map((d) => Object.assign(d, { list: all.filter((s) => d.cats.includes(s.category) && !top.includes(s)) }))
      .filter((d) => d.list.length)
      .sort((a, b) => dOrder.indexOf(a.key) - dOrder.indexOf(b.key));
    const days = daysToElection();
    // Kenya Elections 2027 countdown: a compact widget in the Kenya column (below the News section
    // if there is no Kenya column). header.js and script.js keep the number current.
    const inKenya = desks.some((d) => d.key === "kenya") && !hidden.has("news");
    const countdown = `<aside class="countdown hp-countdown${inKenya ? " hp-countdown--desk" : ""}" id="election" aria-label="Kenya Elections 2027 countdown">
          <span class="kicker"><span class="ut-flag" aria-hidden="true"><i></i><i></i><i></i></span>Kenya Elections 2027</span>
          <p class="hp-countdown-n"><b data-election-days>${days > 0 ? days : ""}</b> <span data-election-label>${days > 1 ? "days to go" : days === 1 ? "day to go" : ""}</span></p>
          <p>Tuesday 10 August 2027 · <a href="https://www.iebc.or.ke/" target="_blank" rel="noopener">IEBC information</a></p>
        </aside>`;
    const newsHtml = desks.length && !hidden.has("news") ?`<section class="hp-news" data-section="news" aria-labelledby="h-news"><div class="wrap">
        ${head("news", "News", "/news/", "Explore News", { dek: "Kenya, Africa and the world, reported clearly." })}
        <div class="hp-desks hp-desks--${Math.min(desks.length, 4)}">${desks.map((d) => `<section class="hp-desk" data-section="${d.key}" aria-labelledby="h-${d.key}">
            <h3 class="hp-desk-h" id="h-${d.key}"><a href="${esc(d.path)}">${esc(d.name)}</a></h3>
            ${card(d.list[0], { kicker: sectionLabel(d.list[0]) !== d.name, size: [480, 360], widths: [240, 320, 480, 720], sizes: "(max-width: 700px) 120px, 25vw" })}
            ${d.list.length > 1 ? `<ul class="hp-desk-more">${d.list.slice(1, 3).map((s) => `<li><a href="${esc(s.url)}">${esc(s.title)}</a> <time datetime="${esc(s.date)}">${esc(shortDate(s.date))}</time></li>`).join("")}</ul>` : ""}
            ${d.key === "kenya" ? countdown : ""}
          </section>`).join("")}</div>
        ${inKenya ? "" : countdown}
      </div></section>` : `<div class="wrap">${countdown}</div>`;

    // Signature features (Morning Brief, Kenya Explained, ...) appear once they have stories
    const featureHtml = Object.keys(FEATURES).filter((f) => !hidden.has(f)).map((f) => {
      const list = all.filter((s) => s.feature === f).slice(0, 4);
      if (!list.length) return "";
      return `<section class="hp-feature hp-feature--${f}" data-section="${f}" aria-labelledby="h-${f}"><div class="wrap">
        ${head(f, esc(FEATURES[f].name), null, null, { dek: FEATURES[f].dek })}
        <div class="hp-grid hp-grid--${Math.min(list.length, 4)}">${list.map((s) => card(s)).join("")}</div>
      </div></section>`;
    }).join("");

    // ---- E IMMA Lifestyle: one magazine feature, then a balanced grid ----
    let lifeHtml = "";
    const lifeList = lifestyle.filter((s) => !top.includes(s));   // stories already in Top Stories are not repeated
    if (lifeList.length && !hidden.has("lifestyle")) {
      const feat = lifeList.find((s) => BRANDS[s.category]) || lifeList[0];
      const rest = lifeList.filter((s) => s !== feat).slice(0, 4);
      const sub = [feat.subcategory, feat.edition ? "Edition " + feat.edition : ""].filter(Boolean).join(" · ");
      lifeHtml = `<section class="hp-life" data-section="lifestyle" aria-labelledby="h-lifestyle"><div class="wrap">
        ${head("lifestyle", 'IMMA <span>Lifestyle</span>', "/lifestyle/", "Explore Lifestyle", { cls: "hp-head--life", dek: "Living well in Kenya: homes, style, health and travel." })}
        ${chips("lifestyle", categories)}
        <article class="hp-life-feature">
          ${picture(feat, "hp-pic--43", 960, 720, [640, 960, 1280], "(max-width: 900px) 100vw, 58vw")}
          <div class="hp-life-text">${kicker(feat, sub)}
            <h3 class="hp-h hp-h--feature"><a href="${esc(feat.url)}">${esc(feat.title)}</a></h3>
            <p class="hp-dek hp-dek--feature">${esc(feat.summary)}</p>
            ${meta(feat)}
            <span class="hp-readmore" aria-hidden="true">Read the feature →</span>
          </div>
        </article>
        ${rest.length ? `<div class="hp-grid hp-grid--${rest.length}">${rest.map((s) => card(s)).join("")}</div>` : ""}
      </div></section>`;
    }

    // ---- F IMMA Education (G Today in History and H Before They Became Famous follow as its bands) ----
    const eduChips = chips("education", categories, [["Resource Centre", "/resources.html"]])
      .replace(/(<li><a href="\/history\/">History &amp; Heritage<\/a><\/li>)/, '$1<li><a href="/history/today-in-history/">Today in History</a></li><li><a href="/history/before-they-became-famous/">Before They Became Famous</a></li>');
    // An Education story marked eduFeature (news.js) leads the section as a wide feature
    const eduFeat = education.find((s) => s.eduFeature && !top.includes(s));
    const eduList = education.filter((s) => !top.includes(s) && s !== eduFeat);
    const eduFeatHtml = eduFeat ? `<article class="hp-life-feature hp-edu-feature">
          ${picture(eduFeat, "hp-pic--169", 960, 540, [640, 960, 1280], "(max-width: 900px) 100vw, 58vw")}
          <div class="hp-life-text">${kicker(eduFeat)}
            <h3 class="hp-h hp-h--feature"><a href="${esc(eduFeat.url)}">${esc(eduFeat.title)}</a></h3>
            <p class="hp-dek hp-dek--feature">${esc(eduFeat.summary)}</p>
            ${meta(eduFeat)}
            <span class="hp-readmore" aria-hidden="true">Read the guide →</span>
          </div>
        </article>` : "";
    const eduHtml = hidden.has("education") ? "" : `<section class="hp-edu" data-section="education" aria-labelledby="h-education"><div class="wrap">
        ${head("education", 'IMMA <span>Education</span>', "/education/", "Explore Education", { cls: "hp-head--edu", dek: "Knowledge worth keeping: history, remarkable lives and practical public information." })}
        ${eduChips}
        ${eduFeatHtml}
        ${eduList.length ? `<div class="hp-grid hp-grid--${Math.min(eduList.length, 4)}">${eduList.slice(0, 4).map((s) => card(s)).join("")}</div>` : ""}
      </div></section>`;

    // ---- G Today in History (today-history.js keeps it up to date in the browser) ----
    const tihHtml = hidden.has("tih") || !TIH ? "" : TIH.teaser(data.history || null);

    // ---- H Before They Became Famous ----
    let btbfHtml = "";
    const eds = data.series || [];
    if (eds.length && !hidden.has("btbf")) {
      const ed = eds[0], older = eds.slice(1, 4);
      btbfHtml = `<section class="hp-btbf" data-section="btbf" aria-labelledby="h-btbf"><div class="wrap">
        <div class="hp-btbf-grid">
          <a class="hp-btbf-pic" href="${esc(ed.url)}" tabindex="-1" aria-hidden="true"><img src="${esc(ed.image)}" alt="" width="600" height="800" loading="lazy" decoding="async"></a>
          <div class="hp-btbf-text">
            <p class="hp-btbf-series"><span>A weekly series</span> History &amp; Heritage</p>
            <h2 id="h-btbf" class="hp-btbf-title">Before They Became Famous</h2>
            <p class="hp-btbf-ed">Edition ${esc(ed.edition || "")}</p>
            <h3 class="hp-h hp-h--btbf"><a href="${esc(ed.url)}">${esc(ed.title)}</a></h3>
            <p class="hp-dek">${esc(ed.summary)}</p>
            <p class="hp-btbf-links"><a class="hp-btn hp-btn--sun" href="${esc(ed.url)}">Read Edition ${esc(ed.edition || "")}</a> <a class="hp-btbf-all" href="/history/before-they-became-famous/">All editions <span aria-hidden="true">→</span></a></p>
            ${older.length ? `<ol class="hp-btbf-more" aria-label="Earlier editions">${older.map((e) => `<li><span>Edition ${esc(e.edition || "")}</span><a href="${esc(e.url)}">${esc(e.title)}</a></li>`).join("")}</ol>` : ""}
          </div>
        </div>
      </div></section>`;
    }

    // ---- I Videos (filled in the browser by videos.js; hidden until loaded) ----
    const videoHtml = hidden.has("videos") ? "" : `<section class="hp-videos vd-home" data-section="videos" data-videos="home" hidden aria-labelledby="h-videos"><div class="wrap">
        ${head("videos", "Videos", "/videos/", "All videos")}
        <div class="vd-grid vd-grid--home"></div>
        <p class="vd-home-note">From official channels on YouTube, including the BBC, DW, the UN, WHO, World Athletics, FIFA and the Olympics. Press play to watch here.</p>
      </div></section>`;

    // ---- J Resource Centre + Around the Web (compact) ----
    const cats = hidden.has("resources") ? [] : (data.resources || []).filter((c) => c.ready).slice(0, 6);
    const usefulHtml = hidden.has("useful") ? "" : `<section class="hp-useful" aria-label="Resource Centre and Around the Web"><div class="wrap hp-useful-grid${cats.length ? "" : " hp-useful-grid--one"}">
        ${cats.length ? `<section class="hp-rc" data-section="resources" aria-labelledby="h-rc">
          <h2 id="h-rc" class="hp-mini-h">Resource Centre</h2>
          <p class="hp-mini-dek">Practical guides to Kenyan public services.</p>
          <ul class="hp-rc-list">${cats.map((c) => `<li><a href="/resources.html?c=${esc(c.slug)}">${c.svg}<span><b>${esc(c.name)}</b><small>${esc(c.description)}</small></span></a></li>`).join("")}</ul>
          <a class="hp-head-link" href="/resources.html">Open the Resource Centre <span aria-hidden="true">→</span></a>
        </section>` : ""}
        <section class="side-mod atw-side hp-atw" data-atw="side" hidden aria-labelledby="h-atw"><h2 id="h-atw" class="hp-mini-h">Around the Web</h2><p class="hp-mini-dek">Headlines from other newsrooms.</p><ul class="atw-list"></ul><p class="atw-more"><a href="/around-the-web/">More headlines from other newsrooms →</a></p><p class="atw-note">Links to other news organisations' websites. Updated automatically.</p></section>
      </div></section>`;

    const dirHtml = data.directory === false || hidden.has("directory") ? "" : `<div class="wrap"><section class="hsec hp-dir" data-section="directory" data-bd-widget data-home="1" data-limit="6" data-title="Discover Local Businesses" aria-label="Discover Local Businesses" hidden></section></div>`;

    // ---- K The IMMA Edit (uses the existing newsletter sign-up: consent required, unsubscribe any time) ----
    const nlHtml = hidden.has("newsletter") ? "" : `<section class="hp-nl" data-section="newsletter" id="newsletter" aria-labelledby="h-nl"><div class="wrap hp-nl-grid">
        <div><p class="hp-nl-eyebrow">The IMMA News newsletter</p><h2 id="h-nl">The IMMA Edit</h2><p class="hp-nl-lede">Understand the world. Live beautifully. Discover something new.</p><p class="hp-nl-fine">Free. Unsubscribe at any time.</p></div>
        <form data-home-newsletter novalidate>
          <div class="hp-nl-row">
            <label class="sr-only" for="nl-email">Email address</label>
            <input id="nl-email" type="email" name="email" required autocomplete="email" placeholder="Your email address">
            <button class="hp-btn hp-btn--royal" type="submit">Subscribe</button>
          </div>
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
          <label class="fine"><input type="checkbox" name="consent" required> <span>I agree to receive the IMMA News newsletter and accept the <a href="/privacy.html#newsletter">Privacy Policy</a>.</span></label>
          <p class="status sf-status" role="status"></p>
        </form>
      </div></section>`;

    return {
      lead: lead.key,
      count: all.length,
      main: [topHtml,
        `<div class="wrap"><div class="ad-slot ad-slot--premium" data-ad-slot="home_premium" hidden><span class="ad-label">&nbsp;</span><div class="ad-frame"></div></div></div>`,
        ].concat(blockOrder(settings, priority).map((k) => ({ latest: latestHtml, news: newsHtml, features: featureHtml, lifestyle: lifeHtml, education: eduHtml,
          tih: tihHtml, btbf: btbfHtml, videos: videoHtml, useful: usefulHtml, directory: dirHtml, newsletter: nlHtml })[k]))
        .filter(Boolean).join("\n")
    };
  }

  const api = { render, DEFAULT_ORDER, BLOCKS, BLOCK_NAMES, PRIORITIES, blockOrder, DESK_KEYS, deskOrder, FEATURES, TYPES, HERO, typeOf, tags, sectionLabel };
  if (isNode) module.exports = api;
  else root.IMMA_HOME = api;
})(typeof window !== "undefined" ? window : globalThis);
