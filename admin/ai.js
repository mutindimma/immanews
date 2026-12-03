// IMMA News Editorial Studio — AI Writer: request a private draft from Google Gemini, see usage and costs,
// and (in the editor) the AI's fact-check report. The AI never publishes: its output is a draft like any other.
import { sb, esc, $, toast, errText, fmtDate, categories } from "./util.js";

const MODES = [
  ["topic_sources", "News report from sources", true], ["press_release", "Press release or official announcement", true],
  ["multi_url", "Several sources combined", true], ["update_story", "Update a developing story", true],
  ["explainer", "Explainer", false], ["guide", "Educational guide", false], ["lifestyle", "Lifestyle feature", false],
  ["rewrite_draft", "Rewrite an existing draft", false],
];
const ksh = (n) => "KSh " + Number(n || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WARN = { 50: "Half of this month's AI budget has been used.", 75: "Three quarters of this month's AI budget has been used.", 90: "90% of this month's AI budget has been used.",
  suspended: "This month's AI budget has been reached: the AI Writer is paused until next month (or until the budget is raised in the settings below)." };

export async function viewAI(main, crumb, result = "") {
  crumb("AI Writer");
  const { data: u, error } = await sb.rpc("ai_usage");
  if (error) {
    main.innerHTML = `<div class="page-h"><div><h1>AI Writer</h1></div></div><div class="notice bad"><b>The AI Writer is not available.</b> ${esc(errText(error))}${/ai_usage|function/.test(errText(error)) ? " (Its database part, supabase/ai-writer.sql, has not been installed yet.)" : ""}</div>`;
    return;
  }
  const [{ data: runs }, { data: arts }] = await Promise.all([
    sb.from("ai_runs").select("id,created_at,created_by_email,status,mode,topic,model,tokens_in,tokens_out,tokens_thinking,cost_usd,reserved_usd,usd_to_ksh,article_id,flags,error").order("created_at", { ascending: false }).limit(25),
    sb.from("cms_articles").select("id,title,status").is("deleted_at", null).order("updated_at", { ascending: false }).limit(200),
  ]);
  const cats = categories(), groups = {};
  cats.forEach((c) => (groups[c.pillarName] = groups[c.pillarName] || []).push(c));
  const catOpts = `<option value="">Choose…</option>` + Object.entries(groups).map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((c) => `<option value="${esc(c.cat)}">${esc(c.sub === c.cat ? c.cat : `${c.sub}: ${c.cat}`)}</option>`).join("")}</optgroup>`).join("");
  const blocked = !u.enabled || u.warning === "suspended" || u.today >= u.daily_limit;
  const estKsh = ((6000 * u.price_in_usd + u.max_output_tokens * u.price_out_usd) / 1e6) * u.usd_to_ksh;
  const stat = (n, label, sub = "", warn = false) => `<div class="stat${warn ? " warn" : ""}"><b>${n}</b><span>${esc(label)}</span>${sub ? `<span class="hint">${esc(sub)}</span>` : ""}</div>`;
  main.innerHTML = `<div class="page-h"><div><h1>AI Writer</h1><p>Ask Google Gemini for a first draft. It is saved as a <b>private draft</b> for you to check, edit and approve; nothing is ever published automatically. Treat every fact in it as unverified until you have checked it against the sources.</p></div></div>
    ${u.warning ? `<div class="notice ${u.warning === "suspended" || u.warning === "90" ? "bad" : "warn"}"><b>${esc(WARN[u.warning])}</b></div>` : ""}
    ${!u.enabled ? `<div class="notice warn"><b>The AI Writer is switched off</b> in its settings below.</div>` : ""}
    <div class="grid stats">
      ${stat(`${u.today} of ${u.daily_limit}`, "Drafts requested today", u.today >= u.daily_limit ? "Daily limit reached" : "", u.today >= u.daily_limit)}
      ${stat(ksh(u.spent_ksh), "Spent this month (estimate)", `${u.percent}% of ${ksh(u.budget_ksh)}`, !!u.warning)}
      ${stat(ksh(u.remaining_ksh), "Budget remaining")}
      ${stat(ksh(u.projected_ksh), "Projected by month end", "At the current rate")}
    </div>
    <section class="card"><h2>New draft</h2>
      <form id="ai-form" novalidate>
        <div class="grid two">
          <div class="field"><label for="ai-mode">Kind of article</label><select id="ai-mode">${MODES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select><span class="hint" id="ai-mode-note"></span></div>
          <div class="field"><label for="ai-cat">Category</label><select id="ai-cat">${catOpts}</select></div>
        </div>
        <div class="field"><label for="ai-topic">Topic</label><input id="ai-topic" type="text" maxlength="300" placeholder="For example: Treasury sets date for county allocations"></div>
        <div class="field" id="ai-art-row" hidden><label for="ai-art">Article to update or rewrite</label><select id="ai-art"><option value="">Choose…</option>${(arts || []).map((a) => `<option value="${esc(a.id)}">${esc(a.title || "(no headline)")}</option>`).join("")}</select></div>
        <div class="field"><label for="ai-urls">Source addresses <span class="hint" style="display:inline">(one per line, up to 5; official announcements and trusted outlets)</span></label><textarea id="ai-urls" rows="3" placeholder="https://www.treasury.go.ke/…"></textarea><span class="hint">The AI may only use what these pages say. Each page is read first; pages that cannot be read are left out and reported.</span></div>
        <div class="grid two">
          <div class="field"><label for="ai-sub">Subcategory <span class="hint" style="display:inline">(optional)</span></label><input id="ai-sub" type="text" maxlength="60"></div>
          <div class="field"><label for="ai-words">Length (words)</label><input id="ai-words" type="number" min="200" max="2000" step="50" value="700"></div>
        </div>
        <div class="field"><label for="ai-instr">Instructions <span class="hint" style="display:inline">(optional: angle, audience, what to include)</span></label><textarea id="ai-instr" rows="2" maxlength="2000"></textarea></div>
        <p class="hint">Model: <b>${esc(u.model)}</b>. Each draft usually takes 20 to 60 seconds and costs a few shillings (at most about ${ksh(estKsh)} for a long article). Wars and armed conflicts are not covered.</p>
        <button type="submit" class="btn btn-primary" id="ai-go"${blocked ? " disabled" : ""}>Write draft</button>
      </form>
      <div id="ai-result" aria-live="polite">${result}</div>
    </section>
    <section class="card" style="margin-top:16px"><h2>Recent requests</h2>
      <div class="table-wrap"><table class="list"><thead><tr><th>When</th><th>Topic</th><th class="hide-sm">Tokens (in / out)</th><th>Cost (est.)</th><th>Result</th></tr></thead><tbody>
      ${(runs || []).map((r) => `<tr><td>${fmtDate(r.created_at)}<br><small class="hint">${esc(r.created_by_email || "")}</small></td><td>${esc(r.topic)}<br><small class="hint">${esc((MODES.find((m) => m[0] === r.mode) || [, r.mode])[1])} · ${esc(r.model)}</small></td>
        <td class="hide-sm">${r.status === "reserved" ? "…" : `${Number(r.tokens_in || 0).toLocaleString()} / ${Number(r.tokens_out || 0).toLocaleString()}${r.tokens_thinking ? `<br><small class="hint">incl. ${Number(r.tokens_thinking).toLocaleString()} thinking</small>` : ""}`}</td>
        <td>${r.status === "reserved" ? `<small class="hint">reserved ${ksh(r.reserved_usd * r.usd_to_ksh)}</small>` : ksh((r.cost_usd || 0) * r.usd_to_ksh)}</td>
        <td>${r.status === "done" && r.article_id ? `<a href="#/edit/${esc(r.article_id)}">Open draft</a>${(r.flags || []).length ? ` <span class="badge review">${r.flags.length} flag${r.flags.length > 1 ? "s" : ""}</span>` : ""}` : r.status === "reserved" ? `<span class="badge publishing">Writing…</span>` : `<span class="badge failed">Failed</span><br><small class="hint">${esc((r.error || "").slice(0, 160))}</small>`}</td></tr>`).join("") || `<tr><td colspan="5">No requests yet.</td></tr>`}
      </tbody></table></div></section>
    <details class="card" style="margin-top:16px"><summary><b>AI Writer settings</b></summary>
      <form id="ai-set" style="margin-top:12px" novalidate>
        <div class="grid two">
          <div class="field"><label for="s-model">Model</label><input id="s-model" type="text" value="${esc(u.model)}"><span class="hint">The Gemini model name, for example gemini-3.5-flash-lite. Update the prices below if you change it.</span></div>
          <div class="field"><label for="s-enabled">AI Writer</label><select id="s-enabled"><option value="true"${u.enabled ? " selected" : ""}>On</option><option value="false"${!u.enabled ? " selected" : ""}>Off</option></select><span class="hint">Automatic generation is not available: every draft is requested by an editor.</span></div>
          <div class="field"><label for="s-pin">Input price (US$ per million tokens)</label><input id="s-pin" type="number" step="0.01" min="0" value="${u.price_in_usd}"></div>
          <div class="field"><label for="s-pout">Output price (US$ per million tokens, thinking included)</label><input id="s-pout" type="number" step="0.01" min="0" value="${u.price_out_usd}"></div>
          <div class="field"><label for="s-rate">Exchange rate (KSh per US$)</label><input id="s-rate" type="number" step="0.01" min="1" value="${u.usd_to_ksh}"></div>
          <div class="field"><label for="s-budget">Monthly budget (KSh)</label><input id="s-budget" type="number" step="50" min="0" value="${u.budget_ksh}"></div>
          <div class="field"><label for="s-daily">Drafts per day</label><input id="s-daily" type="number" min="0" max="50" value="${u.daily_limit}"></div>
          <div class="field"><label for="s-maxout">Maximum output tokens per draft</label><input id="s-maxout" type="number" min="1024" max="32768" step="512" value="${u.max_output_tokens}"></div>
        </div>
        <p class="hint">Costs shown here are <b>estimates</b> (the tokens Google reports × these prices × this rate). Google's invoice is the authority, and Google does not offer a hard spending cap: also set a budget alert in Google Cloud → Billing → Budgets &amp; alerts.${u.updated_by_email ? ` Last changed by ${esc(u.updated_by_email)}, ${fmtDate(u.updated_at)}.` : ""}</p>
        <button type="submit" class="btn">Save settings</button>
      </form></details>`;

  const modeNote = () => {
    const m = MODES.find((x) => x[0] === $("#ai-mode").value);
    $("#ai-mode-note").textContent = m[2] ? "Needs at least one source address." : m[0] === "rewrite_draft" ? "Choose the draft below. A new draft is created; the original is not changed." : "Sources are optional but strongly recommended.";
    $("#ai-art-row").hidden = !["rewrite_draft", "update_story"].includes(m[0]);
  };
  $("#ai-mode").onchange = modeNote; modeNote();

  $("#ai-form").onsubmit = async (e) => {
    e.preventDefault();
    const body = { mode: $("#ai-mode").value, topic: $("#ai-topic").value.trim(), category: $("#ai-cat").value, subcategory: $("#ai-sub").value.trim(),
      urls: $("#ai-urls").value.split(/\s+/).map((x) => x.trim()).filter(Boolean), words: Number($("#ai-words").value), instructions: $("#ai-instr").value.trim(),
      article_id: $("#ai-art-row").hidden ? null : $("#ai-art").value || null };
    const go = $("#ai-go"); go.disabled = true; go.textContent = "Reading the sources and writing…";
    $("#ai-result").innerHTML = `<p class="hint" style="margin-top:12px"><span class="spinner" aria-hidden="true"></span> This usually takes 20 to 60 seconds. You can stay on this page.</p>`;
    let data, msg;
    try {
      const r = await sb.functions.invoke("ai-writer", { body });
      data = r.data;
      if (r.error) { try { msg = (await r.error.context.json()).error; } catch (x) { msg = errText(r.error); } }
    } catch (x) { msg = errText(x); }
    go.disabled = false; go.textContent = "Write draft";
    // show the outcome on a refreshed page (usage figures and recent requests updated)
    if (msg || !data || !data.article_id) return viewAI(main, crumb, `<div class="notice bad" style="margin-top:12px"><b>No draft was created.</b> ${esc(msg || "Unknown error.")}</div>`);
    const cost = data.cost && data.cost.cost_ksh != null ? ksh(data.cost.cost_ksh) : "";
    const done = `<div class="notice good" style="margin-top:12px"><b>Draft created.</b> ${data.tokens ? `${Number(data.tokens.input).toLocaleString()} input and ${Number(data.tokens.output).toLocaleString()} output tokens${cost ? `, about ${cost}` : ""}.` : ""}
      ${(data.flags || []).length ? `<br><b>Check before approval:</b><ul>${data.flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
      <p style="margin:8px 0 0"><a class="btn btn-primary" href="#/edit/${esc(data.article_id)}">Open the draft</a></p></div>`;
    await viewAI(main, crumb, done);
    toast("AI draft created. It is private until you approve and publish it.", "good");
  };

  $("#ai-set").onsubmit = async (e) => {
    e.preventDefault();
    const n = (id) => Number($(id).value);
    const { error: err } = await sb.rpc("ai_update_settings", { p: { model: $("#s-model").value.trim(), enabled: $("#s-enabled").value === "true", price_in_usd: n("#s-pin"), price_out_usd: n("#s-pout"),
      usd_to_ksh: n("#s-rate"), monthly_budget_ksh: n("#s-budget"), daily_limit: n("#s-daily"), max_output_tokens: n("#s-maxout") } });
    if (err) return toast(errText(err), "bad");
    toast("AI Writer settings saved.", "good");
    viewAI(main, crumb);
  };
}

// The AI's report, shown above an AI draft in the editor
export function aiReport(ai) {
  if (!ai) return "";
  const fc = ai.fact_check || {}, dc = fc.date_check || {};
  const li = (list) => (list || []).map((x) => `<li>${esc(x)}</li>`).join("");
  return `<details class="notice warn ai-report"><summary><b>AI draft: check before approval</b> (${esc(ai.model || "")}${(ai.flags || []).length ? `, ${ai.flags.length} flag${ai.flags.length > 1 ? "s" : ""}` : ""}). Open for the fact-check report.</summary>
    ${(ai.flags || []).length ? `<p><b>Flags</b></p><ul>${li(ai.flags)}</ul>` : ""}
    ${fc.summary ? `<p><b>Fact-check summary</b> (by the AI; not a verification)</p><p>${esc(fc.summary)}</p>` : ""}
    ${(fc.unverified || []).length ? `<p><b>To verify</b></p><ul>${li(fc.unverified)}</ul>` : ""}
    ${dc.event_date || dc.source_published ? `<p><b>Dates</b>: event ${esc(dc.event_date || "not stated")}; source published ${esc(dc.source_published || "not stated")}${dc.note ? `. ${esc(dc.note)}` : ""}</p>` : ""}
    ${(ai.claims || []).length ? `<p><b>Claims and their sources</b></p><div class="table-wrap"><table class="list"><thead><tr><th>Claim</th><th>Source</th><th>Supported</th></tr></thead><tbody>${ai.claims.map((c) => `<tr><td>${esc(c.claim)}</td><td>${/^https:\/\//.test(c.source_url || "") ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(c.source_url).host)}</a>` : esc(c.source_url || "none")}</td><td>${esc(c.supported)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${(ai.image_suggestions || []).length ? `<p><b>Image ideas</b> (find a licensed photograph and add it in the Photo tab)</p><ul>${ai.image_suggestions.map((s) => `<li>${esc(s.description)}${s.where_to_look ? ` · look in: ${esc(s.where_to_look)}` : ""}. <i>${esc(s.licence_note)}</i></li>`).join("")}</ul>` : ""}
    ${(ai.sources_read || []).length ? `<p><b>Sources read</b></p><ul>${ai.sources_read.map((s) => `<li>${esc(s.url)}: ${s.ok ? "read" : `not used (${esc(s.error)})`}</li>`).join("")}</ul>` : ""}
    ${ai.tokens ? `<p class="hint">Tokens: ${Number(ai.tokens.input || 0).toLocaleString()} in, ${Number(ai.tokens.output || 0).toLocaleString()} out (incl. ${Number(ai.tokens.thinking || 0).toLocaleString()} thinking).</p>` : ""}
  </details>`;
}
