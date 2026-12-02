// IMMA News — reading tools on story pages: progress bar, text size, listen (read aloud),
// print, and an anonymous view count for "Most read".
(() => {
  const art = document.querySelector("[data-story-key]");
  const body = document.querySelector("[data-story-body]");
  if (!art || !body) return;
  const html = document.documentElement;

  // Reading progress
  const bar = document.querySelector(".read-progress");
  if (bar) {
    let ticking = false;
    const update = () => {
      const r = art.getBoundingClientRect(), total = r.height - innerHeight;
      bar.style.width = Math.max(0, Math.min(1, total > 0 ? -r.top / total : 1)) * 100 + "%";
      ticking = false;
    };
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  // Text size (remembered on this device)
  const SIZES = ["text-sm", "", "text-lg", "text-xl"];
  let size = 1;
  try { size = Math.max(0, Math.min(3, Number(localStorage.getItem("imma_text") ?? 1))); } catch (e) {}
  const applySize = () => { SIZES.forEach((c) => c && html.classList.remove(c)); if (SIZES[size]) html.classList.add(SIZES[size]); };
  applySize();
  document.querySelectorAll("[data-text]").forEach((b) => b.addEventListener("click", () => {
    size = Math.max(0, Math.min(3, size + Number(b.dataset.text)));
    applySize();
    try { localStorage.setItem("imma_text", String(size)); } catch (e) {}
  }));

  // IMMA Living colour palettes: click a swatch to copy its HEX code
  const status = document.querySelector(".lv-copy-status");
  document.querySelectorAll("[data-hex]").forEach((b) => b.addEventListener("click", async () => {
    const hex = b.dataset.hex;
    let ok = false;
    try { await navigator.clipboard.writeText(hex); ok = true; } catch (e) {
      const t = document.createElement("textarea"); t.value = hex; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
      try { ok = document.execCommand("copy"); } catch (e2) {} t.remove();
    }
    document.querySelectorAll(".lv-swatch.copied").forEach((x) => x.classList.remove("copied"));
    if (ok) { b.classList.add("copied"); if (status) status.textContent = b.querySelector("b").textContent.replace(/^Copy /, "") + " (" + hex + ") copied."; }
    else if (status) status.textContent = "Copy this colour code: " + hex;
  }));

  // Embedded videos load YouTube only when the reader presses play (privacy-enhanced mode)
  document.querySelectorAll("[data-yt]").forEach((b) => b.addEventListener("click", () => {
    const f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(b.dataset.yt) + "?autoplay=1&rel=0";
    f.title = b.getAttribute("aria-label").replace(/^Play video: /, "");
    f.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture";
    f.allowFullscreen = true;
    f.className = "art-video-frame";
    b.replaceWith(f);
    f.focus();
  }));

  // Deadlines: notices and phrases switch to their "closed" wording once the stated time has passed
  // (the build does the same whenever the site is rebuilt, so readers without JavaScript catch up too)
  const closeAll = () => {
    const now = Date.now();
    let next = Infinity;
    document.querySelectorAll("[data-until]").forEach((el) => {
      const t = Date.parse(el.dataset.until);
      if (!t) return;
      if (now < t) { next = Math.min(next, t); return; }
      el.removeAttribute("data-until");
      if (el.classList.contains("art-deadline")) {
        el.classList.add("is-closed");
        const st = el.querySelector("[data-deadline-status]"), tx = el.querySelector("[data-deadline-text]");
        if (st) st.textContent = el.dataset.afterStatus || "Applications closed";
        if (tx) tx.textContent = el.dataset.after || "";
      } else el.textContent = el.dataset.after || "";
    });
    if (next - now < 864e5) setTimeout(closeAll, next - now + 1000);   // a page left open past the deadline
  };
  closeAll();

  // Checklists: ticks are remembered on this device only
  document.querySelectorAll("[data-checklist]").forEach((list) => {
    const key = "imma_ck_" + location.pathname + "_" + list.dataset.checklist;
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) {}
    list.querySelectorAll("input[data-ck]").forEach((box) => {
      box.checked = saved.includes(Number(box.dataset.ck));
      box.addEventListener("change", () => {
        const on = [...list.querySelectorAll("input[data-ck]:checked")].map((b) => Number(b.dataset.ck));
        try { localStorage.setItem(key, JSON.stringify(on)); } catch (e) {}
      });
    });
  });

  // Print
  const pr = document.querySelector("[data-print]");
  if (pr) pr.addEventListener("click", () => print());

  // Listen: the browser's own speech, so nothing is sent anywhere
  const listen = document.querySelector("[data-listen]");
  if (listen && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
    listen.hidden = false;
    let playing = false;
    const stop = () => { speechSynthesis.cancel(); playing = false; listen.textContent = "Listen"; listen.setAttribute("aria-pressed", "false"); };
    listen.addEventListener("click", () => {
      if (playing) return stop();
      const text = [document.querySelector(".bf-head h1"), document.querySelector(".bf-dek"), ...body.querySelectorAll("p, h2, h3, li")]
        .filter(Boolean).map((el) => el.textContent.trim()).filter(Boolean).join(". \n");
      // Speak in chunks: some browsers stop long utterances
      const chunks = text.match(/[\s\S]{1,1800}(?:\.\s|$)/g) || [text];
      const voice = speechSynthesis.getVoices().find((v) => /en-(KE|GB)/i.test(v.lang)) || null;
      chunks.forEach((c, i) => {
        const u = new SpeechSynthesisUtterance(c);
        u.lang = voice ? voice.lang : "en-GB"; if (voice) u.voice = voice; u.rate = 1;
        if (i === chunks.length - 1) u.onend = stop;
        speechSynthesis.speak(u);
      });
      playing = true; listen.textContent = "Stop"; listen.setAttribute("aria-pressed", "true");
    });
    addEventListener("pagehide", () => speechSynthesis.cancel());
  }

  // Anonymous readership count for "Most read" (respects the reader's Cookie Settings choice)
  try {
    const prefs = JSON.parse(localStorage.getItem("imma_prefs_v1") || "null") || {};
    const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : null;
    if (prefs.adMeasure !== false && cfg && cfg.url) {
      let s = sessionStorage.getItem("imma_bd_s");
      if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem("imma_bd_s", s); }
      setTimeout(() => {   // count readers who stay, not instant bounces
        fetch(`${cfg.url}/rest/v1/rpc/track_story_view`, { method: "POST", keepalive: true,
          headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey, "Content-Type": "application/json" },
          body: JSON.stringify({ p_key: art.dataset.storyKey, p_session: s }) }).catch(() => {});
      }, 8000);
    }
  } catch (e) {}
})();
