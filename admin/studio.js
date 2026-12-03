// IMMA News Editorial Studio — application shell, sign-in, dashboard, articles, editor and publishing.
import { sb, esc, $, $$, toast, errText, isConflict, modal, confirmBox, ico, fmtDate, fmtDay, ago, debounce, authors, legacyStories, categories, U, T, R } from "./util.js";
import { createEditor, htmlToMd, mdToHtml, mediaIdsIn } from "./editor.js";
import { openImport } from "./import.js";
import { openPreview } from "./preview.js";
import { renderLibrary, pickMedia, editMedia, signedUrls, mediaByIds, licenceOk, creditOf, LICENCES, licenceCsv } from "./media.js";

const app = document.getElementById("app");
const SITE = "https://immanews.com";
const STATUS = { draft: "Draft", review: "Under review", approved: "Approved", scheduled: "Scheduled", publishing: "Publishing", published: "Published", failed: "Publication failed", archived: "Archived" };
const CHECKS = [
  ["facts", "Factual claims verified"], ["sources", "Primary sources reviewed"], ["names_dates", "Names and dates checked"], ["quotes", "Quotations verified"],
  ["originality", "Originality reviewed (no copied text)"], ["copyright", "Copyright permissions verified for every picture"], ["grammar", "Grammar and spelling reviewed"],
  ["headline", "Headline approved"], ["seo", "SEO title and description reviewed"], ["final", "Final editorial approval: I approve this version for publication"],
];
const state = { user: null, email: "", leaveGuard: null };
const getPref = (k, d) => { try { return localStorage.getItem("imma_studio_" + k) || d; } catch (e) { return d; } };
const setPref = (k, v) => { try { localStorage.setItem("imma_studio_" + k, v); } catch (e) { /* private window */ } };

// ====================================================================== sign-in and two-step verification
function gate(inner) {
  app.innerHTML = `<main class="gate" id="main"><div class="gate-card"><div class="gate-brand"><img src="/images/imma-news-emblem-160.webp" alt="" width="40" height="38"> IMMA News Editorial Studio</div>${inner}</div></main>`;
  app.querySelectorAll("[data-reload]").forEach((b) => (b.onclick = () => location.reload()));
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showSignIn();
  state.user = session.user;
  state.email = session.user.email || "";
  const { data: admin, error } = await sb.rpc("is_admin");
  if (error) return gate(`<h1>Can't reach the server</h1><p>${esc(errText(error))}</p><button class="btn btn-primary" data-reload>Try again</button>`);
  if (!admin) {
    gate(`<h1>Not authorised</h1><p>${esc(state.email)} is not an IMMA News administrator. Only administrators can use the Editorial Studio.</p><button class="btn" id="so">Sign out</button>`);
    $("#so").onclick = async () => { await sb.auth.signOut(); location.reload(); };
    return;
  }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== "aal2") return aal.nextLevel === "aal2" ? showChallenge() : showEnroll();
  boot();
}

function showSignIn(msg = "") {
  gate(`<h1>Sign in</h1><p>Use the Google account that administers IMMA News. You will then confirm with a code from your authenticator app.</p>
    ${msg ? `<div class="notice warn">${esc(msg)}</div>` : ""}
    <button class="btn btn-primary btn-block" id="g">Continue with Google</button>
    <p class="hint" style="margin-top:14px">A hidden address is not security: every action is checked on the server, and unpublished drafts are visible only to signed-in administrators with two-step verification.</p>`);
  $("#g").onclick = async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/admin/" } });
    if (error) toast(errText(error), "bad");
  };
}

async function showEnroll() {
  gate(`<h1>Set up two-step verification</h1><p>Protect the Studio with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar). You only do this once on this account.</p><p>Preparing…</p>`);
  // clear half-finished set-ups so a fresh QR code is shown
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of (f && f.all) || []) if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "IMMA Studio " + new Date().toISOString().slice(0, 10) });
  if (error) return gate(`<h1>Two-step verification is unavailable</h1><p>${esc(errText(error))}</p><p class="hint">In Supabase → Authentication → Multi-Factor, make sure "TOTP (App Authenticator)" is enabled.</p>`);
  gate(`<h1>Set up two-step verification</h1><p>1. Scan this code with your authenticator app.</p>
    <img class="qr" src="${esc(data.totp.qr_code)}" alt="QR code for your authenticator app" width="200" height="200">
    <p class="hint">Can't scan? Enter this key in the app instead:</p><p class="secret">${esc(data.totp.secret)}</p>
    <form id="vf"><label for="code">2. Enter the 6-digit code it shows</label><input class="code-input" id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
    <p class="error-text" id="err" role="alert"></p><button class="btn btn-primary btn-block">Verify and continue</button></form>`);
  $("#code").focus();
  $("#vf").onsubmit = async (e) => {
    e.preventDefault();
    const { error: ve } = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: $("#code").value.trim() });
    if (ve) { $("#err").textContent = "That code didn't work. Check the time on your phone and try the newest code."; return; }
    toast("Two-step verification is on.", "good");
    boot();
  };
}

async function showChallenge() {
  const { data } = await sb.auth.mfa.listFactors();
  const factor = ((data && data.totp) || []).find((x) => x.status === "verified");
  if (!factor) return showEnroll();
  gate(`<h1>Enter your code</h1><p>Open your authenticator app and enter the 6-digit code for IMMA Studio.</p>
    <form id="vf"><label for="code">Code</label><input class="code-input" id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
    <p class="error-text" id="err" role="alert"></p><button class="btn btn-primary btn-block">Continue</button></form>
    <p class="hint" style="margin-top:12px">Lost your phone? See “Recovery” in CMS-SECURITY.md. <button class="btn btn-ghost btn-sm" id="so" type="button">Sign out</button></p>`);
  $("#code").focus();
  $("#so").onclick = async () => { await sb.auth.signOut(); location.reload(); };
  let tries = 0;
  $("#vf").onsubmit = async (e) => {
    e.preventDefault();
    if (++tries > 5) { $("#err").textContent = "Too many attempts. Wait a minute and try again."; setTimeout(() => (tries = 0), 60000); return; }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: $("#code").value.trim() });
    if (error) { $("#err").textContent = "That code didn't work. Try the newest code."; return; }
    boot();
  };
}

// ====================================================================== shell
const NAV = [
  ["Overview", [["#/", "dash", "Dashboard"]]],
  ["Editorial", [["#/new", "plus", "Create Article"], ["#/import", "import", "Import Article"], ["#/articles", "list", "All Articles"], ["#/articles?s=draft", "draft", "Drafts"], ["#/articles?s=review", "eye", "Awaiting approval"], ["#/articles?s=published", "globe", "Published"]]],
  ["Content", [["#/media", "image", "Media Library"], ["#/licences", "eye", "Image licence review"]]],
  ["Website (existing tools)", [["/ads-admin.html", "home", "Homepage & Advertising", 1], ["/directory-admin.html", "dir", "Business Directory", 1], ["/history-admin.html", "clock", "Today in History", 1], ["/resources-admin.html", "list", "Resource Centre", 1]]],
  ["Administration", [["#/activity", "log", "Activity Log"], ["#/settings", "gear", "Settings & Backups"]]],
];
function boot() {
  app.innerHTML = `<div class="shell${getPref("side", "") === "collapsed" ? " collapsed" : ""}" id="shell">
    <aside class="side" aria-label="Studio navigation">
      <a class="side-brand" href="#/"><img src="/images/imma-news-emblem-160.webp" alt="" width="36" height="35"><span><b>IMMA News</b><small>Editorial Studio</small></span></a>
      <nav>${NAV.map(([h, items]) => `<h2>${esc(h)}</h2>${items.map(([href, icon, label, ext]) => `<a class="nav${ext ? " nav-ext" : ""}" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""} title="${esc(label)}">${ico(icon)}<span class="txt">${esc(label)}</span></a>`).join("")}`).join("")}
        <h2>Live site</h2><a class="nav nav-ext" href="${SITE}/" target="_blank" rel="noopener">${ico("globe")}<span class="txt">View live website</span></a></nav>
    </aside>
    <div class="backdrop" id="bd"></div>
    <div class="work">
      <header class="top"><button class="btn btn-ghost btn-sm" id="menu" aria-label="Show or hide the menu" aria-controls="shell">${ico("menu")}</button>
        <span class="crumb" id="crumb"></span><span class="who">${esc(state.email)}</span>
        <button class="btn btn-ghost btn-sm" id="theme" aria-label="Switch light or dark mode">${ico("moon")}</button>
        <button class="btn btn-sm" id="out">${ico("out")}<span class="txt">Sign out</span></button></header>
      <main class="main" id="main" tabindex="-1"></main>
    </div></div>`;
  const shell = $("#shell");
  $("#menu").onclick = () => {
    if (innerWidth <= 900) shell.classList.toggle("open");
    else { shell.classList.toggle("collapsed"); setPref("side", shell.classList.contains("collapsed") ? "collapsed" : ""); }
  };
  $("#bd").onclick = () => shell.classList.remove("open");
  $("#theme").onclick = () => { const t = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", t); setPref("theme", t); };
  $("#out").onclick = () => signOut();
  addEventListener("hashchange", route);
  idleWatch();
  route();
}

async function signOut(scope = "local", msg = "") {
  if (state.leaveGuard && !(await state.leaveGuard())) return;
  state.leaveGuard = null;
  await sb.auth.signOut({ scope }).catch(() => {});
  showSignIn(msg || "You have signed out.");
}

// Sign out after a period without activity (Settings → Session)
function idleWatch() {
  let last = Date.now();
  ["pointerdown", "keydown", "scroll"].forEach((e) => addEventListener(e, () => (last = Date.now()), { passive: true }));
  setInterval(() => {
    const mins = Number(getPref("idle", "30"));
    if (Date.now() - last > mins * 60e3) {
      last = Date.now();
      flushLocal();
      sb.auth.signOut().finally(() => showSignIn(`You were signed out after ${mins} minutes without activity. Unsaved text is kept on this device.`));
    }
  }, 30e3);
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && $("#shell")) showSignIn("Your session ended. Please sign in again."); });
}

