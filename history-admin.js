// Today in History admin: prepare, schedule and publish daily History & Heritage editions.
// Access is enforced by Supabase (public.is_admin()); readers only ever see published editions
// whose date has arrived in Nairobi. Nothing here publishes automatically or invents content.
(() => {
  const A = window.IMMA_AUTH, U = window.ADS_UI, T = window.IMMA_TIH;
  const esc = (U && U.esc) || T.esc;
  const $ = (s, r) => (r || document).querySelector(s);
  const panel = $("#panel"), dlg = $("#dlg");
  if (!A || !A.configured) { $("#loading").textContent = "Supabase is not configured."; return; }
  const db = A.client;
  const toast = (m, k) => { const d = document.createElement("div"); d.className = "notice " + (k || "ok"); d.textContent = m; d.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;max-width:420px;box-shadow:0 10px 30px rgba(0,0,0,.2)"; document.body.appendChild(d); setTimeout(() => d.remove(), 5000); };
  const fail = (e) => toast((U && U.friendlyError ? U.friendlyError(e) : (e && e.message) || String(e)), "bad");
  const TYPES = T.ORDER.map((k) => [k, T.LABELS[k]]);
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const slugFor = (d) => { const [y, m, dd] = d.split("-").map(Number); return `today-in-history-${MONTHS[m - 1]}-${dd}-${y}`; };
  let ROWS = [];

  A.onChange(async (user) => {
    if (!user) { location.replace("signin.html?next=history-admin.html"); return; }
    const { data: isAdmin, error } = await db.rpc("is_admin");
    $("#loading").hidden = true;
    if (error || !isAdmin) { $("#denied").hidden = false; $("#denied-msg").innerHTML = "This page is for IMMA Media administrators (profiles.role = <b>admin</b>)."; return; }
    $("#dash").hidden = false;
    list();
  });
  $("#new").addEventListener("click", () => edit(null));
  $("#suggestions").addEventListener("click", suggestions);
  $("#editions").addEventListener("click", () => { $("#editions").hidden = true; $("#suggestions").hidden = false; list(); });

  // ---------- Before They Became Famous: reader suggestions (supabase/series-suggestions.sql) ----------
  async function suggestions() {
    $("#suggestions").hidden = true; $("#editions").hidden = false;
    panel.innerHTML = `<p class="muted">Loading suggestions…</p>`;
    const { data, error } = await db.from("series_suggestions").select("id,person,field,reason,reader_name,reader_email,status,created_at").order("created_at", { ascending: false }).limit(200);
    if (error) { panel.innerHTML = `<div class="notice bad">Could not load suggestions: ${esc(error.message)}. Has <code>supabase/series-suggestions.sql</code> been run?</div>`; return; }
    const STAT = ["new", "shortlisted", "declined", "done"];
    panel.innerHTML = `<div class="card"><h2 style="margin-top:0">Before They Became Famous: reader suggestions</h2>
      <p class="muted">Sent from “Who should we feature next?” on the series pages. Research and verify before commissioning; reader details are only for contacting them about their suggestion.</p>
      ${data.length ? `<table class="ha-table"><thead><tr><th>Received</th><th>Person</th><th>Why</th><th>From</th><th>Status</th></tr></thead><tbody>${data.map((r) => `
        <tr><td>${esc(new Date(r.created_at).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" }))}</td>
        <td><b>${esc(r.person)}</b>${r.field ? `<br><small class="muted">${esc(r.field)}</small>` : ""}</td>
        <td style="white-space:pre-wrap;max-width:420px">${esc(r.reason)}</td>
        <td>${esc(r.reader_name || "—")}${r.reader_email ? `<br><small><a href="mailto:${esc(r.reader_email)}">${esc(r.reader_email)}</a></small>` : ""}</td>
        <td><select data-sg="${r.id}" aria-label="Status for ${esc(r.person)}">${STAT.map((s) => `<option${s === r.status ? " selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>`
      : `<p>No suggestions yet.</p>`}</div>`;
    panel.querySelectorAll("[data-sg]").forEach((sel) => sel.addEventListener("change", async () => {
      const { error: e2 } = await db.from("series_suggestions").update({ status: sel.value }).eq("id", sel.dataset.sg);
      if (e2) fail(e2); else toast("Status saved.");
    }));
  }
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) dlg.close(); });

  // ---------- list ----------
  async function list() {
    panel.innerHTML = `<p class="muted">Loading editions…</p>`;
    const { data, error } = await db.from("history_editions").select("id,edition_date,edition_no,slug,title,status,updated_at").order("edition_date", { ascending: false });
    if (error) { panel.innerHTML = `<div class="notice bad">Could not load editions: ${esc(error.message)}. Has <code>supabase/history.sql</code> been run?</div>`; return; }
    ROWS = data;
    const today = T.nairobiToday();
    const badge = (r) => r.status !== "published" ? `<span class="ha-badge ha-draft">${esc(r.status)}</span>` : r.edition_date > today ? `<span class="ha-badge ha-sched">Scheduled</span>` : `<span class="ha-badge ha-live">Live</span>`;
    panel.innerHTML = data.length ? `<div class="card"><table class="ha-table"><thead><tr><th>Date</th><th>No.</th><th>Title</th><th>Status</th><th></th></tr></thead><tbody>${data.map((r) => `
      <tr><td>${esc(T.longDate(r.edition_date))}</td><td>${esc(r.edition_no || "")}</td><td>${esc(r.title)}<br><small class="muted">/history/today-in-history/${esc(r.slug)}/</small></td><td>${badge(r)}</td>
      <td><button class="btn-outline ha-small" data-edit="${r.id}">Edit</button>${r.status === "published" && r.edition_date <= today ? ` <a class="btn-outline ha-small" target="_blank" href="history/today-in-history/${esc(r.slug)}/">View</a>` : ""}</td></tr>`).join("")}</tbody></table>
      <p class="muted" style="margin-top:12px">Published editions get their permanent pages automatically within about 3 hours (and just after midnight Nairobi time for scheduled ones). Until then the homepage band and the edition link already show them live.</p></div>`
      : `<div class="card"><p>No editions yet. Choose <b>New edition</b> to prepare one.</p></div>`;
    panel.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", async () => {
      const { data: row, error: e2 } = await db.from("history_editions").select("*").eq("id", b.dataset.edit).single();
      if (e2) return fail(e2);
      edit(row);
    }));
  }

  // ---------- editor ----------
  const field = (name, label, value, type = "text", hint = "") => `<label>${label}${hint ? ` <span class="ha-hint">${hint}</span>` : ""}${type === "textarea" || type === "tall"
    ? `<textarea name="${name}"${type === "tall" ? ' class="tall"' : ""}>${esc(value || "")}</textarea>` : `<input type="${type}" name="${name}" value="${esc(value == null ? "" : value)}">`}</label>`;
  const imgFields = (im = {}) => `<details${im.src ? " open" : ""}><summary>Image and copyright</summary><div class="ha-grid" style="margin-top:8px">
      ${field("im_src", "Image file", im.src, "text", "/images/stories/name-1600.webp")}${field("im_alt", "Alt text", im.alt)}
      ${field("im_caption", "Caption", im.caption)}${field("im_credit", "Creator / credit", im.credit)}
      ${field("im_prefix", "Credit label", im.creditPrefix || "Photo", "text", "Photo, Painting, Image…")}${field("im_source", "Original source page", im.source, "url")}
      ${field("im_licence", "Copyright status / licence", im.licence)}${field("im_licenceUrl", "Licence link", im.licenceUrl, "url")}
      <label><span>Portrait (tall) image</span><input type="checkbox" name="im_portrait"${im.portrait ? " checked" : ""}></label>
      <label><span>Small original (show at natural size)</span><input type="checkbox" name="im_small"${im.small ? " checked" : ""}></label>
    </div></details>`;
  const eventHtml = (e = {}) => `<div class="ha-ev">
      <header>${field("ev_year", "Year", e.year, "text")}${field("ev_title", "Event title", e.title)}
        <div class="ha-row-btns"><button type="button" class="btn-outline" data-up>↑</button><button type="button" class="btn-outline" data-down>↓</button><button type="button" class="btn-outline" data-del>Remove event</button></div></header>
      <div class="ha-grid">${field("ev_label", "Label (lead story only)", e.label, "text", "e.g. Africa on this day")}${field("ev_country", "Country", e.country)}${field("ev_topic", "Topic", e.topic)}</div>
      ${field("ev_body", "Text", e.body, "tall", "Paragraphs separated by a blank line. Links: [text](https://…). *italic*, **bold**.")}
      ${imgFields(e.image || {})}
    </div>`;
  const sectionHtml = (s = { type: "world", events: [{}] }) => `<div class="ha-sec">
      <header><label>Section <select name="sec_type">${TYPES.map(([k, l]) => `<option value="${k}"${s.type === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
        ${field("sec_heading", "Heading (optional)", s.heading)}
        <div class="ha-row-btns"><button type="button" class="btn-outline" data-up>↑</button><button type="button" class="btn-outline" data-down>↓</button><button type="button" class="btn-outline" data-del>Remove section</button></div></header>
      <div class="ha-events">${(s.events || []).map(eventHtml).join("")}</div>
      <button type="button" class="btn-outline ha-small" data-add-event>+ Add event</button>
    </div>`;

  function edit(row) {
    const r = row || { edition_date: T.nairobiToday(), edition_no: (Math.max(0, ...ROWS.map((x) => x.edition_no || 0)) + 1), status: "draft", author: "desk", tags: ["Today in History"],
      sections: [{ type: "lead", events: [{}] }, { type: "kenya", events: [{}] }, { type: "africa", events: [] }, { type: "world", events: [{}] }, { type: "born", events: [] }, { type: "didyouknow", events: [] }], sources: [] };
    panel.innerHTML = `<form class="card ha-form" id="f" novalidate>
      <h2>${row ? "Edit edition" : "New edition"}</h2>
      <div class="ha-grid">
        ${field("edition_date", "Edition date", r.edition_date, "date")}${field("edition_no", "Edition number", r.edition_no, "number")}
        ${field("slug", "Web address", r.slug || slugFor(r.edition_date), "text", "never change once live")}
        <label>Status <select name="status">${["draft", "published", "archived"].map((s) => `<option${r.status === s ? " selected" : ""}>${s}</option>`).join("")}</select>
          <span class="ha-hint">Published + a future date = scheduled.</span></label>
        ${field("author", "Author key", r.author, "text", "tools/authors.json, e.g. desk")}
      </div>
      ${field("title", "Headline", r.title)}${field("dek", "Standfirst", r.dek, "textarea")}
      <div class="ha-grid">${field("seo_title", "SEO title", r.seo_title, "text", "≤ 70 characters")}${field("tags", "Tags", (r.tags || []).join(", "), "text", "comma-separated")}</div>
      ${field("description", "Meta description", r.description, "textarea", "≤ 170 characters")}
      <div class="ha-grid">${field("cover_date", "Typographic cover: date", (r.cover || {}).date, "text", "optional, e.g. 29 November 1929")}${field("cover_line", "Typographic cover: line", (r.cover || {}).line)}</div>
      <h3>Sections <span class="ha-hint">Empty sections are hidden on the site. Only verified events with sources.</span></h3>
      <div id="secs">${(r.sections || []).map(sectionHtml).join("")}</div>
      <button type="button" class="btn-outline" id="add-sec">+ Add section</button>
      ${field("closing", "Closing words", r.closing, "textarea")}
      ${field("sources", "Sources and historical references", (r.sources || []).map((x) => [x.name, x.url, x.publisher, x.date, x.note].map((v) => v || "").join(" | ").replace(/( \| )+$/, "")).join("\n"), "tall",
        "One per line: Title | https://link | Publisher | YYYY-MM-DD | Note (e.g. Sponsored)")}
      <div class="ha-actions">
        <button class="btn" type="submit">Save</button>
        <button class="btn-outline" type="button" id="prev">Preview</button>
        <button class="btn-outline" type="button" id="back">Back to the list</button>
        ${row ? `<button class="btn-outline" type="button" id="del" style="margin-left:auto">Delete</button>` : ""}
      </div>
    </form>`;
    const f = $("#f");
    f.edition_date.addEventListener("change", () => { if (!row) f.slug.value = slugFor(f.edition_date.value); });
    f.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const block = b.closest(".ha-ev") || b.closest(".ha-sec");
      if (b.hasAttribute("data-add-event")) b.previousElementSibling.insertAdjacentHTML("beforeend", eventHtml({}));
      else if (b.hasAttribute("data-del") && block && confirm("Remove this " + (block.classList.contains("ha-ev") ? "event" : "section") + "?")) block.remove();
      else if (b.hasAttribute("data-up") && block && block.previousElementSibling) block.parentNode.insertBefore(block, block.previousElementSibling);
      else if (b.hasAttribute("data-down") && block && block.nextElementSibling) block.parentNode.insertBefore(block.nextElementSibling, block);
    });
    $("#add-sec").addEventListener("click", () => $("#secs").insertAdjacentHTML("beforeend", sectionHtml()));
    $("#back").addEventListener("click", list);
    $("#prev").addEventListener("click", () => {
      const ed = collect(f);
      $("#dlg-title").textContent = "Preview: " + (ed.title || "untitled");
      $("#dlg-body").innerHTML = `<div class="tih-page ha-preview"><article class="tih-article"><header class="tih-masthead"><p class="tih-dateline">${esc(T.fullDate(ed.edition_date))}</p><h1>${esc(ed.title)}</h1><p class="tih-dek">${esc(ed.dek || "")}</p></header>
        <div class="tih-body">${T.renderBody(ed)}</div><section class="bf-sources"><h2>Sources and historical references</h2>${T.sourcesList(ed)}</section></article></div>`;
      dlg.showModal();
    });
    if (row) $("#del").addEventListener("click", async () => {
      if (!confirm(`Delete the edition of ${T.longDate(row.edition_date)} permanently? This cannot be undone.`)) return;
      const { error } = await db.from("history_editions").delete().eq("id", row.id);
      if (error) return fail(error);
      toast("Edition deleted."); list();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ed = collect(f);
      const problems = [];
      if (!ed.edition_date) problems.push("an edition date");
      if (!ed.title || ed.title.length < 5) problems.push("a headline");
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(ed.slug)) problems.push("a web address in lower-case letters, numbers and dashes");
      if (ed.seo_title && ed.seo_title.length > 70) problems.push("an SEO title of 70 characters or fewer");
      if (ed.description && ed.description.length > 170) problems.push("a meta description of 170 characters or fewer");
      if (ed.status === "published" && !T.sectionsOf(ed).length) problems.push("at least one event before publishing");
      if (ed.status === "published" && !ed.sources.length) problems.push("sources before publishing");
      const noRights = T.events(ed).length && ed.sections.some((s) => s.events.some((ev) => ev.image && ev.image.src && (!ev.image.credit || !ev.image.licence || !ev.image.alt)));
      if (noRights) problems.push("a credit, copyright status and alt text for every image");
      if (problems.length) return toast("Please add " + problems.join("; ") + ".", "bad");
      const q = row ? db.from("history_editions").update(ed).eq("id", row.id).select().single() : db.from("history_editions").insert(ed).select().single();
      const { data, error } = await q;
      if (error) return fail(error);
      toast(ed.status === "published" ? (ed.edition_date > T.nairobiToday() ? "Saved and scheduled." : "Saved and published. Its permanent page is built automatically within about 3 hours.") : "Draft saved.");
      edit(data);
    });
  }

  function collect(f) {
    const v = (n, root) => { const el = (root || f).querySelector(`[name="${n}"]`); return el ? (el.type === "checkbox" ? el.checked : el.value.trim()) : ""; };
    const sections = [...f.querySelectorAll(".ha-sec")].map((s) => ({
      type: v("sec_type", s), heading: v("sec_heading", s) || undefined,
      events: [...s.querySelectorAll(".ha-ev")].map((ev) => {
        const im = { src: v("im_src", ev), alt: v("im_alt", ev), caption: v("im_caption", ev), credit: v("im_credit", ev), creditPrefix: v("im_prefix", ev), source: v("im_source", ev),
          licence: v("im_licence", ev), licenceUrl: v("im_licenceUrl", ev), portrait: v("im_portrait", ev) || undefined, small: v("im_small", ev) || undefined };
        const y = v("ev_year", ev);
        const o = { year: /^-?\d+$/.test(y) ? Number(y) : y, title: v("ev_title", ev), label: v("ev_label", ev) || undefined, country: v("ev_country", ev), topic: v("ev_topic", ev), body: v("ev_body", ev) };
        if (im.src) { Object.keys(im).forEach((k) => { if (im[k] === "" || im[k] === undefined) delete im[k]; }); o.image = im; }
        return o;
      }).filter((o) => o.title || o.body)
    }));
    const sources = v("sources").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0]).map(([name, url, publisher, date, note]) => {
      const o = { name }; if (url) o.url = url; if (publisher) o.publisher = publisher; if (/^\d{4}-\d{2}-\d{2}$/.test(date || "")) o.date = date; if (note) o.note = note; return o;
    });
    return { edition_date: v("edition_date"), edition_no: Number(v("edition_no")) || null, slug: v("slug"), status: v("status"), author: v("author") || "desk",
      title: v("title"), dek: v("dek") || null, seo_title: v("seo_title") || null, description: v("description") || null,
      tags: v("tags").split(",").map((t) => t.trim()).filter(Boolean), sections, closing: v("closing") || null, sources,
      ...(v("cover_date") ? { cover: { date: v("cover_date"), line: v("cover_line") || undefined } } : {}) };
  }
})();
