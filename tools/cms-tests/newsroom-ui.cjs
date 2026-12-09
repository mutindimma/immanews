// Browser test of the AI Newsroom Control Centre against the local Supabase stand-in:
//   SHIM_SEED="<copy>/supabase/ai-writer.sql;<repo>/tools/cms-tests/newsroom-prelude.sql;<copy>/supabase/newsroom.sql;<repo>/tools/cms-tests/newsroom-ui-seed.sql"
//   node shim.mjs <copy> <copy> 8094      (leave running), then: node newsroom-ui.cjs <folder-for-screenshots>
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const fs = require("fs"), path = require("path");
const [shots] = process.argv.slice(2); fs.mkdirSync(shots, { recursive: true });
const BASE = "http://localhost:8094", ED = "11111111-1111-1111-1111-111111111111", RD = "22222222-2222-2222-2222-222222222222";
let pass = 0, fail = 0; const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(c ? "  PASS" : "  FAIL", n, c ? "" : x); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tok = (sub, aal) => `${b64({ alg: "HS256" })}.${b64({ sub, role: "authenticated", aal, email: "e@x.test", exp: Math.floor(Date.now() / 1000) + 86400, session_id: "s" })}.sig`;
const sess = (sub, aal) => JSON.stringify({ access_token: tok(sub, aal), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: sub, email: "e@x.test", aud: "authenticated", role: "authenticated" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, re, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test(await text(p))) return true; await sleep(250); } return false; }
async function login(p, s) { await p.goto(BASE + "/admin/boot.js"); await p.evaluate((s) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "anon-test-key" })); if (s) localStorage.setItem("imma-studio-auth", s); else localStorage.removeItem("imma-studio-auth"); }, s); }
const click = (p, re) => p.evaluate((src) => { const b = [...document.querySelectorAll("button")].find((x) => new RegExp(src).test(x.textContent.trim())); if (b) b.click(); return !!b; }, re.source);
(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|40\d|50\d/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  p.on("dialog", (d) => d.accept());
  await login(p, null); await p.goto(BASE + "/admin/#/newsroom");
  ok("no session: sign-in page only", await waitText(p, /Continue with Google/) && !/Newsroom settings/.test(await text(p)));
  await login(p, sess(RD, "aal2")); await p.goto(BASE + "/admin/#/newsroom");
  ok("non-administrator refused", await waitText(p, /Not authorised/));
  await login(p, sess(ED, "aal2")); await p.goto(BASE + "/admin/#/newsroom");
  ok("Control Centre loads with status, figures and setup state", await waitText(p, /Status: Manual/) && /Stories discovered \(24 h\)/.test(await text(p)) && /Tokens this month/.test(await text(p)) && /Feeds failing/.test(await text(p)));
  ok("menu shows AI Newsroom", await p.evaluate(() => [...document.querySelectorAll(".side a.nav")].some((a) => /AI Newsroom/.test(a.textContent))));
  const t = await text(p);
  ok("held stories are listed with the reason", /Held for you/.test(t) && /IEBC opens voter registration/.test(t) && /held for a person to check/.test(t));
  ok("failed stories are flagged with the error", /1 story failed/.test(t) && /Gemini could not be reached/.test(t));
  ok("published stories show their photo source and cost", /Wikimedia Commons/.test(t) && /KSh/.test(t));
  await p.screenshot({ path: path.join(shots, "nr-01-control-centre-1440.png"), fullPage: true });
  await click(p, /^AI-Assisted$/);
  ok("switching to AI-Assisted", await waitText(p, /Status: AI-Assisted · paused/));
  await click(p, /^Resume$/);
  ok("resume: running", await waitText(p, /Status: AI-Assisted · running/));
  await click(p, /^Fully Autonomous$/);
  ok("Fully Autonomous needs a confirmation", await waitText(p, /Switch to Fully Autonomous\?/));
  await click(p, /^Switch on$/);
  ok("then switches on", await waitText(p, /Status: Fully Autonomous · running/));
  await click(p, /^Pause everything$/);
  ok("the global pause works", await waitText(p, /Status: Fully Autonomous · paused/));
  await p.evaluate(() => { const b = [...document.querySelectorAll("button[data-act='retry']")][0]; b && b.click(); });
  ok("an editor can retry a held story", await waitText(p, /will be researched again/));
  await p.evaluate(() => document.querySelector("details.card summary").click());
  await p.$eval("#ns-target", (e) => (e.value = "8"));
  await p.evaluate(() => { const c = document.querySelector('[data-held="Business"]'); c.checked = true; });
  await click(p, /^Save settings$/);
  ok("settings saved (target and held categories)", await waitText(p, /Newsroom settings saved/) && await waitText(p, /of 8/));
  await p.setViewport({ width: 375, height: 812 }); await p.reload(); await waitText(p, /Status:/); await sleep(800);
  ok("fits a phone screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({ path: path.join(shots, "nr-02-control-centre-375.png"), fullPage: true });
  ok("no script errors", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