let currentView = null;
async function route() {
  const h = location.hash || "#/";
  if (state.leaveGuard && currentView !== h) {
    if (!(await state.leaveGuard())) { history.replaceState(null, "", currentView); return; }
    state.leaveGuard = null;
  }
  currentView = h;
  $("#shell").classList.remove("open", "focus-on");
  document.body.classList.remove("focus-on");
  $$(".side a.nav").forEach((a) => a.removeAttribute("aria-current"));
  const match = $$(".side a.nav").find((a) => a.getAttribute("href") === h) || $$(".side a.nav").find((a) => h.startsWith(a.getAttribute("href")) && a.getAttribute("href") !== "#/");
  if (match) match.setAttribute("aria-current", "page");
  const main = $("#main");
  main.innerHTML = "<p>Loading…</p>";
  const [path, qs] = h.slice(1).split("?");
  const q = new URLSearchParams(qs || "");
  try {
    if (path === "/" || path === "") await viewDashboard(main);
    else if (path === "/articles") await viewArticles(main, q.get("s") || "");
    else if (path === "/new") await viewEditor(main, null);
    else if (path === "/import") { await viewArticles(main, ""); openImport((f) => newFromImport(f)); }
    else if (path.startsWith("/edit/")) await viewEditor(main, path.slice(6));
    else if (path === "/media") await viewMedia(main);
    else if (path === "/licences") await viewLicences(main);
    else if (path === "/activity") await viewActivity(main);
    else if (path === "/settings") await viewSettings(main);
    else main.innerHTML = "<h1>Not found</h1>";
  } catch (e) {
    main.innerHTML = `<div class="notice bad"><b>Something went wrong.</b> ${esc(errText(e))}</div>`;
    if (/aal2|authenticator/i.test(errText(e))) showChallenge();
  }
  main.focus({ preventScroll: true });
}
const crumb = (t) => { $("#crumb").textContent = t; document.title = t + " · IMMA News Editorial Studio"; };

// ====================================================================== dashboard
async function viewDashboard(main) {
  crumb("Dashboard");
  sb.rpc("cms_expire_stuck_jobs").then(() => {}, () => {});
  const [{ data: d, error }, legacy, review] = await Promise.all([sb.rpc("cms_dashboard"), legacyStories(), licenceQueue().catch(() => [])]);
  const open = review.filter((r) => r.state === "open").length;
  if (error) throw error;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const weekAgo = new Date(Date.now() - 7 * 864e5).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const lp = { news: 0, lifestyle: 0, education: 0 };
  for (const s of legacy) { const p = T.pillarOf(s.category); lp[p.key] = (lp[p.key] || 0) + 1; }
  const bp = d.by_pillar || {};
  const pill = ["news", "lifestyle", "education"].map((k) => [k, (lp[k] || 0) + (bp[k] || 0)]);
  const total = d.published + legacy.length;
  const max = Math.max(1, ...pill.map((x) => x[1]));
  const lToday = legacy.filter((s) => s.date.slice(0, 10) === today).length, lWeek = legacy.filter((s) => s.date.slice(0, 10) >= weekAgo).length;
  main.innerHTML = `<div class="page-h"><div><h1>Dashboard</h1><p>Real figures from the Studio and the live site. No traffic numbers are shown until a real analytics service is connected.</p></div></div>
    ${open ? `<div class="notice warn"><b>${open} earlier ${open === 1 ? "photograph needs" : "photographs need"} licence review.</b> They stay on the live site as they are, but cannot be republished until reviewed. <a href="#/licences">Open the review queue</a></div>` : ""}
    ${!d.publisher_key_set ? `<div class="notice warn"><b>Publishing is not set up yet.</b> Finish the one-time setup in <a href="#/settings">Settings &amp; Backups</a> before your first publication.</div>` : ""}
    <div class="quick"><a class="btn btn-primary" href="#/new">${ico("plus")} Create Article</a><a class="btn" href="#/import">${ico("import")} Import Article</a><a class="btn" href="#/media">${ico("image")} Upload Media</a><a class="btn" href="/ads-admin.html" target="_blank" rel="noopener">${ico("home")} Manage Homepage</a><a class="btn" href="${SITE}/" target="_blank" rel="noopener">${ico("globe")} View Live Website</a></div>
    <div class="grid stats">
      ${stat(total, "Published articles", `${d.published} from the Studio, ${legacy.length} earlier`)}
      ${stat(d.published_today + lToday, "Published today")}
      ${stat(d.published_week + lWeek, "Published in the last 7 days")}
      ${stat(d.drafts, "Drafts", "", "#/articles?s=draft")}
      ${stat(d.review, "Awaiting approval", "", "#/articles?s=review", d.review > 0)}
      ${stat(d.approved, "Approved, not yet published", "", "#/articles?s=approved", d.approved > 0)}
      ${stat(d.media, "Pictures in the library", d.unverified_media ? `${d.unverified_media} need licence details` : "", "#/media", d.unverified_media > 0)}
    </div>
    <div class="grid two">
      <section class="card"><h2>Publishing and deployment</h2>${(d.jobs || []).length ? `<ul class="feed">${d.jobs.map((j) => `<li><span class="badge ${j.status === "done" ? "published" : j.status === "failed" ? "failed" : "publishing"}">${j.status === "done" ? (j.action === "publish" ? "Published" : "Unpublished") : j.status === "failed" ? "Failed" : esc(j.step)}</span> <a href="#/edit/${esc(j.article_id)}">${esc(j.title || "Article")}</a>${j.live_url ? ` · <a href="${esc(j.live_url)}" target="_blank" rel="noopener">live page</a>` : ""}<small>${fmtDate(j.created_at)}${j.status === "failed" ? " · " + esc(j.message) : ""}</small></li>`).join("")}</ul>` : "<p>No publications from the Studio yet.</p>"}</section>
      <section class="card"><h2>Editorial pillars (published)</h2>${pill.map(([k, n]) => `<div class="pillar-row"><span>${esc({ news: "News · Inform", lifestyle: "Lifestyle · Inspire", education: "Education · Educate" }[k])}</span><div class="bar" role="img" aria-label="${n} articles"><i style="width:${(n / max) * 100}%"></i></div><b>${n}</b></div>`).join("")}<p class="hint">Includes the ${legacy.length} articles published before the Studio.</p></section>
    </div>
    <section class="card" style="margin-top:16px"><h2>Recent editorial activity</h2>${(d.activity || []).length ? `<ul class="feed">${d.activity.map((a) => `<li><b>${esc(a.action)}</b>${a.title ? ` · ${a.article_id ? `<a href="#/edit/${esc(a.article_id)}">${esc(a.title)}</a>` : esc(a.title)}` : ""}<small>${esc(a.email || "")} · ${fmtDate(a.at)}</small></li>`).join("")}</ul>` : "<p>No activity yet.</p>"}</section>
    <p class="hint">Scheduled publishing, the editorial calendar and collections arrive in Phase 2.</p>`;
}
const stat = (n, label, sub = "", href = "", warn = false) => `<${href ? `a href="${href}" style="text-decoration:none;color:inherit"` : "div"} class="stat${warn ? " warn" : ""}"><b>${Number(n || 0).toLocaleString()}</b><span>${esc(label)}</span>${sub ? `<span class="hint">${esc(sub)}</span>` : ""}</${href ? "a" : "div"}>`;

