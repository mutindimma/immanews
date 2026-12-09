// IMMA News Editorial Studio — AI Newsroom Control Centre: the autonomous newsroom's status, queue, held
// stories, feed health, costs, controls and audit trail. Everything here reads the database through the
// editor's own sign-in; the newsroom itself runs on the server (database schedule + newsroom-worker).
import { sb, esc, $, $$, toast, errText, fmtDate, ago, confirmBox, categories } from "./util.js";

const STAGE = { selected: ["review", "Selected"], researched: ["review", "Researched"], written: ["review", "Written"], illustrated: ["review", "Photo chosen"], passed: ["approved", "Passed checks"],
  publishing: ["publishing", "Publishing"], ready: ["draft", "Draft ready"], published: ["published", "Published"], held: ["failed", "Held for you"], failed: ["failed", "Failed"], skipped: ["draft", "Skipped"] };
const MODES = [["manual", "Manual", "The newsroom is off. Write and publish yourself."], ["assisted", "AI-Assisted", "Stories are found, researched, written, illustrated and checked; each ends as a private draft for you to publish."],
  ["autonomous", "Fully Autonomous", "Stories that pass every check, in the categories allowed below, are published without you. Everything else is held privately with the reason."]];
const ksh = (n) => "KSh " + Number(n || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const badge = (stage) => `<span class="badge ${(STAGE[stage] || ["draft"])[0]}">${esc((STAGE[stage] || [, stage])[1])}</span>`;

export async function viewNewsroom(main, crumb) {
  crumb("AI Newsroom");
  const { data: st, error } = await sb.rpc("newsroom_status");
  if (error) { main.innerHTML = `<div class="page-h"><div><h1>AI Newsroom</h1></div></div><div class="notice bad"><b>The AI Newsroom is not available.</b> ${esc(errText(error))}${/newsroom_status|function/.test(errText(error)) ? " (Its database part, supabase/newsroom.sql, has not been installed yet.)" : ""}</div>`; return; }
  const [{ data: jobs }, { data: events }] = await Promise.all([
    sb.from("newsroom_jobs").select("id,created_at,updated_at,title,category,stage,verdict,hold_reason,error,article_id,cost_usd,attempts,image,published_at,sources_count,primary_source").order("created_at", { ascending: false }).limit(80),
    sb.from("newsroom_events").select("id,at,job_id,step,outcome,email").order("at", { ascending: false }).limit(60),
  ]);
  const ids = [...new Set((jobs || []).map((j) => j.article_id).filter(Boolean))];
  const { data: arts } = ids.length ? await sb.from("cms_articles").select("id,live_url,status").in("id", ids) : { data: [] };
  const A = Object.fromEntries((arts || []).map((a) => [a.id, a]));
  const s = st.settings, cats = categories().map((c) => c.cat);
  const running = s.mode !== "manual" && !s.paused;
  const setupMissing = [!s.worker_configured && "the worker address", !s.key_configured && "the worker key", !s.scheduled && "the schedule"].filter(Boolean);
  const pipe = st.pipeline || {}, today = st.today || {};
  const inFlight = ["selected", "researched", "written", "illustrated", "passed", "publishing"].reduce((n, k) => n + (pipe[k] || 0), 0);
  const held = (jobs || []).filter((j) => j.stage === "held"), failed = (jobs || []).filter((j) => j.stage === "failed");
  const stat = (n, label, sub = "", warn = false) => `<div class="stat${warn ? " warn" : ""}"><b>${n}</b><span>${esc(label)}</span>${sub ? `<span class="hint">${esc(sub)}</span>` : ""}</div>`;
  const row = (j) => `<tr><td><b>${esc(j.title)}</b><br><small class="hint">${esc(j.category)} · ${esc(ago(j.created_at))}${j.sources_count ? ` · ${j.sources_count} outlet${j.sources_count > 1 ? "s" : ""}${j.primary_source ? ", official source" : ""}` : ""}${j.image && j.image.from ? ` · photo: ${esc(j.image.from)}` : ""}</small>
      ${j.hold_reason && j.stage === "held" ? `<br><small>${esc(j.hold_reason.slice(0, 300))}</small>` : ""}${j.error && j.stage !== "published" ? `<br><small class="hint">${esc(j.error.slice(0, 200))}</small>` : ""}</td>
    <td>${badge(j.stage)}${j.verdict ? `<br><small class="hint">${esc(j.verdict)}${j.attempts > 1 ? ` after ${j.attempts} drafts` : ""}</small>` : ""}</td>
    <td class="hide-sm">${ksh((j.cost_usd || 0) * (st.usd_to_ksh || 130))}</td>
    <td>${j.article_id ? (A[j.article_id] && A[j.article_id].live_url ? `<a href="${esc(A[j.article_id].live_url)}" target="_blank" rel="noopener">View live</a><br>` : "") + `<a href="#/edit/${esc(j.article_id)}">Open article</a>` : ""}
      <div class="quick" style="margin:6px 0 0">${["held", "failed", "skipped", "ready"].includes(j.stage) ? `<button class="btn btn-sm" data-act="retry" data-id="${esc(j.id)}">Retry</button>` : ""}${!["published", "publishing", "held", "skipped"].includes(j.stage) ? `<button class="btn btn-sm btn-ghost" data-act="hold" data-id="${esc(j.id)}">Hold</button>` : ""}${!["published", "publishing", "skipped"].includes(j.stage) ? `<button class="btn btn-sm btn-ghost" data-act="skip" data-id="${esc(j.id)}">Skip</button>` : ""}</div></td></tr>`;
  const table = (list, empty) => list.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Story</th><th>Stage</th><th class="hide-sm">Cost (est.)</th><th>Article</th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>` : `<p class="hint">${esc(empty)}</p>`;
  const chk = (name, list) => cats.map((c) => `<label class="check" style="display:inline-flex;margin:0 12px 6px 0"><input type="checkbox" data-${name}="${esc(c)}"${list.includes(c) ? " checked" : ""}> ${esc(c)}</label>`).join("");

  main.innerHTML = `<div class="page-h"><div><h1>AI Newsroom</h1><p>The newsroom finds stories in your approved feeds, checks that they are covered by two outlets or an official source, researches the open sources, writes in IMMA's voice, finds a free photograph (or uses an IMMA graphic), and checks every figure, date, quotation and name against the sources. Stories that fail a check are rewritten; risky ones are held for you.</p></div></div>
    ${setupMissing.length ? `<div class="notice warn"><b>Not connected yet:</b> ${esc(setupMissing.join(", "))}. The newsroom cannot run until the setup is completed.</div>` : ""}
    ${held.length ? `<div class="notice warn"><b>${held.length} ${held.length === 1 ? "story is" : "stories are"} held for you</b> (see below). Nothing held is published.</div>` : ""}
    ${failed.length ? `<div class="notice bad"><b>${failed.length} ${failed.length === 1 ? "story" : "stories"} failed</b> for technical reasons; see the error and retry.</div>` : ""}
    <section class="card" style="margin-bottom:16px"><h2>Status: ${esc((MODES.find((m) => m[0] === s.mode) || [, s.mode])[1])}${s.mode !== "manual" ? (s.paused ? " · paused" : " · running") : ""}</h2>
      <div class="quick">${MODES.map(([k, n]) => `<button type="button" class="btn ${s.mode === k ? "btn-primary" : ""}" data-mode="${k}" aria-pressed="${s.mode === k}">${esc(n)}</button>`).join("")}
        ${s.mode !== "manual" ? `<button type="button" class="btn ${s.paused ? "btn-yellow" : ""}" id="nr-pause">${s.paused ? "Resume" : "Pause everything"}</button>` : ""}</div>
      <p class="hint" style="margin:8px 0 0">${esc((MODES.find((m) => m[0] === s.mode) || [, , ""])[2])}</p></section>
    <div class="grid stats">
      ${stat(st.stories_24h, "Stories discovered (24 h)", `${st.feeds.enabled} approved feeds`)}
      ${stat(`${Object.entries(today).filter(([k]) => k !== "skipped").reduce((n, [, v]) => n + v, 0)} of ${s.daily_target}`, "Selected today", "Daily target")}
      ${stat(inFlight, "In progress", ["researched", "written", "illustrated", "passed", "publishing"].filter((k) => pipe[k]).map((k) => `${STAGE[k][1]} ${pipe[k]}`).join(" · "))}
      ${stat(st.published_today, "Published today")}
      ${stat(held.length, "Held for you", "", held.length > 0)}
      ${stat(failed.length, "Failed", "", failed.length > 0)}
      ${stat(ksh(st.cost_today_ksh), "Newsroom cost today (est.)", `limit ${ksh(s.daily_budget_ksh)}`)}
      ${stat(ksh(st.cost_month_ksh), "Newsroom cost this month (est.)", `All AI: ${ksh(st.ai_month_ksh)} of ${ksh(st.ai_budget_ksh)}`, st.ai_month_ksh >= st.ai_budget_ksh * 0.9)}
      ${stat(Number(st.tokens_month.in + st.tokens_month.out).toLocaleString(), "Tokens this month", `${Number(st.tokens_month.in).toLocaleString()} in · ${Number(st.tokens_month.out).toLocaleString()} out`)}
      ${stat(st.feeds.failing, "Feeds failing", st.feeds.failing ? st.feeds.failing_names.slice(0, 3).join(", ") : `${st.feeds.stale} not updated in a day`, st.feeds.failing > 0)}
    </div>
    <section class="card"><h2>Held for you</h2>${table(held, "Nothing is held. Held stories are kept privately with the reason; open one to edit and publish it yourself, or retry or skip it.")}</section>
    <section class="card" style="margin-top:16px"><h2>Recent stories</h2>${table((jobs || []).filter((j) => j.stage !== "held"), "No stories yet. Once the newsroom runs, every story it selects appears here.")}</section>
    <details class="card" style="margin-top:16px"><summary><b>Newsroom settings</b></summary>
      <form id="nr-set" style="margin-top:12px" novalidate>
        <div class="grid two">
          <div class="field"><label for="ns-target">Articles a day (target, not a quota)</label><input id="ns-target" type="number" min="0" max="60" value="${s.daily_target}"><span class="hint">The newsroom never writes weak stories just to reach it.</span></div>
          <div class="field"><label for="ns-budget">Daily newsroom budget (KSh)</label><input id="ns-budget" type="number" min="0" step="10" value="${s.daily_budget_ksh}"><span class="hint">The monthly AI budget (AI Writer settings) also applies.</span></div>
          <div class="field"><label for="ns-interval">Minutes between publications</label><input id="ns-interval" type="number" min="0" max="1440" value="${s.publish_interval_min}"></div>
          <div class="field"><label for="ns-prio">Minimum story priority (0–100)</label><input id="ns-prio" type="number" min="0" max="100" value="${s.min_priority}"></div>
          <div class="field"><label for="ns-age">Oldest story to consider (hours)</label><input id="ns-age" type="number" min="2" max="96" value="${s.max_story_age_hours}"></div>
          <div class="field"><label for="ns-retries">Rewrites allowed per story</label><input id="ns-retries" type="number" min="0" max="3" value="${s.max_retries}"></div>
        </div>
        <div class="field"><label>Categories that may be published automatically</label><div>${chk("auto", s.autonomous_categories || [])}</div><span class="hint">Health, Kenya, Nairobi, Africa and International are published automatically only with an official primary source.</span></div>
        <div class="field"><label>Categories always held for you</label><div>${chk("held", s.held_categories || [])}</div></div>
        <label class="check"><input type="checkbox" id="ns-conflict"${s.exclude_conflict ? " checked" : ""}> Exclude war and armed-conflict stories</label>
        <p class="hint">Crime, courts, accusations, elections and sensitive personal information are always held for you, whatever the category.</p>
        <button type="submit" class="btn">Save settings</button>
      </form></details>
    <details class="card" style="margin-top:16px"><summary><b>Audit trail</b> (last 60 steps)</summary>
      <div class="table-wrap" style="margin-top:10px"><table class="list"><thead><tr><th>When</th><th>Step</th><th>Outcome</th></tr></thead><tbody>
      ${(events || []).map((e) => `<tr><td>${fmtDate(e.at)}</td><td>${esc(e.step)}</td><td>${esc(String(e.outcome).slice(0, 160))}${e.email ? `<br><small class="hint">${esc(e.email)}</small>` : ""}</td></tr>`).join("") || `<tr><td colspan="3">Nothing yet.</td></tr>`}
      </tbody></table></div></details>
    <p class="hint" style="margin-top:16px">Recurring features (Today in History, Before They Became Famous) run on their own schedules and are never duplicated by the newsroom.</p>`;

  const save = async (p, msg) => { const { error: e } = await sb.rpc("newsroom_update_settings", { p }); if (e) return toast(errText(e), "bad"); toast(msg, "good"); viewNewsroom(main, crumb); };
  $$("[data-mode]", main).forEach((b) => (b.onclick = async () => {
    const m = b.dataset.mode; if (m === s.mode) return;
    if (m === "autonomous" && !(await confirmBox("Switch to Fully Autonomous?", "Stories that pass every check, in the categories you allow, will be published on immanews.com without your approval. Risky stories are still held for you. You can pause or switch back at any time.", "Switch on", true))) return;
    save({ mode: m }, `Mode: ${(MODES.find((x) => x[0] === m) || [, m])[1]}.`);
  }));
  if ($("#nr-pause")) $("#nr-pause").onclick = () => save({ paused: !s.paused }, s.paused ? "The newsroom is running." : "The newsroom is paused.");
  $$("[data-act]", main).forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.rpc("newsroom_job_action", { p_job: b.dataset.id, p_action: b.dataset.act });
    if (e) return toast(errText(e), "bad");
    toast({ retry: "The story will be researched again.", hold: "Held.", skip: "Skipped." }[b.dataset.act], "good"); viewNewsroom(main, crumb);
  }));
  $("#nr-set").onsubmit = (e) => {
    e.preventDefault();
    const n = (id) => Number($(id).value);
    save({ daily_target: n("#ns-target"), daily_budget_ksh: n("#ns-budget"), publish_interval_min: n("#ns-interval"), min_priority: n("#ns-prio"), max_story_age_hours: n("#ns-age"), max_retries: n("#ns-retries"),
      autonomous_categories: $$("[data-auto]", main).filter((x) => x.checked).map((x) => x.dataset.auto), held_categories: $$("[data-held]", main).filter((x) => x.checked).map((x) => x.dataset.held),
      exclude_conflict: $("#ns-conflict").checked }, "Newsroom settings saved.");
  };
}
