// IMMA News — TODAY IN HISTORY ("The past is never forgotten.")
// One renderer for the daily History & Heritage editions, used in two places:
//   * tools/build_articles.js writes every published edition as a real page (and the homepage band);
//   * in the browser it keeps the homepage band on the newest published edition (Nairobi time)
//     and shows editions published since the last site build on /history/today-in-history/edition.html.
// Editions live in Supabase (public.history_editions). Readers only ever receive editions that are
// published and whose date has arrived in Nairobi; nothing is written or invented here.
(function (root) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const BASE = "/history/today-in-history/";
  const TAGLINE = "The past is never forgotten.";
  // The standard order of an edition; a section with no events is not shown at all.
  const ORDER = ["lead", "kenya", "africa", "world", "born", "remembering", "didyouknow"];
  const LABELS = { lead: "Lead story", kenya: "Kenya on this day", africa: "Africa on this day", world: "Around the world",
    born: "Born on this day", remembering: "Remembering", didyouknow: "Did you know?" };
  const PERIODS = [[-1e9, 1499, "Before 1500"], [1500, 1799, "1500–1799"], [1800, 1899, "1800s"], [1900, 1959, "1900–1959"], [1960, 1999, "1960–1999"], [2000, 1e9, "2000 onwards"]];
  const periodOf = (y) => { const n = parseInt(y, 10); if (!isFinite(n)) return ""; const p = PERIODS.find(([a, b]) => n >= a && n <= b); return p ? p[2] : ""; };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const parts = (d) => { const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number); return { y, m, d: dd, wd: new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }; };
  const dayMonth = (d) => { const p = parts(d); return `${p.d} ${MONTHS[p.m - 1]}`; };
  const longDate = (d) => { const p = parts(d); return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`; };
  const fullDate = (d) => { const p = parts(d); return `${DAYS[p.wd]}, ${p.d} ${MONTHS[p.m - 1]} ${p.y}`; };
  // Today's date in Nairobi as YYYY-MM-DD (East Africa Time, UTC+3, no daylight saving)
  const nairobiToday = (now) => new Date((now ? now.getTime() : Date.now()) + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const url = (ed) => BASE + ed.slug + "/";
  const editionNo = (ed) => ed.edition_no ? String(ed.edition_no).padStart(3, "0") : "";

  // A small, safe Markdown subset: paragraphs, "- " lists, **bold**, *italic*, [links](https://…)
  function inline(t) {
    return esc(t)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (m, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ""}>${a}</a>`)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  }
  function md(src) {
    return String(src || "").replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
      const lines = b.split("\n");
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      return `<p>${inline(lines.join(" "))}</p>`;
    }).join("\n");
  }
  const plain = (src) => String(src || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_#>]/g, "").replace(/\s+/g, " ").trim();

  // Photographs: { src, alt, caption, credit, source, licence, licenceUrl, portrait, small }
  const SET = /^\/images\/stories\/([a-z0-9-]+)-(480|800|1200|1600)\.webp$/;
  function figure(im, cls) {
    if (!im || !im.src) return "";
    const m = SET.exec(im.src);
    const src = m ? `/images/stories/${m[1]}-1200.webp` : im.src;
    const set = m ? ` srcset="${[480, 800, 1200, 1600].map((w) => `/images/stories/${m[1]}-${w}.webp ${w}w`).join(", ")}" sizes="(max-width: 860px) 100vw, 720px"` : "";
    const credit = im.credit ? `<span class="tih-credit">${im.creditPrefix || "Image"}: ${esc(im.credit)}${im.source ? `, <a href="${esc(im.source)}" target="_blank" rel="noopener">source</a>` : ""}${im.licence ? `. ${im.licenceUrl ? `<a href="${esc(im.licenceUrl)}" target="_blank" rel="noopener license">${esc(im.licence)}</a>` : esc(im.licence)}` : ""}.</span>` : "";
    return `<figure class="tih-fig${im.portrait ? " tih-fig--portrait" : ""}${im.small ? " tih-fig--small" : ""}${cls ? " " + cls : ""}">
          <img src="${esc(src)}"${set} alt="${esc(im.alt || "")}"${im.width ? ` width="${im.width}" height="${im.height}"` : ""} loading="lazy" decoding="async">
          <figcaption>${im.caption ? `<span class="tih-cap">${esc(im.caption)}</span>` : ""}${credit}</figcaption>
        </figure>`;
  }

  const sectionsOf = (ed) => (ed.sections || []).filter((s) => s && ORDER.includes(s.type) && (s.events || []).some((e) => e && (e.title || e.body)))
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  const leadOf = (ed) => { const s = sectionsOf(ed); const l = s.find((x) => x.type === "lead") || s[0]; return l ? { section: l, event: l.events[0] } : null; };

  // Every event of an edition, for search and filters
  function events(ed) {
    const out = [];
    sectionsOf(ed).forEach((s) => (s.events || []).forEach((e, i) => out.push({
      year: e.year || "", title: e.title || s.heading || "", country: e.country || "", topic: e.topic || "",
      period: periodOf(e.year), section: s.type, sectionLabel: s.type === "lead" ? (e.label || LABELS.lead) : LABELS[s.type],
      anchor: `ev-${s.type}-${i + 1}`, edition: ed.slug, date: ed.edition_date, url: url(ed) + `#ev-${s.type}-${i + 1}`
    })));
    return out;
  }

  // The edition itself: lead story, then the timeline sections, then the closing words
  // Typographic cover (used when no cleared photograph is available): { date: "29 November 1929", line: "…" }
  function cover(ed) {
    const c = ed.cover;
    if (!c || !c.date) return "";
    return `<div class="tih-cover" role="img" aria-label="${esc(c.date + (c.line ? ": " + c.line : ""))}">
        <p class="tih-cover-kicker">Today in History</p>
        <p class="tih-cover-date">${esc(c.date)}</p>
        ${c.line ? `<p class="tih-cover-line">${esc(c.line)}</p>` : ""}
        <p class="tih-cover-tag">${TAGLINE}</p>
      </div>`;
  }
  function renderBody(ed) {
    return cover(ed) + sectionsOf(ed).map((s) => {
      const label = LABELS[s.type];
      if (s.type === "lead") {
        const e = s.events[0];
        return `<section class="tih-sec tih-lead" aria-labelledby="h-lead" id="ev-lead-1">
        <p class="tih-sec-label">${esc(e.label || label)}</p>
        <div class="tih-lead-head">${e.year ? `<span class="tih-year tih-year--lead">${esc(e.year)}</span>` : ""}<h2 id="h-lead">${esc(s.heading || e.title)}</h2></div>
        ${figure(e.image, "tih-fig--lead")}
        <div class="tih-prose">${md(e.body)}</div>
      </section>`;
      }
      if (s.type === "didyouknow") {
        return `<section class="tih-sec tih-dyk" aria-labelledby="h-${s.type}">
        <h2 id="h-${s.type}">${esc(s.heading || label)}</h2>
        ${s.events.map((e, i) => `<div class="tih-dyk-item" id="ev-${s.type}-${i + 1}">${e.title ? `<h3>${esc(e.title)}</h3>` : ""}${figure(e.image)}<div class="tih-prose">${md(e.body)}</div></div>`).join("")}
      </section>`;
      }
      return `<section class="tih-sec tih-sec--${s.type}" aria-labelledby="h-${s.type}">
        <h2 id="h-${s.type}">${esc(s.heading || label)}</h2>
        <ol class="tih-timeline">${s.events.map((e, i) => `
          <li class="tih-event" id="ev-${s.type}-${i + 1}">
            <span class="tih-year">${esc(e.year || "")}</span>
            <div class="tih-event-body">
              ${e.title ? `<h3>${esc(e.title)}</h3>` : ""}
              ${figure(e.image)}
              <div class="tih-prose">${md(e.body)}</div>
            </div>
          </li>`).join("")}
        </ol>
      </section>`;
    }).join("\n") + (ed.closing ? `\n      <div class="tih-closing">${md(ed.closing)}</div>` : "");
  }

  function sourcesList(ed) {
    const list = (ed.sources || []).filter((x) => x && x.name);
    if (!list.length) return "";
    return `<ol class="tih-sources">${list.map((x) => `
          <li>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}${x.publisher || x.date ? ` <span class="src-meta">${esc([x.publisher, x.date ? longDate(x.date) : ""].filter(Boolean).join(", "))}</span>` : ""}${x.note ? ` <span class="src-tag">${esc(x.note)}</span>` : ""}</li>`).join("")}
        </ol>`;
  }

  // Homepage band: today's date, the featured event and photograph, three more events, two links
  // Homepage section (2026 design): a large calendar date, the day's lead story and "Also on this day"
  function teaser(ed, today) {
    if (!ed) return `<section class="tih-band" data-section="tih" data-tih-home hidden></section>`;
    const isToday = ed.edition_date === (today || nairobiToday());
    const lead = leadOf(ed);
    const more = events(ed).filter((e) => e.section !== "lead" && e.title).slice(0, 3);
    const e = lead && lead.event;
    const im = e && e.image && e.image.src ? e.image : null;
    const m = im && SET.exec(im.src);
    const p = parts(ed.edition_date);
    const pic = im ? `<div class="tih-band-img"><img src="${esc(m ? `/images/stories/${m[1]}-800.webp` : im.src)}" alt="${esc(im.alt || "")}" width="640" height="480" loading="lazy" decoding="async"></div>` : "";
    return `<section class="tih-band" data-section="tih" data-tih-home data-slug="${esc(ed.slug)}" aria-labelledby="h-tih"><div class="wrap">
      <div class="tih-band-head"><h2 id="h-tih">Today in History</h2><a href="${BASE}">Explore the archive <span aria-hidden="true">→</span></a></div>
      <div class="tih-band-grid${more.length ? "" : " tih-band-grid--two"}">
        <p class="tih-band-cal"><time datetime="${esc(ed.edition_date)}"><b>${p.d}</b><span>${MONTHS[p.m - 1]}</span></time><small>${isToday ? "Today's edition" : "Latest edition · " + p.y}</small></p>
        <article class="tih-band-lead">
          ${pic}
          <div class="tih-band-body">
            ${e && e.year ? `<p class="tih-band-year">${esc(e.year)}</p>` : ""}
            <h3><a href="${esc(url(ed))}">${esc(lead ? lead.section.heading || e.title : ed.title)}</a></h3>
            <p class="dek">${esc(ed.dek || plain(e && e.body).slice(0, 220))}</p>
            ${im && im.credit ? `<p class="tih-band-credit">Image: ${esc(im.credit)}</p>` : ""}
            <p class="tih-band-links"><a class="tih-band-read" href="${esc(url(ed))}">Read more<span class="sr-only">: ${esc(ed.title)}</span> <span aria-hidden="true">→</span></a></p>
          </div>
        </article>
        ${more.length ? `<div class="tih-band-also"><h3 class="tih-also-h">Also on this day</h3><ol class="tih-band-more">${more.map((x) => `<li><span class="tih-year">${esc(x.year)}</span><a href="${esc(x.url)}">${esc(x.title)}</a></li>`).join("")}</ol></div>` : ""}
      </div>
    </div></section>`;
  }

  // Compact "Today in History" strip for the top of the homepage (under the top stories)
  function strip(ed, today) {
    if (!ed) return `<section class="tih-strip" data-tih-strip hidden></section>`;
    const isToday = ed.edition_date === (today || nairobiToday());
    const lead = leadOf(ed);
    const e = lead && lead.event;
    const title = lead ? lead.section.heading || e.title : ed.title;
    return `<section class="tih-strip" data-tih-strip data-slug="${esc(ed.slug)}" aria-label="Today in History">
        <a class="tih-strip-link" href="${esc(url(ed))}">
          <span class="tih-strip-label"><b>Today in History</b> <time datetime="${esc(ed.edition_date)}">${isToday ? esc(dayMonth(ed.edition_date)) : "Latest edition · " + esc(longDate(ed.edition_date))}</time></span>
          <span class="tih-strip-main">${e && e.year ? `<span class="tih-strip-year">${esc(e.year)}</span>` : ""}<span class="tih-strip-title">${esc(title)}</span></span>
          <span class="tih-strip-cta">Read ${isToday ? "today's" : "the latest"} edition <span aria-hidden="true">→</span></span>
        </a>
      </section>`;
  }

  const api = { ORDER, LABELS, PERIODS, TAGLINE, BASE, periodOf, dayMonth, longDate, fullDate, nairobiToday, url, editionNo, md, inline, plain, figure,
    sectionsOf, leadOf, events, renderBody, sourcesList, teaser, strip, esc };
  if (typeof module === "object" && module.exports) { module.exports = api; return; }
  root.IMMA_TIH = api;

  // ---------- browser ----------
  const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : root.SUPABASE;   // config.js
  const COLS = "*";
  api.fetchEditions = function (query) {
    if (!cfg || !cfg.url || !cfg.anonKey) return Promise.resolve(null);
    return fetch(`${cfg.url}/rest/v1/history_editions?select=${COLS}&${query}`, { headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey } })
      .then((r) => r.ok ? r.json() : null).catch(() => null);
  };
  function homeBand() {
    const box = document.querySelector("[data-tih-home]");
    if (!box) return;
    // The newest edition readers may see (Supabase only returns published editions dated up to today in Nairobi)
    api.fetchEditions("order=edition_date.desc&limit=1").then((rows) => {
      const ed = rows && rows[0];
      if (!ed) return;   // nothing published yet: the band stays hidden (nothing is ever made up)
      const tmp = document.createElement("div"); tmp.innerHTML = teaser(ed);
      box.replaceWith(tmp.firstElementChild);
      const s = document.querySelector("[data-tih-strip]");
      if (s) { tmp.innerHTML = strip(ed); s.replaceWith(tmp.firstElementChild); }
    });
  }
  // /history/today-in-history/edition.html?s=<slug>: an edition published since the last site build
  function livePage() {
    const box = document.querySelector("[data-tih-live]");
    if (!box) return;
    const slug = (new URLSearchParams(location.search).get("s") || "").toLowerCase();
    const show = (html) => { box.innerHTML = html; };
    if (!/^[a-z0-9-]{3,120}$/.test(slug)) { show(`<p class="tih-empty">This edition could not be found. <a href="${BASE}">Explore the archive</a>.</p>`); return; }
    api.fetchEditions("slug=eq." + encodeURIComponent(slug) + "&limit=1").then((rows) => {
      const ed = rows && rows[0];
      if (!ed) { show(`<p class="tih-empty">This edition is not available. It may not be published yet. <a href="${BASE}">Explore the archive</a>.</p>`); return; }
      document.title = (ed.seo_title || ed.title) + " | IMMA News";
      show(`<header class="tih-masthead">
        <p class="tih-kicker"><a href="${BASE}">Today in History</a>${ed.edition_no ? ` <i>·</i> Edition ${esc(editionNo(ed))}` : ""}</p>
        <p class="tih-dateline"><time datetime="${esc(ed.edition_date)}">${esc(fullDate(ed.edition_date))}</time></p>
        <h1>${esc(ed.title)}</h1>
        ${ed.dek ? `<p class="tih-dek">${esc(ed.dek)}</p>` : ""}
      </header>
      <div class="tih-body">${renderBody(ed)}</div>
      ${(ed.sources || []).length ? `<section class="bf-sources tih-refs" aria-labelledby="src-title"><h2 id="src-title">Sources and historical references</h2>${sourcesList(ed)}</section>` : ""}`);
    });
  }
  // The homepage may be redrawn by script.js (administrators' layout settings), so check again afterwards
  const start = () => { homeBand(); livePage(); setTimeout(homeBand, 2500); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(typeof window !== "undefined" ? window : globalThis);
