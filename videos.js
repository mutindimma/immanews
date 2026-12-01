// IMMA News Videos: YouTube videos from official channels (public.imma_videos in Supabase),
// added automatically. Before a reader presses play only the thumbnail image loads (from
// i.ytimg.com); then YouTube's own embedded player opens in privacy-enhanced mode
// (youtube-nocookie.com). Videos stay hosted by and credited to their channels.
(function () {
  "use strict";
  const root = document.querySelector("[data-videos]");
  const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : null;
  if (!root || !cfg || !cfg.url || !cfg.anonKey) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const okId = (id) => /^[A-Za-z0-9_-]{11}$/.test(id || "");
  const okUrl = (u) => /^https:\/\/www\.youtube\.com\/[^\s"<>]*$/.test(u || "") ? u : null;
  const ago = (d) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
    if (m < 60) return m < 2 ? "just now" : m + " min ago";
    const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
    const days = Math.round(h / 24); return days === 1 ? "yesterday" : days + " days ago";
  };
  const grid = root.querySelector(".vd-grid"), feature = root.querySelector(".vd-feature"), chips = root.querySelector(".vd-chips"), status = root.querySelector(".vd-status");
  let rows = [], cat = "";

  function card(v, big) {
    return `<article class="vd-card${big ? " vd-card--big" : ""}">
      <div class="vd-player">
        <button type="button" class="vd-play" data-id="${esc(v.video_id)}" data-title="${esc(v.title)}" aria-label="Play video: ${esc(v.title)}">
          <img src="https://i.ytimg.com/vi/${esc(v.video_id)}/${big ? "hqdefault" : "mqdefault"}.jpg" alt="" width="${big ? 480 : 320}" height="${big ? 360 : 180}" loading="${big ? "eager" : "lazy"}" decoding="async">
          <span class="vd-icon" aria-hidden="true"><svg viewBox="0 0 68 48" width="68" height="48"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.3.3 34 .3 34 .3s-21.3 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6C12.7 47.7 34 47.7 34 47.7s21.3 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3z" fill="#C5A059"/><path d="M45 24 27 14v20z" fill="#0B192C"/></svg></span>
        </button>
      </div>
      <div class="vd-text">
        <p class="vd-meta"><span class="vd-channel">${esc(v.channel)}</span><span>${esc(v.category || "")}</span><time datetime="${esc(v.published_at)}">${esc(ago(v.published_at))}</time></p>
        <h3>${esc(v.title)}</h3>
        <p class="vd-links"><a href="https://www.youtube.com/watch?v=${esc(v.video_id)}" target="_blank" rel="noopener">Watch on YouTube ↗</a>${okUrl(v.channel_url) ? ` <a href="${esc(v.channel_url)}" target="_blank" rel="noopener">${esc(v.channel)} channel ↗</a>` : ""}</p>
      </div>
    </article>`;
  }

  function render() {
    const list = rows.filter((v) => !cat || v.category === cat);
    feature.innerHTML = list.length ? card(list[0], true) : "";
    grid.innerHTML = list.slice(1).map((v) => card(v, false)).join("");
    status.textContent = list.length ? `${list.length} ${list.length === 1 ? "video" : "videos"} from the last 30 days` : "No videos in this category right now.";
  }

  // Click to play: swap the thumbnail for YouTube's embedded player (privacy-enhanced mode)
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".vd-play");
    if (!b || !okId(b.dataset.id)) return;
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.id}?autoplay=1&rel=0`;
    f.title = b.dataset.title || "YouTube video";
    f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    b.replaceWith(f);
    f.focus();
  });
  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    cat = b.dataset.cat;
    chips.querySelectorAll("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    render();
  });

  fetch(`${cfg.url}/rest/v1/rpc/imma_videos`, {
    method: "POST", headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_limit: 60 })
  }).then((r) => r.ok ? r.json() : Promise.reject(r.status)).then((data) => {
    rows = (data || []).filter((v) => okId(v.video_id) && v.title);
    const cats = [...new Set(rows.map((v) => v.category).filter(Boolean))].sort();
    chips.innerHTML = [`<button type="button" class="vd-chip" data-cat="" aria-pressed="true">All videos</button>`]
      .concat(cats.map((c) => `<button type="button" class="vd-chip" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`)).join("");
    chips.hidden = cats.length < 2;
    render();
  }).catch(() => { status.textContent = "Videos could not be loaded. Please try again shortly."; });
})();