// ====================================================================== article list
async function viewArticles(main, filter) {
  crumb("Articles");
  const [{ data, error }, legacy, auth] = await Promise.all([
    sb.from("cms_articles").select("id,slug,title,category,status,updated_at,author_id,live_url,version,live_version,deleted_at,approved_version").order("updated_at", { ascending: false }).limit(1000),
    legacyStories(), authors()]);
  if (error) throw error;
  const an = Object.fromEntries(auth.map((a) => [a.id, a.name]));
  const F = [["", "All"], ["draft", "Drafts"], ["review", "Under review"], ["approved", "Approved"], ["publishing", "Publishing"], ["published", "Published"], ["failed", "Failed"], ["archived", "Archived"], ["trash", "Trash"]];
  main.innerHTML = `<div class="page-h"><div><h1>Articles</h1><p>Every article created in the Studio. Drafts are private to signed-in administrators.</p></div><div class="quick" style="margin:0"><a class="btn" href="#/import">${ico("import")} Import</a><a class="btn btn-primary" href="#/new">${ico("plus")} Create Article</a></div></div>
    <div class="chips" role="group" aria-label="Filter by status">${F.map(([k, v]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === filter}">${v}</button>`).join("")}</div>
    <div class="toolbar-row"><input type="search" id="aq" placeholder="Search headlines…" aria-label="Search headlines"></div>
    <div class="table-wrap"><table class="list"><thead><tr><th>Headline</th><th class="hide-sm">Category</th><th>Status</th><th class="hide-sm">Author</th><th class="hide-sm">Last change</th></tr></thead><tbody id="rows"></tbody></table></div>
    <details class="card" style="margin-top:20px"><summary><b>${legacy.length} articles published before the Studio</b> (read-only)</summary>
      <p class="hint">These live in news.js. Editing them in the Studio needs the one-time migration described in CMS-ARCHITECTURE.md, which waits for your approval.</p>
      <div class="table-wrap"><table class="list"><thead><tr><th>Headline</th><th class="hide-sm">Category</th><th>Date</th></tr></thead><tbody>${legacy.slice().sort((a, b) => b.date.localeCompare(a.date)).map((s) => `<tr><td><a class="title" href="${esc(U.storyPath(s))}" target="_blank" rel="noopener">${esc(s.title)}</a> <span class="badge legacy">Earlier</span></td><td class="hide-sm">${esc(s.category)}</td><td>${esc(fmtDay(s.date))}</td></tr>`).join("")}</tbody></table></div></details>`;
  const draw = () => {
    const q = $("#aq").value.toLowerCase();
    const rows = (data || []).filter((a) => (filter === "trash" ? a.deleted_at : !a.deleted_at && (!filter || a.status === filter))).filter((a) => !q || a.title.toLowerCase().includes(q));
    $("#rows").innerHTML = rows.length ? rows.map((a) => `<tr><td><a class="title" href="#/edit/${a.id}">${esc(a.title || "(no headline)")}</a>${a.status === "published" && a.version > a.live_version ? ' <span class="badge review">Unpublished changes</span>' : ""}<br><small class="hint">/${esc(a.slug)}/</small></td>
      <td class="hide-sm">${esc(a.category || "—")}</td><td><span class="badge ${a.deleted_at ? "trash" : a.status}">${a.deleted_at ? "Trash" : esc(STATUS[a.status])}</span></td>
      <td class="hide-sm">${esc(an[a.author_id] || "—")}</td><td class="hide-sm">${ago(a.updated_at)}</td></tr>`).join("") : `<tr><td colspan="5">Nothing here yet.</td></tr>`;
  };
  $$(".chip[data-f]").forEach((b) => (b.onclick = () => (location.hash = "#/articles" + (b.dataset.f ? "?s=" + b.dataset.f : ""))));
  $("#aq").oninput = draw;
  draw();
}

// ====================================================================== editor
const slugify = (t) => U.slugify(t, 64);
const lsKey = (id) => "imma_studio_local_" + (id || "new");
let flushLocal = () => {};

async function newFromImport(f) {
  const slug = slugify(f.title || "imported-article-" + Date.now().toString(36));
  const fields = {
    slug: await freeSlug(slug), title: f.title, category: f.category, subcategory: f.subcategory || "", pillar: f.pillar || (f.category ? T.pillarOf(f.category).key : ""),
    author_id: f.author_id, desk: "", tags: f.tags, featured_media: null, scheduled_at: null,
    doc: { subtitle: f.subtitle, excerpt: f.excerpt, body_md: f.body_md, sources: f.sources, sensitive: f.sensitive,
      seo: { title: f.seo_title, description: f.meta_description }, import_note: [f.byline && !f.author_id ? `Byline in the import: ${f.byline}` : "", f.image_credit_note ? `Image credit in the import: ${f.image_credit_note}` : ""].filter(Boolean).join(" · ") },
  };
  const { data, error } = await sb.rpc("cms_save_article", { p_id: null, p_version: null, p_fields: fields, p_reason: "imported" });
  if (error) return toast(errText(error), "bad");
  toast("Draft created from the import. Check it carefully before submitting it for review.", "good");
  location.hash = "#/edit/" + data.id;
}
async function freeSlug(base) {
  let s = base || "article", n = 1;
  const legacy = new Set((await legacyStories()).map((x) => x.slug || U.slugify(x.title, 64)));
  for (;;) {
    const cand = n === 1 ? s : `${s.slice(0, 60)}-${n}`;
    const { data } = await sb.from("cms_articles").select("id").eq("slug", cand).limit(1);
    if (!(data && data.length) && !legacy.has(cand)) return cand;
    n++;
  }
}

async function viewEditor(main, id) {
  crumb(id ? "Edit article" : "Create article");
  let a = null;
  if (id) {
    const { data, error } = await sb.from("cms_articles").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) { main.innerHTML = `<div class="notice bad">This article was not found.</div>`; return; }
    a = data;
  }
  const doc = (a && a.doc) || {};
  const seo = doc.seo || {};
  const auth = await authors();
  const cats = categories();
  const mediaIds = [...new Set([a && a.featured_media, seo.social_media, ...mediaIdsIn(doc.body_md)].filter(Boolean))];
  const media = Object.fromEntries((await mediaByIds(mediaIds)).map((m) => [m.id, m]));
  const signedMap = await signedUrls(Object.values(media).map((m) => m.path));
  const signed = Object.fromEntries(Object.values(media).map((m) => [m.id, signedMap[m.path]]));
  let featured = a && a.featured_media ? media[a.featured_media] || null : null;
  let socialMedia = seo.social_media ? media[seo.social_media] || null : null;
  let version = a ? a.version : null;
  let row = a;
  // an article published before the Studio: its text is kept exactly as written (raw HTML and [[...]] blocks
  // included), so it is edited as plain text, and its original photograph needs a recorded licence
  const isLegacy = !!doc.migrated;
  let legacyImage = JSON.parse(JSON.stringify(doc.legacy_image || { status: "none" }));
  let imageRemoved = !!doc.image_removed;
  let dirty = false, saving = false, lastSaved = a ? a.updated_at : null, ready = false;
  const locked = () => row && (row.status === "publishing" || row.deleted_at);
  const pillarOpts = (T.PILLARS || []).map((p) => `<optgroup label="${esc(p.name)}">${p.subs.flatMap((s) => s.cats.map((c) => `<option value="${esc(c)}"${a && a.category === c ? " selected" : ""}>${esc(s.name === c ? c : `${s.name}: ${c}`)}</option>`)).join("")}</optgroup>`).join("");
  const authorOpts = `<option value="">Choose…</option>${auth.map((x) => `<option value="${esc(x.id)}"${a && a.author_id === x.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}`;
  const deskOpts = `<option value="">None</option>${auth.filter((x) => x.type !== "Person").map((x) => `<option value="${esc(x.id)}"${a && a.desk === x.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}`;

  main.innerHTML = `
    <div class="ed-actions" id="actions"></div>
    ${doc.import_note ? `<div class="notice">${esc(doc.import_note)}</div>` : ""}
    ${isLegacy ? `<div class="notice"><b>Published before the Studio.</b> The text is shown exactly as stored, including any HTML and [[…]] blocks: change only the words, and keep the code and blocks as they are. Pictures cannot be added to the text.${legacyImage.status === "unverified" ? " <b>Its original photograph has no verified licence</b>: see the Photo tab before republishing." : ""}</div>` : ""}
    <div class="ed" id="ed">
      <div>
        <div class="ed-paper">
          <label class="sr-only" for="f-title">Headline</label>
          <textarea id="f-title" class="ed-title" rows="1" maxlength="300" placeholder="Headline">${esc(a ? a.title : "")}</textarea>
          <label class="sr-only" for="f-sub">Subtitle</label>
          <textarea id="f-sub" class="ed-sub" rows="1" maxlength="400" placeholder="Subtitle (the line under the headline)">${esc(doc.subtitle || "")}</textarea>
          ${isLegacy ? `<label class="sr-only" for="f-body">Article text</label><textarea id="f-body" class="legacy-body" rows="24" spellcheck="true">${esc(doc.body_md || "")}</textarea>` : `<div class="prose" id="prose"></div>`}
          <div class="ed-foot" aria-live="polite"><span id="wc"></span><span id="rt"></span><span id="cc"></span><span id="savestate"></span></div>
        </div>
      </div>
      <aside class="ed-panel" aria-label="Article settings">
        <div class="tabs" role="tablist">${[["details", "Details"], ["photo", "Photo"], ["seo", "SEO"], ["sources", "Sources"], ["history", "History"]].map(([k, v], i) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${v}</button>`).join("")}</div>
        <div class="tab-body" role="tabpanel" id="pane-details" aria-labelledby="tab-details">
          <div class="field"><label for="f-cat">Category</label><select id="f-cat"><option value="">Choose…</option>${pillarOpts}</select><span class="hint" id="pillar-note"></span></div>
          <div class="field"><label for="f-subcat">Subcategory <span class="hint" style="display:inline">(optional)</span></label><input id="f-subcat" type="text" maxlength="60" value="${esc(a ? a.subcategory : "")}"></div>
          <div class="field"><label for="f-author">Author</label><select id="f-author">${authorOpts}</select></div>
          <div class="field"><label for="f-desk">Editorial desk</label><select id="f-desk">${deskOpts}</select></div>
          <div class="field"><label for="f-excerpt">Homepage excerpt <span class="count" id="c-excerpt"></span></label><textarea id="f-excerpt" rows="3" maxlength="300">${esc(doc.excerpt || "")}</textarea><span class="hint">One or two sentences for homepage cards. The subtitle is used if this is empty.</span></div>
          <div class="field"><label for="f-tags">Tags</label><input id="f-tags" type="text" value="${esc(((a && a.tags) || []).join(", "))}"><span class="hint">Separate with commas. Used for related articles.</span></div>
          <div class="field"><label for="f-slug">Web address</label><input id="f-slug" type="text" value="${esc(a ? a.slug : "")}" ${a && a.live_path ? "readonly" : ""}><span class="hint" id="url-note"></span></div>
          <label class="check"><input type="checkbox" id="f-sens"${doc.sensitive ? " checked" : ""}> <span><b>Sensitive story</b>: a death announcement, medical claim or allegation. Approval then needs an extra verification step.</span></label>
          <div class="field"><label for="f-note">Editorial note to readers <span class="hint" style="display:inline">(optional, shown with sources)</span></label><textarea id="f-note" rows="2">${esc(doc.editorial_note || "")}</textarea></div>
        </div>
        <div class="tab-body" role="tabpanel" id="pane-photo" aria-labelledby="tab-photo" hidden>
          <div class="photo-box" id="photo"></div>
          <div class="field" style="margin-top:12px"><label for="f-caption">Caption for this article <span class="hint" style="display:inline">(optional)</span></label><textarea id="f-caption" rows="2" maxlength="400">${esc((doc.image && doc.image.caption) || "")}</textarea><span class="hint">Leave empty to use the caption saved with the picture.</span></div>
        </div>
        <div class="tab-body" role="tabpanel" id="pane-seo" aria-labelledby="tab-seo" hidden>
          <div class="field"><label for="s-title">SEO title <span class="count" id="c-stitle"></span></label><input id="s-title" type="text" maxlength="120" value="${esc(seo.title || "")}"><span class="hint">Up to 60 characters. The headline is used if empty.</span></div>
          <div class="field"><label for="s-desc">Meta description <span class="count" id="c-sdesc"></span></label><textarea id="s-desc" rows="3" maxlength="300">${esc(seo.description || "")}</textarea><span class="hint">Up to 155 characters. The excerpt is used if empty.</span></div>
          <div class="field"><label for="s-kw">Focus keyword <span class="hint" style="display:inline">(for your reference)</span></label><input id="s-kw" type="text" value="${esc(seo.focus_keyword || "")}"><span class="hint" id="kw-note"></span></div>
          <div class="field"><label for="s-stitle">Social sharing title</label><input id="s-stitle" type="text" maxlength="120" value="${esc(seo.social_title || "")}"></div>
          <div class="field"><label for="s-sdesc">Social sharing description</label><textarea id="s-sdesc" rows="2" maxlength="300">${esc(seo.social_description || "")}</textarea></div>
          <div class="field"><span class="label">Social sharing picture</span><div id="social-pic"></div></div>
          <div class="field"><label for="s-canon">Canonical address <span class="hint" style="display:inline">(only if first published elsewhere)</span></label><input id="s-canon" type="url" value="${esc(seo.canonical || "")}"></div>
          <label class="check"><input type="checkbox" id="s-noindex"${seo.noindex ? " checked" : ""}> Hide from search engines (noindex)</label>
          <span class="label">Search result preview</span><div class="serp" id="serp"></div>
          <p class="hint">Structured data, Open Graph tags, breadcrumbs, the sitemap and RSS entries are generated automatically when you publish.</p>
        </div>
        <div class="tab-body" role="tabpanel" id="pane-sources" aria-labelledby="tab-sources" hidden>
          <p class="hint">List the sources you relied on. They appear under the article.</p>
          <div id="srcs"></div><button type="button" class="btn btn-sm" id="add-src">Add a source</button>
        </div>
        <div class="tab-body" role="tabpanel" id="pane-history" aria-labelledby="tab-history" hidden><div id="revs"><p class="hint">Saved versions appear here.</p></div></div>
      </aside>
    </div>`;

  // ---- tabs (arrow keys move between them)
  const tabs = $$('[role="tab"]', main);
  const showTab = (t) => { tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $("#" + x.getAttribute("aria-controls")).hidden = !on; }); if (t.id === "tab-history") loadRevisions(); };
  tabs.forEach((t, i) => { t.onclick = () => showTab(t); t.onkeydown = (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); showTab(n); } }; });

  // ---- editor
  const editor = isLegacy ? (() => { const ta = $("#f-body"); ta.addEventListener("input", () => ready && changed()); return { getHTML: () => ta.value, commands: { setContent: (v) => { ta.value = v; } } }; })() : createEditor($("#prose"), { html: mdToHtml(doc.body_md || "", { stored: true, signed }), onChange: () => ready && changed(), pickImage: async (use) => {
    const r = await pickMedia();
    if (!r) return;
    media[r.media.id] = r.media; signed[r.media.id] = r.url;
    if (!licenceOk(r.media)) toast("This picture still needs its licence details before the article can be published.", "");
    use({ id: r.media.id, url: r.url, alt: r.media.alt, caption: r.media.caption, credit: creditOf(r.media) });
  } });
  const grow = (el) => { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; };
  ["#f-title", "#f-sub"].forEach((s) => { grow($(s)); $(s).addEventListener("input", () => grow($(s))); $(s).addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); }); });

  // ---- sources
  const srcBox = $("#srcs");
  const addSrc = (s = { name: "", url: "" }) => {
    const d = document.createElement("div");
    d.className = "src-row";
    d.innerHTML = `<input type="text" placeholder="Source name" aria-label="Source name" value="${esc(s.name)}"><input type="url" placeholder="https://…" aria-label="Source address" value="${esc(s.url || "")}"><button type="button" class="btn btn-sm btn-ghost" aria-label="Remove source">✕</button>`;
    d.querySelector("button").onclick = () => { d.remove(); changed(); };
    d.querySelectorAll("input").forEach((x) => x.addEventListener("input", () => changed()));
    srcBox.appendChild(d);
  };
  (doc.sources || []).forEach(addSrc);
  $("#add-src").onclick = () => { addSrc(); srcBox.lastChild.querySelector("input").focus(); };

  // ---- photo panels
  const drawPhoto = () => {
    if (isLegacy && !featured) return drawLegacyPhoto();
    $("#photo").innerHTML = featured
      ? `<img src="${esc(signed[featured.id] || "")}" alt=""><p><b>${esc(featured.title || featured.file_name)}</b><br><span class="hint">${esc(featured.alt || "No alternative text")}</span></p>
         ${licenceOk(featured) ? `<span class="badge published">Licence recorded</span>` : `<div class="notice bad">This picture cannot be published until its alternative text, photographer or copyright holder, and a verified licence are recorded.</div>`}
         <div class="quick" style="margin:10px 0 0;justify-content:center"><button type="button" class="btn btn-sm" id="ph-edit">Licence &amp; details</button><button type="button" class="btn btn-sm" id="ph-change">Change</button><button type="button" class="btn btn-sm btn-ghost" id="ph-rm">Remove</button></div>`
      : `<p>No featured photograph.</p><button type="button" class="btn btn-primary" id="ph-change">Choose or upload a photograph</button>`;
    $("#ph-change").onclick = async () => { const r = await pickMedia(); if (r) { featured = r.media; media[r.media.id] = r.media; signed[r.media.id] = r.url; drawPhoto(); changed(); } };
    if ($("#ph-edit")) $("#ph-edit").onclick = async () => { const r = await editMedia(featured); if (r && !r.deleted) { featured = r; media[r.id] = r; drawPhoto(); } };
    if ($("#ph-rm")) $("#ph-rm").onclick = () => { featured = null; drawPhoto(); changed(); };
  };
  // the original photograph of an earlier article: record its licence, replace it, or remove it
  const drawLegacyPhoto = () => {
    const li = legacyImage, c = li.credit || {};
    let h;
    if (li.status === "none" || !li.src) h = `<p>This article had no photograph.</p><button type="button" class="btn btn-primary" id="ph-change">Add a licensed photograph</button>`;
    else if (imageRemoved) h = `<div class="notice warn">The original photograph will <b>not</b> be republished. The article goes back on the site without it (and without any extra pictures that have no recorded licence).</div>
      <div class="quick" style="justify-content:center"><button type="button" class="btn btn-sm" id="ph-change">Use a licensed photograph instead</button><button type="button" class="btn btn-sm btn-ghost" id="lg-undo">Keep the original photograph</button></div>`;
    else h = `${legacyPic(li.src)}<p><span class="hint">${esc(li.alt || "No alternative text")}</span></p>
      ${li.status === "recorded" ? `<span class="badge published">Licence recorded</span><p class="hint">${esc(c.credit || "")}${c.licence ? " · " + esc(c.licence) : ""}</p>`
        : `<div class="notice bad"><b>No verified licence.</b> This photograph was published before the Studio and its credit and licence were never recorded. It cannot be republished until you record its licence, replace it, or remove it. Nothing changes on the live site until you publish.</div>`}
      <div class="quick" style="margin:10px 0 0;justify-content:center"><button type="button" class="btn btn-sm" id="lg-rec">${li.status === "recorded" ? "Edit licence record" : "Record its licence"}</button><button type="button" class="btn btn-sm" id="ph-change">Replace</button><button type="button" class="btn btn-sm btn-ghost" id="lg-rm">Remove</button></div>
      ${li.status !== "recorded" ? `<p class="hint" style="margin-top:8px">Urgent correction? Choose <b>Remove</b>, then approve and publish: the corrected article goes back online without the unverified photograph.</p>` : ""}`;
    $("#photo").innerHTML = h;
    $("#ph-change").onclick = async () => { const r = await pickMedia(); if (r) { featured = r.media; media[r.media.id] = r.media; signed[r.media.id] = r.url; imageRemoved = false; drawPhoto(); changed(); } };
    if ($("#lg-undo")) $("#lg-undo").onclick = () => { imageRemoved = false; drawPhoto(); changed(); };
    if ($("#lg-rm")) $("#lg-rm").onclick = async () => {
      if (!(await confirmBox("Remove the original photograph?", "When you next publish, the article goes back on the site without this photograph. The image file itself is not deleted, and you can change your mind before publishing.", "Remove"))) return;
      imageRemoved = true; drawPhoto(); changed();
    };
    if ($("#lg-rec")) $("#lg-rec").onclick = () => recordLicence();
  };
  const recordLicence = () => {
    const li = legacyImage, c = li.credit || {};
    const F = (id, label, v, hint = "") => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" value="${esc(v || "")}">${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
    const m = modal({ title: "Record the photograph's licence", body: `<p>Record only what you have checked: who owns the photograph and the licence that lets IMMA News use it. Never guess. If you cannot confirm it, replace or remove the photograph instead.</p>
      ${F("lr-credit", "Photographer or copyright holder", c.credit)}${F("lr-licence", "Licence", c.licence, "For example: CC BY 4.0, Unsplash Licence, Used with permission, Original IMMA News photograph.")}
      ${F("lr-licurl", "Licence address (optional)", c.licenceUrl)}${F("lr-source", "Where the photograph comes from (address)", c.source)}${F("lr-alt", "Alternative text", li.alt, "What the photograph shows, for readers who cannot see it.")}
      <label class="check"><input type="checkbox" id="lr-ok"> I have checked this licence and attribution myself.</label>`,
      foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok>Save the licence record</button>` });
    const v = (id) => m.el.querySelector("#" + id).value.trim();
    m.el.querySelector("[data-no]").onclick = () => m.close();
    m.el.querySelector("[data-ok]").onclick = () => {
      if (!v("lr-credit") || !v("lr-licence") || !v("lr-alt")) return toast("The photographer or copyright holder, the licence and the alternative text are all needed.", "bad");
      if (!m.el.querySelector("#lr-ok").checked) return toast("Confirm that you have checked the licence yourself.", "bad");
      const url = (x) => (/^https?:\/\//.test(x) ? x : undefined);
      legacyImage = Object.assign({}, li, { status: "recorded", alt: v("lr-alt"), recorded_at: new Date().toISOString(),
        credit: { creditLabel: c.creditLabel || "Photo", credit: v("lr-credit"), licence: v("lr-licence"), licenceUrl: url(v("lr-licurl")), source: url(v("lr-source")) } });
      imageRemoved = false; m.close(); drawPhoto(); changed();
      toast("Licence recorded. Save, approve and publish to put it on the site.", "good");
    };
  };
  const drawSocial = () => {
    $("#social-pic").innerHTML = socialMedia ? `<p class="hint">${esc(socialMedia.title || socialMedia.file_name)} <button type="button" class="btn btn-sm btn-ghost" id="sp-rm">Use the featured photograph</button></p>` : `<p class="hint">The featured photograph is used. <button type="button" class="btn btn-sm" id="sp-ch">Choose a different one</button></p>`;
    if ($("#sp-ch")) $("#sp-ch").onclick = async () => { const r = await pickMedia(); if (r) { socialMedia = r.media; media[r.media.id] = r.media; signed[r.media.id] = r.url; drawSocial(); changed(); } };
    if ($("#sp-rm")) $("#sp-rm").onclick = () => { socialMedia = null; drawSocial(); changed(); };
  };
  drawPhoto(); drawSocial();

  // ---- collect fields
  const collect = () => {
    const html = editor.getHTML();
    const body = isLegacy ? html : htmlToMd(html);
    const title = $("#f-title").value.replace(/\s+/g, " ").trim();
    let slug = $("#f-slug").value.trim();
    if (!slug && title) slug = slugify(title);
    const cat = $("#f-cat").value;
    const ids = [...new Set([featured && featured.id, socialMedia && socialMedia.id, ...mediaIdsIn(body)].filter(Boolean))];
    return {
      slug, title, category: cat, subcategory: $("#f-subcat").value.trim(), pillar: cat ? T.pillarOf(cat).key : "",
      author_id: $("#f-author").value, desk: $("#f-desk").value,
      tags: $("#f-tags").value.split(",").map((t) => t.trim()).filter(Boolean),
      featured_media: featured ? featured.id : null, scheduled_at: null,
      doc: {
        subtitle: $("#f-sub").value.replace(/\s+/g, " ").trim(), excerpt: $("#f-excerpt").value.trim(), body_md: body,
        sources: $$(".src-row", srcBox).map((r) => ({ name: r.children[0].value.trim(), url: r.children[1].value.trim() })).filter((s) => s.name),
        seo: { title: $("#s-title").value.trim(), description: $("#s-desc").value.trim(), focus_keyword: $("#s-kw").value.trim(), social_title: $("#s-stitle").value.trim(),
               social_description: $("#s-sdesc").value.trim(), social_media: socialMedia ? socialMedia.id : null, canonical: $("#s-canon").value.trim(), noindex: $("#s-noindex").checked },
        image: { caption: $("#f-caption").value.trim() }, sensitive: $("#f-sens").checked, editorial_note: $("#f-note").value.trim(),
        media_ids: ids, import_note: doc.import_note || "",
        ...(isLegacy ? { migrated: true, legacy: doc.legacy, legacy_text: doc.legacy_text, format: doc.format, legacy_image: legacyImage, image_removed: imageRemoved && !featured } : {}),
      },
    };
  };

  // ---- live counts and hints
  const counts = () => {
    const f = collect();
    const words = R.words(f.doc.body_md);
    $("#wc").textContent = `${words.toLocaleString()} words`;
    $("#rt").textContent = `${Math.max(1, Math.round(words / 220))} min read`;
    $("#cc").textContent = `${f.doc.body_md.replace(/\s/g, "").length.toLocaleString()} characters`;
    const c = (id, n, max) => { const el = $(id); el.textContent = `${n}/${max}`; el.classList.toggle("over", n > max); };
    c("#c-excerpt", f.doc.excerpt.length, 200); c("#c-stitle", (f.doc.seo.title || f.title).length, 60); c("#c-sdesc", (f.doc.seo.description || f.doc.excerpt || f.doc.subtitle).length, 155);
    $("#pillar-note").textContent = f.category ? `Pillar: ${T.pillarOf(f.category).name}` : "";
    const path = f.category && f.slug ? U.sectionPath(f.category) + f.slug + "/" : "";
    $("#url-note").innerHTML = path ? `Address: <b>${esc(SITE + path)}</b>${row && row.live_path ? " (locked after publication)" : ""}` : "Made from the headline. Lowercase letters, numbers and hyphens.";
    const kw = f.doc.seo.focus_keyword.toLowerCase();
    $("#kw-note").textContent = kw ? `In headline: ${f.title.toLowerCase().includes(kw) ? "yes" : "no"} · in description: ${(f.doc.seo.description || f.doc.excerpt).toLowerCase().includes(kw) ? "yes" : "no"} · in text: ${f.doc.body_md.toLowerCase().split(kw).length - 1} times` : "";
    const t = f.doc.seo.title || f.title || "Headline";
    const full = (t + " | IMMA News").length <= 60 ? t + " | IMMA News" : t;
    const d = f.doc.seo.description || f.doc.excerpt || f.doc.subtitle || "The description will appear here.";
    $("#serp").innerHTML = `<div class="u">immanews.com${esc(path.replace(/\/$/, "").replace(/\//g, " › "))}</div><div class="t">${esc(full.length > 60 ? full.slice(0, 58) + "…" : full)}</div><div class="d">${esc(d.length > 158 ? d.slice(0, 155) + "…" : d)}</div>`;
    const noAlt = mediaIdsIn(f.doc.body_md).filter((id) => media[id] && !media[id].alt).length;
    $("#savestate").title = noAlt ? `${noAlt} picture(s) in the text have no alternative text` : "";
  };

  // ---- saving
  const setSaveState = (t) => { $("#savestate").textContent = t; };
  const localSave = () => { try { localStorage.setItem(lsKey(row && row.id), JSON.stringify({ at: Date.now(), version, fields: collect() })); } catch (e) { /* full or private */ } };
  flushLocal = () => { if (dirty) localSave(); };
  const save = async (reason = "save") => {
    if (saving || locked()) return false;
    const f = collect();
    if (!f.title) { if (reason !== "autosave") toast("Add a headline before saving.", "bad"); return false; }
    if (!row) f.slug = await freeSlug(f.slug);
    saving = true; setSaveState("Saving…");
    const { data, error } = await sb.rpc("cms_save_article", { p_id: row ? row.id : null, p_version: row ? version : null, p_fields: f, p_reason: reason });
    saving = false;
    if (error) {
      localSave();
      setSaveState("Not saved");
      if (isConflict(error)) conflict(f);
      else if (reason !== "autosave" || !/connection/i.test(errText(error))) toast(errText(error), "bad");
      return false;
    }
    const wasNew = !row;
    row = data; version = data.version; lastSaved = data.updated_at; dirty = false;
    try { localStorage.removeItem(lsKey(wasNew ? null : row.id)); localStorage.removeItem(lsKey(row.id)); } catch (e) { /* ignore */ }
    setSaveState(`Saved ${new Date(lastSaved).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`);
    $("#f-slug").value = row.slug;
    if (wasNew) history.replaceState(null, "", "#/edit/" + row.id), (currentView = "#/edit/" + row.id);
    drawActions();
    return true;
  };
  const autosave = debounce(() => { if (dirty && row) save("autosave"); }, 4000);
  // when the connection comes back, save what could not be saved
  const onOnline = () => { if (dirty && row && document.body.contains($("#ed"))) save("autosave"); };
  addEventListener("online", onOnline);
  const retry = setInterval(() => { if (!document.body.contains($("#ed") || document.createElement("i"))) return clearInterval(retry); if (dirty && row && navigator.onLine && !saving) save("autosave"); }, 30000);
  const changed = () => { if (!ready) return; dirty = true; setSaveState("Unsaved changes"); counts(); localSave(); autosave(); };
  $$("input, textarea, select", $("#ed")).forEach((el) => el.addEventListener(el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input", changed));

  // leaving with unsaved changes
  state.leaveGuard = async () => (!dirty ? true : (await save()) || confirmBox("Leave without saving?", "Your latest changes could not be saved. They are kept on this device and will be offered next time you open this article.", "Leave", true));
  window.onbeforeunload = (e) => { if (dirty) { localSave(); e.preventDefault(); e.returnValue = ""; } };

  // conflict: someone (or another tab) saved a newer version
  const conflict = async (mine) => {
    const m = modal({ title: "This article was changed elsewhere", body: "<p>Another window or person saved a newer version while you were editing. To avoid overwriting anything, choose what to do. Your text is kept on this device either way.</p>",
      foot: `<button type="button" class="btn" data-copy>Save my version as a separate draft</button><button type="button" class="btn btn-primary" data-reload>Load the newer version</button>` });
    m.el.querySelector("[data-reload]").onclick = () => { dirty = false; m.close(); route(); };
    m.el.querySelector("[data-copy]").onclick = async () => {
      mine.slug = await freeSlug(mine.slug + "-my-version"); mine.title = mine.title + " (my version)";
      const { data, error } = await sb.rpc("cms_save_article", { p_id: null, p_version: null, p_fields: mine, p_reason: "conflict copy" });
      if (error) return toast(errText(error), "bad");
      dirty = false; m.close(); location.hash = "#/edit/" + data.id;
    };
  };

  // recover text kept on this device (network failure, closed tab)
  try {
    const kept = JSON.parse(localStorage.getItem(lsKey(row && row.id)) || "null");
    // offer the text kept on this device only when it differs from what the server has
    const sig = (f) => JSON.stringify([f.title || "", f.slug || "", f.category || "", (f.tags || []).join(","), (f.doc || {}).subtitle || "", (f.doc || {}).excerpt || "", ((f.doc || {}).body_md || "").trim()]);
    if (kept && row && sig(kept.fields) === sig(row)) localStorage.removeItem(lsKey(row.id));
    else if (kept && kept.fields && (kept.fields.title || (kept.fields.doc || {}).body_md)) {
      const m = modal({ title: "Recover unsaved text?", body: `<p>Text from ${fmtDate(kept.at)} was not saved to the server (for example the connection dropped). Do you want to bring it back?</p>`,
        foot: `<button type="button" class="btn" data-no>Discard it</button><button type="button" class="btn btn-primary" data-ok>Recover</button>` });
      m.el.querySelector("[data-no]").onclick = () => { localStorage.removeItem(lsKey(row && row.id)); m.close(); };
      m.el.querySelector("[data-ok]").onclick = () => {
        const f = kept.fields;
        $("#f-title").value = f.title; $("#f-sub").value = f.doc.subtitle; $("#f-excerpt").value = f.doc.excerpt; $("#f-tags").value = (f.tags || []).join(", ");
        if (!row || !row.live_path) $("#f-slug").value = f.slug;
        $("#f-cat").value = f.category; $("#f-author").value = f.author_id;
        editor.commands.setContent(isLegacy ? f.doc.body_md : mdToHtml(f.doc.body_md, { stored: true, signed }));
        m.close(); changed();
      };
    }
  } catch (e) { /* nothing kept */ }

  // ---- revisions
  const loadRevisions = async () => {
    if (!row) return;
    const { data } = await sb.from("cms_revisions").select("id,version,reason,created_at,created_by_email").eq("article_id", row.id).order("id", { ascending: false }).limit(60);
    $("#revs").innerHTML = (data || []).length ? data.map((r) => `<div class="rev"><span><b>Version ${r.version}</b> · ${esc(r.reason)}<br><small class="hint">${fmtDate(r.created_at)} · ${esc(r.created_by_email || "")}</small></span><span><button type="button" class="btn btn-sm" data-pv="${r.id}">View</button> <button type="button" class="btn btn-sm" data-rs="${r.id}">Restore</button></span></div>`).join("") : "<p class='hint'>No versions yet.</p>";
    $$("[data-pv]", $("#revs")).forEach((b) => (b.onclick = async () => {
      const { data: r } = await sb.from("cms_revisions").select("snapshot,version").eq("id", b.dataset.pv).single();
      modal({ title: `Version ${r.version}: ${r.snapshot.title}`, wide: true, body: `<div class="imp-preview">${R.render(String((r.snapshot.doc || {}).body_md || "").replace(/cms-media:[0-9a-f-]{36}/g, ""), { allowHtml: false })}</div>` });
    }));
    $$("[data-rs]", $("#revs")).forEach((b) => (b.onclick = async () => {
      if (dirty && !(await save())) return;
      if (!(await confirmBox("Restore this version?", "Its text and settings become a new version of the article. Nothing is deleted: the current version stays in the history.", "Restore"))) return;
      const { error } = await sb.rpc("cms_restore_revision", { p_id: row.id, p_version: version, p_revision: Number(b.dataset.rs) });
      if (error) return toast(errText(error), "bad");
      toast("Version restored. Approve and publish it to put it on the site.", "good"); dirty = false; route();
    }));
  };

  // ---- workflow buttons
  const wf = async (action, payload = {}) => {
    if (dirty && !(await save())) return null;
    const { data, error } = await sb.rpc("cms_workflow", { p_id: row.id, p_version: version, p_action: action, p_payload: payload });
    if (error) { if (isConflict(error)) conflict(collect()); else toast(errText(error), "bad"); return null; }
    return data;
  };
  const drawActions = () => {
    const s = row ? (row.deleted_at ? "trash" : row.status) : "new";
    const approved = row && row.approved_version === version;
    const pending = row && row.live_path && version > row.live_version;
    const B = (id, label, cls = "") => `<button type="button" class="btn ${cls}" id="${id}">${label}</button>`;
    let h = `<span class="badge ${s === "new" ? "draft" : s}">${s === "new" ? "New" : s === "trash" ? "Trash" : esc(STATUS[s])}</span>${pending ? '<span class="badge review">Unpublished changes</span>' : ""}<span class="grow" id="act-note"></span>`;
    if (s === "trash") h += B("a-untrash", "Restore from Trash", "btn-primary");
    else if (s === "archived") h += B("a-restore", "Restore to drafts", "btn-primary");
    else if (s === "publishing") h += `<span class="spinner" aria-hidden="true"></span>${B("a-progress", "Show progress")}`;
    else {
      h += B("a-save", "Save draft") + B("a-preview", ico("eye") + " Preview");
      if (row && ["draft", "failed"].includes(s)) h += B("a-submit", "Submit for review");
      if (row && !approved && ["draft", "review", "failed", "published"].includes(s) && (s !== "published" || pending)) h += B("a-approve", "Approve…", "btn-yellow");
      // an approved article whose publication failed can be published again straight away
      if (row && approved && (["approved", "failed", "review", "draft"].includes(s) || pending)) h += B("a-publish", pending ? "Publish changes" : s === "failed" ? "Try publishing again" : "Publish now", "btn-primary");
      if (row && row.live_url) h += `<a class="btn" href="${esc(row.live_url)}" target="_blank" rel="noopener">View live</a>`;
      if (row) h += B("a-more", "More…");
    }
    h += B("a-focus", ico("expand") + '<span class="sr-only">Distraction-free writing</span>', "btn-ghost");
    $("#actions").innerHTML = h;
    const on = (id, fn) => { const el = $("#" + id); if (el) el.onclick = fn; };
    on("a-save", () => save());
    on("a-preview", async () => {
      const f = collect();
      const author = auth.find((x) => x.id === f.author_id);
      const ids = mediaIdsIn(f.doc.body_md).filter((x) => !signed[x]);
      if (ids.length) { const extra = await mediaByIds(ids); const urls = await signedUrls(extra.map((m) => m.path)); extra.forEach((m) => { media[m.id] = m; signed[m.id] = urls[m.path]; }); }
      openPreview({ ...f, ...f.doc, authorName: author ? author.name : "", date: row && row.first_published_at,
        image: featured ? { url: signed[featured.id], alt: featured.alt, caption: f.doc.image.caption || featured.caption, credit: creditOf(featured), licence: (LICENCES.find((l) => l[0] === featured.licence_type) || [])[1] } : null,
        socialImage: socialMedia ? { url: signed[socialMedia.id] } : null }, signed);
    });
    on("a-submit", async () => { const d = await wf("submit"); if (d) { row = d; drawActions(); toast("Submitted for review.", "good"); } });
    on("a-approve", () => approveDialog());
    on("a-publish", () => publish("publish"));
    on("a-progress", async () => { const { data } = await sb.from("cms_publish_jobs").select("id").eq("article_id", row.id).order("created_at", { ascending: false }).limit(1); if (data && data[0]) progress(data[0].id); });
    on("a-untrash", async () => { const d = await wf("untrash"); if (d) { row = d; version = d.version; drawActions(); toast("Restored from the Trash.", "good"); } });
    on("a-restore", async () => { const d = await wf("restore"); if (d) { row = d; drawActions(); toast("Restored to drafts.", "good"); } });
    on("a-more", () => moreMenu());
    on("a-focus", () => { $("#ed").classList.toggle("focus-mode"); document.body.classList.toggle("focus-on"); $("#shell").classList.toggle("focus-on"); });
    $("#act-note").textContent = s === "published" && !pending ? "Live on immanews.com" : approved && s !== "published" ? `Approved by ${row.approved_by_email || "you"}` : s === "failed" ? "The last publication failed: see Publishing on the dashboard, then try again." : "";
  };

  const approveDialog = async () => {
    if (dirty && !(await save())) return;
    const f = collect();
    const problems = [];
    if (!f.category) problems.push("Choose a category.");
    if (!f.author_id) problems.push("Choose an author.");
    if (!f.doc.subtitle && !f.doc.excerpt) problems.push("Add a subtitle or homepage excerpt.");
    if (!featured && isLegacy) { if (legacyImage.status === "unverified" && !imageRemoved) problems.push("The original photograph has no verified licence: record its licence, replace it, or remove it (Photo tab)."); }
    else if (!featured) problems.push("Add a featured photograph.");
    else if (!licenceOk(featured)) problems.push("Complete the featured photograph's licence details.");
    for (const id of mediaIdsIn(f.doc.body_md)) if (!licenceOk(media[id])) problems.push(`Complete the licence details for the picture “${(media[id] && media[id].title) || id.slice(0, 8)}” in the text.`);
    if (R.words(f.doc.body_md) < 40) problems.push("The article text is very short.");
    const sens = f.doc.sensitive;
    const m = modal({
      title: "Editorial checklist",
      body: `${problems.length ? `<div class="notice bad"><b>Before publication:</b><ul>${problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""}
        <p>Confirm each check honestly. Nothing here marks a claim as verified on the site; it records your approval of <b>version ${version}</b>, with your name and the time.</p>
        ${CHECKS.map(([k, v]) => `<label class="check"><input type="checkbox" data-ck="${k}"> ${esc(v)}</label>`).join("")}
        ${sens ? `<div class="notice warn"><b>Sensitive story.</b> Death announcements, medical claims and allegations need confirmation from primary or independent sources, and the right of reply where someone is accused.</div><label class="check"><input type="checkbox" data-ck="sensitive"> I have confirmed this sensitive information with primary or independent sources</label>` : ""}`,
      foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok disabled>Approve version ${version}</button>`,
    });
    const boxes = $$("[data-ck]", m.el), ok = m.el.querySelector("[data-ok]");
    boxes.forEach((b) => (b.onchange = () => (ok.disabled = !boxes.every((x) => x.checked))));
    m.el.querySelector("[data-no]").onclick = () => m.close();
    ok.onclick = async () => {
      const ck = Object.fromEntries(boxes.map((b) => [b.dataset.ck, b.checked]));
      const d = await wf("approve", { checklist: ck });
      if (d) { row = d; m.close(); drawActions(); toast(problems.length ? "Approved. Fix the listed problems, or publishing will be refused." : "Approved. You can publish this version now.", problems.length ? "" : "good"); }
    };
  };

  const moreMenu = () => {
    const live = row.live_path;
    const m = modal({ title: "More actions", body: `<div class="grid" style="grid-template-columns:1fr">
      <button type="button" class="btn" data-a="duplicate">Duplicate as a new draft</button>
      ${row.approved_version ? '<button type="button" class="btn" data-a="return">Withdraw approval (back to draft)</button>' : ""}
      ${live ? '<button type="button" class="btn btn-danger" data-a="unpublish">Unpublish (remove from immanews.com)</button>' : ""}
      ${!live ? '<button type="button" class="btn" data-a="archive">Archive</button><button type="button" class="btn btn-danger" data-a="trash">Move to Trash</button>' : ""}
      </div><p class="hint">Archived and trashed articles can be restored. Nothing is ever permanently deleted from here.</p>` });
    $$("[data-a]", m.el).forEach((b) => (b.onclick = async () => {
      const act = b.dataset.a;
      m.close();
      if (act === "unpublish") return publish("unpublish");
      if (act === "trash" && !(await confirmBox("Move to Trash?", "The article will be hidden from your lists. You can restore it from Trash at any time.", "Move to Trash", true))) return;
      if (act === "archive" && !(await confirmBox("Archive this article?", "It will be kept but hidden from drafts. You can restore it later.", "Archive"))) return;
      const d = await wf(act);
      if (!d) return;
      if (act === "duplicate") { toast("Copy created.", "good"); location.hash = "#/edit/" + d.id; return; }
      row = d; drawActions(); toast(act === "trash" ? "Moved to Trash." : act === "archive" ? "Archived." : "Approval withdrawn.", "good");
    }));
  };

  // ---- publishing
  const publish = async (action) => {
    if (dirty && !(await save())) return;
    const ok = await confirmBox(action === "publish" ? (row.live_path ? "Publish these changes?" : "Publish this article?") : "Unpublish this article?",
      action === "publish" ? `Version ${version} will go live on immanews.com. It usually takes 2 to 4 minutes; the Studio confirms only once the live page shows this version.`
        : "The article will be removed from immanews.com, its section page, the homepage, RSS and the sitemap. It stays here as a draft and can be published again.",
      action === "publish" ? "Publish" : "Unpublish", action !== "publish");
    if (!ok) return;
    $("#act-note").textContent = "Starting…";
    const { data, error } = await sb.functions.invoke("cms-publish", { body: { action, article_id: row.id, version } });
    let msg = "", jobId = data && data.job;
    if (error) {
      try { const j = await error.context.json(); msg = j.error; jobId = j.job || jobId; } catch (e) { msg = errText(error); }
      toast(msg || "Publishing could not start.", "bad");
      if (!jobId) { route(); return; }
    }
    progress(jobId);
  };

  const ORDER = ["Queued", "Starting", "Processing images", "Building", "Testing", "Saving", "Deploying", "Published", "Unpublished"];
  const progress = (jobId) => {
    const m = modal({ title: "Publishing", body: `<div class="progress" aria-hidden="true"><i id="pg-bar" style="width:5%"></i></div><p id="pg-now" role="status"><span class="spinner" style="display:inline-block;vertical-align:middle"></span> Waiting for the publisher…</p><ol class="steps" id="pg-steps"></ol><p class="hint">You can close this window: publishing continues on GitHub, and the result appears on the dashboard.</p>`,
      foot: `<button type="button" class="btn" data-x2>Close</button>` });
    m.el.querySelector("[data-x2]").onclick = () => m.close();
    let stop = false;
    m.done.then(() => { stop = true; route(); });
    const tick = async () => {
      if (stop) return;
      const { data: j } = await sb.from("cms_publish_jobs").select("status,step,steps,message,live_url,action").eq("id", jobId).maybeSingle();
      if (j) {
        const idx = Math.max(0, ORDER.indexOf(j.step));
        $("#pg-bar", m.el).style.width = (j.status === "done" ? 100 : j.status === "failed" ? 100 : Math.max(5, (idx / 7) * 100)) + "%";
        if (j.status === "failed") $("#pg-bar", m.el).style.background = "var(--red)";
        $("#pg-steps", m.el).innerHTML = (j.steps || []).map((s) => `<li><span>${esc(s.step)}${s.message ? ` <span class="hint">${esc(s.message)}</span>` : ""}</span><small>${new Date(s.at).toLocaleTimeString("en-GB")}</small></li>`).join("");
        if (j.status === "done") {
          $("#pg-now", m.el).innerHTML = j.action === "publish" ? `<b class="found">Published and verified on immanews.com.</b><br><a class="btn btn-primary" style="margin-top:8px" href="${esc(j.live_url)}" target="_blank" rel="noopener">Open the live article</a> <span class="hint">${esc(j.live_url)}</span>` : `<b class="found">Removed from immanews.com.</b>`;
          return;
        }
        if (j.status === "failed") {
          $("#pg-now", m.el).innerHTML = `<b class="error-text">Publication failed.</b> ${esc(j.message)}<br>Your article is safe. <button type="button" class="btn btn-sm" id="pg-retry">Try again</button>`;
          $("#pg-retry", m.el).onclick = async () => { m.close(); const { data: fresh } = await sb.from("cms_articles").select("*").eq("id", row.id).single(); row = fresh; version = fresh.version; publish(j.action); };
          return;
        }
        $("#pg-now", m.el).innerHTML = `<span class="spinner" style="display:inline-block;vertical-align:middle"></span> ${esc(j.step)}…`;
      }
      setTimeout(tick, 3000);
    };
    tick();
  };

  ready = true;
  if (row && row.status === "publishing") setTimeout(() => $("#a-progress") && $("#a-progress").click(), 300);
  drawActions();
  counts();
  if (row) setSaveState(`Saved ${fmtDate(row.updated_at)}`);
  if (!a) $("#f-title").focus();
}

// ====================================================================== media
async function viewMedia(main) {
  crumb("Media Library");
  main.innerHTML = `<div class="page-h"><div><h1>Media Library</h1><p>Every picture with its licence record. Pictures marked “Licence needed” cannot be published.</p></div><button type="button" class="btn" id="csv">Download licence register (CSV)</button></div><div id="lib"></div>`;
  await renderLibrary($("#lib"));
  $("#csv").onclick = async () => {
    const { data, error } = await sb.from("cms_media").select("*").order("created_at");
    if (error) return toast(errText(error), "bad");
    download(`imma-image-licences-${new Date().toISOString().slice(0, 10)}.csv`, licenceCsv(data || []), "text/csv");
  };
}

// ====================================================================== activity
// ====================================================================== image licence review (earlier articles)
// A picture stored on this site is shown; one hosted elsewhere is linked (the Studio only loads pictures from
// this site and Supabase).
function legacyPic(src) {
  if (/^\/[^/]/.test(src || "")) return `<img src="${esc(src)}" alt="">`;
  return /^https:\/\//.test(src || "") ? `<p><a class="btn btn-sm" href="${esc(src)}" target="_blank" rel="noopener noreferrer">Open the photograph</a><br><span class="hint">Hosted at ${esc(new URL(src).host)}</span></p>` : "";
}
// Earlier articles whose original photograph needs (or needed) a licence review, most urgent first
async function licenceQueue() {
  const { data, error } = await sb.from("cms_articles").select("id,title,slug,live_url,featured_media,version,live_version,deleted_at,doc").limit(1000);
  if (error) throw error;
  return (data || []).filter((a) => !a.deleted_at && a.doc && a.doc.migrated && a.doc.legacy_image && a.doc.legacy_image.review)
    .map((a) => {
      const li = a.doc.legacy_image;
      const state = a.featured_media ? "replaced" : a.doc.image_removed ? "removed" : li.status === "recorded" ? "recorded" : "open";
      return { a, li, review: li.review, state, pending: a.live_version != null && a.version > a.live_version };
    })
    .sort((x, y) => (x.state === "open" ? 0 : 1) - (y.state === "open" ? 0 : 1) || x.review.priority - y.review.priority || x.a.title.localeCompare(y.a.title));
}
async function viewLicences(main) {
  crumb("Image licence review");
  const rows = await licenceQueue();
  const open = rows.filter((r) => r.state === "open");
  const LABEL = { open: ["failed", "Needs review"], recorded: ["published", "Licence recorded"], replaced: ["published", "Replaced"], removed: ["review", "Will be removed"] };
  const row = (r) => `<tr><td>${r.state === "open" ? `<span class="sm-only">Priority </span><b>${r.review.priority <= 8 ? r.review.priority : "–"}</b>` : ""}</td>
    <td><a class="title" href="#/edit/${esc(r.a.id)}">${esc(r.a.title)}</a><br><span class="badge ${LABEL[r.state][0]}">${LABEL[r.state][1]}</span>${r.pending ? ' <span class="badge review">Not yet published</span>' : ""}
      ${r.a.live_url ? ` <a class="hint" href="${esc(r.a.live_url)}" target="_blank" rel="noopener">View live</a>` : ""}</td>
    <td class="hide-sm"><span class="hint">${esc(r.li.caption || "No caption")}</span>${legacyPic(r.li.src).replace("<img ", '<img style="max-width:160px;height:auto;display:block;margin-top:6px;border-radius:6px" ')}</td>
    <td><p style="margin:0 0 6px">${esc(r.review.concern)}</p><p class="hint" style="margin:0"><b>Recommended:</b> ${esc(r.review.action)}</p></td></tr>`;
  main.innerHTML = `<div class="page-h"><div><h1>Image licence review</h1><p>Photographs from articles published before the Studio whose licence was never recorded. They stay on the live site as they are. None can be republished until you record its licence, replace it or remove it in the article's Photo tab. Nothing here changes the live site.</p></div></div>
    ${open.length ? `<div class="notice warn"><b>${open.length} to review</b>, most urgent first. Never record a licence you have not checked yourself.</div>` : `<div class="notice good">Every earlier photograph has been reviewed.</div>`}
    <div class="table-wrap"><table class="list lic"><thead><tr><th>Priority</th><th>Article</th><th class="hide-sm">Current photograph</th><th>Concern and recommended action</th></tr></thead>
    <tbody>${rows.map(row).join("") || `<tr><td colspan="4">No earlier articles are in the Studio yet.</td></tr>`}</tbody></table></div>`;
}

async function viewActivity(main) {
  crumb("Activity Log");
  const { data, error } = await sb.from("cms_activity").select("*").order("at", { ascending: false }).limit(300);
  if (error) throw error;
  main.innerHTML = `<div class="page-h"><div><h1>Activity Log</h1><p>Every save, approval, publication and change, with who did it and when (Nairobi time). The log cannot be edited.</p></div></div>
    <div class="table-wrap"><table class="list"><thead><tr><th>When</th><th>Action</th><th>Article</th><th class="hide-sm">By</th></tr></thead><tbody>${(data || []).map((r) => `<tr><td>${fmtDate(r.at)}</td><td>${esc(r.action)}${r.detail && r.detail.message ? `<br><small class="hint">${esc(r.detail.message)}</small>` : ""}</td><td>${r.article_id ? `<a href="#/edit/${esc(r.article_id)}">${esc(r.title || "Article")}</a>` : "—"}</td><td class="hide-sm">${esc(r.email || "")}</td></tr>`).join("") || '<tr><td colspan="4">No activity yet.</td></tr>'}</tbody></table></div>`;
}

// ====================================================================== settings, setup and backups
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function viewSettings(main) {
  crumb("Settings & Backups");
  const { data: d } = await sb.rpc("cms_dashboard");
  const { data: f } = await sb.auth.mfa.listFactors();
  main.innerHTML = `<div class="page-h"><div><h1>Settings &amp; Backups</h1></div></div>
    <div class="grid two">
      <section class="card"><h2>Publishing setup</h2>
        <p>Status: ${d && d.publisher_key_set ? '<span class="badge published">Publisher key set</span>' : '<span class="badge failed">Not set up</span>'}</p>
        <p class="hint">The publisher key lets GitHub report progress back to the Studio. Create it here, then paste it into GitHub → <b>Settings → Secrets and variables → Actions</b> as <code>CMS_PUBLISH_KEY</code>. It is shown once and stored here only as a fingerprint.</p>
        <button type="button" class="btn btn-primary" id="mk-key">${d && d.publisher_key_set ? "Replace the publisher key" : "Create the publisher key"}</button>
        <div id="key-out"></div>
        <p class="hint" style="margin-top:12px">The GitHub token itself is entered only in Supabase (Edge Functions → Secrets → <code>CMS_GITHUB_TOKEN</code>), never here. See CMS-SECURITY.md.</p></section>
      <section class="card"><h2>Backups and export</h2>
        <p>Every publication is also saved in GitHub's history. Supabase's free plan has no automatic database backups, so download an export regularly (at least weekly).</p>
        <div class="quick"><button type="button" class="btn btn-primary" id="exp">Export all articles and versions (JSON)</button><button type="button" class="btn" id="csv2">Image licence register (CSV)</button></div>
        <p class="hint">${d && d.trash ? `${d.trash} article(s) in the Trash.` : ""}</p></section>
      <section class="card"><h2>Your session</h2>
        <div class="field"><label for="idle">Sign out automatically after</label><select id="idle" style="max-width:220px">${[15, 30, 60, 120].map((n) => `<option value="${n}"${getPref("idle", "30") == n ? " selected" : ""}>${n} minutes without activity</option>`).join("")}</select></div>
        <p>Two-step verification: ${((f && f.totp) || []).filter((x) => x.status === "verified").length ? '<span class="badge published">On</span>' : '<span class="badge failed">Off</span>'}</p>
        <div class="quick"><button type="button" class="btn" id="out-all">Sign out on every device</button></div></section>
      <section class="card"><h2>Existing tools</h2><p>These already work and keep their own sign-in. They will move into the Studio in Phase 3.</p>
        <ul class="feed"><li><a href="/ads-admin.html" target="_blank" rel="noopener">Homepage, footer and advertising</a></li><li><a href="/directory-admin.html" target="_blank" rel="noopener">Business Directory</a></li><li><a href="/history-admin.html" target="_blank" rel="noopener">Today in History</a></li><li><a href="/resources-admin.html" target="_blank" rel="noopener">Resource Centre</a></li></ul></section>
    </div>`;
  $("#idle").onchange = (e) => { setPref("idle", e.target.value); toast("Saved.", "good"); };
  $("#out-all").onclick = async () => { if (await confirmBox("Sign out everywhere?", "Every device signed in to this account will be signed out.", "Sign out everywhere")) signOut("global", "Signed out on every device."); };
  $("#mk-key").onclick = async () => {
    if (d && d.publisher_key_set && !(await confirmBox("Replace the publisher key?", "The old key stops working at once. Publishing fails until the new key is saved in GitHub.", "Replace", true))) return;
    const bytes = crypto.getRandomValues(new Uint8Array(36));
    const key = "imma_pub_" + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const { error } = await sb.rpc("cms_set_publish_key", { p_key: key });
    if (error) return toast(errText(error), "bad");
    $("#key-out").innerHTML = `<div class="notice good" style="margin-top:12px"><b>Copy this key now: it will not be shown again.</b><p class="secret" id="key-text">${esc(key)}</p><button type="button" class="btn btn-sm" id="cp">Copy</button></div>`;
    $("#cp").onclick = async () => { await navigator.clipboard.writeText(key); toast("Copied. Paste it into GitHub as CMS_PUBLISH_KEY.", "good"); };
  };
  $("#exp").onclick = async () => {
    const { data, error } = await sb.rpc("cms_export");
    if (error) return toast(errText(error), "bad");
    download(`imma-studio-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), "application/json");
    toast("Export downloaded. Keep it somewhere safe (for example Google Drive).", "good");
  };
  $("#csv2").onclick = async () => {
    const { data, error } = await sb.from("cms_media").select("*").order("created_at");
    if (error) return toast(errText(error), "bad");
    download(`imma-image-licences-${new Date().toISOString().slice(0, 10)}.csv`, licenceCsv(data || []), "text/csv");
  };
}

start().catch((e) => gate(`<h1>The Studio could not start</h1><p>${esc(errText(e))}</p><button class="btn btn-primary" data-reload>Try again</button>`));
