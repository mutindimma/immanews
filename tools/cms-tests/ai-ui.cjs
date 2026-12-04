// Browser tests (headless Chrome) of the AI Writer page, against the local Supabase stand-in with SIMULATED Gemini:
//   SHIM_SEED=<repo>/supabase/ai-writer.sql node shim.mjs <copy> <copy> 8094     (leave running)
//   node ai-ui.cjs <folder-for-screenshots>
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const fs = require("fs"), path = require("path");
const [shots] = process.argv.slice(2); fs.mkdirSync(shots, { recursive: true });
const BASE = "http://localhost:8094";
const ED = "11111111-1111-1111-1111-111111111111", RD = "22222222-2222-2222-2222-222222222222";
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub, aal, email) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aal, email, exp: Math.floor(Date.now() / 1000) + 86400, session_id: "s" })}.sig`;
const session = (sub, aal, email) => JSON.stringify({ access_token: jwt(sub, aal, email), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: sub, email, aud: "authenticated", role: "authenticated" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(p, sess) {
  await p.goto(BASE + "/admin/boot.js");
  await p.evaluate((s) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "anon-test-key" })); if (s) localStorage.setItem("imma-studio-auth", s); else localStorage.removeItem("imma-studio-auth"); }, sess);
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, re, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test(await text(p))) return true; await sleep(250); } return false; }
async function fill(p, topic = "Treasury sets date for county allocations") {
  await p.waitForSelector("#ai-topic");
  await p.select("#ai-mode", "topic_sources"); await p.select("#ai-cat", "Kenya");
  await p.$eval("#ai-topic", (e) => (e.value = "")); await p.type("#ai-topic", topic);
  await p.$eval("#ai-urls", (e) => (e.value = "")); await p.type("#ai-urls", "https://www.treasury.go.ke/press/budget-update");
}

(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|40\d|50\d|422/.test(m.text())) errs.push(m.text().slice(0, 120)); });

  console.log("Access");
  await login(p, null); await p.goto(BASE + "/admin/#/ai");
  ok("no session: sign-in page only", await waitText(p, /Continue with Google/) && !/New draft/.test(await text(p)));
  await login(p, session(RD, "aal2", "reader@example.test")); await p.goto(BASE + "/admin/#/ai");
  ok("non-administrator refused", await waitText(p, /Not authorised/) && !/New draft/.test(await text(p)));
  const anon = await fetch(BASE + "/functions/v1/ai-writer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "explainer", topic: "Test topic", category: "Kenya", words: 500 }) });
  ok("visitors cannot use the AI Writer", anon.status >= 400);

  console.log("AI Writer page");
  await login(p, session(ED, "aal2", "editor@example.test")); await p.goto(BASE + "/admin/#/ai");
  ok("page shows usage: today, spend, remaining, projection", await waitText(p, /Drafts requested today/) && /0 of 5/.test(await text(p)) && /Spent this month \(estimate\)/.test(await text(p)) && /Projected by month end/.test(await text(p)));
  ok("menu has the AI Writer", await p.evaluate(() => [...document.querySelectorAll(".side a.nav")].some((a) => /AI Writer/.test(a.textContent))));
  await p.screenshot({ path: path.join(shots, "ai-01-page-1440.png"), fullPage: true });
  await fill(p); await p.click("#ai-go");
  ok("a draft is created", await waitText(p, /Draft created/, 30000), (await text(p)).slice(-300));
  ok("flags shown for the claim the sources do not support", /not fully supported/.test(await text(p)));
  await p.screenshot({ path: path.join(shots, "ai-02-created-1440.png") });
  await (await p.$("a.btn-primary[href^='#/edit/']")).click();
  ok("the draft opens in the editor as a private draft", await waitText(p, /AI draft: check before approval/) && /draft/i.test(await p.$eval("#actions", (e) => e.innerText)));
  ok("no Publish button until an editor approves it", !(await p.$("#a-publish")));
  await p.click(".ai-report summary"); await sleep(300);
  ok("fact-check report: claims with sources, dates, image ideas with licence warning", /Claims and their sources/.test(await text(p)) && /Dates/.test(await text(p)) && /licence must be verified/i.test(await text(p)));
  await p.screenshot({ path: path.join(shots, "ai-03-draft-1440.png") });
  ok("draft text is in the editor", (await p.$eval(".ProseMirror", (e) => e.innerText)).includes("15 December"));
  await p.click("#f-title"); await p.keyboard.press("End"); await p.type("#f-title", " (edited)");
  await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Save draft$/.test(b.textContent.trim())).click());
  ok("the AI draft can be edited and saved", await waitText(p, /Saved \d\d:\d\d/));
  await p.reload(); await waitText(p, /AI draft: check before approval/);
  ok("the AI report is kept after saving", /AI draft: check before approval/.test(await text(p)));

  console.log("Start from a news feed");
  await p.goto(BASE + "/admin/#/"); await p.goto(BASE + "/admin/#/ai"); await waitText(p, /Use this story/);
  let ft = await text(p);
  ok("recent headlines from the approved feeds are listed", /Treasury sets 15 December/.test(ft) && /Ministry of Health announces/.test(ft) && /All approved feeds \(3\)/.test(ft));
  ok("conflict, old and rejected stories are hidden", !/border war/.test(ft) && !/old story from last week/.test(ft) && !/editor rejected/.test(ft));
  await p.type("#fd-q", "health"); await sleep(300);
  ok("headlines can be searched", /Ministry of Health/.test(await p.$eval("#fd-list", (e) => e.innerText)) && !/Treasury sets/.test(await p.$eval("#fd-list", (e) => e.innerText)));
  await p.$eval("#fd-q", (e) => { e.value = ""; e.dispatchEvent(new Event("input")); });
  await p.click('[data-use="b0000000-0000-4000-8000-000000000001"]'); await sleep(500);
  const form = await p.evaluate(() => ({ mode: document.querySelector("#ai-mode").value, topic: document.querySelector("#ai-topic").value, cat: document.querySelector("#ai-cat").value, urls: document.querySelector("#ai-urls").value.split("\n"), instr: document.querySelector("#ai-instr").value }));
  ok("choosing a story fills the form: its link plus the other outlets' reports of the same event", form.mode === "multi_url" && /Treasury sets 15 December/.test(form.topic) && form.cat === "Kenya" && form.urls.length === 3 && form.urls[0] === "https://www.treasury.go.ke/press/budget-update", JSON.stringify(form));
  ok("the instructions ask for IMMA's own words and credit the outlets", /own words/.test(form.instr) && /Nation Media Group/.test(form.instr) && /Kenya Broadcasting Corporation/.test(form.instr));
  await p.screenshot({ path: path.join(shots, "ai-05-feeds-1440.png"), fullPage: true });
  await p.click("#ai-go");
  ok("a draft is written from the feed story", await waitText(p, /Draft created/, 30000), (await text(p)).slice(-300));
  ok("the headline is then marked as already drafted", await waitText(p, /Already drafted/i));

  console.log("Errors and limits");
  await p.goto(BASE + "/admin/#/ai"); await fill(p); await p.click("#ai-go");
  ok("the same request twice is refused as a duplicate", await waitText(p, /No draft was created[\s\S]*DUPLICATE/, 30000));
  await fetch(BASE + "/__test/ai?reply=badkey");
  await fill(p, "Another topic for the key test"); await p.click("#ai-go");
  ok("a rejected API key gives a clear message", await waitText(p, /rejected the API key/, 30000));
  await fetch(BASE + "/__test/ai?reply=refuse");
  await fill(p, "A topic the AI declines"); await p.click("#ai-go");
  ok("when the AI declines, the reason is shown and nothing is saved", await waitText(p, /declined to write/, 30000));
  await fill(p, "Kenyan troops in a border war"); await p.click("#ai-go");
  ok("war stories are refused", await waitText(p, /wars or armed conflicts/, 30000));
  await p.goto(BASE + "/admin/#/ai"); await waitText(p, /Recent requests/);
  { const t = await text(p); ok("recent requests list the draft and the failures with costs", /Open draft/i.test(t) && /Failed/i.test(t) && /KSh/.test(t), t.slice(t.indexOf("Recent requests"), t.indexOf("Recent requests") + 600)); }
  await p.click("details.card summary"); await p.$eval("#s-daily", (e) => (e.value = "1"));
  await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Save settings$/.test(b.textContent.trim())).click());
  ok("settings saved; with the daily limit reached the button is disabled", await waitText(p, /Daily limit reached/) && await p.$eval("#ai-go", (e) => e.disabled));
  await p.click("details.card summary").catch(() => {}); await p.$eval("#s-daily", (e) => (e.value = "5")).catch(() => {});
  await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /^Save settings$/.test(x.textContent.trim())); if (b) b.click(); });
  await sleep(1000);

  console.log("Phone and tablet");
  for (const [w, h] of [[375, 812], [768, 1024]]) {
    await p.setViewport({ width: w, height: h }); await p.goto(BASE + "/admin/#/ai"); await waitText(p, /New draft/); await sleep(800);
    ok(`AI Writer at ${w}px has no sideways scrolling`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    await p.screenshot({ path: path.join(shots, `ai-04-page-${w}.png`), fullPage: true });
  }
  ok("no script errors", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
