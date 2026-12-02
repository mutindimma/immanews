// News Intelligence Centre: private editorial dashboard (news-intel.html).
// All data lives in Supabase (supabase/news-intel.sql). Every table and function checks
// public.is_admin() on the server, so hiding this page is not what protects it.
// Feeds are fetched by the database (pg_net + pg_cron), never by the browser.
// Nothing here publishes anything: drafts need an editor's approval and the normal publishing step.
(() => {
  const A = window.IMMA_AUTH, U = window.ADS_UI || {};
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = U.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const panel = $("#panel"), dlg = $("#dlg");
  if (!A || !A.configured) { $("#loading").textContent = "Supabase is not configured."; return; }
  const db = A.client;

  // The site's own category names (taxonomy.js maps them to News / Lifestyle / Education)
  const CATEGORIES = ["Kenya", "Nairobi", "Politics", "International", "Africa", "Business", "Technology", "Sports",
    "IMMA Living", "IMMA Style", "Food & Recipes", "Health", "Travel", "Family & Relationships", "Personal Finance",
    "History & Heritage", "Science & Discovery", "General Knowledge", "Schools & Universities", "Careers & Skills", "Scholarships", "Explainers"];
  const STATUS = { new: "Awaiting review", saved: "Saved", researching: "Researching", drafted: "Draft started", duplicate: "Duplicate", rejected: "Rejected", archived: "Archived" };
  const ERRORS = {
    not_authorised: "Only IMMA Media administrators can do this.", url_not_allowed: "That address is not allowed. Use a public http(s) feed address (no IP addresses, ports or private hosts).",
    draft_incomplete: "Write an original headline and at least 600 characters of body text first.", needs_two_sources: "Add at least two sources, including an independent or primary source.",
    unverified_claims_remain: "Resolve or remove everything listed under “Still unverified” first.", fact_check_incomplete: "Complete every item on the fact-checking checklist first.",
    image_check_incomplete: "Complete the image licensing checklist (or remove the photo) first.", use_approve_action: "Use the Approve button: approval is recorded against your account.",
    approve_before_publishing: "A draft must be approved before it can be marked as published."
  };
  const say = (msg, bad) => { const t = $("#toast"); t.textContent = msg; t.className = "ni-toast" + (bad ? " bad" : ""); t.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => (t.hidden = true), 5000); };
  const fail = (e) => { const m = (e && (e.message || e.details)) || String(e); say(ERRORS[m] || (U.friendlyError ? U.friendlyError(e) : m), true); };
  const ago = (d) => {
    if (!d) return "never";
    const s = (Date.now() - new Date(d).getTime()) / 1000;
    if (s < 0) return "in " + Math.round(-s / 60) + " min";
    if (s < 90) return "just now"; if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago"; return Math.round(s / 86400) + " days ago";
  };
  const when = (d) => d ? new Date(d).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const level = (p) => p >= 70 ? ["high", "High priority", "p-high"] : p >= 45 ? ["med", "Medium", "p-med"] : ["low", "Low", "p-low"];
  const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? u : "#";
  const words = (s) => String(s || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();

  let SOURCES = [], STATS = null, TAB = "overview";
  const filters = { q: "", category: "", source: "", status: "new", from: "", to: "", priority: "", kenya: false, breaking: false, policy: false, page: 0 };

  // ---------- access ----------
  A.onChange(async (user) => {
    if (!user) { location.replace("signin.html?next=news-intel.html"); return; }
    const { data: isAdmin, error } = await db.rpc("is_admin");
    $("#loading").hidden = true;
    if (error || !isAdmin) { $("#denied").hidden = false; $("#denied-msg").innerHTML = "This page is for IMMA Media administrators (profiles.role = <b>admin</b>)."; return; }
    $("#dash").hidden = false;
    await loadSources();
    await loadStats();
    const t = (location.hash || "").slice(1);
    show(["overview", "queue", "saved", "drafts", "sources", "monitor"].includes(t) ? t : "overview");
  });
  $$(".dash-nav [data-tab]").forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) dlg.close(); });
  $("#refresh-all").addEventListener("click", () => refresh(null));

  async function loadSources() {
    const { data, error } = await db.from("intel_sources").select("*").order("name");
    if (error) { panel.innerHTML = `<div class="notice bad">Could not load sources: ${esc(error.message)}. Has <code>supabase/news-intel.sql</code> been run?</div>`; throw error; }
    SOURCES = data;
  }
  async function loadStats() {
    const { data, error } = await db.rpc("intel_stats");
    if (error) return fail(error);
    STATS = data;
    $("#c-awaiting").textContent = data.awaiting || "";
    $("#c-saved").textContent = data.saved || "";
    $("#c-drafts").textContent = data.drafts || "";
    $("#updated").textContent = "Last fetch " + ago(data.last_fetch);
  }
  const srcName = (id) => (SOURCES.find((s) => s.id === id) || {}).name || "Unknown source";

  function show(tab) {
    TAB = tab;
    history.replaceState(null, "", "#" + tab);
    $$(".dash-nav [data-tab]").forEach((b) => { b.classList.toggle("on", b.dataset.tab === tab); b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false"); });
    ({ overview, queue: () => queue("queue"), saved: () => queue("saved"), drafts, sources, monitor })[tab]();
    panel.focus({ preventScroll: true });
  }

  // ---------- manual refresh ----------
  async function refresh(sourceId) {
    const btn = $("#refresh-all");
    btn.disabled = true; btn.textContent = "Refreshing…";
    try {
      const { data: n, error } = await db.rpc("intel_refresh", { p_source: sourceId });
      if (error) throw error;
      if (!n) { say("Nothing to fetch right now: sources fetched in the last 2 minutes are skipped, and each website is asked once per run."); return; }
      say(`Requested ${n} feed${n === 1 ? "" : "s"}. Waiting for the publishers to answer…`);
      let pending = n;
      for (let i = 0; i < 4 && pending > 0; i++) {
        await new Promise((r) => setTimeout(r, 8000));
        const { data: r, error: e2 } = await db.rpc("intel_collect_now");
        if (e2) throw e2;
        pending = r.pending;
      }
      await loadSources(); await loadStats();
      say(pending ? `Most feeds are in. ${pending} still waiting: the next scheduled run collects them.` : "Refresh complete.");
      show(TAB);
    } catch (e) { fail(e); } finally { btn.disabled = false; btn.textContent = "Refresh all sources"; }
  }

  // ---------- overview ----------
  function overview() {
    const s = STATS || {};
    const enabled = SOURCES.filter((x) => x.enabled);
    const health = (x) => !x.enabled ? ["", "Disabled"] : x.consecutive_failures > 0 ? ["bad", `Failing (${x.consecutive_failures})`] : !x.last_success_at ? ["warn", "Waiting for first fetch"] : ["ok", "Healthy"];
    panel.innerHTML = `
      <h2>Overview</h2>
      <div class="ni-stats">
        <div class="ni-stat"><b>${s.total ?? 0}</b><span>Total incoming stories</span></div>
        <div class="ni-stat"><b>${s.today ?? 0}</b><span>Retrieved in 24 hours</span></div>
        <div class="ni-stat green"><b>${s.sources_enabled ?? 0}</b><span>Active RSS sources</span></div>
        <div class="ni-stat red"><b>${s.breaking ?? 0}</b><span>Breaking candidates</span></div>
        <div class="ni-stat gold"><b>${s.awaiting ?? 0}</b><span>Awaiting review</span></div>
        <div class="ni-stat"><b>${s.saved ?? 0}</b><span>Saved stories</span></div>
        <div class="ni-stat"><b>${s.drafts ?? 0}</b><span>Draft articles</span></div>
        <div class="ni-stat ${s.sources_failing ? "red" : ""}"><b>${s.sources_failing ?? 0}</b><span>Failing sources</span></div>
      </div>
      <p class="ni-muted ni-small">Last successful update ${esc(ago(s.last_success))} · next scheduled fetch ${esc(ago(s.next_fetch))}. ${s.conflict_flagged ? `${s.conflict_flagged} conflict-related ${s.conflict_flagged === 1 ? "story is" : "stories are"} hidden under the IMMA editorial policy (show them with the filter).` : ""}</p>
      <h3>Top stories for Kenyan readers</h3>
      <div class="ni-list" id="top"></div>
      <h3>Source health</h3>
      <div class="ni-table-wrap"><table class="ni-table"><thead><tr><th>Source</th><th>Status</th><th>Last successful update</th><th>Stories</th><th>Last problem</th></tr></thead><tbody>
        ${enabled.concat(SOURCES.filter((x) => !x.enabled)).map((x) => { const [c, l] = health(x); return `<tr><td><b>${esc(x.name)}</b><br><span class="ni-muted ni-small">${esc(x.category)} · ${esc(x.country)}</span></td><td><span class="ni-dot ${c}"></span>${esc(l)}</td><td>${esc(ago(x.last_success_at))}</td><td>${x.items_total}</td><td class="ni-err">${esc(x.last_error || "")}</td></tr>`; }).join("")}
      </tbody></table></div>`;
    loadItems({ status: "new", kenya: false, breaking: false, policy: false, sort: "priority", limit: 8 }).then((rows) => {
      $("#top").innerHTML = rows.length ? rows.map(itemCard).join("") : `<div class="ni-empty">No stories yet. They arrive within minutes of the first scheduled fetch.</div>`;
      bindItems($("#top"), rows);
    }).catch(fail);
  }

  // ---------- story queue ----------
  async function loadItems(f) {
    let q = db.from("intel_items").select("id,source_id,url,title,summary,author,published_at,retrieved_at,category,country,cluster_id,related_count,kenya_score,conflict_flag,priority_score,is_breaking,status,duplicate_of,notes");
    if (f.status === "saved+") q = q.in("status", ["saved", "researching", "drafted"]);
    else if (f.status) q = q.eq("status", f.status);
    if (!f.policy) q = q.eq("conflict_flag", false);
    if (f.kenya) q = q.gt("kenya_score", 0);
    if (f.breaking) q = q.eq("is_breaking", true);
    if (f.category) q = q.eq("category", f.category);
    if (f.source) q = q.eq("source_id", f.source);
    if (f.from) q = q.gte("published_at", f.from + "T00:00:00+03:00");
    if (f.to) q = q.lte("published_at", f.to + "T23:59:59+03:00");
    if (f.priority === "high") q = q.gte("priority_score", 70);
    if (f.priority === "med") q = q.gte("priority_score", 45);
    const term = words(f.q).slice(0, 80);
    if (term) q = q.or(`title.ilike.*${term}*,summary.ilike.*${term}*`);
    q = f.sort === "priority" ? q.order("priority_score", { ascending: false }).order("published_at", { ascending: false }) : q.order("published_at", { ascending: false });
    const per = f.limit || 40, from = (f.page || 0) * per;
    const { data, error } = await q.range(from, from + per - 1);
    if (error) throw error;
    return data;
  }

  function itemCard(it) {
    const [lv, label, cls] = level(it.priority_score);
    return `<article class="ni-item ${cls}" data-id="${it.id}">
      <div class="ni-item-body">
        <div class="ni-tags">
          <span class="ni-tag ${lv}" title="Editorial priority score ${it.priority_score}/100">${label} · ${it.priority_score}</span>
          ${it.is_breaking ? `<span class="ni-tag breaking">Breaking candidate</span>` : ""}
          ${it.kenya_score > 0 ? `<span class="ni-tag kenya">Kenya-relevant</span>` : ""}
          ${it.conflict_flag ? `<span class="ni-tag policy" title="IMMA editorial policy: no war or armed-conflict stories">Conflict: outside editorial policy</span>` : ""}
          ${it.status !== "new" ? `<span class="ni-tag status">${esc(STATUS[it.status])}</span>` : ""}
        </div>
        <h3><a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">${esc(it.title)}</a></h3>
        <p class="ni-meta">${esc(srcName(it.source_id))} · published ${esc(when(it.published_at))} · retrieved ${esc(ago(it.retrieved_at))} · ${esc(it.country || "")}</p>
        ${it.summary ? `<p class="ni-sum">${esc(it.summary)}</p>` : ""}
        <div class="ni-actions">
          <a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">View original ↗</a>
          ${it.status !== "saved" ? `<button type="button" data-act="saved">Save</button>` : ""}
          <button type="button" data-act="research">Research</button>
          <button type="button" class="primary" data-act="draft">Create draft</button>
          <label class="sr-only" for="cat-${it.id}">Category</label>
          <select id="cat-${it.id}" data-act="category">${CATEGORIES.concat(CATEGORIES.includes(it.category) ? [] : [it.category]).filter(Boolean).map((c) => `<option${c === it.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
          ${it.related_count > 0 ? `<button type="button" data-act="related">${it.related_count} related</button>` : ""}
          <button type="button" data-act="duplicate">Duplicate</button>
          <button type="button" class="danger" data-act="rejected" title="Also removes it from Around the Web and the Videos page">Reject</button>
          <button type="button" data-act="archived">Archive</button>
          ${it.status !== "new" ? `<button type="button" data-act="new">Back to review</button>` : ""}
        </div>
        <div class="ni-related" hidden></div>
      </div>
    </article>`;
  }

  function bindItems(root, rows) {
    root.querySelectorAll(".ni-item").forEach((card) => {
      const it = rows.find((r) => r.id === card.dataset.id);
      card.querySelectorAll("[data-act]").forEach((el) => {
        const ev = el.tagName === "SELECT" ? "change" : "click";
        el.addEventListener(ev, () => act(el.dataset.act, it, card, el));
      });
    });
  }

  async function related(it) {
    const { data, error } = await db.from("intel_items").select("id,title,url,source_id,published_at").eq("cluster_id", it.cluster_id).neq("id", it.id).order("published_at");
    if (error) throw error;
    return data;
  }

  async function act(a, it, card, el) {
    try {
      if (a === "category") {
        const { error } = await db.from("intel_items").update({ category: el.value }).eq("id", it.id);
        if (error) throw error;
        it.category = el.value; return say("Category saved.");
      }
      if (a === "related") {
        const box = card.querySelector(".ni-related");
        if (!box.hidden) { box.hidden = true; return; }
        const rel = await related(it);
        box.innerHTML = `<b>Other coverage of this event</b><ul>${rel.map((r) => `<li><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a> — ${esc(srcName(r.source_id))}, ${esc(when(r.published_at))}</li>`).join("")}</ul>`;
        box.hidden = false; return;
      }
      if (a === "research") return research(it);
      if (a === "draft") {
        const { data: id, error } = await db.rpc("intel_create_draft", { p_item: it.id });
        if (error) throw error;
        say("Draft created. Write the story in your own words and verify every fact.");
        await loadStats();
        return editDraft(id);
      }
      let dupOf = null;
      if (a === "duplicate") {
        const rel = await related(it);
        const earlier = rel.find((r) => new Date(r.published_at) <= new Date(it.published_at)) || rel[0];
        dupOf = earlier ? earlier.id : null;
      }
      const status = a === "duplicate" ? "duplicate" : a;
      const { error } = await db.rpc("intel_set_status", { p_ids: [it.id], p_status: status, p_duplicate_of: dupOf });
      if (error) throw error;
      say(`Marked as ${STATUS[status].toLowerCase()}.`);
      card.remove();
      loadStats();
    } catch (e) { fail(e); }
  }

  function research(it) {
    const q = encodeURIComponent(words(it.title).split(" ").slice(0, 12).join(" "));
    const searches = [
      ["Kenya government sites (.go.ke)", `https://www.google.com/search?q=${q}+site%3Ago.ke`],
      ["Kenya National Bureau of Statistics", `https://www.google.com/search?q=${q}+site%3Aknbs.or.ke`],
      ["Kenya Law (Acts, rulings, Gazette)", `https://www.google.com/search?q=${q}+site%3Akenyalaw.org`],
      ["Parliament of Kenya", `https://www.google.com/search?q=${q}+site%3Aparliament.go.ke`],
      ["UN, WHO and other agencies", `https://www.google.com/search?q=${q}+site%3Aun.org+OR+site%3Awho.int`],
      ["Other news coverage", `https://www.google.com/search?tbm=nws&q=${q}`]
    ];
    $("#dlg-title").textContent = "Research this story";
    $("#dlg-body").innerHTML = `
      <p><b>${esc(it.title)}</b><br><span class="ni-muted">${esc(srcName(it.source_id))} · ${esc(when(it.published_at))}</span></p>
      <p><a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">Read the original report ↗</a></p>
      <h3>1. What is the underlying event?</h3>
      <p class="ni-muted">Separate what happened (confirmed) from what is claimed (allegation) and what is expected (speculation). Note who confirmed each fact.</p>
      <h3>2. Other coverage found by IMMA's sources</h3><div id="rs-rel" class="ni-muted">Loading…</div>
      <h3>3. Find primary and independent sources</h3>
      <p class="ni-muted">Prefer official documents, statements, data and court records over other news reports. These searches open in a new tab.</p>
      <ul>${searches.map(([l, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)} ↗</a></li>`).join("")}</ul>
      <h3>4. Research &amp; Draft with AI</h3>
      ${aiPanel()}
      <div class="ni-sticky"><button class="btn" type="button" id="rs-draft">Create a draft from this story</button><button class="btn-outline" type="button" data-close>Close</button></div>`;
    dlg.showModal();
    db.rpc("intel_set_status", { p_ids: [it.id], p_status: "researching" }).then(() => loadStats());
    related(it).then((rel) => { $("#rs-rel").innerHTML = rel.length ? `<ul>${rel.map((r) => `<li><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a> — ${esc(srcName(r.source_id))}</li>`).join("")}</ul>` : "No other coverage yet from IMMA's sources."; }).catch(fail);
    $("#rs-draft").addEventListener("click", async () => {
      const { data: id, error } = await db.rpc("intel_create_draft", { p_item: it.id });
      if (error) return fail(error);
      editDraft(id);
    });
  }

  function aiPanel() {
    const ai = (STATS && STATS.ai) || {};
    return ai.configured ? `<div class="ni-ai">AI provider: <b>${esc(ai.provider)}</b>. Monthly limit $${esc(ai.monthly_limit_usd)}.</div>`
      : `<div class="ni-ai"><b>AI assistance is not connected.</b> No AI provider or API key has been set up for IMMA News, so this centre does not generate text, and nothing here pretends to. Use the manual workflow: research the event, write the story in your own words, and complete the fact-checking and image checklists in the draft. An AI provider can be added later on the server (never in this page); see <code>NEWS-INTELLIGENCE-GUIDE.md</code>.</div>`;
  }

  function queue(kind) {
    const saved = kind === "saved";
    const f = saved ? Object.assign({}, filters, { status: "saved+" }) : filters;
    const cats = [...new Set(SOURCES.map((s) => s.category).concat(CATEGORIES))].sort();
    panel.innerHTML = `
      <h2>${saved ? "Saved &amp; research" : "Incoming stories"}</h2>
      <form class="ni-filters" id="flt" role="search" aria-label="Filter stories">
        <label class="ni-search">Search<input type="search" name="q" value="${esc(f.q)}" placeholder="Headline or summary words"></label>
        <label>Category<select name="category"><option value="">All categories</option>${cats.map((c) => `<option${c === f.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label>Source<select name="source"><option value="">All sources</option>${SOURCES.map((s) => `<option value="${s.id}"${s.id === f.source ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
        ${saved ? "" : `<label>Status<select name="status">${[["new", "Awaiting review"], ["", "All statuses"], ["duplicate", "Duplicates"], ["rejected", "Rejected"], ["archived", "Archived"]].map(([v, l]) => `<option value="${v}"${v === f.status ? " selected" : ""}>${l}</option>`).join("")}</select></label>`}
        <label>Priority<select name="priority"><option value="">Any priority</option><option value="high"${f.priority === "high" ? " selected" : ""}>High only</option><option value="med"${f.priority === "med" ? " selected" : ""}>Medium and high</option></select></label>
        <label>Published from<input type="date" name="from" value="${esc(f.from)}"></label>
        <label>Published to<input type="date" name="to" value="${esc(f.to)}"></label>
        <div class="ni-checks">
          <label><input type="checkbox" name="kenya"${f.kenya ? " checked" : ""}> Kenya-relevant only</label>
          <label><input type="checkbox" name="breaking"${f.breaking ? " checked" : ""}> Breaking candidates only</label>
          <label><input type="checkbox" name="policy"${f.policy ? " checked" : ""}> Show conflict stories (outside editorial policy)</label>
          <button type="button" class="btn-outline ni-small" id="flt-reset">Clear filters</button>
        </div>
      </form>
      <div class="ni-resultline"><span id="res-count" aria-live="polite">Loading…</span><span>Sorted by editorial priority, then newest</span></div>
      <div class="ni-list" id="list"></div>
      <p class="ni-more"><button class="btn-outline" type="button" id="more" hidden>Load more</button></p>`;
    let page = 0, rows = [];
    const read = () => {
      const fm = $("#flt");
      Object.assign(filters, { q: fm.q.value, category: fm.category.value, source: fm.source.value, priority: fm.priority.value, from: fm.from.value, to: fm.to.value,
        kenya: fm.kenya.checked, breaking: fm.breaking.checked, policy: fm.policy.checked });
      if (!saved) filters.status = fm.status.value;
      return saved ? Object.assign({}, filters, { status: "saved+" }) : Object.assign({}, filters);
    };
    const run = async (append) => {
      const cur = read(); cur.page = page; cur.sort = "priority";
      try {
        const got = await loadItems(cur);
        rows = append ? rows.concat(got) : got;
        const list = $("#list");
        if (!append) list.innerHTML = "";
        if (!rows.length) list.innerHTML = `<div class="ni-empty">No stories match these filters.</div>`;
        else { const tmp = document.createElement("div"); tmp.innerHTML = got.map(itemCard).join(""); bindItems(tmp, got); while (tmp.firstChild) list.appendChild(tmp.firstChild); }
        $("#res-count").textContent = `${rows.length} ${rows.length === 1 ? "story" : "stories"} shown`;
        $("#more").hidden = got.length < 40;
      } catch (e) { fail(e); $("#res-count").textContent = "Could not load stories."; }
    };
    let t;
    $("#flt").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { page = 0; run(false); }, 300); });
    $("#flt").addEventListener("submit", (e) => { e.preventDefault(); page = 0; run(false); });
    $("#flt-reset").addEventListener("click", () => { Object.assign(filters, { q: "", category: "", source: "", status: "new", from: "", to: "", priority: "", kenya: false, breaking: false, policy: false }); queue(kind); });
    $("#more").addEventListener("click", () => { page++; run(true); });
    run(false);
  }

  // ---------- drafts ----------
  const FACT = [["event", "The underlying event is identified, and what is confirmed is clearly separated from allegations and speculation."],
    ["primary", "At least one primary source (official document, statement, data, court record or direct witness) has been read."],
    ["independent", "The key facts are confirmed by at least two independent sources, not one report repeated by others."],
    ["dates", "All dates and times are checked against the sources."], ["names", "All names, titles and spellings are checked."],
    ["figures", "All numbers, money amounts and statistics are checked against the original source."],
    ["quotes", "Every quotation is checked word-for-word against a recording, transcript or the original publication (or there are no quotations)."],
    ["claims", "Allegations are attributed and labelled; anyone accused has been given a chance to respond where appropriate."],
    ["original", "The article is written in IMMA's own words and structure; it does not paraphrase a single copyrighted article."],
    ["links", "Every source is linked in the source list below."]];
  const IMG = [["rights", "IMMA has the right to publish this photo (our own, licensed, public domain or an open licence that allows it)."],
    ["credit", "The photographer or creator is credited exactly as the licence requires."], ["source", "The original source page is recorded."],
    ["licence", "The licence name and link are recorded."], ["modified", "Any changes (crop, resize, edits) are recorded."],
    ["alt", "Descriptive alt text is written."], ["not_stock_scrape", "The photo was not taken from Google Images, social media or an agency without permission."]];

  async function drafts() {
    panel.innerHTML = `<h2>Drafts</h2><p class="ni-muted">Original IMMA News articles started from incoming stories. A draft can only be approved by an administrator once the fact-checking checklist (and, if there is a photo, the image licensing checklist) is complete. Approved drafts are then published through the normal IMMA publishing process.</p><div id="dl">Loading…</div>`;
    const { data, error } = await db.from("intel_drafts").select("id,headline,working_title,category,status,updated_at,approved_at").order("updated_at", { ascending: false }).limit(200);
    if (error) return fail(error);
    $("#dl").innerHTML = data.length ? `<div class="ni-table-wrap"><table class="ni-table"><thead><tr><th>Headline</th><th>Category</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody>${data.map((d) => `
      <tr><td><b>${esc(d.headline || "(no headline yet)")}</b><br><span class="ni-muted ni-small">From: ${esc(d.working_title || "manual draft")}</span></td><td>${esc(d.category)}</td>
      <td>${esc({ draft: "Draft", in_review: "In review", approved: "Approved", rejected: "Rejected", published: "Published" }[d.status])}</td><td>${esc(ago(d.updated_at))}</td>
      <td><button class="btn-outline ni-small" data-edit="${d.id}">Open</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="ni-empty">No drafts yet. Use “Create draft” on an incoming story.</div>`;
    $$("[data-edit]", panel).forEach((b) => b.addEventListener("click", () => editDraft(b.dataset.edit)));
  }

  async function editDraft(id) {
    const { data: d, error } = await db.from("intel_drafts").select("*").eq("id", id).single();
    if (error) return fail(error);
    const img = d.image || {}, fc = d.fact_checks || {}, ic = d.image_checks || {};
    const count = (n, max) => `<span class="ni-counter" data-count="${n}" data-max="${max}"></span>`;
    const srcRow = (s = {}) => `<div class="ni-src-row"><input aria-label="Source name" name="s_name" value="${esc(s.name || "")}" placeholder="Publisher or document"><input aria-label="Source link" name="s_url" type="url" value="${esc(s.url || "")}" placeholder="https://…"><label class="ni-row ni-small"><input type="checkbox" name="s_primary"${s.primary ? " checked" : ""}> Primary</label><button type="button" class="btn-outline ni-small" data-del>Remove</button></div>`;
    $("#dlg-title").textContent = d.headline || "New draft";
    $("#dlg-body").innerHTML = `
      <form class="ni-form" id="df" novalidate>
        ${d.working_title ? `<p class="ni-muted ni-small">Started from: “${esc(d.working_title)}”. Do not reuse its wording.</p>` : ""}
        <label>Headline (original IMMA wording) ${count("headline", 110)}<input name="headline" value="${esc(d.headline)}" maxlength="200"></label>
        <label>Standfirst / summary ${count("dek", 220)}<textarea name="dek">${esc(d.dek)}</textarea></label>
        <div class="ni-grid2">
          <label>Category<select name="category">${CATEGORIES.map((c) => `<option${c === d.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
          <label>Tags <span class="hint">comma separated</span><input name="tags" value="${esc(d.tags)}"></label>
        </div>
        <label>Article text <span class="hint">Your own reporting and words. Paragraphs separated by a blank line; ## for sub-headings.</span><textarea class="tall" name="body">${esc(d.body)}</textarea></label>
        <div class="ni-grid2">
          <label>SEO title ${count("seo_title", 60)}<input name="seo_title" value="${esc(d.seo_title)}"></label>
          <label>SEO description ${count("seo_description", 155)}<textarea name="seo_description">${esc(d.seo_description)}</textarea></label>
        </div>
        <fieldset class="ni-fieldset"><legend>Sources (link every one)</legend><div id="srcs" class="ni-checklist">${(d.sources || []).map(srcRow).join("")}</div>
          <button type="button" class="btn-outline ni-small" id="add-src" style="margin-top:8px">+ Add source</button></fieldset>
        <label>Still unverified <span class="hint">List every claim, figure or quote you have not confirmed yet. Approval is blocked until this is empty.</span><textarea name="unverified">${esc(d.unverified)}</textarea></label>
        <fieldset class="ni-fieldset"><legend>Fact-checking checklist</legend><div class="ni-checklist">${FACT.map(([k, l]) => `<label><input type="checkbox" name="fc_${k}"${fc[k] ? " checked" : ""}> ${esc(l)}</label>`).join("")}</div></fieldset>
        <fieldset class="ni-fieldset"><legend>Photograph (optional) and licensing</legend>
          <div class="ni-grid2">
            <label>Image file or URL<input name="im_src" value="${esc(img.src || "")}" placeholder="/images/stories/…"></label>
            <label>Alt text<input name="im_alt" value="${esc(img.alt || "")}"></label>
            <label>Caption<input name="im_caption" value="${esc(img.caption || "")}"></label>
            <label>Photographer / credit<input name="im_credit" value="${esc(img.credit || "")}"></label>
            <label>Original source page<input name="im_source_url" type="url" value="${esc(img.source_url || "")}"></label>
            <label>Licence<input name="im_licence" value="${esc(img.licence || "")}" placeholder="e.g. CC BY-SA 4.0, IMMA own photo"></label>
            <label>Licence link<input name="im_licence_url" type="url" value="${esc(img.licence_url || "")}"></label>
            <label>Changes made<input name="im_modified" value="${esc(img.modified || "")}" placeholder="e.g. Cropped and resized"></label>
          </div>
          <p class="ni-small ni-muted">Never use an AI-generated picture as a real news or archive photo.</p>
          <div class="ni-checklist">${IMG.map(([k, l]) => `<label><input type="checkbox" name="ic_${k}"${ic[k] ? " checked" : ""}> ${esc(l)}</label>`).join("")}</div>
        </fieldset>
        ${aiPanel()}
        <p class="ni-small">Status: <b>${esc({ draft: "Draft", in_review: "In review", approved: "Approved", rejected: "Rejected", published: "Published" }[d.status])}</b>${d.approved_at ? ` · approved ${esc(when(d.approved_at))}` : ""}</p>
        <div class="ni-sticky">
          <button class="btn" type="submit">Save draft</button>
          ${d.status === "draft" ? `<button class="btn-outline" type="button" data-status="in_review">Send for review</button>` : ""}
          ${["draft", "in_review"].includes(d.status) ? `<button class="btn-outline" type="button" id="approve">Approve</button>` : ""}
          ${d.status === "approved" ? `<button class="btn-outline" type="button" id="export">Download for publishing</button><button class="btn-outline" type="button" data-status="published">Mark as published</button>` : ""}
          ${d.status !== "rejected" && d.status !== "published" ? `<button class="btn-outline" type="button" data-status="rejected">Reject draft</button>` : ""}
          <span class="ni-small ni-muted" id="df-msg" aria-live="polite"></span>
        </div>
      </form>`;
    if (!dlg.open) dlg.showModal();
    const f = $("#df");
    const upd = () => $$("[data-count]", f).forEach((c) => { const v = (f.elements[c.dataset.count].value || "").length; c.textContent = `${v}/${c.dataset.max}`; c.classList.toggle("over", v > +c.dataset.max); });
    f.addEventListener("input", upd); upd();
    $("#add-src").addEventListener("click", () => { $("#srcs").insertAdjacentHTML("beforeend", srcRow()); });
    $("#srcs").addEventListener("click", (e) => { if (e.target.closest("[data-del]")) e.target.closest(".ni-src-row").remove(); });
    const collect = () => {
      const el = f.elements, fcs = {}, ics = {}, im = {};
      FACT.forEach(([k]) => (fcs[k] = el["fc_" + k].checked));
      IMG.forEach(([k]) => (ics[k] = el["ic_" + k].checked));
      ["src", "alt", "caption", "credit", "source_url", "licence", "licence_url", "modified"].forEach((k) => { const v = el["im_" + k].value.trim(); if (v) im[k] = v; });
      const sources = $$(".ni-src-row", f).map((r) => ({ name: r.querySelector("[name=s_name]").value.trim(), url: r.querySelector("[name=s_url]").value.trim(), primary: r.querySelector("[name=s_primary]").checked })).filter((s) => s.name || s.url);
      const badLink = sources.find((s) => s.url && !/^https?:\/\//i.test(s.url));
      if (badLink) throw new Error(`Source link must start with https:// — check “${badLink.name || badLink.url}”.`);
      return { headline: el.headline.value.trim(), dek: el.dek.value.trim(), category: el.category.value, tags: el.tags.value.trim(), body: el.body.value,
        seo_title: el.seo_title.value.trim(), seo_description: el.seo_description.value.trim(), unverified: el.unverified.value.trim(),
        sources, fact_checks: fcs, image_checks: ics, image: im };
    };
    const save = async (extra) => {
      const row = Object.assign(collect(), extra || {});
      const { error: e } = await db.from("intel_drafts").update(row).eq("id", d.id);
      if (e) throw e;
    };
    f.addEventListener("submit", async (e) => { e.preventDefault(); try { await save(); $("#df-msg").textContent = "Saved " + when(new Date()); } catch (x) { fail(x); } });
    $$("[data-status]", f).forEach((b) => b.addEventListener("click", async () => {
      try { await save({ status: b.dataset.status }); say("Draft updated."); await loadStats(); editDraft(d.id); } catch (x) { fail(x); }
    }));
    const ap = $("#approve");
    if (ap) ap.addEventListener("click", async () => {
      try { await save(); const { error: e } = await db.rpc("intel_approve_draft", { p_draft: d.id }); if (e) throw e; say("Approved. It is not live yet: publish it through the IMMA publishing process."); await loadStats(); editDraft(d.id); }
      catch (x) { fail(x); }
    });
    const ex = $("#export");
    if (ex) ex.addEventListener("click", () => {
      const slug = (d.headline || "draft").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
      const out = { title: d.headline, category: d.category, slug, seoTitle: d.seo_title, description: d.seo_description, date: new Date().toISOString().slice(0, 10), summary: d.dek,
        keywords: d.tags, body: d.body, sources: (d.sources || []).map((s) => ({ name: s.name, url: s.url })), image: (d.image || {}).src || undefined,
        imageAlt: (d.image || {}).alt, caption: (d.image || {}).caption, imageCredit: (d.image || {}).credit ? `${d.image.credit} · ${d.image.licence || ""}` : undefined,
        _approved: { by: d.approved_by, at: d.approved_at, draft_id: d.id } };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
      a.download = `${slug}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  // ---------- sources & licensing register ----------
  function sources() {
    const row = (s) => {
      const st = !s.enabled ? ["", "Disabled"] : s.consecutive_failures ? ["bad", "Failing"] : s.last_success_at ? ["ok", "Healthy"] : ["warn", "Waiting"];
      return `<tr>
        <td><b>${esc(s.name)}</b>${s.kind === "video" ? ' <span class="ni-tag">YouTube</span>' : ""}<br><a class="ni-small" href="${esc(safeUrl(s.feed_url))}" target="_blank" rel="noopener noreferrer">${esc(s.feed_url)}</a></td>
        <td>${esc(s.category)}<br><span class="ni-muted ni-small">${esc(s.country)}</span></td>
        <td><span class="ni-dot ${st[0]}"></span>${st[1]}${s.last_error ? `<br><span class="ni-err">${esc(s.last_error)}</span>` : ""}</td>
        <td>${s.refresh_minutes} min<br><span class="ni-muted ni-small">P${s.priority} · R${s.reliability}</span></td>
        <td>${esc(ago(s.last_success_at))}<br><span class="ni-muted ni-small">${s.total_failures} failures / ${s.total_fetches} fetches</span></td>
        <td class="ni-small">${s.terms_reviewed ? "Reviewed" : "<b>Not reviewed</b>"}<br>${s.store_summary ? `Summary ≤ ${s.summary_max} chars` : "Headline &amp; link only"}<br>${s.republish_allowed ? "Republishing allowed" : "No republishing"}<br>${s.public_headlines !== false ? (s.kind === "video" ? "On the Videos page" : "In Around the Web") : "<b>Hidden from public pages</b>"}</td>
        <td><div class="ni-actions"><button type="button" data-src-edit="${s.id}">Edit</button>${s.enabled ? `<button type="button" data-src-refresh="${s.id}">Fetch now</button>` : ""}<button type="button" data-src-toggle="${s.id}">${s.enabled ? "Disable" : "Enable"}</button></div></td></tr>`;
    };
    panel.innerHTML = `
      <div class="ni-row" style="justify-content:space-between"><h2 style="margin:0">Sources &amp; licensing register</h2><button class="btn" type="button" id="src-add">Add RSS or Atom feed</button></div>
      <p class="ni-muted">Only verified feeds from reputable publishers and institutions. Each source records what IMMA may store and how it may be used. Test a feed before enabling it; never add a feed that needs a login or bypasses a paywall.</p>
      <div class="ni-table-wrap"><table class="ni-table"><thead><tr><th>Source</th><th>Category</th><th>Health</th><th>Refresh</th><th>Last success</th><th>Licensing</th><th></th></tr></thead><tbody>${SOURCES.map(row).join("")}</tbody></table></div>`;
    $("#src-add").addEventListener("click", () => editSource(null));
    $$("[data-src-edit]", panel).forEach((b) => b.addEventListener("click", () => editSource(SOURCES.find((s) => s.id === b.dataset.srcEdit))));
    $$("[data-src-refresh]", panel).forEach((b) => b.addEventListener("click", () => refresh(b.dataset.srcRefresh)));
    $$("[data-src-toggle]", panel).forEach((b) => b.addEventListener("click", async () => {
      const s = SOURCES.find((x) => x.id === b.dataset.srcToggle);
      if (!s.enabled && !s.verified_at && !confirm("This feed has not passed a test yet. Test it first (Edit → Test feed). Enable anyway?")) return;
      const { error } = await db.from("intel_sources").update({ enabled: !s.enabled }).eq("id", s.id);
      if (error) return fail(error);
      await loadSources(); say(`${s.name} ${s.enabled ? "disabled" : "enabled"}.`); sources();
    }));
  }

  function editSource(s) {
    const v = s || { name: "", publisher: "", feed_url: "", site_url: "", category: "Kenya", country: "Kenya", region: "Africa", enabled: false, refresh_minutes: 15, priority: 3, reliability: 3,
      licence_terms: "Not yet reviewed. Internal editorial monitoring only; no republication.", permitted_uses: "Headline, link, date and publisher summary for internal research. Link to the original.",
      terms_url: "", terms_reviewed: false, store_summary: true, summary_max: 300, republish_allowed: false, public_headlines: true, kind: "news", notes: "" };
    const num = (n, l, min, max) => `<label>${l}<input type="number" name="${n}" min="${min}" max="${max}" value="${esc(v[n])}" required></label>`;
    $("#dlg-title").textContent = s ? "Edit source" : "Add RSS or Atom feed";
    $("#dlg-body").innerHTML = `
      <form class="ni-form" id="sf" novalidate>
        <label>Type<select name="kind"><option value="news"${v.kind !== "video" ? " selected" : ""}>News feed (RSS / Atom)</option><option value="video"${v.kind === "video" ? " selected" : ""}>YouTube channel (videos page)</option></select>
          <span class="hint">YouTube channel address: https://www.youtube.com/feeds/videos.xml?channel_id=UC…</span></label>
        <div class="ni-grid2">
          <label>Name<input name="name" value="${esc(v.name)}" required maxlength="120"></label>
          <label>Publisher<input name="publisher" value="${esc(v.publisher)}"></label>
        </div>
        <label>Feed address <span class="hint">Official RSS or Atom address. https preferred.</span>
          <div class="ni-row"><input name="feed_url" type="url" value="${esc(v.feed_url)}" required style="flex:1"><button type="button" class="btn-outline" id="test">Test feed</button></div></label>
        <div id="test-out"></div>
        <label>Website<input name="site_url" type="url" value="${esc(v.site_url || "")}"></label>
        <div class="ni-grid2">
          <label>Category<select name="category">${[...new Set(CATEGORIES.concat([v.category]))].map((c) => `<option${c === v.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
          <label>Country<input name="country" value="${esc(v.country)}"></label>
          <label>Region<input name="region" value="${esc(v.region)}"></label>
          ${num("refresh_minutes", "Refresh every (minutes, min 15)", 15, 1440)}
          ${num("priority", "Priority (1–5)", 1, 5)}
          ${num("reliability", "Reliability (1–5)", 1, 5)}
        </div>
        <fieldset class="ni-fieldset"><legend>Licensing register</legend>
          <label>Licence / terms of use<textarea name="licence_terms">${esc(v.licence_terms)}</textarea></label>
          <label>Permitted uses<textarea name="permitted_uses">${esc(v.permitted_uses)}</textarea></label>
          <label>Terms page<input name="terms_url" type="url" value="${esc(v.terms_url || "")}"></label>
          <div class="ni-checklist">
            <label><input type="checkbox" name="terms_reviewed"${v.terms_reviewed ? " checked" : ""}> An editor has read this publisher's terms</label>
            <label><input type="checkbox" name="store_summary"${v.store_summary ? " checked" : ""}> Store the publisher's summary (internal use only)</label>
            <label><input type="checkbox" name="republish_allowed"${v.republish_allowed ? " checked" : ""}> The terms allow republishing (rare; even then nothing is republished automatically)</label>
            <label><input type="checkbox" name="public_headlines"${v.public_headlines !== false ? " checked" : ""}> Show publicly: headlines in “Around the Web” (news feeds) or videos on the Videos page (YouTube channels)</label>
          </div>
          ${num("summary_max", "Maximum summary length (characters, 0 = none)", 0, 1000)}
        </fieldset>
        <label>Notes<textarea name="notes">${esc(v.notes || "")}</textarea></label>
        <label class="ni-row"><input type="checkbox" name="enabled"${v.enabled ? " checked" : ""} style="width:auto;min-height:0"> Enabled (fetch on schedule)</label>
        <div class="ni-sticky"><button class="btn" type="submit">Save source</button>${s ? `<button class="btn-outline" type="button" id="del">Remove source</button>` : ""}<span id="sf-msg" class="ni-small ni-err" aria-live="polite"></span></div>
      </form>`;
    dlg.showModal();
    const f = $("#sf");
    let tested = s && s.verified_at ? s.feed_url : null;
    $("#test").addEventListener("click", async () => {
      const url = f.feed_url.value.trim(), out = $("#test-out");
      out.className = "ni-test"; out.textContent = "Testing… the server is fetching the feed.";
      try {
        const { data: rid, error } = await db.rpc("intel_test_feed", { p_url: url });
        if (error) throw error;
        let r = { pending: true };
        for (let i = 0; i < 10 && r.pending; i++) {
          await new Promise((x) => setTimeout(x, 2500));
          const res = await db.rpc("intel_test_result", { p_request: rid });
          if (res.error) throw res.error;
          r = res.data;
        }
        if (r.pending) { out.className = "ni-test bad"; out.textContent = "No answer after 25 seconds. The publisher may be slow or blocking automated readers."; return; }
        out.className = "ni-test " + (r.ok ? "ok" : "bad");
        out.innerHTML = r.ok
          ? `<b>Valid ${esc(String(r.kind).toUpperCase())} feed</b>: “${esc(r.title)}”, ${r.count} stories, newest ${esc(when(r.newest))}. ${r.conditional.etag || r.conditional.last_modified ? "Supports conditional requests (saves bandwidth)." : "No ETag/Last-Modified: full download each time."}<ul>${(r.sample || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${r.newest && Date.now() - new Date(r.newest) > 30 * 864e5 ? `<b class="ni-err">Warning: the newest story is over 30 days old. The feed may be abandoned.</b>` : ""}`
          : `<b>Not usable:</b> ${esc(r.error || "unknown error")}${r.location ? `<br>Redirects to: ${esc(r.location)}` : ""}`;
        if (r.ok) tested = url;
      } catch (e) { out.className = "ni-test bad"; out.textContent = ERRORS[e.message] || e.message; }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const el = f.elements, msg = $("#sf-msg");
      const row = { name: el.name.value.trim(), publisher: el.publisher.value.trim(), feed_url: el.feed_url.value.trim(), site_url: el.site_url.value.trim() || null,
        category: el.category.value, country: el.country.value.trim() || "Kenya", region: el.region.value.trim() || "Africa",
        refresh_minutes: +el.refresh_minutes.value, priority: +el.priority.value, reliability: +el.reliability.value,
        licence_terms: el.licence_terms.value.trim() || "Not yet reviewed.", permitted_uses: el.permitted_uses.value.trim() || "Internal research only.", terms_url: el.terms_url.value.trim() || null,
        terms_reviewed: el.terms_reviewed.checked, store_summary: el.store_summary.checked, republish_allowed: el.republish_allowed.checked, public_headlines: el.public_headlines.checked, kind: el.kind.value, summary_max: +el.summary_max.value,
        notes: el.notes.value.trim() || null, enabled: el.enabled.checked };
      if (row.name.length < 2) return (msg.textContent = "Enter a name.");
      if (!/^https?:\/\//i.test(row.feed_url)) return (msg.textContent = "Enter the feed address, starting with https://");
      if (!(row.refresh_minutes >= 15 && row.refresh_minutes <= 1440)) return (msg.textContent = "Refresh must be between 15 and 1440 minutes.");
      if (![row.priority, row.reliability].every((n) => n >= 1 && n <= 5)) return (msg.textContent = "Priority and reliability are 1 to 5.");
      if (!(row.summary_max >= 0 && row.summary_max <= 1000)) return (msg.textContent = "Summary length is 0 to 1000.");
      if (row.enabled && tested !== row.feed_url) return (msg.textContent = "Test the feed successfully before enabling it.");
      if (tested === row.feed_url && (!s || s.feed_url !== row.feed_url || !s.verified_at)) row.verified_at = new Date().toISOString();
      const q = s ? db.from("intel_sources").update(row).eq("id", s.id) : db.from("intel_sources").insert(row);
      const { error } = await q;
      if (error) return (msg.textContent = ERRORS[error.message] || (/duplicate key/.test(error.message) ? "That feed is already in the register." : error.message));
      dlg.close(); await loadSources(); say("Source saved."); sources();
    });
    const del = $("#del");
    if (del) del.addEventListener("click", async () => {
      if (!confirm(`Remove ${s.name}? Its stored stories and fetch history are deleted too. Disabling keeps them.`)) return;
      const { error } = await db.from("intel_sources").delete().eq("id", s.id);
      if (error) return fail(error);
      dlg.close(); await loadSources(); say("Source removed."); sources();
    });
  }

  // ---------- monitoring ----------
  async function monitor() {
    await loadStats();
    const s = STATS || {}, ai = s.ai || {};
    const job = s.last_job;
    panel.innerHTML = `
      <h2>Feed monitoring</h2>
      <div class="ni-stats">
        <div class="ni-stat green"><b>${s.sources_enabled - s.sources_failing}</b><span>Active, healthy sources</span></div>
        <div class="ni-stat ${s.sources_failing ? "red" : ""}"><b>${s.sources_failing}</b><span>Failed sources</span></div>
        <div class="ni-stat"><b>${s.new_24h}</b><span>Stories retrieved (24 h)</span></div>
        <div class="ni-stat"><b>${s.duplicates_24h}</b><span>Duplicates skipped (24 h)</span></div>
        <div class="ni-stat"><b>${s.requests_24h}</b><span>Feed requests (24 h)</span></div>
        <div class="ni-stat"><b>${s.not_modified_24h}</b><span>Unchanged (304) answers</span></div>
        <div class="ni-stat"><b>${(s.bytes_24h / 1048576).toFixed(1)} MB</b><span>Downloaded (24 h)</span></div>
        <div class="ni-stat"><b>${s.pending}</b><span>Requests in flight</span></div>
      </div>
      <div class="ni-table-wrap"><table class="ni-table"><tbody>
        <tr><th>Last fetch</th><td>${esc(when(s.last_fetch))} (${esc(ago(s.last_fetch))})</td></tr>
        <tr><th>Next scheduled fetch</th><td>${esc(when(s.next_fetch))} (${esc(ago(s.next_fetch))})</td></tr>
        <tr><th>Schedule</th><td>${(s.schedule || []).map((j) => `${esc(j.job)}: <code>${esc(j.schedule)}</code> ${j.active ? "(active)" : "<b class='ni-err'>(paused)</b>"}`).join("<br>") || "<span class='ni-err'>No schedule found — run supabase/news-intel.sql</span>"}<br><span class="ni-muted ni-small">Runs every 5 minutes; each source is fetched at its own interval (default 15 minutes), one request per website per run, with exponential back-off after failures.</span></td></tr>
        <tr><th>Last scheduled run</th><td>${job ? `${esc(job.status)} · ${esc(when(job.start))}${job.message && job.status !== "succeeded" ? `<br><span class="ni-err">${esc(job.message)}</span>` : ""}` : "<span class='ni-muted'>No run recorded yet</span>"}</td></tr>
        <tr><th>Feed API usage</th><td>${s.requests_30d} requests in the last 30 days. Feeds are free public RSS: no paid API is used.</td></tr>
      </tbody></table></div>
      <h3>AI usage and spending limit</h3>
      <div class="ni-ai">
        ${ai.configured ? `Provider ${esc(ai.provider)} · spent this month $${esc(ai.spent_this_month_usd)} of $${esc(ai.monthly_limit_usd)}.` : `<b>No AI provider is configured.</b> Estimated AI cost: <b>$0.00</b>. No AI requests are made.`}
        <form id="ai-limit" class="ni-row" style="margin-top:10px"><label class="ni-row ni-small">Monthly AI spending limit (US$) <input type="number" name="limit" min="0" max="10000" step="1" value="${esc(ai.monthly_limit_usd || 0)}" style="width:120px"></label><button class="btn-outline ni-small" type="submit">Save limit</button></form>
        <p class="ni-small ni-muted">The limit is stored now so that any AI integration added later must respect it. 0 means no AI spending is allowed.</p>
      </div>
      <h3>Recent fetches</h3>
      <div id="log">Loading…</div>`;
    $("#ai-limit").addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await db.rpc("intel_set_ai_limit", { p_limit: +e.target.limit.value });
      if (error) return fail(error);
      say("Spending limit saved."); loadStats();
    });
    const { data, error } = await db.from("intel_fetch_log").select("source_id,requested_at,completed_at,http_status,ok,not_modified,new_items,dup_items,bytes,error,manual").order("requested_at", { ascending: false }).limit(60);
    if (error) return fail(error);
    $("#log").innerHTML = `<div class="ni-table-wrap"><table class="ni-table"><thead><tr><th>When</th><th>Source</th><th>Result</th><th>New</th><th>Duplicates</th><th>Size</th></tr></thead><tbody>${data.map((l) => `
      <tr><td>${esc(when(l.requested_at))}${l.manual ? " <span class='ni-muted ni-small'>(manual)</span>" : ""}</td><td>${esc(srcName(l.source_id))}</td>
      <td>${l.ok == null ? "<span class='ni-dot warn'></span>Waiting" : l.ok ? `<span class="ni-dot ok"></span>${l.not_modified ? "Unchanged (304)" : "OK " + (l.http_status || "")}` : `<span class="ni-dot bad"></span><span class="ni-err">${esc(l.error || "Failed")}</span>`}</td>
      <td>${l.new_items}</td><td>${l.dup_items}</td><td>${l.bytes ? Math.round(l.bytes / 1024) + " KB" : "—"}</td></tr>`).join("")}</tbody></table></div>`;
  }
})();
