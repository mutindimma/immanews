const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const ED = "11111111-1111-1111-1111-111111111111";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: ED, role: "authenticated", aal: "aal2", amr: [{ method: "totp", timestamp: 1 }], email: "editor@example.test", exp: Math.floor(Date.now() / 1000) + 86400 })}.c2ln`;
const sess = JSON.stringify({ access_token: jwt, token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: "r", user: { id: ED, email: "editor@example.test" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); p.on("dialog", (d) => d.accept());
  await p.goto("http://localhost:8094/admin/boot.js");
  let total = 0;
  for (const theme of ["light", "dark"]) for (const [w, h] of [[1440, 900], [375, 812]]) {
    await p.setViewport({ width: w, height: h });
    for (const [name, hash, signed] of [["sign-in", "", false], ["dashboard", "#/", true], ["articles", "#/articles", true], ["editor", "EDIT", true], ["media", "#/media", true], ["settings", "#/settings", true], ["activity", "#/activity", true]]) {
      await p.evaluate((s, t) => { sessionStorage.setItem("imma_studio_backend", JSON.stringify({ url: "http://localhost:8094", anonKey: "x" })); if (s) localStorage.setItem("imma-studio-auth", s); else localStorage.removeItem("imma-studio-auth"); localStorage.setItem("imma_studio_theme", t); }, signed ? sess : null, theme);
      let hh = hash;
      if (hash === "EDIT") { const r = await fetch("http://localhost:8094/rest/v1/cms_articles?select=id", { headers: { Authorization: "Bearer " + jwt } }); hh = "#/edit/" + (await r.json())[0].id; }
      await p.goto("http://localhost:8094/admin/" + hh); await sleep(2500);
      await p.evaluate(axe);
      const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, t: v.nodes.slice(0, 2).map((x) => x.target.join(" ") + " :: " + (x.failureSummary || "").split("\n")[1]) })));
      total += r.length;
      console.log(`${name} @${w} ${theme}: ${r.length ? r.map((v) => `${v.impact} ${v.id} x${v.n}\n     ${v.t.join("\n     ")}`).join("\n  ") : "no violations"}`);
    }
  }
  console.log("TOTAL violation types:", total);
  await b.close();
})();
