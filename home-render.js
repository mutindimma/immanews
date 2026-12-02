// IMMA News — homepage renderer (2026 redesign: News · Lifestyle · Education).
// tools/build_articles.js uses it to write the homepage as real HTML (so readers without
// JavaScript and search engines see every story); script.js uses it again in the browser
// when administrators choose a different lead story, featured stories, labels or hidden sections.
// Only published content is used: an empty section is not shown at all, and nothing is made up.
//
// Page order: B Front page (lead, secondary, Latest News panel, countdown/weather/social) · premium advert · section grid · Explore strip · C More News · D News desks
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
  // Front-page icons: 24px grid, 1.8px stroke (Lucide-style; Lucide is ISC-licensed). Social marks are
  // simplified single-colour glyphs used only to link to accounts IMMA News actually runs.
  const svg = (p, s = 24, fill) => `<svg class="ico" viewBox="0 0 24 24" width="${s}" height="${s}" fill="${fill ? "currentColor" : "none"}" stroke="${fill ? "none" : "currentColor"}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const FI = {
    calendarLg: svg('<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>', 40),
    calendar: svg('<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>', 15),
    ballot: svg('<path d="M4 13h16v8H4z"/><path d="M8 13V5.5L13 3l3 5.5L13 13"/><path d="M10 17h4"/>', 34),
    users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14a5 5 0 0 1 5.5 5"/>', 40),
    house: svg('<path d="M3 11 12 3.5 21 11"/><path d="M5.5 9V20.5h13V9"/><path d="M10 20.5V14h4v6.5"/>', 40),
    shirt: svg('<path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c0 2-2 3-4 3S8 5 8 3z"/>', 40),
    link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 22),
    whatsapp: svg('<path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1 0 12 2.5zm0 1.8a7.7 7.7 0 1 1-4 14.3l-.3-.2-2.8.8.8-2.7-.2-.3A7.7 7.7 0 0 1 12 4.3zm-3.2 3.6c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.3s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.3 2.4 1 2.9.8 3.4.7.5 0 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3l-2-1c-.3-.1-.5-.1-.7.1l-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.2-.4-2.3-1.4-.8-.8-1.4-1.7-1.5-2-.2-.3 0-.4.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.5-.5-.5-.7-.5h-.6z"/>', 22, true),
    facebook: svg('<path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4A21 21 0 0 0 14.3 4c-2.3 0-3.9 1.4-3.9 4v2.5H7.8v3h2.6V21z"/>', 22, true),
    x: svg('<path d="M17.6 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2.1l7.3-8.3L1.7 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.6 4.7H5.7z"/>', 20, true),
    instagram: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.8h.01"/>', 22),
    youtube: svg('<path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8zM10 15V9l5.2 3z"/>', 22, true),
    tiktok: svg('<path d="M16.6 3h-3.2v12.4a2.7 2.7 0 1 1-2.7-2.7c.3 0 .6 0 .8.1V9.5a6 6 0 1 0 5.1 5.9V9.2a7.6 7.6 0 0 0 4.4 1.4V7.4a4.4 4.4 0 0 1-4.4-4.4z"/>', 22, true)
  };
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

    // ---- B Front page (2027 redesign): lead · secondary stories · Latest News panel · information sidebar ----
    // From News unless the editor chose to prioritise Lifestyle, Education or every section
    // (an empty pillar falls back to News, so the front is never empty). Each story appears once
    // across the lead, the secondary column and the Latest News panel; later sections avoid repeats.
    const priority = PRIORITIES[settings.priority] ? settings.priority : "news";
    const byPillar = { news, lifestyle, education, all };
    const pool = byPillar[priority].length ? byPillar[priority] : (news.length ? news : all);
    const lead = byKey(settings.lead) || pool.find((s) => s.featured) || pool[0];
    if (!lead) return { main: '<div class="wrap"><p class="empty">Stories will appear here soon.</p></div>', count: 0 };
    const featured = (settings.featured || []).map(byKey).filter((s) => s && s !== lead);
    const support = featured.concat(pool.filter((s) => s !== lead && !featured.includes(s))).slice(0, 3);
    const top = [lead, ...support];
    const used = new Set(top);
    const byline = (s) => [s.author || "IMMA News", s.mins ? s.mins + " min read" : ""].filter(Boolean).join(" · ");
    const metaFull = (s, who) => `<p class="hp-meta">${FI.calendar}<time datetime="${esc(s.published || s.date)}">${esc(shortDate(s.date))}</time>${who ? ` <span class="hp-sep" aria-hidden="true">|</span> ${esc(byline(s))}` : s.mins ? ` <span class="hp-sep" aria-hidden="true">|</span> ${s.mins} min read` : ""}</p>`;
    const leadHtml = `<article class="hp-lead">
          ${picture(lead, "hp-pic--169", HERO.w, HERO.h, HERO.widths, HERO.sizes, { eager: true })}
          <div class="hp-lead-text">${kicker(lead)}
          <h3 class="hp-h hp-h--lead"><a href="${esc(lead.url)}">${esc(lead.title)}</a></h3>
          <p class="hp-dek hp-dek--lead">${esc(lead.summary)}</p>
          ${metaFull(lead, true)}</div>
        </article>`;
    const secHtml = support.map((s) => `<article class="hp-card hp-card--sec">
            <div class="hp-card-text">${kicker(s)}<h3 class="hp-h hp-h--sec"><a href="${esc(s.url)}">${esc(s.title)}</a></h3><p class="hp-dek">${esc(s.summary)}</p>${metaFull(s)}</div>
            ${picture(s, "hp-pic--sec", 320, 380, [240, 320, 480, 640], "(max-width: 767px) 112px, (max-width: 1439px) 22vw, 15vw")}
          </article>`).join("");
    // Latest News: the newest published stories from every section, newest first
    const latestList = all.filter((s) => !used.has(s)).slice(0, 6);
    latestList.forEach((s) => used.add(s));
    const when = (s) => (s.published && /T\d\d:\d\d/.test(s.published) ? s.published.slice(11, 16) : shortDate(s.date));
    const panelHtml = (x = "") => hidden.has("latest") ? "" : `<section class="hp-panel" aria-labelledby="h-latest${x}">
          <h2 class="hp-panel-h" id="h-latest${x}">Latest News</h2>
          ${latestList.length ? `<ol class="hp-panel-list">${latestList.map((s) => `<li><time datetime="${esc(s.published || s.date)}">${esc(when(s))}</time><div><span class="hp-panel-cat">${esc(sectionLabel(s))}</span><a href="${esc(s.url)}">${esc(s.title)}</a></div></li>`).join("")}</ol>` : `<p class="empty">More news is on the way.</p>`}
          <a class="hp-panel-more" href="/news/">View more latest news <span aria-hidden="true">→</span></a>
        </section>`;
    // Information sidebar: election countdown, Nairobi weather, Stay Connected
    const days = daysToElection();
    const cdHtml = (x) => `<section class="hp-cd"${x ? "" : " id=\"election\""} aria-labelledby="h-cd${x}">
          <div class="hp-cd-head">${FI.ballot}<h2 id="h-cd${x}">Countdown to Kenya's General Election</h2></div>
          <p class="hp-cd-grid" data-cd="2027-08-10T00:00:00+03:00"><span><b data-cd-u="d">${days > 0 ? days : 0}</b>Days</span><span><b data-cd-u="h">–</b>Hours</span><span><b data-cd-u="m">–</b>Minutes</span><span><b data-cd-u="s">–</b>Seconds</span></p>
          <p class="sr-only" data-cd-sr>${days > 0 ? days + " days to go" : ""} until Tuesday 10 August 2027.</p>
          <p class="hp-cd-note">Tuesday 10 August 2027 · <a href="https://www.iebc.or.ke/" target="_blank" rel="noopener">IEBC<span class="sr-only"> (opens in a new tab)</span></a></p>
          <div class="hp-cd-flag" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
        </section>`;
    const soc = data.social || {};
    const SOCIAL = [["facebook", "Facebook"], ["x", "X"], ["instagram", "Instagram"], ["youtube", "YouTube"], ["tiktok", "TikTok"]]
      .filter(([k]) => /^https:\/\//.test(soc[k] || "")).map(([k, n]) => [soc[k], n, k]);
    if (/^\d{9,15}$/.test(soc.whatsapp || "")) SOCIAL.push(["https://wa.me/" + soc.whatsapp, "WhatsApp", "whatsapp"]);
    const socialHtml = (x) => SOCIAL.length ? `<section class="hp-social" aria-labelledby="h-social${x}"><h2 id="h-social${x}">Stay Connected</h2>
          <ul>${SOCIAL.map(([u, n, k]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener" aria-label="IMMA News on ${esc(n)} (opens in a new tab)">${FI[k] || FI.link}</a></li>`).join("")}</ul></section>` : "";
    const sideHtml = (x = "") => `<aside class="hp-info" aria-label="Election countdown, weather and social media">
          ${hidden.has("news") ? "" : cdHtml(x)}
          <div class="hp-wx" data-wx-card hidden></div>
          ${socialHtml(x)}
        </aside>`;
    const topHtml = `<section class="hp-top" data-section="lead" aria-labelledby="h-top"><div class="wrap">
        <h2 class="sr-only" id="h-top">Top Stories</h2>
        <div class="hp-front">
          ${leadHtml}
          ${support.length ? `<div class="hp-sec" data-section="support">${secHtml}</div>` : ""}
          <div class="hp-wide-only">${panelHtml()}</div>
          <div class="hp-wide-only">${sideHtml()}</div>
        </div>
      </div></section>`;

    // ---- B2 Section grid: one story each from Kenya, Africa, Business, Sports, Lifestyle and Education ----
    const GRID = [["Kenya", ["Kenya", "Nairobi", "Politics"]], ["Africa", ["Africa"]], ["Business", ["Business", "Technology"]], ["Sports", ["Sports"]],
      ["Lifestyle", ["IMMA Living", "IMMA Style", "Health", "Travel"]], ["Education", ["Scholarships", "Schools & Universities", "Careers & Skills", "Explainers", "Science & Discovery", "General Knowledge"]]];
    const gridItems = GRID.map(([label, cats]) => {
      const s = all.find((x) => cats.includes(x.category) && !used.has(x)) || all.find((x) => cats.includes(x.category) && !top.includes(x));
      if (s) used.add(s);
      return s ? [label, s] : null;
    }).filter(Boolean);
    const gridHtml = gridItems.length ? `<section class="hp-catgrid" aria-label="From our sections"><div class="wrap"><div class="hp-catgrid-list hp-catgrid--${gridItems.length}">${gridItems.map(([label, s]) => `<article class="hp-card hp-card--cat">
            <div class="hp-catpic">${picture(s, "hp-pic--169", 480, 270, [320, 480, 640], "(max-width: 767px) 100vw, (max-width: 1279px) 33vw, 16vw")}<span class="hp-catlabel">${esc(label)}</span></div>
            <h3 class="hp-h hp-h--cat"><a href="${esc(s.url)}">${esc(s.title)}</a></h3>
          </article>`).join("")}</div></div></section>` : "";

    // ---- B3 Explore More on IMMA News: the four signature editorial strands ----
    const EXPLORE = [["Today in History", "Key events that happened on this day in the past.", "/history/today-in-history/", "calendarLg"],
      ["Before They Became Famous", "The early lives of remarkable people.", "/history/before-they-became-famous/", "users"],
      ["IMMA Living", "Homes, family, wellness and everyday inspiration.", "/news/living/", "house"],
      ["IMMA Style", "Fashion, beauty and modern African elegance.", "/news/style/", "shirt"]];
    const exploreHtml = `<section class="hp-explore" aria-labelledby="h-explore"><div class="wrap hp-explore-in">
        <h2 id="h-explore"><span>Explore More on</span> IMMA News</h2>
        <ul>${EXPLORE.map(([t, d, u, i]) => `<li><a href="${u}">${FI[i]}<span><b>${esc(t)}</b><small>${esc(d)}</small></span></a></li>`).join("")}</ul>
      </div></section>`;

    // ---- C More News: stories not shown above, plus Most read and the sidebar adverts ----
    const latest = news.filter((s) => !used.has(s)).slice(0, 6);
    const latestHtml = hidden.has("latest") ? "" : `<section class="hp-latest" data-section="latest" aria-labelledby="h-more"><div class="wrap">
        ${head("more", "More News", "/news/", "View all news")}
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
    const newsHtml = desks.length && !hidden.has("news") ?`<section class="hp-news" data-section="news" aria-labelledby="h-news"><div class="wrap">
        ${head("news", "News", "/news/", "Explore News", { dek: "Kenya, Africa and the world, reported clearly." })}
        <div class="hp-desks hp-desks--${Math.min(desks.length, 4)}">${desks.map((d) => `<section class="hp-desk" data-section="${d.key}" aria-labelledby="h-${d.key}">
            <h3 class="hp-desk-h" id="h-${d.key}"><a href="${esc(d.path)}">${esc(d.name)}</a></h3>
            ${card(d.list[0], { kicker: sectionLabel(d.list[0]) !== d.name, size: [480, 360], widths: [240, 320, 480, 720], sizes: "(max-width: 700px) 120px, 25vw" })}
            ${d.list.length > 1 ? `<ul class="hp-desk-more">${d.list.slice(1, 3).map((s) => `<li><a href="${esc(s.url)}">${esc(s.title)}</a> <time datetime="${esc(s.date)}">${esc(shortDate(s.date))}</time></li>`).join("")}</ul>` : ""}
          </section>`).join("")}</div>
      </div></section>` : "";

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
        `<div class="wrap hp-phone-only">${panelHtml("-m")}</div>`, gridHtml, `<div class="wrap hp-phone-only">${sideHtml("-m")}</div>`, exploreHtml].concat(blockOrder(settings, priority).map((k) => ({ latest: latestHtml, news: newsHtml, features: featureHtml, lifestyle: lifeHtml, education: eduHtml,
          tih: tihHtml, btbf: btbfHtml, videos: videoHtml, useful: usefulHtml, directory: dirHtml, newsletter: nlHtml })[k]))
        .filter(Boolean).join("\n")
    };
  }

  const api = { render, DEFAULT_ORDER, BLOCKS, BLOCK_NAMES, PRIORITIES, blockOrder, DESK_KEYS, deskOrder, FEATURES, TYPES, HERO, typeOf, tags, sectionLabel };
  if (isNode) module.exports = api;
  else root.IMMA_HOME = api;
})(typeof window !== "undefined" ? window : globalThis);
