// End-to-end test of the Editorial Studio in headless Chrome against the local Supabase stand-in.
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const fs = require("fs"), path = require("path");
const sharp = require("sharp");
const [testSite, shots] = process.argv.slice(2);
const BASE = "http://localhost:8094";
const ED = "11111111-1111-1111-1111-111111111111", RD = "22222222-2222-2222-2222-222222222222";
let pass = 0, fail = 0; const results = [];
const ok = (name, cond, extra = "") => { results.push([name, !!cond, extra]); if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub, aal, email) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aal, amr: [{ method: aal === "aal2" ? "totp" : "oauth", timestamp: Math.floor(Date.now() / 1000) }], email, exp: Math.floor(Date.now() / 1000) + 86400, session_id: "s1" })}.c2ln`;
const session = (sub, aal, email) => JSON.stringify({ access_token: jwt(sub, aal, email), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: sub, email, aud: "authenticated", role: "authenticated", factors: sub === ED ? [{ id: "f-test", factor_type: "totp", status: "verified" }] : [] } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(p, sess) {
  await p.goto(BASE + "/admin/boot.js");
  await p.evaluate((s) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "anon-test-key" })); if (s) localStorage.setItem("imma-studio-auth", s); else localStorage.removeItem("imma-studio-auth"); }, sess);
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, re, ms = 15000) { const rx = new RegExp(re.source, re.flags.includes("i") ? re.flags : re.flags + "i"); const t0 = Date.now(); while (Date.now() - t0 < ms) { if (rx.test(await text(p))) return true; await sleep(250); } return false; }
async function click(p, sel) { await p.waitForSelector(sel, { visible: true, timeout: 10000 }); await p.click(sel); }
async function clickText(p, re, sel = "button, a") {
  const h = await p.evaluateHandle((src, sel) => { const r = new RegExp(src); return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || e.closest("dialog[open]")).reverse().find((e) => r.test(e.textContent.trim())); }, re.source, sel);
  const el = h.asElement(); if (!el) { if ((clickText.tries = (clickText.tries || 0) + 1) < 25) { await sleep(250); return clickText(p, re, sel); } clickText.tries = 0; throw new Error("no element for " + re); } clickText.tries = 0; await el.click(); }
async function paste(p, sel, html, plain) {
  await p.evaluate((sel, html, plain) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); dt.setData("text/html", html); dt.setData("text/plain", plain); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, sel, html, plain);
}

(async () => {
  const img = path.join(shots, "test-photo.jpg");
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 0, g: 59, b: 153 } } }).composite([{ input: Buffer.from('<svg width="1600" height="900"><rect x="200" y="200" width="1200" height="500" fill="#FFD600"/><text x="800" y="480" font-size="90" text-anchor="middle" font-family="Arial">TEST PHOTO</text></svg>'), top: 0, left: 0 }]).jpeg().toFile(img);
  const fake = path.join(shots, "not-a-picture.jpg"); fs.writeFileSync(fake, "this is a text file pretending to be a JPG");
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|404|400|406|409|403/.test(m.text())) errs.push(m.text().slice(0, 60) + " @ " + ((m.location() || {}).url || "") + " " + p.url()); });
  p.on("dialog", (d) => d.accept());

  console.log("Sign-in and access");
  await login(p, null); await p.goto(BASE + "/admin/");
  ok("no session shows the sign-in page", await waitText(p, /Continue with Google/));
  await login(p, session(RD, "aal2", "reader@example.test")); await p.goto(BASE + "/admin/");
  ok("a non-administrator is refused", await waitText(p, /Not authorised/));
  await login(p, session(ED, "aal1", "editor@example.test")); await p.goto(BASE + "/admin/");
  ok("an administrator without the authenticator code is asked for it", await waitText(p, /Enter your code/));
  await login(p, session(ED, "aal2", "editor@example.test")); await p.goto(BASE + "/admin/");
  ok("administrator with two-step verification reaches the dashboard", await waitText(p, /Published articles/));
  ok("dashboard warns that publishing is not set up", /Publishing is not set up yet/.test(await text(p)));
  ok("dashboard counts the earlier articles", /from the Studio, \d+ earlier/.test(await text(p)));
  await p.screenshot({ path: path.join(shots, "01-dashboard-1440.png") });

  console.log("Publishing setup");
  await p.goto(BASE + "/admin/#/settings"); await waitText(p, /Publishing setup/);
  await clickText(p, /Create the publisher key/);
  await p.waitForSelector("#key-text");
  const key = await p.$eval("#key-text", (e) => e.textContent);
  ok("publisher key created and shown once", /^imma_pub_[A-Za-z0-9_-]{40,}$/.test(key));
  await fetch(BASE + "/__test/key", { method: "POST", body: key });

  console.log("Import");
  await p.goto(BASE + "/admin/#/import"); await p.waitForSelector("#imp-paste");
  const html = `<h1>IMMA Editorial Studio test — not a news story</h1><p><em>A clearly labelled test article used to check the publishing system.</em></p><p>By IMMA News Editorial Desk</p>
    <p><b>Category:</b> Kenya</p><p>This paragraph is <strong>bold</strong> in places and has a <a href="https://immanews.com/about.html">link</a>.</p><script>window.__pwned=1</script>
    <h2>A heading</h2><ul><li>First point</li><li>Second point</li></ul><table><tr><th>Item</th><th>Value</th></tr><tr><td>One</td><td>1</td></tr></table>
    <p onclick="window.__pwned=2">Clicking this paragraph must do nothing.</p><img src="https://example.com/x.jpg" onerror="window.__pwned=3">
    <h2>Sources</h2><ul><li>IMMA News — https://immanews.com/</li></ul>`;
  await paste(p, "#imp-paste", html, "IMMA Editorial Studio test — not a news story\n\nA clearly labelled test article.");
  await clickText(p, /^Review import$/);
  ok("review screen shows detected fields", await waitText(p, /Review the import/));
  const rv = await text(p);
  ok("headline detected", (await p.$eval("#rv-h", (e) => e.value)) === "IMMA Editorial Studio test — not a news story");
  ok("subtitle detected", /clearly labelled test article/.test(await p.$eval("#rv-s", (e) => e.value)));
  ok("byline detected and matched", /IMMA News Editorial Desk/.test(await p.$eval("#rv-b", (e) => e.value)) && /Matched to an IMMA News author/.test(rv));
  ok("category detected and matched", /Matched to “Kenya”/.test(rv));
  ok("sources detected", /1 found/.test(rv));
  ok("table kept in the preview", await p.$eval(".imp-preview", (e) => !!e.querySelector("table")));
  ok("unsafe code removed (no script, no event handlers)", await p.evaluate(() => !window.__pwned && !document.querySelector(".imp-preview script, .imp-preview [onclick], .imp-preview [onerror]")));
  await p.screenshot({ path: path.join(shots, "02-import-review.png") });
  await clickText(p, /Create draft from this/);
  ok("draft created and editor opened", await waitText(p, /Draft created from the import/) && /#\/edit\//.test(p.url()));
  await p.waitForSelector(".ProseMirror");
  ok("editor shows the imported headline", (await p.$eval("#f-title", (e) => e.value)) === "IMMA Editorial Studio test — not a news story");
  ok("editor keeps heading, list and table", await p.$eval(".ProseMirror", (e) => !!(e.querySelector("h2") && e.querySelector("ul li") && e.querySelector("table"))));
  ok("category preselected", (await p.$eval("#f-cat", (e) => e.value)) === "Kenya");
  const articleUrl = p.url();

  console.log("Unsafe paste into the editor");
  await paste(p, ".ProseMirror", `<p>Pasted <img src=x onerror="window.__pwned=4"> text<script>window.__pwned=5</script> with <span style="font-weight:700">bold from Google Docs</span>.</p>`, "Pasted text");
  await sleep(300);
  ok("pasted script and handlers are stripped", await p.evaluate(() => !window.__pwned && !document.querySelector(".ProseMirror script, .ProseMirror [onerror], .ProseMirror img")));
  ok("Google Docs bold becomes real bold", await p.evaluate(() => [...document.querySelectorAll(".ProseMirror strong")].some((s) => /bold from Google Docs/.test(s.textContent))));

  console.log("Photo upload and licence");
  await p.click("#tab-photo"); await clickText(p, /Choose or upload a photograph/);
  await p.waitForSelector("#ml-file");
  const inp = await p.$("#ml-file"); await inp.uploadFile(fake);
  ok("a fake picture is refused", await waitText(p, /not a JPG, PNG or WebP picture/));
  const inp2 = await p.$("#ml-file"); await inp2.uploadFile(img);
  const upOk = await waitText(p, /Picture details and licence/, 20000); if (!upOk) console.log("STATUS:", await p.evaluate(() => (document.querySelector("#ml-status")||{}).textContent)); ok("real photograph uploads and asks for licence details", upOk);
  await p.type("#mf-alt", "A blue and yellow test card reading TEST PHOTO");
  await p.type("#mf-photographer", "IMMA News");
  await p.select("#mf-licence_type", "original");
  await p.evaluate(() => { document.querySelector("#mf-verified_on").value = new Date().toISOString().slice(0, 10); });
  await clickText(p, /^Save details$/);
  const lic = await waitText(p, /Licence recorded/i); if (!lic) { await p.screenshot({ path: path.join(shots, "dbg-photo.png") }); console.log("MAIN:", (await text(p)).slice(-800)); } ok("photograph chosen as featured image with licence recorded", lic);

  console.log("Draft saving and recovery");
  await p.click("#tab-details"); await p.select("#f-author", "desk");
  await clickText(p, /^Save draft$/);
  ok("draft saved", await waitText(p, /Saved \d\d:\d\d/));
  await p.goto(BASE + "/admin/"); await waitText(p, /Published articles/); await clickText(p, /Sign out/);
  ok("sign out returns to the sign-in page", await waitText(p, /Continue with Google/));
  await login(p, session(ED, "aal2", "editor@example.test")); await p.goto(articleUrl);
  await p.waitForSelector(".ProseMirror");
  ok("after signing in again the saved draft is recovered", (await p.$eval("#f-title", (e) => e.value)) === "IMMA Editorial Studio test — not a news story" && await p.$eval(".ProseMirror", (e) => /bold from Google Docs/.test(e.textContent)));
  await p.screenshot({ path: path.join(shots, "03-editor-1440.png") });

  console.log("Preview");
  await clickText(p, /Preview/);
  await p.waitForSelector("#pv-stage iframe"); await sleep(1500);
  const pv = await p.$eval("#pv-stage iframe", (f) => f.srcdoc);
  ok("preview uses the live article template with this draft", /Private preview: not published/.test(pv) && /IMMA Editorial Studio test — not a news story/.test(pv) && /bf-body|data-story-body/.test(pv));
  ok("preview runs no scripts (no visit counting, no adverts)", !/<script/i.test(pv));
  await p.screenshot({ path: path.join(shots, "04-preview-desktop.png") });
  await clickText(p, /^Phone$/); await sleep(800);
  ok("phone preview", (await p.$eval("#pv-stage iframe", (f) => f.style.width)) === "390px");
  await clickText(p, /^Dark mode$/); await sleep(800);
  ok("dark mode preview", /data-theme="dark"/.test(await p.$eval("#pv-stage iframe", (f) => f.srcdoc)));
  await p.screenshot({ path: path.join(shots, "05-preview-phone-dark.png") });
  for (const v of ["Homepage card", "Social sharing", "Search result"]) { await clickText(p, new RegExp("^" + v + "$")); await sleep(400); }
  ok("search result preview", /immanews\.com/.test(await p.$eval("#pv-stage", (e) => e.innerText)));
  await p.keyboard.press("Escape");

  console.log("Checklist, approval and publishing");
  await clickText(p, /^Approve…$/);
  await p.waitForSelector("[data-ck]");
  const okBtn = await p.$("dialog [data-ok]");
  ok("approve button disabled until every check is confirmed", await okBtn.evaluate((b) => b.disabled));
  for (const c of await p.$$("[data-ck]")) await c.click();
  await okBtn.click();
  ok("article approved", await waitText(p, /Approved by/));
  await clickText(p, /^Publish now$/); await clickText(p, /^Publish$/);
  ok("publishing progress shows real steps", await waitText(p, /Building|Processing images|Testing/, 30000));
  await p.screenshot({ path: path.join(shots, "06-publishing.png") });
  ok("published, verified, live address shown", await waitText(p, /Published and verified on immanews\.com/, 90000));
  const live = await p.evaluate(() => (document.querySelector('dialog a[href^="https://immanews.com/"]') || {}).href);
  ok("live address is the article's permanent URL", live === "https://immanews.com/news/kenya/imma-editorial-studio-test-not-a-news-story/", live);
  await p.screenshot({ path: path.join(shots, "07-published.png") });
  const page = path.join(testSite, "news/kenya/imma-editorial-studio-test-not-a-news-story/index.html");
  ok("article page was generated", fs.existsSync(page));
  const ph = fs.existsSync(page) ? fs.readFileSync(page, "utf8") : "";
  ok("page carries the approved revision", /<meta name="imma-revision" content="[0-9a-f-]{36}:\d+">/.test(ph));
  ok("page has no unsafe code from the paste", !/__pwned/.test(ph));
  ok("list and table survive editing and publishing intact", ph.includes("<ul><li>First point</li><li>Second point</li></ul>") && ph.includes('<th scope="col">Item</th><th scope="col">Value</th>'));
  ok("photo credit and licence on the page", /Photo: IMMA News/.test(ph) && /Original IMMA News photograph/.test(ph));
  ok("article appears on the Kenya section page", fs.readFileSync(path.join(testSite, "news/kenya/index.html"), "utf8").includes("/news/kenya/imma-editorial-studio-test-not-a-news-story/"));
  ok("article is in the sitemap and RSS feed", fs.readFileSync(path.join(testSite, "sitemap.xml"), "utf8").includes("imma-editorial-studio-test-not-a-news-story") && fs.readFileSync(path.join(testSite, "feed.xml"), "utf8").includes("imma-editorial-studio-test-not-a-news-story"));
  ok("web-size images were generated", fs.readdirSync(path.join(testSite, "images/stories")).filter((f) => /^cms-[0-9a-f]{8}-(480|800|1200|1600)\.webp$/.test(f)).length === 4);
  await p.keyboard.press("Escape"); await sleep(2500); await p.waitForSelector("#f-title");

  console.log("Edit a published article and republish");
  await p.waitForSelector("#f-title");
  await p.$eval("#f-title", (e) => { e.value = "IMMA Editorial Studio test (edited) — not a news story"; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p, /^Save draft$/);
  ok("published article shows unpublished changes", await waitText(p, /Unpublished changes/));
  await clickText(p, /^Approve…$/); await p.waitForSelector("[data-ck]");
  for (const c of await p.$$("[data-ck]")) await c.click();
  await (await p.$("dialog [data-ok]")).click();
  await sleep(1500); await p.screenshot({ path: path.join(shots, "dbg-approve2.png") });
  await clickText(p, /^Publish changes$/); await clickText(p, /^Publish$/);
  ok("changes published", await waitText(p, /Published and verified/, 90000));
  ok("live page shows the edited headline at the same address", /IMMA Editorial Studio test \(edited\)/.test(fs.readFileSync(page, "utf8")));
  await p.keyboard.press("Escape"); await sleep(2500); await p.waitForSelector("#f-title");

  console.log("Failed publication and retry");
  await p.$eval("#f-sub", (e) => { e.value = "Edited subtitle to trigger a new version."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p, /^Save draft$/); await sleep(2000);
  await clickText(p, /^Approve…$/); await p.waitForSelector("[data-ck]"); for (const c of await p.$$("[data-ck]")) await c.click(); await (await p.$("dialog [data-ok]")).click(); await sleep(1500);
  await fetch(BASE + "/__test/break?on=1", { method: "POST" });
  await clickText(p, /^Publish changes$/); await clickText(p, /^Publish$/);
  ok("a failed deployment is reported clearly", await waitText(p, /Publication failed\./, 60000));
  ok("failure keeps the live version online", /IMMA Editorial Studio test \(edited\)/.test(fs.readFileSync(page, "utf8")));
  await p.screenshot({ path: path.join(shots, "08-failed.png") });
  await fetch(BASE + "/__test/break?on=0", { method: "POST" });
  await clickText(p, /Try again/); await clickText(p, /^Publish$/);
  ok("retry succeeds", await waitText(p, /Published and verified/, 90000));
  await p.keyboard.press("Escape"); await sleep(2500); await p.waitForSelector("#f-title");

  console.log("Unpublish and restore a previous version");
  await clickText(p, /^More…$/); await clickText(p, /Unpublish \(remove/); await clickText(p, /^Unpublish$/);
  ok("unpublished", await waitText(p, /Removed from immanews\.com/, 90000));
  ok("page removed from the site", !fs.existsSync(page));
  await p.keyboard.press("Escape"); await sleep(2500); await p.waitForSelector("#f-title");
  await p.click("#tab-history"); await p.waitForSelector("[data-rs]");
  const before = await p.evaluate(() => document.querySelector(".rev b").textContent);
  const rs = await p.$$("[data-rs]"); await rs[rs.length - 1].click(); await clickText(p, /^Restore$/);
  ok("previous version restored as a new version", await waitText(p, /Version restored/));
  await sleep(1000); await p.click("#tab-history"); await sleep(800);
  ok("history shows the new version", (await p.evaluate(() => document.querySelector(".rev b").textContent)) !== before);

  console.log("Concurrent editing and network interruption");
  const p2 = await b.newPage(); p2.on("dialog", (d) => d.accept()); await p2.setViewport({ width: 1280, height: 900 });
  await login(p2, session(ED, "aal2", "editor@example.test")); await p2.goto(p.url()); await p2.waitForSelector(".ProseMirror");
  await p2.$eval("#f-sub", (e) => { e.value = "Changed in another window."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p2, /^Save draft$/); await waitText(p2, /Saved \d\d:\d\d/);
  await p.bringToFront(); await p.reload(); await p.waitForSelector(".ProseMirror"); await sleep(500);
  // page 1 is now current; make page 2 stale and save
  await p.$eval("#f-sub", (e) => { e.value = "Changed in the first window."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p, /^Save draft$/); await waitText(p, /Saved \d\d:\d\d/);
  await p2.bringToFront();
  await p2.$eval("#f-sub", (e) => { e.value = "Stale change."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p2, /^Save draft$/);
  ok("a stale save is stopped with a clear choice (no silent overwrite)", await waitText(p2, /changed elsewhere/));
  await p2.close(); await p.bringToFront();
  await p.setOfflineMode(true);
  await p.$eval("#f-sub", (e) => { e.value = "Typed while offline."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p, /^Save draft$/);
  ok("offline save keeps the text on the device", await waitText(p, /No connection|Not saved/));
  await p.setOfflineMode(false);
  ok("text saves automatically once the connection is back", await waitText(p, /Saved \d\d:\d\d/, 12000));
  // the save service fails while the tab is closed and reopened: the text must be offered back
  await p.setRequestInterception(true);
  const blocker = (r) => (/cms_save_article/.test(r.url()) ? r.abort() : r.continue());
  p.on("request", blocker);
  await p.$eval("#f-sub", (e) => { e.value = "Typed while the server was unreachable."; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(p, /^Save draft$/); await sleep(1500);
  await p.reload(); await p.waitForSelector(".ProseMirror");
  const rec = await waitText(p, /Recover unsaved text/); if (!rec) console.log("LS:", await p.evaluate(() => Object.keys(localStorage).filter((k) => /local/.test(k)).map((k) => k + "=" + localStorage.getItem(k).slice(0, 120))), await p.evaluate(() => document.querySelector("#savestate").textContent)); ok("unsaved text is offered back after reopening", rec);
  await clickText(p, /^Recover$/); await sleep(300);
  ok("recovered text is restored", (await p.$eval("#f-sub", (e) => e.value)) === "Typed while the server was unreachable.");
  p.off("request", blocker); await p.setRequestInterception(false);
  await clickText(p, /^Save draft$/); const sv = await waitText(p, /Saved \d\d:\d\d/); if (!sv) console.log("SAVESTATE:", await p.evaluate(() => [document.querySelector("#savestate").textContent, document.querySelector("#toasts").innerText])); ok("recovered text then saves normally", sv);

  console.log("Lists, media and activity");
  await p.goto(BASE + "/admin/#/articles"); await waitText(p, /articles published before the Studio/); if (!/IMMA Editorial Studio test/.test(await text(p))) console.log("LIST:", (await text(p)).slice(-900));
  ok("article list shows Studio articles and the earlier ones", /IMMA Editorial Studio test/.test(await text(p)) && /articles published before the Studio/.test(await text(p)));
  await p.goto(BASE + "/admin/#/media"); ok("media library lists the photograph", await waitText(p, /Original IMMA News photograph/));
  await p.goto(BASE + "/admin/#/activity"); ok("activity log records publication", await waitText(p, /published/));
  const blocked = errs.filter((e) => /inline event handler violates/.test(e)); const real = errs.filter((e) => !/inline event handler violates|ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/.test(e));   // the last two are the outages this test causes on purpose
  ok("no JavaScript errors in the Studio", real.length === 0, real.slice(0, 5).join(" | "));
  ok("the security policy blocked the malicious paste's event handlers (" + blocked.length + " blocked, none ran)", blocked.length > 0 && blocked.every((e) => /#\/(import|edit)/.test(e)));

  console.log("Layouts");
  for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) {
    await p.setViewport({ width: w, height: h, isMobile: w < 768, hasTouch: w < 1024 });
    for (const [name, hash] of [["dashboard", "#/"], ["editor", new URL(articleUrl).hash], ["articles", "#/articles"]]) {
      await p.goto(BASE + "/admin/" + hash); await sleep(1500);
      const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      ok(`${name} at ${w}px has no sideways scrolling`, !over);
      if (w !== 1440 || name !== "dashboard") await p.screenshot({ path: path.join(shots, `10-${name}-${w}.png`) });
    }
  }
  await b.close();
  fs.writeFileSync(path.join(shots, "ui-results.json"), JSON.stringify({ pass, fail, results }, null, 1));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
