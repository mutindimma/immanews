// "Before They Became Famous": Copy-link buttons and the homepage feature.
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Copy link buttons on article pages
  document.querySelectorAll("[data-copy-link]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const url = btn.dataset.copyLink;
      try { await navigator.clipboard.writeText(url); btn.textContent = "Link copied ✓"; }
      catch { window.prompt("Copy this link:", url); }
      setTimeout(() => (btn.textContent = "Copy link"), 2500);
    });
  });

  // Homepage feature: always shows the latest edition in series-feed.js
  const box = document.getElementById("bf-home");
  const feed = window.SERIES_FEED || [];
  const info = window.SERIES_INFO;
  if (!box || !feed.length || !info) return;
  const ed = feed[0];
  box.innerHTML = `
    <a class="bf-home-img" href="${esc(ed.url)}">
      <img src="${esc(ed.image)}" alt="Portrait for ${esc(ed.title)}" loading="lazy">
    </a>
    <div class="bf-home-text">
      <p class="bf-home-badge">${esc(info.name)}${ed.draft ? ' <span class="bf-home-draft">Draft preview</span>' : ""}</p>
      <p class="bf-home-ed">Edition ${esc(ed.edition)} · History &amp; Heritage</p>
      <h2><a href="${esc(ed.url)}">${esc(ed.title)}</a></h2>
      <p class="bf-home-excerpt">${esc(ed.summary)}</p>
      <p class="bf-home-links">
        <a class="bf-home-read" href="${esc(ed.url)}">Read article</a>
        <a class="bf-home-all" href="${esc(info.url)}">View all editions →</a>
      </p>
      <p class="bf-home-credit">Photo: ${esc(ed.credit)}</p>
    </div>`;
  box.hidden = false;
})();

