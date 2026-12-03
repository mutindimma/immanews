// Which body formats survive: import (parseMarkdown) → editor (Tiptap) → save (htmlToMd) → site renderer
const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const CASES = {
  "paragraph, bold, italic, link": "Plain text with **bold**, *italic* and a [link](https://immanews.com/about.html).",
  "underline and strikethrough": "Some ++underlined++ and ~~struck~~ words.",
  "heading (##)": "## A section heading\n\nText.",
  "sub-heading (###)": "### A sub-heading\n\nText.",
  "bulleted list": "- one\n- two\n- three",
  "numbered list": "1. first\n2. second\n3. third",
  "table": "| Item | Cost |\n|---|---|\n| Bread | KSh 70 |\n| Milk | KSh 60 |",
  "table with right-aligned figures (---:)": "| Item | Cost |\n|---|---:|\n| Bread | 70 |",
  "quotation with attribution": "> The quoted words.\n> — Jane Doe, teacher",
  "divider (---)": "Before.\n\n---\n\nAfter.",
  "YouTube video": "[[video:dQw4w9WgXcQ|Title of the video]]",
  "official-site button": "[[link:Apply on the official website|https://www.example.go.ke/apply]]",
  "key takeaways box": "::: takeaways\n- First point\n- Second point\n:::",
  "explainer box": "::: explainer What is a bursary?\nA bursary is money for school fees.\n:::",
  "timeline box": "::: timeline\n- **1963** Independence\n- **2010** New constitution\n:::",
  "FAQ box": "::: faq\n### Who can apply?\nAny Kenyan student.\n\n### When does it close?\nOn 1 March.\n:::",
  "note box": "::: note Important\nApplications are free.\n:::",
  "recipe box": "::: recipe Chapati\n### Ingredients\n- 2 cups flour\n- Water\n\n### Method\n1. Mix.\n2. Cook.\n:::",
  "key facts list": "::: facts\nDeadline: 1 March 2027\nLevel: Undergraduate\n:::",
  "checklist": "::: checklist Before you apply\n- Passport\n- Transcripts\n:::",
  "changing wording at a deadline {{until}}": "Applications {{until:2027-03-01T23:59:00+03:00::are open::have closed}}.",
};
(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.goto("http://localhost:8094/admin/"); await new Promise((r) => setTimeout(r, 1500));
  const res = await p.evaluate(async (cases) => {
    const E = await import("/admin/editor.js"); const I = await import("/admin/import.js");
    const R = window.IMMA_RENDER; const norm = (h) => h.replace(/\s+/g, " ").replace(/> </g, "><").trim();
    const out = {};
    for (const [name, md] of Object.entries(cases)) {
      const imported = I.parseMarkdown(md).body;                          // as imported (### → ####)
      const direct = R.render(imported, { allowHtml: false });           // published straight after import
      const host = document.createElement("div"); document.body.appendChild(host);
      const ed = E.createEditor(host, { html: E.mdToHtml(imported, { stored: true }), onChange() {} });
      const saved = E.htmlToMd(ed.getHTML());                             // after opening and saving in the editor
      const after = R.render(saved, { allowHtml: false });
      ed.destroy(); host.parentNode.querySelectorAll(".tb").forEach((t) => t.remove()); host.remove();
      out[name] = { importOk: direct.length > 0 && !/:::|\[\[|\{\{until/.test(direct.replace(/data-until="[^"]*"/, "")), editOk: norm(after) === norm(direct), saved, direct: direct.slice(0, 160), after: after.slice(0, 160) };
    }
    return out;
  }, CASES);
  for (const [k, v] of Object.entries(res)) console.log(`${v.importOk ? "IMPORT ok " : "IMPORT --"} ${v.editOk ? "EDIT ok " : "EDIT --"} ${k}${v.editOk ? "" : `\n      saved: ${JSON.stringify(v.saved).slice(0, 200)}\n      before: ${v.direct}\n      after:  ${v.after}`}`);
  await b.close();
})();
