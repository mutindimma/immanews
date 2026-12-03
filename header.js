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

  // ---------- 2027 redesign: icons, primary navigation, drawer, bottom bar ----------
  // Icons: 24px grid, 1.8px stroke, round caps (Lucide-style; Lucide is ISC-licensed). Kenya flag and
  // Africa silhouette are original IMMA News drawings.
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    africa: '<path d="M9.2 2.8c1.5-.5 3.3-.2 4.7.5 1 .5 1.4 1.6 2.4 2 .9.4 2.2.1 2.9.9.5.6.1 1.6.6 2.2.8.9 2.3 1.1 2.4 2.4.1 1.2-1.2 1.9-1.9 2.8-.9 1.1-1 2.7-1.9 3.8-.8 1-2.2 1.3-3 2.3-.6.8-.6 2-1.5 2.4-.9.4-1.9-.3-2.4-1.1-.6-.9-.5-2.1-.9-3.1-.4-1.1-1.4-1.9-1.6-3-.2-1 .4-2.1-.1-3-.5-.8-1.7-.8-2.4-1.4-1-.8-1.9-2.1-1.8-3.4.1-1.3 1.2-2.2 2-3.2.6-.8 1.3-1.6 2.5-2z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    chart: '<path d="M3 21h18"/><path d="M6 17v-4M10 17v-7M14 17v-5M18 17V7"/><path d="m4 9 5-4 4 3 7-5"/>',
    sports: '<circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-1.5 4.5h-5L8 10z"/><path d="M12 7V3.2M16 10l3.6-1.2M14.5 14.5l2.2 3.2M9.5 14.5l-2.2 3.2M8 10 4.4 8.8"/>',
    lifestyle: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 2.5c0 1.5-1 1.5-1 3M12 2.5c0 1.5-1 1.5-1 3"/>',
    education: '<path d="M2 9 12 4l10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/><path d="M22 9v6"/>',
    history: '<path d="M3 21h18"/><path d="M4 18h16"/><path d="M5 18V9M9.5 18V9M14.5 18V9M19 18V9"/><path d="M2.5 9 12 3l9.5 6z"/>',
    store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3"/><path d="M5 12v9h14v-9"/><path d="M10 21v-5h4v5"/>',
    megaphone: '<path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="m3.5 6 8.5 7 8.5-7"/>',
    notice: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 12h7M9 16h7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    phone: '<path d="M5 3h3l2 5-2.5 1.5a11 11 0 0 0 5 5L14 12l5 2v3a2 2 0 0 1-2 2A14 14 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    news: '<path d="M4 5h13v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v10a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 17h4"/>',
    play: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14a5 5 0 0 1 5.5 5"/>',
    house: '<path d="M3 11 12 3.5 21 11"/><path d="M5.5 9V20.5h13V9"/><path d="M10 20.5V14h4v6.5"/>',
    shirt: '<path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c0 2-2 3-4 3S8 5 8 3z"/>',
    whatsapp: '<path d="M4 20l1.2-3.8A8 8 0 1 1 8 19z"/><path d="M9 8.5c0 3 2.5 6.3 6 6.5l1.2-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/>'
  };
  const ico = (k, s = 22, cls = "") => `<svg class="ico${cls ? " " + cls : ""}" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
  // Kenya flag (simplified, for the Kenya menu item)
  const FLAG = '<svg class="ico ico-flag" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#000"/><rect y="5" width="24" height="6" fill="#fff"/><rect y="6" width="24" height="4" fill="#BB0000"/><rect y="11" width="24" height="5" fill="#006600"/><path d="M12 2.5c1.6 1.6 1.6 9.4 0 11-1.6-1.6-1.6-9.4 0-11z" fill="#BB0000" stroke="#fff" stroke-width=".7"/></svg>';
  // Primary navigation (desktop bar and mobile drawer). A sub-section with a `cat` is listed only
  // when that category has published articles; Kenya's own section is always listed.
  const NAV = [
    { name: "Home", path: "/", icon: "home" },
    { name: "Kenya", path: "/news/kenya/", icon: "kenya", subs: [["Kenya news", "/news/kenya/"], ["Nairobi", "/news/nairobi/", "Nairobi"], ["Politics", "/news/politics/", "Politics"]] },
    { name: "Africa", path: "/news/africa/", icon: "africa" },
    { name: "World", path: "/news/world/", icon: "globe" },
    { name: "Business", path: "/news/business/", icon: "chart", subs: [["Business & Economy", "/news/business/"], ["Technology", "/news/technology/", "Technology"], ["Business Directory", "/business-directory/"]] },
    { name: "Sports", path: "/news/sports/", icon: "sports" },
    { name: "Lifestyle", path: "/lifestyle/", icon: "lifestyle", subs: [["All Lifestyle", "/lifestyle/"], ["IMMA Living", "/news/living/", "IMMA Living"], ["IMMA Style", "/news/style/", "IMMA Style"], ["Health & Wellness", "/news/health/", "Health"], ["Travel", "/news/travel/", "Travel"]] },
    { name: "Education", path: "/education/", icon: "education", subs: [["All Education", "/education/"], ["Scholarships", "/education/scholarships/", "Scholarships"], ["Schools & Universities", "/education/schools-and-universities/", "Schools & Universities"], ["Careers & Skills", "/education/careers-and-skills/", "Careers & Skills"], ["Explainers", "/education/explainers/", "Explainers"], ["Resource Centre", "/resources.html"]] },
    { name: "History & Heritage", path: "/history/", icon: "history", subs: [["History & Heritage", "/history/"], ["Today in History", "/history/today-in-history/"], ["Before They Became Famous", "/history/before-they-became-famous/"]] },
    { name: "Business Directory", path: "/business-directory/", icon: "store" }
  ];
  const navList = (categories) => NAV.map((n) => Object.assign({}, n, { subs: (n.subs || []).filter((s) => !s[2] || !categories || categories.includes(s[2])) }))
    .map((n) => (n.subs.length > 1 ? n : Object.assign({}, n, { subs: [] })));
  const navIcon = (n, s) => (n.icon === "kenya" ? FLAG : ico(n.icon, s));
  function barHtml(items) {
    return `<ul class="wrap nb-list">${items.map((n, i) => {
      const paths = [n.path].concat(n.subs.map((s) => s[1])).join(" ");
      if (!n.subs.length) return `<li><a class="nb-link" href="${n.path}" data-paths="${esc(paths)}">${esc(n.name)}</a></li>`;
      return `<li class="nb-dd" data-dd data-paths="${esc(paths)}"><a class="nb-link mh-dd-link" href="${n.path}">${esc(n.name)}</a><button type="button" class="mh-dd-btn" aria-expanded="false" aria-controls="nb-dd-${i}"><span class="sr-only">${esc(n.name)} sections</span>${CHEVRON}</button>
          <ul class="mh-dd-panel" id="nb-dd-${i}">${n.subs.map(([t, u]) => `<li><a href="${u}">${esc(t)}</a></li>`).join("")}</ul></li>`;
    }).join("")}</ul>`;
  }
  function drawerHtml(items, contact) {
    const social = (contact && contact.whatsapp) ? `<div class="dw-social"><p class="dw-h">Follow us</p><ul><li><a href="https://wa.me/${esc(contact.whatsapp)}" target="_blank" rel="noopener" aria-label="IMMA News on WhatsApp">${ico("whatsapp", 22)}</a></li></ul></div>` : "";
    return `<div class="dw" id="site-drawer" role="dialog" aria-modal="true" aria-label="Sections menu" hidden>
    <div class="dw-scrim" data-dw-close></div>
    <div class="dw-panel" tabindex="-1">
      <div class="dw-head">
        <a class="dw-logo" href="/" aria-label="IMMA News home"><img src="${LOGO}" alt="IMMA News" width="219" height="160" loading="lazy" decoding="async"></a>
        <button type="button" class="dw-x" data-dw-close aria-label="Close menu">${ico("close", 26)}</button>
        <p class="dw-tagline">Inform<span>.</span> Inspire<span>.</span> Educate<span>.</span></p>
      </div>
      <nav class="dw-nav" aria-label="Sections"><ul>${items.map((n, i) => `<li class="dw-item" data-paths="${esc([n.path].concat(n.subs.map((s) => s[1])).join(" "))}">
          <div class="dw-row"><a class="dw-link" href="${n.path}">${navIcon(n, 24)}<span>${esc(n.name)}</span></a>${n.subs.length ? `<button type="button" class="dw-more" aria-expanded="false" aria-controls="dw-sub-${i}"><span class="sr-only">${esc(n.name)} sections</span>${ico("chevron", 20)}</button>` : ""}</div>
          ${n.subs.length ? `<ul class="dw-sub" id="dw-sub-${i}" hidden>${n.subs.map(([t, u]) => `<li><a href="${u}">${esc(t)}</a></li>`).join("")}</ul>` : ""}
        </li>`).join("")}</ul></nav>
      <ul class="dw-links">
        <li><a href="/advertise.html">${ico("megaphone", 22)}Advertise with Us</a></li>
        <li><a href="#sf-newsletter" data-newsletter-link data-dw-close>${ico("mail", 22)}Newsletter</a></li>
        <li><a href="/resources.html#rc-notices">${ico("notice", 22)}Public Notices</a></li>
        <li><a href="/about.html">${ico("info", 22)}About IMMA News</a></li>
        <li><a href="/contact.html">${ico("phone", 22)}Contact Us</a></li>
      </ul>
      ${social}
      <a class="dw-wx" href="https://open-meteo.com/" target="_blank" rel="noopener" data-wx-card hidden></a>
    </div>
  </div>`;
  }
  function bottomHtml() {
    return `<nav class="bnav" aria-label="Quick links">
    <a href="/" data-bnav="home">${ico("home", 22)}<span>Home</span></a>
    <a href="/news/" data-bnav="latest">${ico("news", 22)}<span>Latest</span></a>
    <a href="/news/business/" data-bnav="business">${ico("chart", 22)}<span>Business</span></a>
    <a href="/videos/" data-bnav="video">${ico("play", 22)}<span>Video</span></a>
    <button type="button" data-menu aria-expanded="false" aria-controls="site-drawer">${ico("more", 22)}<span>More</span></button>
  </nav>`;
  }
  // Decorative Africa silhouette for the masthead (original IMMA News drawing, dotted)
  const AFRICA_BG = `<svg class="mh-africa" viewBox="0 0 240 260" aria-hidden="true" focusable="false"><defs><pattern id="mh-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.6" fill="currentColor"/></pattern><clipPath id="mh-af"><path d="M92 6c16-6 36-3 50 5 11 6 15 18 26 23 10 4 24 1 32 10 6 7 1 18 7 25 9 10 26 12 27 27 1 14-13 21-21 31-10 12-11 30-21 42-9 11-25 15-34 26-7 9-7 23-17 27-10 4-21-3-27-12-7-10-6-23-10-34-5-12-16-21-18-33-2-11 4-23-1-33-6-9-19-9-27-16-11-9-21-23-20-38 1-14 13-24 22-35 7-9 15-18 28-25z"/><path d="M214 168c6 2 8 12 6 20-2 9-8 17-14 15-5-2-3-12-1-19 2-8 4-17 9-16z"/></clipPath></defs><rect width="240" height="260" fill="url(#mh-dots)" clip-path="url(#mh-af)"/></svg>`;

  function render(opts = {}) {
    const days = daysToElection(opts.now);
    const items = navList(opts.categories);
    // 2027 redesign. Row 1: midnight-navy utility bar (date and Nairobi weather; Advertise,
    // Newsletter, search, dark mode and account). Row 2: royal-blue masthead (motto, logo, tagline and
    // Subscribe; on phones: menu, logo and search). Row 3: market bar (homepage, filled by markets.js).
    // Row 4: sticky golden-yellow section bar. Phones get a drawer and a bottom bar instead of the bar.
    return `<div class="ut-bar">
    <div class="wrap ut-inner">
      <div class="ut-left">
        <span class="ut-date" data-today>${esc(longDate(opts.now))}</span>
        <span class="ut-weather" data-weather-mini hidden></span>
      </div>
      <div class="ut-right">
        <a class="ut-link" href="/advertise.html">Advertise</a>
        <a class="ut-link" href="#sf-newsletter" data-newsletter-link>Newsletter</a>
        <div class="ut-pop ut-find">
          <button type="button" class="ut-icon" data-ut-toggle="ut-search" aria-expanded="false" aria-controls="ut-search" aria-label="Search" title="Search">${I.search}</button>
          <form class="ut-panel mh-search ut-search" id="ut-search" data-ut-panel action="/index.html" method="get" role="search">
            <label class="sr-only" for="mh-q">Search IMMA News</label>
            <input id="mh-q" type="search" name="q" placeholder="Search IMMA News" autocomplete="off">
            <button type="submit" class="ut-search-go">Search</button>
          </form>
        </div>
        <button type="button" class="ut-icon ut-theme" data-theme-toggle aria-label="Switch to dark mode" title="Dark mode">${I.moon}</button>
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
      </div>
    </div>
  </div>
  <header class="masthead" id="top">
    ${AFRICA_BG}
    <div class="wrap mh-inner">
      <div class="mh-left">
        <button type="button" class="mh-menu" data-menu aria-expanded="false" aria-controls="site-drawer" aria-label="Open sections menu">${I.menu}</button>
        <p class="mh-motto">Rooted in Africa.<br>Connected to the World.</p>
      </div>
      <div class="mh-center">
        <a class="mh-logo" href="/" aria-label="IMMA News home">
          <img class="logo-light" src="${LOGO}" alt="IMMA News" width="219" height="160">
        </a>
        <p class="mh-tagline mh-tagline--m">Inform<span>.</span> Inspire<span>.</span> Educate<span>.</span></p>
      </div>
      <div class="mh-right">
        <p class="mh-tagline">Inform<span>.</span> Inspire<span>.</span> Educate<span>.</span></p>
        <a class="mh-subscribe" href="#sf-newsletter" data-newsletter-link>${ico("bell", 18)}<span>Subscribe</span></a>
        <a class="mh-find" href="/index.html?q=" data-find aria-controls="mh-msearch" aria-expanded="false" role="button" aria-label="Search IMMA News">${ico("search", 24)}</a>
      </div>
    </div>
    <form class="wrap mh-msearch" id="mh-msearch" action="/index.html" method="get" role="search" hidden><label class="sr-only" for="mh-mq">Search IMMA News</label><input id="mh-mq" type="search" name="q" placeholder="Search IMMA News" autocomplete="off"><button type="submit">Search</button></form>
    <div class="wrap mh-strap"><p class="mh-motto mh-motto--m">Rooted in Africa.<br>Connected to the World.</p><a class="mh-subscribe mh-subscribe--m" href="#sf-newsletter" data-newsletter-link>${ico("bell", 16)}<span>Subscribe</span></a></div>
  </header>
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
  <nav class="mh-nav nb" id="site-nav" aria-label="Main">
    ${barHtml(items)}
  </nav>
  ${drawerHtml(items, opts.contact)}
  ${bottomHtml()}`;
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

    // Election countdown (homepage): days, hours, minutes and seconds to the stated moment, every second.
    // Screen readers get a quiet sentence (days only) instead of a ticking announcement.
    document.querySelectorAll("[data-cd]").forEach((box) => {
      const end = Date.parse(box.dataset.cd); if (!end) return;
      const units = {}; box.querySelectorAll("[data-cd-u]").forEach((b) => (units[b.dataset.cdU] = b));
      const sr = box.parentElement && box.parentElement.querySelector("[data-cd-sr]");
      const pad = (n) => String(n).padStart(2, "0");
      const step = () => {
        const left = Math.max(0, end - Date.now()), d = Math.floor(left / 864e5), hh = Math.floor(left / 36e5) % 24, mm = Math.floor(left / 6e4) % 60, ss = Math.floor(left / 1e3) % 60;
        if (units.d) units.d.textContent = d; if (units.h) units.h.textContent = pad(hh); if (units.m) units.m.textContent = pad(mm); if (units.s) units.s.textContent = pad(ss);
        if (sr) sr.textContent = left ? `${d} days, ${hh} hours to go until Tuesday 10 August 2027.` : "Polling day: Tuesday 10 August 2027.";
        return left;
      };
      if (step()) { const t = setInterval(() => { if (!step()) clearInterval(t); }, 1000); }
    });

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

    // Phone drawer: full-height menu over a dimmed page. Focus moves into it and stays there,
    // the page behind does not scroll, and Escape, the close button or the dimmed area close it.
    const drawer = document.getElementById("site-drawer");
    const openers = [...document.querySelectorAll("[data-menu]")];
    let lastOpener = null;
    const focusables = () => [...drawer.querySelectorAll("a[href], button:not([disabled]), [tabindex='0']")].filter((el) => el.offsetParent !== null || el === document.activeElement);
    const setDrawer = (open, from) => {
      if (!drawer) return;
      if (open) {
        lastOpener = from || lastOpener;
        drawer.hidden = false;
        requestAnimationFrame(() => drawer.classList.add("is-open"));
        html.classList.add("dw-lock");
        openers.forEach((b) => b.setAttribute("aria-expanded", "true"));
        setTimeout(() => { const x = drawer.querySelector(".dw-x"); if (x) x.focus(); }, 30);
      } else {
        drawer.classList.remove("is-open");
        html.classList.remove("dw-lock");
        openers.forEach((b) => b.setAttribute("aria-expanded", "false"));
        const done = () => { drawer.hidden = true; };
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else setTimeout(done, 220);
        if (lastOpener) lastOpener.focus();
      }
    };
    if (drawer) {
      openers.forEach((b) => b.addEventListener("click", () => setDrawer(drawer.hidden, b)));
      drawer.querySelectorAll("[data-dw-close]").forEach((el) => el.addEventListener("click", () => setDrawer(false)));
      drawer.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); setDrawer(false); return; }
        if (e.key !== "Tab") return;
        const f = focusables(); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      });
      drawer.querySelectorAll(".dw-more").forEach((b) => b.addEventListener("click", () => {
        const sub = document.getElementById(b.getAttribute("aria-controls")), open = b.getAttribute("aria-expanded") !== "true";
        b.setAttribute("aria-expanded", open ? "true" : "false"); if (sub) sub.hidden = !open;
      }));
      matchMedia("(min-width: 1100px)").addEventListener("change", (m) => { if (m.matches && !drawer.hidden) setDrawer(false); });
    }
    // Phone search: the magnifier opens a search box under the masthead
    const find = document.querySelector("[data-find]"), msearch = document.getElementById("mh-msearch");
    if (find && msearch) find.addEventListener("click", (e) => {
      e.preventDefault();
      msearch.hidden = !msearch.hidden;
      find.setAttribute("aria-expanded", msearch.hidden ? "false" : "true");
      if (!msearch.hidden) msearch.querySelector("input").focus();
    });
    // Current section: highlighted in the section bar, the drawer and the bottom bar. The match with
    // the most specific path wins (e.g. /news/health/ belongs to Lifestyle).
    const here = location.pathname.replace(/index\.html$/, "");
    const within = (u) => u === here || (u !== "/" && u.endsWith("/") && here.startsWith(u)) || (u.endsWith(".html") && here === u);
    const bestOf = (els) => { let best = null, len = -1; els.forEach((el) => (el.dataset.paths || "").split(" ").filter(within).forEach((u) => { if (u.length > len) { best = el; len = u.length; } })); return best; };
    const barBest = bestOf([...document.querySelectorAll(".nb-list > li > [data-paths], .nb-list > li[data-paths]")]);
    if (barBest) { const l = barBest.matches("a") ? barBest : barBest.querySelector(".nb-link"); l.setAttribute("aria-current", here === l.getAttribute("href") ? "page" : "true"); }
    document.querySelectorAll(".mh-dd-panel a, .dw-sub a").forEach((a) => { if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page"); });
    const dwBest = bestOf([...document.querySelectorAll(".dw-item")]);
    if (dwBest) { dwBest.classList.add("is-current"); const l = dwBest.querySelector(".dw-link"); if (l) l.setAttribute("aria-current", here === l.getAttribute("href") ? "page" : "true"); }
    const bn = here === "/" ? "home" : here.startsWith("/videos/") ? "video" : here.startsWith("/news/business/") ? "business" : here === "/news/" ? "latest" : "";
    if (bn) { const a = document.querySelector(`[data-bnav="${bn}"]`); if (a) a.setAttribute("aria-current", "page"); }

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
      li.addEventListener("focusout", (e) => { if (!li.contains(e.relatedTarget) && !matchMedia("(max-width: 1099px)").matches) setOpen(li, false); });
    });
    document.addEventListener("click", (e) => { if (!e.target.closest("[data-dd]") && !matchMedia("(max-width: 1099px)").matches) dds.forEach((li) => setOpen(li, false)); });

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
      } else if (t.headFont === "Nunito Sans") {
        st.setProperty("--font-head", '"Nunito Sans", system-ui, sans-serif');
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

    // Nairobi weather (Open-Meteo, free, no key), cached for 30 minutes. Fills the utility-bar reading and any
    // weather cards (drawer, homepage sidebar). Nothing is shown if the service cannot be reached.
    const CODES = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 80: "Showers", 81: "Showers", 82: "Heavy showers", 95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms" };
    const mini = document.querySelector("[data-weather-mini]"), cards = [...document.querySelectorAll("[data-wx-card]")];
    const showWx = (w) => {
      if (mini) { mini.innerHTML = `${wxIcon(w.c)}<span><span class="ut-wx-city">Nairobi </span>${Math.round(w.t)}°C</span>${w.d ? `<span class="sr-only">, ${esc(w.d)}</span>` : ""}`; mini.title = w.d ? `Nairobi: ${w.d}` : ""; mini.hidden = false; }
      cards.forEach((c) => {
        c.innerHTML = `<span class="wx-ico">${wxIcon(w.c).replace('width="16" height="16"', 'width="40" height="40"')}</span><span class="wx-main"><b>Nairobi <span class="wx-t">${Math.round(w.t)}°C</span></b><span>${esc(w.d || "")}${w.hi != null ? ` · <span class="wx-hl">H ${Math.round(w.hi)}° · L ${Math.round(w.lo)}°</span>` : ""}</span></span><span class="sr-only"> (forecast by Open-Meteo)</span>`;
        c.hidden = false;
      });
    };
    if (mini || cards.length) {
      let cached = null;
      try { cached = JSON.parse(sessionStorage.getItem("imma_wx3") || "null"); } catch (e) {}
      if (cached && Date.now() - cached.at < 30 * 60000) showWx(cached);
      else fetch("https://api.open-meteo.com/v1/forecast?latitude=-1.2864&longitude=36.8172&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=Africa%2FNairobi")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => { const w = { t: j.current.temperature_2m, c: j.current.weather_code, d: CODES[j.current.weather_code] || "", hi: j.daily && j.daily.temperature_2m_max ? j.daily.temperature_2m_max[0] : null, lo: j.daily && j.daily.temperature_2m_min ? j.daily.temperature_2m_min[0] : null, at: Date.now() }; showWx(w); try { sessionStorage.setItem("imma_wx3", JSON.stringify(w)); } catch (e) {} })
        .catch(() => {});
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
