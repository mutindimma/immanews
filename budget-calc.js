// IMMA News: interactive budget calculator on story pages, written into an article as [[calculator]].
// The figures come from the story (news.js -> budgetCalc) and the same numbers are in an ordinary
// HTML table in the article, so nothing is lost without JavaScript. Nothing is sent anywhere.
(() => {
  document.querySelectorAll("[data-budget-calc]").forEach((box) => {
    let cfg;
    try { cfg = JSON.parse(box.querySelector("script[type='application/json']").textContent); } catch (e) { return; }
    const tiers = cfg.tiers, rows = cfg.rows, uid = "bc" + Math.random().toString(36).slice(2, 7);
    const fmt = (n) => "KSh " + Math.round(n).toLocaleString("en-GB");
    const num = (v) => { const n = Number(String(v).replace(/[^\d.]/g, "")); return isFinite(n) && n >= 0 ? Math.round(n) : 0; };
    let tier = cfg.start != null ? cfg.start : 1;

    box.innerHTML = `
      <h3 class="bc-title" id="${uid}-t">${cfg.title || "Plan your Christmas budget"}</h3>
      <p class="bc-intro">Choose a starting budget, enter your own spending limit and adjust each category. Your figures stay on this device.</p>
      <fieldset class="bc-tiers"><legend>Starting budget</legend>
        ${tiers.map((t, i) => `<label class="bc-tier"><input type="radio" name="${uid}-tier" value="${i}"${i === tier ? " checked" : ""}><span>${fmt(t)}</span></label>`).join("")}
      </fieldset>
      <div class="bc-limit">
        <label for="${uid}-limit">My festive spending limit (KSh)</label>
        <input id="${uid}-limit" type="text" inputmode="numeric" autocomplete="off" value="${tiers[tier]}">
        <button type="button" class="bc-btn bc-btn--ghost" data-scale>Split my limit in the same proportions</button>
      </div>
      <table class="bc-table">
        <caption class="sr-only">Planned spending by category</caption>
        <thead><tr><th scope="col">Category</th><th scope="col" class="num">Planned (KSh)</th></tr></thead>
        <tbody>${rows.map((r, j) => `<tr><th scope="row"><label for="${uid}-r${j}">${r[0]}</label></th><td class="num"><input id="${uid}-r${j}" data-row="${j}" type="text" inputmode="numeric" autocomplete="off"></td></tr>`).join("")}</tbody>
      </table>
      <div class="bc-result" aria-live="polite">
        <p><span>Total planned</span> <b data-total></b></p>
        <p data-left-row><span data-left-label>Remaining</span> <b data-left></b></p>
      </div>
      <p class="bc-actions"><button type="button" class="bc-btn" data-reset>Reset to the suggested allocations</button></p>
      <p class="bc-note"><em>${cfg.note}</em></p>`;
    box.hidden = false;
    box.setAttribute("aria-labelledby", uid + "-t");

    const limit = box.querySelector("#" + uid + "-limit");
    const inputs = [...box.querySelectorAll("[data-row]")];
    const out = { total: box.querySelector("[data-total]"), left: box.querySelector("[data-left]"), label: box.querySelector("[data-left-label]"), row: box.querySelector("[data-left-row]") };
    const pretty = (el) => { el.value = num(el.value).toLocaleString("en-GB"); };

    const update = () => {
      const total = inputs.reduce((s, el) => s + num(el.value), 0), lim = num(limit.value), diff = lim - total;
      out.total.textContent = fmt(total);
      out.label.textContent = diff < 0 ? "Over your limit by" : "Remaining";
      out.left.textContent = fmt(Math.abs(diff));
      out.row.classList.toggle("is-over", diff < 0);
    };
    const load = (i) => {
      tier = i;
      limit.value = tiers[i].toLocaleString("en-GB");
      inputs.forEach((el, j) => { el.value = rows[j][1][i].toLocaleString("en-GB"); });
      update();
    };
    // Share the reader's own limit across the categories in the proportions of the chosen budget,
    // rounded to the nearest KSh 50; any rounding difference goes to the last category (contingency).
    const scale = () => {
      const lim = num(limit.value), base = rows.map((r) => r[1][tier]), sum = base.reduce((a, b) => a + b, 0);
      const vals = base.map((b) => Math.round((lim * b) / sum / 50) * 50);
      vals[vals.length - 1] += lim - vals.reduce((a, b) => a + b, 0);
      if (vals[vals.length - 1] < 0) { vals[vals.length - 1] = 0; }
      inputs.forEach((el, j) => { el.value = vals[j].toLocaleString("en-GB"); });
      update();
    };

    box.querySelectorAll(`input[name="${uid}-tier"]`).forEach((r) => r.addEventListener("change", () => load(Number(r.value))));
    [limit, ...inputs].forEach((el) => { el.addEventListener("input", update); el.addEventListener("blur", () => { pretty(el); update(); }); });
    box.querySelector("[data-scale]").addEventListener("click", scale);
    box.querySelector("[data-reset]").addEventListener("click", () => {
      box.querySelectorAll(`input[name="${uid}-tier"]`).forEach((r) => { r.checked = Number(r.value) === tier; });
      load(tier);
    });
    load(tier);
  });
})();
