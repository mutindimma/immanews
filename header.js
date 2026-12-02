// IMMA News — the shared masthead (utility bar, logo, tagline, section navigation).
// One source for every public page: tools/build_footer.js bakes render() into each page
// between SITE-HEADER markers; in the browser this file adds the live date, Nairobi weather,
// the election countdown, dark mode and the mobile menu.
(function (root) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ELECTION = Date.UTC(2027, 7, 10);   // Tuesday 10 August 2027 (IEBC)
  const nairobi = (d = new Date()) => new Date(d.getTime() + 3 * 3600 * 1000);
  const longDate = (d = new Date()) => nairobi(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const daysToElection = (d = new Date()) => { const n = nairobi(d); return Math.round((ELECTION - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86400000); };

  const I = {
    search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
  };

  // Main navigation: Home · News · Lifestyle · Education · Business Directory.
  // Each pillar opens a dropdown of its sections (taxonomy.js). A section is listed only when
  // it has published articles (the build passes the categories that have stories).
  const TAX = typeof module === "object" && module.exports ? require("./taxonomy.js") : null;
  function navItems(categories) {
    const pillars = TAX ? TAX.PILLARS.map((p) => ({
      name: p.name, path: p.path, key: p.key, dek: p.dek,
      links: TAX.activeSubs(p, categories).map((s) => [s.name, s.path]).concat(
        p.key === "education" ? [["Today in History", "/history/today-in-history/"], ["Before They Became Famous", "/history/before-they-became-famous/"]] : []),
      extras: p.extras
    })) : [];
    return { pillars, tail: [["Business Directory", "/business-directory/"]] };
  }
  // Masthead logo. Redesign preview: the recoloured copy (cobalt IMMA, scarlet NEWS).
  // The original artwork is unchanged at /images/imma-news-masthead.webp: put that path back to restore it.
  const LOGO = "/images/imma-news-masthead-cobalt.webp";
  const CHEVRON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  function navHtml(nav) {
    const pillar = (p) => {
      const paths = [p.path].concat(p.links.map(([, u]) => u), p.extras.map(([, u]) => u)).join(" ");
      return `<li class="mh-dd" data-dd data-paths="${esc(paths)}">
          <a class="mh-dd-link" href="${p.path}">${esc(p.name)}</a><button type="button" class="mh-dd-btn" aria-expanded="false" aria-controls="mh-dd-${p.key}"><span class="sr-only">${esc(p.name)} sections</span>${CHEVRON}</button>
          <div class="mh-dd-panel" id="mh-dd-${p.key}">
            <p class="mh-dd-dek">${esc(p.dek)}</p>
            <ul class="mh-dd-list">${p.links.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join("")}</ul>
            ${p.extras.length ? `<ul class="mh-dd-extra">${p.extras.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join("")}</ul>` : ""}
            <a class="mh-dd-all" href="${p.path}">All ${esc(p.name)} <span aria-hidden="true">→</span></a>
          </div>
        </li>`;
    };
    return `<ul class="wrap mh-top"><li><a href="/">Home</a></li>${nav.pillars.map(pillar).join("")}${nav.tail.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join("")}</ul>`;
  }

  function render(opts = {}) {
    const days = daysToElection(opts.now);
    const nav = navItems(opts.categories);
    // Utility bar: date, weather, election countdown, markets (homepage, filled by markets.js),
    // links, search and dark mode. On phones the secondary items fold behind "More".
    return `<div class="ut-bar">
    <div class="wrap ut-inner">
      <span class="ut-date" data-today>${esc(longDate(opts.now))}</span>
      <button type="button" class="ut-more" data-ut-more aria-expanded="false" aria-controls="ut-extra"><span>More</span>${CHEVRON}</button>
      <div class="ut-extra" id="ut-extra">
        <span class="ut-weather" data-weather-mini hidden></span>
        <a class="ut-election" href="https://www.iebc.or.ke/" target="_blank" rel="noopener" title="Kenya General Election: Tuesday 10 August 2027 (IEBC)"><span class="ut-flag" aria-hidden="true"><i></i><i></i><i></i></span>Elections 2027 <b data-election-days>${days > 0 ? days : ""}</b> <span data-election-label>${days > 1 ? "days to go" : ""}</span></a>
        <span class="ut-links">
          <a href="/advertise.html">Advertise</a>
          <a href="#sf-newsletter" data-newsletter-link>Newsletter</a>
          <a href="/signin.html" data-auth-link>Sign in</a>
        </span>
        <form class="mh-search ut-search" action="/index.html" method="get" role="search">
          <label class="sr-only" for="mh-q">Search IMMA News</label>
          <input id="mh-q" type="search" name="q" placeholder="Search IMMA News" autocomplete="off">
          <button type="submit" aria-label="Search">${I.search}</button>
        </form>
        <div class="ut-markets" data-ut-markets hidden><span class="ut-mk-title">Markets</span><ul id="markets-list"></ul><span class="ut-mk-src" id="markets-updated"></span></div>
      </div>
      <button type="button" class="ut-theme" data-theme-toggle aria-label="Switch to dark mode" title="Dark mode">${I.moon}</button>
    </div>
  </div>
  <header class="masthead" id="top">
    <div class="wrap mh-inner">
      <div class="mh-left">
        <button type="button" class="mh-menu" data-menu aria-expanded="false" aria-controls="site-nav" aria-label="Sections menu">${I.menu}<span>Sections</span></button>
        <p class="mh-motto">Rooted in Africa.<br>Connected to the World.</p>
      </div>
      <div class="mh-center">
        <a class="mh-logo" href="/" aria-label="IMMA News home">
          <img class="logo-light" src="${LOGO}" alt="IMMA News" width="219" height="160">
          <img class="logo-dark" src="/images/imma-news-masthead-reverse.webp" alt="" width="219" height="160">
        </a>
        <p class="mh-tagline">Inform<span>.</span> Inspire<span>.</span> Educate<span>.</span></p>
      </div>
      <div class="mh-right">
        <a class="mh-subscribe" href="#sf-newsletter" data-newsletter-link>Subscribe</a>
      </div>
    </div>
    <nav class="mh-nav" id="site-nav" aria-label="Main">
      ${navHtml(nav)}
    </nav>
  </header>`;
  }

  // Runs in <head> before the page paints, so dark mode does not flash
  const THEME_BOOT = "(function(){document.documentElement.classList.add('js');try{var t=localStorage.getItem('imma_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}})();";

  const api = { render, navItems, longDate, daysToElection, THEME_BOOT };
  if (typeof module === "object" && module.exports) { module.exports = api; return; }
  root.IMMA_HEADER = api;

  // ---------- Browser behaviour ----------
  const ready = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn) : fn());
  ready(() => {
    const small = matchMedia("(max-width: 560px)").matches;
    const shortDate = nairobi().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    document.querySelectorAll("[data-today]").forEach((el) => (el.textContent = small && el.closest(".ut-bar") ? shortDate : longDate()));
    const days = daysToElection();
    document.querySelectorAll("[data-election-days]").forEach((el) => (el.textContent = days > 0 ? days.toLocaleString("en-KE") : days === 0 ? "Today" : ""));
    document.querySelectorAll("[data-election-label]").forEach((el) => (el.textContent = days > 1 ? "days to go" : days === 1 ? "day to go" : days === 0 ? "Election Day" : "Kenya has voted"));

    // Dark mode: the reader's explicit choice wins over the device setting
    const html = document.documentElement;
    const isDark = () => html.getAttribute("data-theme") === "dark" || (!html.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
    const paintToggle = () => document.querySelectorAll("[data-theme-toggle]").forEach((b) => {
      b.innerHTML = isDark() ? I.sun : I.moon;
      b.setAttribute("aria-label", isDark() ? "Switch to light mode" : "Switch to dark mode");
      b.title = isDark() ? "Light mode" : "Dark mode";
    });
    paintToggle();
    document.querySelectorAll("[data-theme-toggle]").forEach((b) => b.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      html.setAttribute("data-theme", next);
      try { localStorage.setItem("imma_theme", next); } catch (e) {}
      paintToggle();
    }));

    // Phones: the secondary utilities (weather, election, links, search, markets) open under "More"
    const more = document.querySelector("[data-ut-more]"), extra = document.getElementById("ut-extra");
    if (more && extra) more.addEventListener("click", () => {
      const open = extra.classList.toggle("open");
      more.setAttribute("aria-expanded", open ? "true" : "false");
    });

    // Mobile section menu
    const menu =document.querySelector("[data-menu]"), nav = document.getElementById("site-nav");
    if (menu && nav) {
      menu.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        menu.setAttribute("aria-expanded", open ? "true" : "false");
      });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) { nav.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); menu.focus(); } });
    }
    // Current section: the pillar is highlighted, and the exact section inside its dropdown
    const here = location.pathname.replace(/index\.html$/, "");
    const within = (u) => u === here || (u !== "/" && u.endsWith("/") && here.startsWith(u)) || (u.endsWith(".html") && here === u);
    document.querySelectorAll(".mh-nav .mh-top > li > a:not(.mh-dd-link)").forEach((a) => { if (a.getAttribute("href") === here || (a.getAttribute("href") !== "/" && within(a.getAttribute("href")))) a.setAttribute("aria-current", "page"); });
    // The pillar whose matching path is the most specific wins (e.g. /news/health/ is Lifestyle, not News)
    let best = null, bestLen = 0;
    document.querySelectorAll(".mh-dd").forEach((li) => {
      (li.dataset.paths || "").split(" ").filter(within).forEach((u) => { if (u.length > bestLen) { best = li; bestLen = u.length; } });
      li.querySelectorAll(".mh-dd-panel a").forEach((a) => { if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page"); });
    });
    if (best) { const l = best.querySelector(".mh-dd-link"); l.setAttribute("aria-current", here === l.getAttribute("href") ? "page" : "true"); }

    // Dropdowns (disclosure pattern): the chevron button opens and closes a pillar's sections.
    // Mouse users also get them on hover (CSS). Escape closes and returns focus to the button;
    // moving focus or clicking elsewhere closes them. On phones they become an accordion.
    const dds = [...document.querySelectorAll("[data-dd]")];
    const setOpen = (li, open) => {
      li.classList.toggle("is-open", open);
      const b = li.querySelector(".mh-dd-btn"); if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
    };
    dds.forEach((li) => {
      const btn = li.querySelector(".mh-dd-btn");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = !li.classList.contains("is-open");
        dds.forEach((o) => { if (o !== li) setOpen(o, false); });
        setOpen(li, open);
      });
      li.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && li.classList.contains("is-open")) { e.stopPropagation(); setOpen(li, false); btn.focus(); }
        if (e.key === "ArrowDown" && e.target === btn) { e.preventDefault(); setOpen(li, true); const f = li.querySelector(".mh-dd-panel a"); if (f) f.focus(); }
      });
      li.addEventListener("focusout", (e) => { if (!li.contains(e.relatedTarget) && !matchMedia("(max-width: 900px)").matches) setOpen(li, false); });
    });
    document.addEventListener("click", (e) => { if (!e.target.closest("[data-dd]") && !matchMedia("(max-width: 900px)").matches) dds.forEach((li) => setOpen(li, false)); });

    // Newsletter links go to the footer sign-up (on every page)
    document.querySelectorAll("[data-newsletter-link]").forEach((a) => a.addEventListener("click", (e) => {
      // the visible sign-up: The IMMA Edit on the homepage (where the footer form is hidden), otherwise the footer's
      const f = [...document.querySelectorAll("#nl-email, #sf-email, .sf-news input[type=email]")].find((x) => x.getClientRects().length);
      if (!f) { a.href = "/#sf-newsletter"; return; }
      e.preventDefault(); f.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => f.focus({ preventScroll: true }), 400);
    }));
    // Search box keeps the current query
    const q = new URLSearchParams(location.search).get("q");
    if (q) document.querySelectorAll(".mh-search input").forEach((i) => (i.value = q));

    // Theme chosen by administrators (colours and headline font), cached for an hour
    const applyTheme = (t) => {
      if (!t) return;
      const st = html.style;
      if (/^#[0-9a-f]{6}$/i.test(t.navy || "")) st.setProperty("--navy", t.navy); else st.removeProperty("--navy");
      if (/^#[0-9a-f]{6}$/i.test(t.gold || "")) st.setProperty("--gold", t.gold); else st.removeProperty("--gold");
      if (t.headFont === "Libre Baskerville") {
        if (!document.getElementById("imma-head-font")) {
          const l = document.createElement("link"); l.id = "imma-head-font"; l.rel = "stylesheet";
          l.href = "https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&display=swap";
          document.head.appendChild(l);
        }
        st.setProperty("--font-head", '"Libre Baskerville", Georgia, "Times New Roman", serif');
      } else st.removeProperty("--font-head");
    };
    let theme = null;
    try { theme = JSON.parse(localStorage.getItem("imma_theme_v1") || "null"); } catch (e) {}
    if (theme) applyTheme(theme.value);
    const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : null;
    if (cfg && cfg.url && (!theme || Date.now() - theme.at > 3600000)) {
      fetch(`${cfg.url}/rest/v1/site_settings?key=eq.theme&select=value`, { headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey } })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((rows) => { const v = (rows[0] && rows[0].value) || {}; applyTheme(v); try { localStorage.setItem("imma_theme_v1", JSON.stringify({ value: v, at: Date.now() })); } catch (e) {} })
        .catch(() => {});
    }

    // Nairobi weather (Open-Meteo, free, no key). Cached for 30 minutes; nothing shown if it fails.
    const box = document.querySelector("[data-weather-mini]");
    if (box) {
      const show = (w) => { box.textContent = `Nairobi ${Math.round(w.t)}°C${w.d ? " · " + w.d : ""}`; box.hidden = false; };
      const CODES = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 80: "Showers", 81: "Showers", 82: "Heavy showers", 95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms" };
      let cached = null;
      try { cached = JSON.parse(sessionStorage.getItem("imma_wx_mini") || "null"); } catch (e) {}
      if (cached && Date.now() - cached.at < 30 * 60000) show(cached);
      else fetch("https://api.open-meteo.com/v1/forecast?latitude=-1.2864&longitude=36.8172&current=temperature_2m,weather_code&timezone=Africa%2FNairobi")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => { const w = { t: j.current.temperature_2m, d: CODES[j.current.weather_code] || "", at: Date.now() }; show(w); try { sessionStorage.setItem("imma_wx_mini", JSON.stringify(w)); } catch (e) {} })
        .catch(() => {});
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
