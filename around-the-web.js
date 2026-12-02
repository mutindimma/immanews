// "Around the Web": headlines and links to other news organisations' reporting, updated
// automatically from the News Intelligence Centre (public.around_the_web in Supabase).
// Readers only ever receive headline, link, outlet, time and category: never article text
// or photos. Each link goes to the publisher's own website.
//
//   <section data-atw="side">   compact homepage box (top 8)
//   <div data-atw="page">       full /around-the-web/ page with sorting and filters
(function () {
  "use strict";
  const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : null;   // config.js
  if (!cfg || !cfg.url || !cfg.anonKey) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safe = (u) => /^https?:\/\/[^\s"<>]+$/i.test(u || "") ? u : null;
  const ago = (d) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
    if (m < 2) return "just now"; if (m < 60) return m + " min ago";
    const h = Math.round(m / 60); return h < 24 ? h + (h === 1 ? " hour ago" : " hours ago") : "yesterday";
  };
  async function load(limit, sort) {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/around_the_web`, {
      method: "POST", headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_limit: limit, p_sort: sort })
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).filter((x) => x.title && safe(x.url));
  }
  const link = (x, cls, label) => `<a class="${cls}" href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow"${label === false ? "" : ` aria-label="${esc(x.title)} (${esc(x.outlet)}, opens in a new tab)"`}>`;

  function side(box) {
    load(8, "top").then((rows) => {
      if (!rows.length) return;
      box.querySelector(".atw-list").innerHTML = rows.map((x) => `
        <li>${link(x, "atw-link", false)}<span class="atw-outlet">${esc(x.outlet)}</span><span class="atw-title">${esc(x.title)}</span><span class="sr-only"> (opens in a new tab)</span></a>
          <span class="atw-time">${esc(ago(x.published_at))}</span></li>`).join("");
      box.hidden = false;
    }).catch(() => {});
  }

  function page(root) {
    const state = { sort: "top", cat: "", kenya: false, rows: [] };
    const list = root.querySelector(".atw-items"), status = root.querySelector(".atw-status"), chips = root.querySelector(".atw-chips");
    const render = () => {
      const rows = state.rows.filter((x) => (!state.cat || x.category === state.cat) && (!state.kenya || x.kenya));
      list.innerHTML = rows.length ? rows.map((x) => `
        <li class="atw-item">
          <p class="atw-meta"><span class="atw-outlet">${esc(x.outlet)}</span><span>${esc(x.category || "")}</span><time datetime="${esc(x.published_at)}">${esc(ago(x.published_at))}</time></p>
          <h3>${link(x, "atw-h")}${esc(x.title)}</a></h3>
          ${link(x, "atw-read")}Read at ${esc(x.outlet)} <span aria-hidden="true">↗</span></a>
        </li>`).join("") : `<li class="atw-empty">No headlines match this filter right now.</li>`;
      status.textContent = `${rows.length} ${rows.length === 1 ? "headline" : "headlines"} · updated ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })} Nairobi time`;
    };
    const fetchRows = () => {
      status.textContent = "Loading headlines…";
      return load(60, state.sort).then((rows) => {
        state.rows = rows;
        const cats = [...new Set(rows.map((x) => x.category).filter(Boolean))].sort();
        chips.innerHTML = [`<button type="button" class="atw-chip" data-cat="" aria-pressed="${!state.cat}">All</button>`]
          .concat(cats.map((c) => `<button type="button" class="atw-chip" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(c)}</button>`)).join("");
        if (state.cat && !cats.includes(state.cat)) state.cat = "";
        render();
      }).catch(() => { status.textContent = "Headlines could not be loaded. Please try again shortly."; });
    };
    chips.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]"); if (!b) return;
      state.cat = b.dataset.cat;
      chips.querySelectorAll("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      render();
    });
    root.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
      state.sort = b.dataset.sort;
      root.querySelectorAll("[data-sort]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      fetchRows();
    }));
    const k = root.querySelector("[data-kenya]");
    if (k) k.addEventListener("change", () => { state.kenya = k.checked; render(); });
    root.querySelector(".atw-controls").hidden = false;
    fetchRows();
    // Keep the list fresh while the page is open and visible (the database updates every few minutes)
    setInterval(() => { if (!document.hidden) fetchRows(); }, 5 * 60 * 1000);
  }

  // The homepage can be re-rendered after load (home-render.js), so mount whenever a box appears
  const mount = () => document.querySelectorAll("[data-atw]:not([data-atw-on])").forEach((el) => {
    el.setAttribute("data-atw-on", "");
    (el.dataset.atw === "page" ? page : side)(el);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
})();
