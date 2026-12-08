// Browser test of "Find a free photo" (Wikimedia Commons), with Commons SIMULATED by request interception:
//   SHIM_SEED=<copy>/supabase/ai-writer.sql node shim.mjs <copy> <copy> 8094     (leave running)
//   node photo-ui.cjs <copy> <folder-for-screenshots>
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const fs = require("fs"), path = require("path"); const sharp = require("sharp");
const [site, shots] = process.argv.slice(2); fs.mkdirSync(shots, { recursive: true });
const BASE = "http://localhost:8094", ED = "11111111-1111-1111-1111-111111111111";
let pass = 0, fail = 0; const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(c ? "  PASS" : "  FAIL", n, x); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = `${b64({ alg: "HS256" })}.${b64({ sub: ED, role: "authenticated", aal: "aal2", email: "editor@example.test", exp: Math.floor(Date.now() / 1000) + 86400, session_id: "s" })}.sig`;
const sess = JSON.stringify({ access_token: token, token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: ED, email: "editor@example.test", aud: "authenticated", role: "authenticated" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, re, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test(await text(p))) return true; await sleep(250); } return false; }

// simulated Commons files: only the first four are free to use
const meta = (lic, short, artist, extra = {}) => ({ License: { value: lic }, LicenseShortName: { value: short }, LicenseUrl: { value: lic.startsWith("cc-") ? `https://creativecommons.org/licenses/${lic.replace(/^cc-/, "").replace(/-(\d)/, "/$1")}/` : "" }, Artist: { value: artist ? `<a href="//commons.wikimedia.org/wiki/User:X">${artist}</a>` : "" }, ImageDescription: { value: "<p>The National Treasury building in Nairobi</p>" }, ObjectName: { value: "Treasury Building Nairobi" }, ...extra });
const FILES = [
  ["File:Treasury Nairobi BYSA.jpg", meta("cc-by-sa-4.0", "CC BY-SA 4.0", "Jane Photographer", { Restrictions: { value: "personality" } }), 4000],
  ["File:Treasury Nairobi BY.jpg", meta("cc-by-4.0", "CC BY 4.0", "John Lens"), 3000],
  ["File:Treasury Nairobi CC0.jpg", meta("cc0", "CC0", "Kim Free"), 2400],
  ["File:Treasury Nairobi PD.jpg", meta("pd", "Public domain", ""), 2000],
  ["File:Treasury NC.jpg", meta("cc-by-nc-sa-4.0", "CC BY-NC-SA 4.0", "Nonco"), 3000],
  ["File:Treasury ND.jpg", meta("cc-by-nd-2.0", "CC BY-ND 2.0", "Noderiv"), 3000],
  ["File:Treasury GFDL.jpg", meta("gfdl", "GFDL", "Gnu"), 3000],
  ["File:Treasury nonfree.jpg", meta("cc-by-4.0", "CC BY 4.0", "Logo Co", { NonFree: { value: "true" } }), 3000],
  ["File:Treasury no author.jpg", meta("cc-by-4.0", "CC BY 4.0", ""), 3000],
  ["File:Treasury tiny.jpg", meta("cc-by-4.0", "CC BY 4.0", "Small"), 800],
];
const pages = (list, w) => ({ query: { pages: Object.fromEntries(list.map(([t, m, width], i) => [String(i + 1), { index: i + 1, title: t,
  imageinfo: [{ width, height: Math.round(width * 2 / 3), mime: "image/jpeg", descriptionurl: "https://commons.wikimedia.org/wiki/" + encodeURIComponent(t.replace(/ /g, "_")),
    thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${encodeURIComponent(t.slice(5))}/${w}px-x.jpg`, extmetadata: m }] }])) } });

(async () => {
  const jpg = await sharp({ create: { width: 1600, height: 1067, channels: 3, background: { r: 0, g: 59, b: 153 } } }).jpeg().toBuffer();
  const small = await sharp({ create: { width: 330, height: 220, channels: 3, background: { r: 255, g: 214, b: 0 } } }).jpeg().toBuffer();
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|40\d|50\d/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  const external = [];
  await p.setRequestInterception(true);
  p.on("request", (r) => {
    const u = r.url();
    if (u.startsWith("https://commons.wikimedia.org/w/api.php")) {
      const q = new URL(u).searchParams;
      const body = q.get("titles") ? pages(FILES.filter(([t]) => t === q.get("titles")), 1600) : pages(FILES, 330);
      return r.respond({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(body) });
    }
    if (u.startsWith("https://thumb.wikimedia.org/")) return r.respond({ status: 200, contentType: "image/jpeg", headers: { "Access-Control-Allow-Origin": "*" }, body: /\/1600px-/.test(u) ? jpg : small });
    if (!u.startsWith(BASE) && !u.startsWith("data:") && !u.startsWith("blob:")) external.push(u);
    r.continue();
  });
  await p.goto(BASE + "/admin/boot.js");
  await p.evaluate((s) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "anon-test-key" })); localStorage.setItem("imma-studio-auth", s); }, sess);
  // a draft to illustrate
  const r = await fetch(BASE + "/rest/v1/rpc/cms_save_article", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ p_id: null, p_version: null, p_fields: { slug: "treasury-county-allocations-test", title: "Treasury sets date for county allocations", category: "Kenya", author_id: "desk", tags: [],
      doc: { subtitle: "Test", excerpt: "Test", body_md: "Test paragraph about the National Treasury. ".repeat(20), ai: { image_suggestions: [{ description: "The National Treasury building in Nairobi", where_to_look: "Wikimedia Commons", licence_note: "verify" }] } } } }) });
  const art = await r.json();
  await p.goto(BASE + "/admin/#/edit/" + art.id); await waitText(p, /Find a free photo/);
  await p.click("#tab-photo"); await p.click("#ph-free");
  ok("search opens, pre-filled from the AI's image idea", await waitText(p, /Find a free photograph/) && /National Treasury building Nairobi/.test(await p.$eval("#fp-q", (e) => e.value)), await p.$eval("#fp-q", (e) => e.value));
  await waitText(p, /CC BY-SA 4.0/);
  const shown = await p.$$eval(".fp-item", (els) => els.map((e) => e.innerText));
  ok("only free-to-use photographs are offered (4 of 10)", shown.length === 4, String(shown.length));
  ok("non-commercial, no-derivatives, GFDL, non-free, unknown-author and small files are left out", !shown.some((s) => /NC|ND|GFDL|Logo Co|Small/.test(s)));
  ok("each result shows its licence and author", /CC BY-SA 4.0 · Jane Photographer/.test(shown.join("|")) && /CC BY 4.0 · John Lens/.test(shown.join("|")) && /Public domain/.test(shown.join("|")));
  ok("Commons restrictions (identifiable people) are flagged", /Check: personality/.test(shown[0]));
  await p.screenshot({ path: path.join(shots, "fp-01-results-1440.png") });
  await (await p.$$(".fp-item"))[0].click(); await waitText(p, /Use this photograph/);
  ok("choosing shows licence, author, Commons page and a people warning", /Licence: CC BY-SA 4.0/.test(await text(p)) && /Open its Wikimedia Commons page/.test(await text(p)) && /identifiable people/.test(await text(p)));
  await p.click("#fp-use");
  ok("the editor must confirm the photograph suits the story", await waitText(p, /Confirm that the photograph suits the story/));
  await p.click("#fp-ok"); await p.click("#fp-use");
  ok("the photograph is added and becomes the featured photograph with its licence", await waitText(p, /Licence recorded/i, 30000));
  await p.screenshot({ path: path.join(shots, "fp-02-attached-1440.png") });
  const media = await (await fetch(BASE + "/rest/v1/cms_media?select=*&order=created_at.desc&limit=1", { headers: { Authorization: "Bearer " + token } })).json();
  const m = media[0] || {};
  ok("licence record filled from Commons: type, author, source, licence link, attribution, date", m.licence_type === "cc-by-sa" && m.photographer === "Jane Photographer" && /commons\.wikimedia\.org\/wiki\/File/.test(m.source_url) && /creativecommons\.org\/licenses\/by-sa\/4/.test(m.licence_url) && m.attribution === "Wikimedia Commons, CC BY-SA 4.0" && m.verified_on && m.alt.length > 5 && /share.*same licence/i.test(m.modification), JSON.stringify(m).slice(0, 400));
  ok("stored as a resized WebP in the private library", m.mime === "image/webp" && m.width === 1600);
  ok("the Studio only contacted Wikimedia (no other outside sites)", !external.length, external.slice(0, 3).join(" "));
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Save draft$/.test(x.textContent.trim())).click());
  ok("the draft saves with its new photograph", await waitText(p, /Saved \d\d:\d\d/));
  // publish it (dry run): the credit line on the page names the author, Commons and the licence
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Approve…$/.test(x.textContent.trim())).click()); await p.waitForSelector("[data-ck]");
  for (const c of await p.$$("[data-ck]")) await c.click(); await (await p.$("dialog [data-ok]")).click(); await waitText(p, /Approved by/);
  await p.goto(BASE + "/admin/#/settings"); await waitText(p, /Publishing setup/);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /Create the publisher key/.test(x.textContent)).click()); await p.waitForSelector("#key-text");
  await fetch(BASE + "/__test/key", { method: "POST", body: await p.$eval("#key-text", (e) => e.textContent) });
  await p.goto(BASE + "/admin/#/edit/" + art.id); await waitText(p, /Publish now/);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Publish now$/.test(x.textContent.trim())).click()); await sleep(500);
  await p.evaluate(() => [...document.querySelectorAll("dialog button")].find((x) => /^Publish$/.test(x.textContent.trim())).click());
  ok("the article publishes with the free photograph", await waitText(p, /Published and verified/, 150000));
  const built = fs.readFileSync(path.join(site, "news", "kenya", "treasury-county-allocations-test", "index.html"), "utf8");
  ok("the page credits the photographer, Wikimedia Commons and the licence, with links", /Jane Photographer\. Wikimedia Commons, CC BY-SA 4\.0/.test(built) && /creativecommons\.org\/licenses\/by-sa\/4/.test(built) && /commons\.wikimedia\.org\/wiki\/File/.test(built), (built.match(/Jane Photographer[^<]{0,120}/) || [""])[0]);
  await p.keyboard.press("Escape");
  await p.setViewport({ width: 375, height: 812 }); await p.reload(); await waitText(p, /Find a free photo/); await p.click("#tab-photo"); await p.click("#ph-free"); await waitText(p, /CC BY 4.0/);
  ok("the search window fits a phone screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector("dialog[open]").getBoundingClientRect().width <= innerWidth));
  await p.screenshot({ path: path.join(shots, "fp-03-results-375.png") });
  ok("no script errors", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
