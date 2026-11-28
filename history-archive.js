// Today in History archive: go to a date, search every published event, filter by country,
// period or topic. Uses /history/today-in-history/search.json, written at each site build from
// published editions only. The list of editions below the finder works without JavaScript.
(function () {
  "use strict";
  const box = document.querySelector("[data-tih-archive]");
  if (!box) return;
  const $ = (s) => box.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const longDate = (d) => { const [y, m, dd] = d.split("-").map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
  const status = $("[data-tih-status]"), results = $("[data-tih-results]");
  let EDITIONS = [], EVENTS = [];

  fetch("/history/today-in-history/search.json", { cache: "no-cache" }).then((r) => r.ok ? r.json() : { editions: [] }).then((d) => {
    EDITIONS = d.editions || [];
    EVENTS = [];
    EDITIONS.forEach((ed) => (ed.events || []).forEach((e) => EVENTS.push(Object.assign({ edDate: ed.date, edTitle: ed.title }, e))));
    if (!EDITIONS.length) return;
    // Filter choices come only from published events
    ["country", "period", "topic"].forEach((k) => {
      const sel = $(`[data-tih-filter="${k}"]`);
      const vals = [...new Set(EVENTS.map((e) => e[k]).filter(Boolean))].sort();
      sel.innerHTML = `<option value="">All</option>` + vals.map((v) => `<option>${esc(v)}</option>`).join("");
    });
    const dates = EDITIONS.map((e) => e.date).sort();
    const di = $("[data-tih-date]"); di.min = dates[0]; di.max = dates[dates.length - 1];
    box.hidden = false;
    const q = new URLSearchParams(location.search).get("q");
    if (q) { $("[data-tih-q]").value = q; run(); }
  }).catch(() => {});

  function run() {
    const q = $("[data-tih-q]").value.trim().toLowerCase();
    const f = {}; box.querySelectorAll("[data-tih-filter]").forEach((s) => { if (s.value) f[s.dataset.tihFilter] = s.value; });
    if (!q && !Object.keys(f).length) { results.innerHTML = ""; status.textContent = ""; return; }
    const words = q.split(/\s+/).filter(Boolean);
    const list = EVENTS.filter((e) => Object.entries(f).every(([k, v]) => e[k] === v) &&
      words.every((w) => [e.title, e.country, e.topic, String(e.year), e.section, e.edTitle].join(" ").toLowerCase().includes(w)));
    status.textContent = list.length ? `${list.length} event${list.length === 1 ? "" : "s"} found` : "No events match. Try fewer words or clear a filter.";
    results.innerHTML = list.slice(0, 100).map((e) => `<li><span class="tih-year">${esc(e.year)}</span><div><a href="${esc(e.url)}">${esc(e.title || e.edTitle)}</a><small>${esc([e.section, e.country, e.topic].filter(Boolean).join(" · "))} — edition of ${esc(longDate(e.edDate))}</small></div></li>`).join("");
  }
  let t; $("[data-tih-q]").addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 200); });
  box.querySelectorAll("[data-tih-filter]").forEach((s) => s.addEventListener("change", run));
  $("[data-tih-reset]").addEventListener("click", () => { $("[data-tih-q]").value = ""; box.querySelectorAll("[data-tih-filter]").forEach((s) => { s.value = ""; }); $("[data-tih-date]").value = ""; run(); });
  $("[data-tih-date]").addEventListener("change", (ev) => {
    const d = ev.target.value; if (!d) return;
    const exact = EDITIONS.find((e) => e.date === d);
    if (exact) { location.href = exact.url; return; }
    const sameDay = EDITIONS.filter((e) => e.date.slice(5) === d.slice(5));
    status.textContent = sameDay.length ? `No edition for ${longDate(d)}. Editions for the same day in other years:` : `There is no edition for ${longDate(d)} yet.`;
    results.innerHTML = sameDay.map((e) => `<li><span class="tih-year">${esc(e.date.slice(0, 4))}</span><div><a href="${esc(e.url)}">${esc(e.title)}</a><small>${esc(longDate(e.date))}</small></div></li>`).join("");
  });
})();
