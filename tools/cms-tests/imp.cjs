const puppeteer = require("puppeteer-core"); const { Launcher } = require("chrome-launcher");
const TEMPLATE = `HEADLINE: Test headline from the template
SUBTITLE: A one-sentence subtitle.
BYLINE: IMMA News Editorial Desk
CATEGORY: Scholarships
EXCERPT: Short excerpt.
SEO TITLE: SEO title here
META DESCRIPTION: Meta description here.
TAGS: one, two, three
IMAGE CREDIT: none
SENSITIVE: no   (write "yes" for a death announcement)

BODY:
The opening paragraph.

## A section heading

Paragraph text.

### A smaller sub-heading

- point one
- point two

| A | B |
|---|---|
| 1 | 2 |

SOURCES:
- Source one — https://example.org/one
- Source two — https://example.org/two`;
const CHATGPT = `# Kenya's New Rules Explained\n\n*What the changes mean for families.*\n\nBy IMMA News Editorial Desk\n\nIntro paragraph with **bold**.\n\n## Background\n\nText.\n\n### Detail\n\nMore.\n\n## Sources\n\n1. [Official notice](https://example.go.ke/notice)\n2. Kenya Gazette — https://example.go.ke/gazette`;
const JSONS = JSON.stringify({ title: "JSON headline", subtitle: "JSON sub", author: "Nobody Known", category: "Not a category", body: "<h2>Head</h2><p>Para <script>x()</script></p>", sources: ["Src — https://e.org"] });
(async () => {
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage(); await p.goto("http://localhost:8094/admin/"); await new Promise((r) => setTimeout(r, 1500));
  const r = await p.evaluate(async (a, c, j) => { const m = await import("/admin/import.js"); return [m.parseMarkdown(a), m.parseMarkdown(c), m.parseJson(j)]; }, TEMPLATE, CHATGPT, JSONS);
  const [t, g, js] = r;
  const chk = (n, c) => console.log((c ? "  PASS " : "  FAIL ") + n);
  chk("template: headline", t.headline === "Test headline from the template");
  chk("template: subtitle, byline, category", t.subtitle === "A one-sentence subtitle." && t.byline === "IMMA News Editorial Desk" && t.category === "Scholarships");
  chk("template: excerpt, SEO title, meta description", t.excerpt === "Short excerpt." && t.seo_title === "SEO title here" && t.meta_description === "Meta description here.");
  chk("template: tags", t.tags.join("|") === "one|two|three");
  chk("template: not sensitive", !t.sensitive);
  chk("template: sources", t.sources.length === 2 && t.sources[0].url === "https://example.org/one" && t.sources[0].name === "Source one");
  chk("template: body headings mapped (## heading, #### sub-heading)", /^## A section heading$/m.test(t.body) && /^#### A smaller sub-heading$/m.test(t.body));
  chk("template: body keeps list and table, no labels inside", /- point one/.test(t.body) && /\| A \| B \|/.test(t.body) && !/SOURCES|HEADLINE/.test(t.body));
  chk("ChatGPT answer: headline, italic subtitle, byline", g.headline === "Kenya's New Rules Explained" && g.subtitle === "What the changes mean for families." && g.byline === "IMMA News Editorial Desk");
  chk("ChatGPT answer: sources from the Sources section", g.sources.length === 2 && g.sources[0].url === "https://example.go.ke/notice");
  chk("ChatGPT answer: category left empty (not given)", g.category === "");
  chk("JSON: fields and unsafe HTML removed", js.headline === "JSON headline" && !/script|x\(\)/.test(js.body) && /^## Head/m.test(js.body));
  chk("JSON: unknown byline/category kept as text only", js.byline === "Nobody Known" && js.category === "Not a category");
  console.log(JSON.stringify(t.body).slice(0, 300));
  await b.close();
})();
