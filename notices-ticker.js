// IMMA News — scrolling summary of the latest public notices, just under the masthead.
// Reads only notices an administrator has published in the Resource Centre (public.public_notices)
// and that have not ended. Hidden when there are none. Pauses on hover, focus or the Pause button,
// and does not move at all for readers who prefer reduced motion.
(function () {
  "use strict";
  const box = document.querySelector("[data-pn-ticker]");
  const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : null;   // config.js
  if (!box || !cfg || !cfg.url || !cfg.anonKey) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);   // Nairobi date
  const short = (t, n) => { t = String(t || "").trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t; };
  const q = "select=id,title,summary,category_slug,county,starts_at,ends_at&status=eq.published" +
    `&or=(ends_at.is.null,ends_at.gte.${today})&order=starts_at.desc.nullslast&limit=8`;
  fetch(`${cfg.url}/rest/v1/public_notices?${q}`, { headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey } })
    .then((r) => r.ok ? r.json() : [])
    .then((rows) => {
      const list = (rows || []).filter((n) => n.title);   // current and upcoming notices that have not ended
      if (!list.length) return;
      const items = list.map((n) => `<li><a href="/resources.html${n.category_slug ? "?c=" + encodeURIComponent(n.category_slug) : ""}#rc-notices"><b>${esc(n.county || "Kenya")}</b> ${esc(n.title)}<span> — ${esc(short(n.summary, 110))}</span></a></li>`).join("");
      box.innerHTML = `<div class="wrap pn-inner">
        <a class="pn-label" href="/resources.html#rc-notices">Public notices</a>
        <div class="pn-viewport"><div class="pn-move" style="--pn-dur:${Math.max(30, list.length * 12)}s"><ul class="pn-track">${items}</ul><ul class="pn-track" aria-hidden="true">${items.replace(/<a /g, '<a tabindex="-1" ')}</ul></div></div>
        <button type="button" class="pn-pause" aria-pressed="false" aria-label="Pause the public notices">❚❚</button>
      </div>`;
      box.hidden = false;
      const btn = box.querySelector(".pn-pause");
      btn.addEventListener("click", () => {
        const on = !box.classList.contains("pn-paused");
        box.classList.toggle("pn-paused", on);
        btn.setAttribute("aria-pressed", String(on));
        btn.textContent = on ? "▶" : "❚❚";
        btn.setAttribute("aria-label", on ? "Play the public notices" : "Pause the public notices");
      });
    })
    .catch(() => {});
})();