// ---------- Series pages (redesign): archive search, filters, Load more, forms, sidebar advert ----------
(() => {
  // Archive: the cards are in the HTML (works without JavaScript); this adds search, filters and paging.
  const grid = document.querySelector("[data-bf-grid]");
  if (grid) {
    const tools = document.querySelector("[data-bf-tools]");
    const q = document.getElementById("bfx-q");
    const chips = [...document.querySelectorAll(".bfx-chip")];
    const more = document.querySelector("[data-bf-more]");
    const empty = document.querySelector("[data-bf-empty]");
    const count = document.querySelector("[data-bf-count]");
    const cards = [...grid.querySelectorAll(".bfx-card")];
    const size = Number(grid.dataset.pageSize) || 9;
    let cat = "", limit = size;
    const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    function apply() {
      const words = norm(q.value).split(/\s+/).filter(Boolean);
      const hits = cards.filter((c) => (!cat || c.dataset.cat === cat) && words.every((w) => norm(c.dataset.text).includes(w)));
      cards.forEach((c) => { c.hidden = true; });
      hits.slice(0, limit).forEach((c) => { c.hidden = false; });
      more.hidden = hits.length <= limit;
      empty.hidden = hits.length > 0;
      const filtered = cat || words.length;
      count.textContent = filtered ? `${hits.length} ${hits.length === 1 ? "edition" : "editions"} found` : "";
    }
    chips.forEach((b) => b.addEventListener("click", () => {
      cat = b.dataset.filter; limit = size;
      chips.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      apply();
    }));
    q.addEventListener("input", () => { limit = size; apply(); });
    more.addEventListener("click", () => {
      const firstNew = cards.filter((c) => c.hidden)[0];
      limit += size; apply();
      const link = firstNew && !firstNew.hidden && firstNew.querySelector("h3 a");
      if (link) link.focus();   // keyboard users continue from the first newly shown story
    });
    // Search and filters only appear when there is something to search or filter
    if (cards.length > 1) tools.hidden = false;
    if (chips.length <= 2) chips.forEach((b) => { b.parentElement.hidden = true; });
    apply();
  }

  // Newsletter: the site's existing Supabase sign-up (footer.js → IMMA_NEWSLETTER)
  document.querySelectorAll("[data-bf-newsletter]").forEach((form) => form.addEventListener("submit", (e) => {
    e.preventDefault();
    const N = window.IMMA_NEWSLETTER;
    if (N && N.subscribe) N.subscribe(form);
    else form.querySelector(".sf-status").textContent = "Sign-up isn't available right now. Please try again later.";
  }));

  // "Who should we feature next?" → public.series_suggest (supabase/series-suggestions.sql)
  const sg = document.querySelector("[data-bf-suggest]");
  if (sg) {
    const started = Date.now();
    const status = sg.querySelector(".bfx-status");
    const btn = sg.querySelector('button[type="submit"]');
    const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const MESSAGES = {
      invalid_person: "Please enter the person's name.",
      invalid_reason: "Please tell us a little more (at least 20 characters).",
      invalid_email: "Please enter a valid email address, or leave it empty.",
      rate_limited: "Thank you — you've sent several suggestions already. Please try again in an hour.",
      network: "We couldn't reach our server. Check your connection and try again.",
      unavailable: "Suggestions can't be sent right now. Please try again later."
    };
    const rules = {
      person: (v) => v.trim().length >= 2,
      reason: (v) => v.trim().length >= 20,
      email: (v) => !v.trim() || EMAIL.test(v.trim())
    };
    const mark = (name, ok) => {
      const el = sg.elements[name];
      el.setAttribute("aria-invalid", ok ? "false" : "true");
      const err = document.getElementById(`bfx-sg-${name}-err`);
      if (err) err.hidden = ok;
      return ok;
    };
    Object.keys(rules).forEach((n) => sg.elements[n].addEventListener("input", () => {
      if (sg.elements[n].getAttribute("aria-invalid") === "true") mark(n, rules[n](sg.elements[n].value));
    }));
    const say = (msg, kind) => { status.textContent = msg; status.className = "bfx-status" + (kind ? " is-" + kind : ""); };
    sg.addEventListener("submit", async (e) => {
      e.preventDefault();
      say("");
      const bad = Object.keys(rules).filter((n) => !mark(n, rules[n](sg.elements[n].value)));
      if (bad.length) { sg.elements[bad[0]].focus(); return say("Please check the highlighted fields.", "error"); }
      // Spam protection: hidden field that people never fill, and forms sent impossibly fast
      if (sg.elements.website.value || Date.now() - started < 3000) return say("Please wait a moment and try again.", "error");
      const CFG = typeof SUPABASE !== "undefined" ? SUPABASE : {};
      if (!CFG.url || !CFG.anonKey) return say(MESSAGES.unavailable, "error");
      btn.disabled = true; sg.setAttribute("aria-busy", "true"); say("Sending…");
      try {
        let r;
        try {
          r = await fetch(`${CFG.url}/rest/v1/rpc/series_suggest`, {
            method: "POST", headers: { apikey: CFG.anonKey, "Content-Type": "application/json" },
            body: JSON.stringify({ p_person: sg.elements.person.value.trim(), p_reason: sg.elements.reason.value.trim(), p_field: sg.elements.field.value,
              p_name: sg.elements.name.value.trim(), p_email: sg.elements.email.value.trim(), p_website: sg.elements.website.value })
          });
        } catch (err) { throw new Error("network"); }
        const data = await r.json().catch(() => null);
        if (!r.ok) throw new Error(data && MESSAGES[data.message] ? data.message : "unavailable");
        const who = sg.elements.person.value.trim();
        sg.reset();
        say(`Thank you. Your suggestion of ${who} has reached our editors. We research and verify every story before we publish it.`, "success");
      } catch (err) {
        say(MESSAGES[err.message] || MESSAGES.unavailable, "error");
      } finally {
        btn.disabled = false; sg.removeAttribute("aria-busy");
      }
    });
  }

  // Desktop sidebar advert on edition pages: added only on wide screens, before ads.js fills slots
  const rail = document.querySelector("[data-bf-rail]");
  if (rail && window.matchMedia("(min-width: 1240px)").matches) {
    rail.innerHTML = '<div class="ad-slot" data-ad-slot="sidebar" data-ad-no-house hidden></div>';   // collapses when unbooked
  }
})();
