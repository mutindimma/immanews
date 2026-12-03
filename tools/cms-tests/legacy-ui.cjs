// Browser tests (headless Chrome) of the Studio for the articles migrated from news.js, against the local
// Supabase stand-in with the migration records loaded:
//   SHIM_SEED=<copy>/supabase/migrate-legacy.sql node shim.mjs <copy> <copy> 8094      (leave running)
//   node legacy-ui.cjs <copy> <folder-for-screenshots>
// <copy> is a copy of the migrated site; the publisher runs there in dry-run mode (no git push, no live check).
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const fs = require("fs"), path = require("path");
const sharp = require("sharp");
const [site, shots] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const BASE = "http://localhost:8094";
const ED = "11111111-1111-1111-1111-111111111111", RD = "22222222-2222-2222-2222-222222222222";
let pass = 0, fail = 0; const results = [];
const ok = (name, cond, extra = "") => { results.push([name, !!cond, extra]); if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub, aal, email) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aal, amr: [{ method: aal === "aal2" ? "totp" : "oauth", timestamp: Math.floor(Date.now() / 1000) }], email, exp: Math.floor(Date.now() / 1000) + 86400, session_id: "s" })}.sig`;
const session = (sub, aal, email) => JSON.stringify({ access_token: jwt(sub, aal, email), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: sub, email, aud: "authenticated", role: "authenticated" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(p, sess) {
  await p.goto(BASE + "/admin/boot.js");
  await p.evaluate((s) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "anon-test-key" })); if (s) localStorage.setItem("imma-studio-auth", s); else localStorage.removeItem("imma-studio-auth"); }, sess);
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, re, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test(await text(p))) return true; await sleep(250); } return false; }
async function clickText(p, re, sel = "button, a") {
  for (let i = 0; i < 40; i++) {
    const h = await p.evaluateHandle((src, fl, sel) => { const r = new RegExp(src, fl); return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || e.closest("dialog[open]")).reverse().find((e) => r.test(e.textContent.trim())); }, re.source, re.flags, sel);
    const el = h.asElement(); if (el) { await el.click(); return; } await sleep(250);
  }
  throw new Error("no element for " + re);
}
const file = (slug) => JSON.parse(fs.readFileSync(path.join(site, "content", "articles", slug + ".json"), "utf8"));
const U = require(path.join(site, "story-url.js"));
const page = (slug) => fs.readFileSync(path.join(site, U.storyPath(file(slug)).replace(/^\//, ""), "index.html"), "utf8");
// the page's structure: every class attribute, in order (calculators, galleries, palettes and layouts all use classes)
const structure = (html) => [...html.replace(/<meta name="imma-revision"[^>]*>/, "").matchAll(/class="([^"]*)"/g)].map((m) => m[1]).join("|");
const idOf = (slug) => file(slug).cms.id;
async function approve(p) {
  await clickText(p, /^Approve…$/); await p.waitForSelector("[data-ck]");
  for (const c of await p.$$("[data-ck]")) await c.click();
  await (await p.$("dialog [data-ok]")).click();
  return waitText(p, /Approved by/);
}
async function publish(p) {
  await clickText(p, /^Publish (changes|now)$/); await clickText(p, /^Publish$/);
  // watch the progress window only (the article itself may mention "licence")
  const t0 = Date.now(); let t = "";
  while (Date.now() - t0 < 150000) {
    t = await p.evaluate(() => [...document.querySelectorAll("dialog[open], .toast, [role=status], [role=alert]")].map((e) => e.innerText).join(" | "));
    if (/Published and verified|Publication failed|failed:|IMAGE LICENCE|could not start/i.test(t)) break;
    await sleep(500);
  }
  await p.keyboard.press("Escape"); await sleep(800);
  return /Published and verified/.test(t) ? "published" : t.slice(-400);
}
async function editBody(p, fn) {
  await p.waitForSelector("#f-body");
  await p.evaluate((src) => { const ta = document.querySelector("#f-body"); ta.value = new Function("b", "return " + src)(ta.value); ta.dispatchEvent(new Event("input", { bubbles: true })); }, fn);
}
const save = async (p) => { await clickText(p, /^Save draft$/); return waitText(p, /Saved \d\d:\d\d/); };

(async () => {
  const img = path.join(shots, "test-photo.jpg");
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 0, g: 59, b: 153 } } }).jpeg().toFile(img);
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|404|400|406|409|403|401/.test(m.text())) errs.push(m.text().slice(0, 120)); });
  const before = {};
  for (const s of ["hustler-fund-ksh5-billion-loan-limit-ksh150000", "kws-ol-pejeta-rhino-count-17-deaths", "nairobi-building-collapses-nine-killed", "medically-assisted-weight-loss-kenya",
    "real-cost-of-christmas-kenya-2026-family-budgets", "quiet-luxury-wardrobe-kenya", "study-abroad-2027-scholarships-kenyan-students", "christmas-kenya-2026-celebrating-on-a-budget", "quiet-luxury-affordable-home-decor"])
    before[s] = { file: file(s), page: page(s) };

  console.log("Unauthorised access");
  await login(p, null); await p.goto(BASE + "/admin/#/licences");
  ok("no session: sign-in page, no queue", await waitText(p, /Continue with Google/) && !/Image licence review/.test(await text(p)));
  await login(p, session(RD, "aal2", "reader@example.test")); await p.goto(BASE + "/admin/#/licences");
  ok("non-administrator is refused", await waitText(p, /Not authorised/) && !/Ruto Adds/.test(await text(p)));
  await login(p, session(ED, "aal1", "editor@example.test")); await p.goto(BASE + "/admin/#/licences");
  // (the local stand-in cannot start an authenticator challenge; on production the Studio shows "Enter your code")
  const aal1 = await waitText(p, /Enter your code|Two-step verification/);
  ok("administrator without the authenticator code is asked for it", aal1 && !/Ruto Adds/.test(await text(p)), aal1 ? "" : (await text(p)).slice(0, 300));
  const anonRead = await fetch(BASE + "/rest/v1/cms_articles?select=title", { headers: { apikey: "anon-test-key" } });
  ok("visitors cannot read migrated articles through the API", anonRead.status >= 400 || (await anonRead.json()).length === 0);
  const anonPub = await fetch(BASE + "/functions/v1/cms-publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "publish", article_id: idOf("hustler-fund-ksh5-billion-loan-limit-ksh150000"), version: 1 }) });
  ok("visitors cannot request publication", anonPub.status >= 400 && /sign in|administrator|not authori/i.test(await anonPub.text()));

  console.log("Sign-in, publisher key, dashboard and review queue");
  await login(p, session(ED, "aal2", "editor@example.test")); await p.goto(BASE + "/admin/#/settings"); await waitText(p, /Publishing setup/);
  await clickText(p, /Create the publisher key/); await p.waitForSelector("#key-text");
  await fetch(BASE + "/__test/key", { method: "POST", body: await p.$eval("#key-text", (e) => e.textContent) });
  await p.goto(BASE + "/admin/#/"); await waitText(p, /Published articles/);
  const dash = await text(p);
  // the local database holds only the 21 migrated records (production also has the 3 Studio articles: 24)
  ok("dashboard counts the 21 migrated articles as published Studio articles", /\b21\b\s*Published articles/.test(dash) && /21 from the Studio, 0 earlier/.test(dash), dash.match(/\d+\s*Published articles[^\n]*/) && dash.match(/\d+\s*Published articles[^\n]*/)[0]);
  ok("dashboard points to 14 photographs needing review", /14 earlier photographs need licence review/.test(dash));
  await p.goto(BASE + "/admin/#/licences"); await waitText(p, /to review/);
  const q = await text(p);
  ok("review queue lists 14, most urgent first", /14 to review/.test(q) && q.indexOf("Jose Chameleone") < q.indexOf("Rhino-by-Rhino") && q.indexOf("Rhino-by-Rhino") < q.indexOf("Huawei") && q.indexOf("Huawei") < q.indexOf("Cherop") && q.indexOf("Cherop") < q.indexOf("Kabras") && q.indexOf("Kabras") < q.indexOf("Nine Killed") && q.indexOf("Nine Killed") < q.indexOf("Hustler") && q.indexOf("Hustler") < q.indexOf("Medically Assisted"));
  ok("Chameleone graphic is flagged with its concern", /every visual component/.test(q));
  ok("identifiable-people concerns and replacements are shown", /identifiable women/.test(q) && /without identifiable people/.test(q) && /identifiable doctor and patient/.test(q));
  ok("external pictures are linked, not loaded into the Studio", /Open the photograph/.test(q));
  await p.screenshot({ path: path.join(shots, "01-review-queue-1440.png"), fullPage: true });

  console.log("Plain-text editor and a blocked republication");
  await clickText(p, /Ruto Adds Ksh5 Billion/);
  await p.waitForSelector("#f-body");
  ok("earlier article opens with a notice and the plain-text editor", /Published before the Studio/.test(await text(p)) && !(await p.$(".ProseMirror")));
  ok("the text is shown exactly as stored", (await p.$eval("#f-body", (e) => e.value)) === before["hustler-fund-ksh5-billion-loan-limit-ksh150000"].file.body);
  await p.click("#tab-photo");
  ok("Photo tab: no verified licence, with record / replace / remove", await waitText(p, /No verified licence/) && /Record its licence/.test(await text(p)) && /Replace/.test(await text(p)) && /Remove/.test(await text(p)));
  await p.screenshot({ path: path.join(shots, "02-photo-tab-unverified-1440.png") });
  await editBody(p, `b.replace(". ", ". (Corrected.) ")`);
  ok("an edit can be saved privately", await save(p));
  await clickText(p, /^Approve…$/); await p.waitForSelector("[data-ck]");
  ok("the checklist warns about the photograph", /no verified licence/.test(await text(p)));
  for (const c of await p.$$("[data-ck]")) await c.click(); await (await p.$("dialog [data-ok]")).click(); await waitText(p, /Approved by/);
  await clickText(p, /^Publish changes$/); await clickText(p, /^Publish$/);
  ok("republishing with the unverified photograph is refused with a clear message", await waitText(p, /IMAGE LICENCE/, 20000));
  await p.screenshot({ path: path.join(shots, "03-blocked-1440.png") });
  await p.keyboard.press("Escape"); await sleep(500);
  ok("…and the live page was not touched", page("hustler-fund-ksh5-billion-loan-limit-ksh150000") === before["hustler-fund-ksh5-billion-loan-limit-ksh150000"].page);

  console.log("Urgent correction: remove the photograph");
  await p.goto(BASE + "/admin/#/edit/" + idOf("hustler-fund-ksh5-billion-loan-limit-ksh150000")); await p.waitForSelector("#f-body");
  await p.click("#tab-photo"); await clickText(p, /^Remove$/); await clickText(p, /^Remove$/, "dialog button");
  ok("Photo tab confirms the photograph will not be republished", await waitText(p, /will not be republished/));
  await save(p); await approve(p);
  let r = await publish(p); ok("correction published without the photograph", r === "published", r);
  let f = file("hustler-fund-ksh5-billion-loan-limit-ksh150000"), pg = page("hustler-fund-ksh5-billion-loan-limit-ksh150000");
  ok("…the article has no photograph and keeps its address and date", !f.image && f.body.includes("(Corrected.)") && f.date === before["hustler-fund-ksh5-billion-loan-limit-ksh150000"].file.date && !pg.includes("photo-1637997840862") && pg.includes("(Corrected.)"));

  console.log("Record a licence");
  await p.goto(BASE + "/admin/#/edit/" + idOf("kws-ol-pejeta-rhino-count-17-deaths")); await p.waitForSelector("#f-body");
  await p.click("#tab-photo"); await clickText(p, /^Record its licence$/); await p.waitForSelector("#lr-credit");
  await clickText(p, /^Save the licence record$/);
  ok("empty licence record is refused", await waitText(p, /are all needed/));
  await p.type("#lr-credit", "Test Photographer / Unsplash"); await p.type("#lr-licence", "Unsplash Licence"); await p.type("#lr-source", "https://unsplash.com/"); await p.type("#lr-alt", "A black rhino in grassland");
  await clickText(p, /^Save the licence record$/);
  ok("licence must be confirmed as personally checked", await waitText(p, /Confirm that you have checked/));
  await p.click("#lr-ok"); await clickText(p, /^Save the licence record$/);
  ok("licence recorded", await waitText(p, /Licence recorded/));
  await p.screenshot({ path: path.join(shots, "04-licence-recorded-1440.png") });
  await save(p); await approve(p);
  r = await publish(p); ok("article republished with its original photograph", r === "published", r);
  f = file("kws-ol-pejeta-rhino-count-17-deaths");
  ok("…with the recorded credit and licence", f.image === before["kws-ol-pejeta-rhino-count-17-deaths"].file.image && f.imageCredit && f.imageCredit.credit === "Test Photographer / Unsplash" && f.imageCredit.licence === "Unsplash Licence" && f.imageAlt === "A black rhino in grassland");

  console.log("Replace with a licensed photograph");
  await p.goto(BASE + "/admin/#/edit/" + idOf("nairobi-building-collapses-nine-killed")); await p.waitForSelector("#f-body");
  await p.click("#tab-photo"); await clickText(p, /^Replace$/); await p.waitForSelector("#ml-file");
  await (await p.$("#ml-file")).uploadFile(img);
  await waitText(p, /Picture details and licence/, 20000);
  await p.type("#mf-alt", "A blue test card"); await p.type("#mf-photographer", "IMMA News"); await p.select("#mf-licence_type", "original");
  await p.evaluate(() => { document.querySelector("#mf-verified_on").value = new Date().toISOString().slice(0, 10); });
  await clickText(p, /^Save details$/);
  ok("replacement chosen with its licence", await waitText(p, /Licence recorded/i));
  await save(p); await approve(p);
  r = await publish(p); ok("article republished with the replacement", r === "published", r);
  f = file("nairobi-building-collapses-nine-killed");
  ok("…the replacement and its credit are on the page", /^\/images\/stories\/cms-[0-9a-f]{8}-1600\.webp$/.test(f.image || "") && f.imageCredit && f.imageCredit.credit === "IMMA News" && !page("nairobi-building-collapses-nine-killed").includes("photo-1741916541913"));

  console.log("Special features survive a text edit");
  for (const [slug, feature] of [["real-cost-of-christmas-kenya-2026-family-budgets", "budget calculator and photo gallery"], ["quiet-luxury-wardrobe-kenya", "palettes, capsule wardrobe, body shapes, cover style, edition"],
    ["study-abroad-2027-scholarships-kenyan-students", "deadline notices"], ["christmas-kenya-2026-celebrating-on-a-budget", "photo gallery"], ["quiet-luxury-affordable-home-decor", "colour palettes and gallery"]]) {
    await p.goto(BASE + "/admin/#/edit/" + idOf(slug)); await p.waitForSelector("#f-body");
    await editBody(p, `b.replace(/([a-z])\\. /, "$1. (Test edit.) ")`);
    await save(p); await approve(p);
    r = await publish(p);
    const o = before[slug], nf = file(slug), np = page(slug);
    const same = Object.keys({ ...o.file, ...nf }).filter((k) => !["body", "cms", "updated"].includes(k) && JSON.stringify(o.file[k]) !== JSON.stringify(nf[k]));
    ok(`${feature}: republished, every feature field unchanged, page structure identical`, r === "published" && !same.length && nf.body.includes("(Test edit.)") && structure(np) === structure(o.page) && np.includes("(Test edit.)"), r !== "published" ? r : same.join(","));
  }

  console.log("Weight-loss article: removing the photograph also removes the unlicensed extra pictures");
  await p.goto(BASE + "/admin/#/edit/" + idOf("medically-assisted-weight-loss-kenya")); await p.waitForSelector("#f-body");
  await p.click("#tab-photo"); await clickText(p, /^Remove$/); await clickText(p, /^Remove$/, "dialog button"); await save(p); await approve(p);
  r = await publish(p); f = file("medically-assisted-weight-loss-kenya");
  ok("published without the cover and the 2 unlicensed extra pictures", r === "published" && !f.image && !f.extraImages && !/doctor-patient-consultation|photo-1512621776951|trainers-outdoors/.test(page("medically-assisted-weight-loss-kenya")), r);

  console.log("Review queue after the changes");
  await p.goto(BASE + "/admin/#/licences"); await waitText(p, /to review/);
  const q2 = await text(p);
  ok("queue shows 10 left and the resolved ones with their outcome", /10 to review/.test(q2) && /Licence recorded/i.test(q2) && /Replaced/i.test(q2) && /Will be removed/i.test(q2));

  console.log("Phone and tablet");
  for (const [w, h] of [[375, 812], [768, 1024]]) {
    await p.setViewport({ width: w, height: h });
    for (const [name, hash] of [["queue", "#/licences"], ["editor", "#/edit/" + idOf("kabras-sugar-beat-kcb-kenya-cup-opener")]]) {
      await p.goto(BASE + "/admin/" + hash); await sleep(2000);
      if (name === "editor") { await p.click("#tab-photo"); await sleep(500); }
      ok(`${name} at ${w}px has no sideways scrolling`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
      await p.screenshot({ path: path.join(shots, `05-${name}-${w}.png`), fullPage: name === "queue" });
    }
    await clickText(p, /^Record its licence$/); await p.waitForSelector("#lr-credit"); await sleep(400);
    ok(`licence form at ${w}px fits the screen`, await p.evaluate(() => { const d = document.querySelector("dialog[open]"); return d && d.getBoundingClientRect().width <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }));
    await p.screenshot({ path: path.join(shots, `06-licence-form-${w}.png`) });
    await p.keyboard.press("Escape");
  }
  ok("no script errors in the Studio", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  fs.writeFileSync(path.join(shots, "legacy-ui-results.json"), JSON.stringify({ pass, fail, results }, null, 1));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
