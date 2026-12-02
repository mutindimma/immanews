// IMMA News — the shared masthead (utility bar, logo, tagline, section navigation).
// One source for every public page: tools/build_footer.js bakes render() into each page
// between SITE-HEADER markers; in the browser this file adds the live date, Nairobi weather,
// the account menu, search, dark mode and the mobile menu (and keeps any election countdown current).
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
    sun: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>'
  };
  // Small weather icons for the utility bar (Open-Meteo weather codes)
  const WX = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M5 5l1.4 1.4M17.6 17.6 19 19M3 12h2M19 12h2M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    partly: '<path d="M8 4.5v1.5M3.5 9H5M4.8 5.8l1 1M12.2 5.8l-1 1"/><path d="M5.6 11.2A3.5 3.5 0 0 1 11.7 8"/><path d="M8 19h9a4 4 0 0 0 0-8 5 5 0 0 0-9.6 1.6A3.2 3.2 0 0 0 8 19z"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2.2A3 3 0 0 0 7 18z"/>',
    rain: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2.2A3 3 0 0 0 7 15z"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>',
    storm: '<path d="M7 14h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2.2A3 3 0 0 0 7 14z"/><path d="M12.5 15 10.5 19h3l-2 3.5"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>'
  };
  const wxIcon = (code) => {
    const k = code === 0 || code === 1 ? "sun" : code === 2 ? "partly" : code === 3 ? "cloud" : code === 45 || code === 48 ? "fog" : code >= 95 ? "storm" : code >= 51 ? "rain" : "cloud";
    return `<svg class="ut-wx-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${WX[k]}</svg>`;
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
  // Masthead logo on the royal-blue masthead: a recoloured copy (white IMMA, golden-yellow NEWS).
  // The original artwork is unchanged at /images/imma-news-masthead.webp: put that path back to restore it.
  const LOGO = "/images/imma-news-masthead-bold.webp";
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
    // Row 1, utility bar (white): date and Nairobi weather on the left; Advertise, Newsletter,
    // account menu, search and dark mode on the right. Search and the account menu open on demand.
    // Row 2, market bar (light grey, homepage only: shown when markets.js fills it).
    // The election countdown lives in the Kenya column of the homepage (home-render.js).
    return `<div class="ut-bar">
    <div class="wrap ut-inner">
      <div class="ut-left">
        <span class="ut-date" data-today>${esc(longDate(opts.now))}</span>
        <span class="ut-weather" data-weather-mini hidden></span>
      </div>
      <div class="ut-right">
        <a class="ut-link" href="/advertise.html">Advertise</a>
        <a class="ut-link" href="#sf-newsletter" data-newsletter-link>Newsletter</a>
        <div class="ut-pop ut-acct">
          <button type="button" class="ut-icon" data-ut-toggle="ut-acct-menu" aria-expanded="false" aria-controls="ut-acct-menu" aria-label="Account" title="Account">${I.user}</button>
          <div class="ut-panel ut-acct-menu" id="ut-acct-menu" data-ut-panel>
            <p class="ut-acct-who" data-acct-who hidden></p>
            <ul class="ut-acct-list">
              <li data-acct-out><a href="/signin.html">Sign in</a></li>
              <li data-acct-in hidden><a href="/account.html">My account</a></li>
              <li data-acct-in hidden><button type="button" data-acct-signout>Sign out</button></li>
              <li class="ut-acct-small"><a href="/advertise.html">Advertise</a></li>
              <li class="ut-acct-small"><a href="#sf-newsletter" data-newsletter-link>Newsletter</a></li>
            </ul>
          </div>
        </div>
        <div class="ut-pop ut-find">
          <button type="button" class="ut-icon" data-ut-toggle="ut-search" aria-expanded="false" aria-controls="ut-search" aria-label="Search" title="Search">${I.search}</button>
          <form class="ut-panel mh-search ut-search" id="ut-search" data-ut-panel action="/index.html" method="get" role="search">
            <label class="sr-only" for="mh-q">Search IMMA News</label>
            <input id="mh-q" type="search" name="q" placeholder="Search IMMA News" autocomplete="off">
            <button type="submit" class="ut-search-go">Search</button>
          </form>
        </div>
        <button type="button" class="ut-icon ut-theme" data-theme-toggle aria-label="Switch to dark mode" title="Dark mode">${I.moon}</button>
      </div>
    </div>
  </div>
  <div class="mk-bar" data-ut-markets hidden>
    <div class="wrap mk-inner">
      <span class="mk-title" id="mk-title">Markets</span>
      <div class="mk-scroll" tabindex="0" role="region" aria-labelledby="mk-title"><ul class="mk-list" id="markets-list"></ul></div>
      <div class="ut-pop mk-about">
        <button type="button" class="ut-icon mk-info" data-ut-toggle="mk-info-pop" aria-expanded="false" aria-controls="mk-info-pop" aria-label="About this market data" title="About this market data">${I.info}</button>
        <div class="ut-panel mk-pop" id="mk-info-pop" data-ut-panel><p class="mk-pop-h">About this data</p><p id="markets-updated">Loading…</p></div>
      </div>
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

    // Utility pop-overs (account menu, search, market-data information): disclosure buttons.
    // One open at a time; Escape or a click elsewhere closes them and focus returns to the button.
    const toggles = [...document.querySelectorAll("[data-ut-toggle]")];
    const panelOf = (b) => document.getElementById(b.getAttribute("data-ut-toggle"));
    const setPop = (b, open) => {
      const p = panelOf(b); if (!p) return;
      p.classList.toggle("open", open);
      b.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) { const f = p.querySelector("input, a, button"); if (f) setTimeout(() => f.focus(), 0); }
    };
    toggles.forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = b.getAttribute("aria-expanded") !== "true";
        toggles.forEach((o) => { if (o !== b) setPop(o, false); });
        setPop(b, open);
      });
      const pop = b.closest(".ut-pop");
      pop.addEventListener("keydown", (e) => { if (e.key === "Escape" && b.getAttribute("aria-expanded") === "true") { e.stopPropagation(); setPop(b, false); b.focus(); } });
      pop.addEventListener("focusout", (e) => { if (e.relatedTarget && !pop.contains(e.relatedTarget)) setPop(b, false); });
    });
    document.addEventListener("click", (e) => { if (!e.target.closest(".ut-pop")) toggles.forEach((b) => setPop(b, false)); });

    // Account menu: "Sign in" when signed out; name, My account and Sign out when signed in (auth.js)
    const acctBtn = document.querySelector('[data-ut-toggle="ut-acct-menu"]');
    const paintAccount = (u) => {
      const A = window.IMMA_AUTH, who = document.querySelector("[data-acct-who]");
      document.querySelectorAll("[data-acct-in]").forEach((el) => (el.hidden = !u));
      document.querySelectorAll("[data-acct-out]").forEach((el) => (el.hidden = !!u));
      if (!acctBtn) return;
      const name = u && A ? A.displayName(u) : "";
      const pic = u && u.user_metadata && u.user_metadata.avatar_url;
      if (who) { who.hidden = !u; who.innerHTML = u ? `<span>Signed in as</span> <b>${esc(name)}</b>` : ""; }
      acctBtn.innerHTML = pic ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer" width="24" height="24">` : I.user;
      acctBtn.setAttribute("aria-label", u ? `Account: signed in as ${name}` : "Account: sign in");
    };
    const hookAuth = () => { if (window.IMMA_AUTH && window.IMMA_AUTH.onChange) { window.IMMA_AUTH.onChange(paintAccount); return true; } return false; };
    if (!hookAuth()) window.addEventListener("load", hookAuth, { once: true });
    document.querySelectorAll("[data-acct-signout]").forEach((b) => b.addEventListener("click", async () => {
      if (window.IMMA_AUTH) await window.IMMA_AUTH.signOut();
      if (acctBtn) { setPop(acctBtn, false); acctBtn.focus(); }
    }));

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
      } else if (t.headFont === "Playfair Display") {
        // the previous headline font, still self-hosted in fonts/fonts.css
        st.setProperty("--font-head", '"Playfair Display", Georgia, "Times New Roman", serif');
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
      // icon + "Nairobi 25°C"; the conditions are read out to screen readers and shown on hover
      const show = (w) => { box.innerHTML = `${wxIcon(w.c)}<span><span class="ut-wx-city">Nairobi </span>${Math.round(w.t)}°C</span>${w.d ? `<span class="sr-only">, ${esc(w.d)}</span>` : ""}`; box.title = w.d ? `Nairobi: ${w.d}` : ""; box.hidden = false; };
      const CODES = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 80: "Showers", 81: "Showers", 82: "Heavy showers", 95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms" };
      let cached = null;
      try { cached = JSON.parse(sessionStorage.getItem("imma_wx_mini2") || "null"); } catch (e) {}
      if (cached && Date.now() - cached.at < 30 * 60000) show(cached);
      else fetch("https://api.open-meteo.com/v1/forecast?latitude=-1.2864&longitude=36.8172&current=temperature_2m,weather_code&timezone=Africa%2FNairobi")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => { const w = { t: j.current.temperature_2m, c: j.current.weather_code, d: CODES[j.current.weather_code] || "", at: Date.now() }; show(w); try { sessionStorage.setItem("imma_wx_mini2", JSON.stringify(w)); } catch (e) {} })
        .catch(() => {});
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
