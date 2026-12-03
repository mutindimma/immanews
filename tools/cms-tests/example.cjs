// The working example in ARTICLE-IMPORT-TEMPLATE.md: import → editor → save → render, and the published body
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher"); const fs = require("fs");
const doc = fs.readFileSync(process.argv[2], "utf8");
const ex = doc.split("## 2. A complete working example")[1].split("```")[1].replace(/^\n/, "");
(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.goto("http://localhost:8094/admin/"); await new Promise((r) => setTimeout(r, 1500));
  const r = await p.evaluate(async (text) => {
    const I = await import("/admin/import.js"); const E = await import("/admin/editor.js"); const R = window.IMMA_RENDER;
    const f = I.parseMarkdown(text);
    const host = document.createElement("div"); document.body.appendChild(host);
    const ed = E.createEditor(host, { html: E.mdToHtml(f.body, { stored: true }), onChange() {} });
    const saved = E.htmlToMd(ed.getHTML());
    const norm = (h) => h.replace(/\s+/g, " ").trim();
    const before = R.render(f.body, { allowHtml: false }), after = R.render(saved, { allowHtml: false });
    return { f: { ...f, body: f.body.length }, same: norm(before) === norm(after), counts: ["art-box--takeaways", "art-box--checklist", "art-box--note", "art-box--faq", "<table", "<ol", "<h2", "<h3", "<strong>", "<a href"].map((k) => k + ":" + (after.split(k).length - 1)).join(" "), raw: /:::|\[\[|IMMA block/.test(after) };
  }, ex);
  console.log(JSON.stringify(r.f, null, 0));
  console.log("survives editing unchanged:", r.same, "| leftover markup:", r.raw);
  console.log(r.counts);
  await b.close();
})();
