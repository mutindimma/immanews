// IMMA News Editorial Studio — Import Article.
// Deterministic parsing (no AI service): the IMMA import template, JSON, Markdown, formatted text
// pasted from ChatGPT / Gemini / Google Docs / Word, and .docx files. Fields that cannot be
// identified reliably are left empty. Nothing is ever published from here.
import { cleanHtml, htmlToMd } from "./editor.js";
import { esc, modal, toast, authors, categories, R } from "./util.js";

const LABELS = {
  headline: ["headline", "title"],
  subtitle: ["subtitle", "subheadline", "standfirst", "dek"],
  byline: ["byline", "author", "by"],
  category: ["category", "section"],
  subcategory: ["subcategory", "sub category", "subsection"],
  excerpt: ["excerpt", "homepage excerpt", "summary"],
  seo_title: ["seo title", "seo headline", "meta title"],
  meta_description: ["meta description", "seo description", "description"],
  tags: ["tags", "keywords", "suggested tags"],
  image_credit: ["image credit", "photo credit", "picture credit"],
  sensitive: ["sensitive"],
};
const BODY_LABELS = ["body", "article", "article body", "text"];
const SOURCE_LABELS = ["sources", "references", "source references", "further reading"];
const norm = (s) => String(s || "").toLowerCase().replace(/[*_#:]+/g, " ").replace(/\s+/g, " ").trim();
const labelOf = (line) => {
  const m = /^\s*(?:\*\*|__)?([A-Za-z][A-Za-z ]{1,24}?)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*)$/.exec(line);
  if (!m) return null;
  const key = norm(m[1]);
  for (const [field, names] of Object.entries(LABELS)) if (names.includes(key)) return { field, value: m[2].replace(/\*\*|__/g, "").trim() };
  if (BODY_LABELS.includes(key)) return { field: "body", value: m[2].trim() };
  if (SOURCE_LABELS.includes(key)) return { field: "sources", value: m[2].trim() };
  return null;
};
const headingLabel = (line) => {
  const m = /^#{1,6}\s+(.+)$/.exec(line.trim()) || /^\*\*(.+)\*\*$/.exec(line.trim());
  if (!m) return null;
  const k = norm(m[1]);
  if (SOURCE_LABELS.includes(k)) return "sources";
  if (BODY_LABELS.includes(k)) return "body";
  return null;
};

function parseSources(lines) {
  const out = [];
  for (let l of lines) {
    l = l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
    if (!l) continue;
    let m;
    if ((m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*(.*)$/.exec(l))) out.push({ name: (m[1] + (m[3] ? " " + m[3] : "")).trim(), url: m[2] });
    else if ((m = /^(.*?)[\s—–:-]*\(?(https?:\/\/[^\s)]+)\)?\.?$/.exec(l))) out.push({ name: m[1].replace(/[\s—–:-]+$/, "").trim() || m[2], url: m[2] });
    else out.push({ name: l, url: "" });
  }
  return out;
}

// Markdown (the common case: ChatGPT/Gemini answers, our template, converted HTML)
export function parseMarkdown(md) {
  const f = { headline: "", subtitle: "", byline: "", category: "", subcategory: "", excerpt: "", seo_title: "", meta_description: "", tags: [], image_credit: "", sources: [], body: "", notes: [] };
  const lines = String(md || "").replace(/\r/g, "").replace(/ /g, " ").split("\n");
  const body = [], src = [];
  let mode = "head", sawLabelledBody = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hl = headingLabel(line);
    if (hl === "sources") { mode = "sources"; continue; }
    if (hl === "body") { mode = "body"; sawLabelledBody = true; continue; }
    const any = labelOf(line);
    if (any && any.field === "sources") { mode = "sources"; if (any.value) src.push(any.value); continue; }   // "SOURCES:" ends the body
    const lab = mode !== "body" || !sawLabelledBody ? any : null;
    if (lab && lab.field !== "body" && lab.field !== "sources" && (mode === "head" || mode === "sources" || !sawLabelledBody)) {
      if (lab.field === "tags") f.tags = lab.value.split(/[,;]/).map((t) => t.replace(/^#/, "").trim()).filter(Boolean);
      else if (lab.field === "sensitive") f.sensitive = /^(yes|true|y)/i.test(lab.value);
      else if (lab.field === "byline") f.byline = lab.value.replace(/^by\s+/i, "");
      else f[lab.field] = lab.value;
      continue;
    }
    if (lab && lab.field === "body") { mode = "body"; sawLabelledBody = true; if (lab.value) body.push(lab.value); continue; }
    if (lab && lab.field === "sources") { mode = "sources"; if (lab.value) src.push(lab.value); continue; }
    if (mode === "sources") { if (/^#{1,6}\s/.test(line)) { mode = "body"; body.push(line); } else src.push(line); continue; }
    // "# Headline" (only the first level-1 heading)
    if (!f.headline && /^#\s+\S/.test(line)) { f.headline = line.replace(/^#\s+/, "").replace(/\*\*/g, "").trim(); mode = "afterTitle"; continue; }
    // a fully italic paragraph straight after the headline is the subtitle
    if (mode === "afterTitle" && !line.trim()) continue;
    if (mode === "afterTitle") {
      const it = /^\s*(\*|_)([^*_].*[^*_])\1\s*$/.exec(line);
      if (it && !f.subtitle) { f.subtitle = it[2].trim(); continue; }
      const by = /^\s*(?:\*|_)?by\s+([^*_]{3,80})(?:\*|_)?\s*$/i.exec(line);
      if (by && !f.byline) { f.byline = by[1].trim(); continue; }
      mode = "body";
    }
    if (mode === "head" && line.trim()) mode = "body";
    if (mode === "body" || mode === "head") body.push(line);
  }
  f.sources = parseSources(src);
  // Body headings: "## " heading, "### " sub-heading → stored as "##" and "####" (the site's convention)
  // pictures cannot come in through an import (their licence must be recorded in the Media Library)
  const isPic = (l) => /^\s*!\[[^\]]*\]\([^)]*\)/.test(l);
  const pics = body.filter(isPic).length;
  for (let i = body.length - 1; i >= 0; i--) if (isPic(body[i])) body.splice(i, 1);
  if (pics) f.notes.push(`${pics} picture link(s) in the text were left out. Add photographs from the Media Library so their licence is recorded.`);
  f.body = body.join("\n").replace(/^### /gm, "#### ").replace(/^# /gm, "## ").replace(/\n{3,}/g, "\n\n").trim();
  if (!f.headline) f.notes.push("No headline was marked, so it is left empty.");
  return f;
}

// JSON: { headline|title, subtitle, byline|author, category, excerpt, body|content (Markdown or HTML), sources, seo_title, meta_description, tags, image_credit }
export function parseJson(text) {
  const j = JSON.parse(text);
  const o = Array.isArray(j) ? j[0] : j.article || j;
  const pick = (...k) => { for (const x of k) if (o[x] != null && o[x] !== "") return o[x]; return ""; };
  let body = String(pick("body", "content", "article_body", "text"));
  if (/<\/?(p|h[1-6]|ul|ol|table)\b/i.test(body)) body = htmlToMd(cleanHtml(body)).replace(/^## /gm, "## ");
  const srcs = pick("sources", "references");
  return {
    headline: String(pick("headline", "title")), subtitle: String(pick("subtitle", "standfirst", "dek")),
    byline: String(pick("byline", "author")).replace(/^by\s+/i, ""), category: String(pick("category", "section")), subcategory: String(pick("subcategory", "sub_category")),
    excerpt: String(pick("excerpt", "summary")), seo_title: String(pick("seo_title", "seoTitle")),
    meta_description: String(pick("meta_description", "metaDescription", "description")),
    tags: Array.isArray(o.tags) ? o.tags.map(String) : String(pick("tags", "keywords")).split(/[,;]/).map((t) => t.trim()).filter(Boolean),
    image_credit: String(pick("image_credit", "imageCredit", "photo_credit")),
    sources: Array.isArray(srcs) ? srcs.map((s) => typeof s === "string" ? parseSources([s])[0] : { name: String(s.name || s.title || s.url || ""), url: /^https?:\/\//.test(s.url || "") ? s.url : "" }).filter((s) => s && s.name) : parseSources(String(srcs).split("\n")),
    body: body.replace(/^### /gm, "#### ").replace(/^# /gm, "## ").trim(), sensitive: !!o.sensitive, notes: [],
  };
}

// Formatted (HTML) text, e.g. pasted from ChatGPT, Gemini, Google Docs or Word, or a .docx file
export function parseHtml(html) {
  const clean = cleanHtml(html);
  // Keep "#" for a level-1 heading so the headline can be recognised
  const tmp = document.createElement("div");
  tmp.innerHTML = clean;
  tmp.querySelectorAll("h1").forEach((h) => { const p = document.createElement("p"); p.textContent = "# " + h.textContent.trim(); h.replaceWith(p); });
  tmp.querySelectorAll("h3,h4,h5,h6").forEach((h) => { const p = document.createElement("p"); p.textContent = "### " + h.textContent.trim(); h.replaceWith(p); });
  const md = htmlToMd(tmp.innerHTML).replace(/^#### /gm, "### ");
  return parseMarkdown(md);
}

export function detect(text, html) {
  const t = String(text || "").trim();
  if (/^[\[{]/.test(t)) { try { return { kind: "JSON", f: parseJson(t) }; } catch (e) { /* not JSON */ } }
  if (html && /<(p|h[1-6]|li|table|strong|b)\b/i.test(html) && !/^#\s/m.test(t)) return { kind: "Formatted text", f: parseHtml(html) };
  return { kind: /^#{1,6}\s|\*\*|^\s*[-*]\s/m.test(t) ? "Markdown" : "Plain text", f: parseMarkdown(t) };
}

// Match imported names to the site's own lists; leave blank when unsure
async function resolve(f) {
  const auth = await authors();
  const a = f.byline ? auth.find((x) => x.name.toLowerCase() === f.byline.toLowerCase()) : null;
  const cats = categories();
  const c = f.category ? cats.find((x) => x.cat.toLowerCase() === f.category.toLowerCase()) || cats.find((x) => x.sub.toLowerCase() === f.category.toLowerCase()) : null;
  return { author_id: a ? a.id : "", category: c ? c.cat : "", pillar: c ? c.pillar : "" };
}

// The Import window. onUse(fields) creates the draft in the editor.
export function openImport(onUse) {
  const m = modal({
    title: "Import an article", wide: true,
    body: `<p>Paste a complete article from ChatGPT, Gemini, Google Docs or Word, or choose a file (.docx, .md, .txt or .json). You will check everything before anything is saved. Imports are never published automatically.</p>
      <p class="hint">For the most reliable result, ask the assistant to use the <a href="/ARTICLE-IMPORT-TEMPLATE.md" target="_blank" rel="noopener">IMMA News import template</a>.</p>
      <div class="field"><label for="imp-paste">Paste here</label>
      <div id="imp-paste" class="paste-box" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Click here and paste (Ctrl+V)…"></div></div>
      <div class="toolbar-row"><label class="btn" for="imp-file">Choose a file…</label><input id="imp-file" type="file" accept=".docx,.md,.markdown,.txt,.json,text/plain,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document" class="sr-only"><span class="hint" id="imp-file-name"></span></div>`,
    foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-go>Review import</button>`,
  });
  const box = m.el.querySelector("#imp-paste");
  let html = "", text = "", fileName = "";
  box.addEventListener("paste", (e) => {
    e.preventDefault();
    html = e.clipboardData.getData("text/html");
    text = e.clipboardData.getData("text/plain");
    const safe = html ? cleanHtml(html) : esc(text).replace(/\n/g, "<br>");
    box.innerHTML = safe;   // shown only after sanitising
    m.el.querySelector("#imp-file-name").textContent = `Pasted ${text.length.toLocaleString()} characters.`;
  });
  m.el.querySelector("#imp-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast("That file is larger than 10 MB.", "bad"); return; }
    fileName = file.name;
    try {
      if (/\.docx$/i.test(file.name)) {
        await loadMammoth();
        const r = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
        html = r.value; text = new DOMParser().parseFromString(html, "text/html").body.textContent;
      } else { text = await file.text(); html = ""; }
      box.innerHTML = html ? cleanHtml(html) : esc(text.slice(0, 20000)).replace(/\n/g, "<br>");
      m.el.querySelector("#imp-file-name").textContent = `Loaded ${file.name}.`;
    } catch (err) { toast("Could not read that file: " + err.message, "bad"); }
  });
  m.el.querySelector("[data-no]").onclick = () => m.close();
  m.el.querySelector("[data-go]").onclick = async () => {
    if (!text && !html) { text = box.innerText; html = box.innerHTML; }
    if (!text.trim()) { toast("Paste an article or choose a file first.", "bad"); return; }
    let res;
    try { res = /\.json$/i.test(fileName) ? { kind: "JSON", f: parseJson(text) } : detect(text, html); }
    catch (err) { toast("Could not read this as an article: " + err.message, "bad"); return; }
    m.close();
    review(res, onUse);
  };
}

let mammothLoading;
function loadMammoth() {
  if (window.mammoth) return Promise.resolve();
  return mammothLoading || (mammothLoading = new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "/admin/vendor/mammoth.browser.min.js"; s.onload = ok; s.onerror = () => bad(new Error("Word reader did not load")); document.head.appendChild(s); }));
}

async function review({ kind, f }, onUse) {
  const r = await resolve(f);
  const row = (label, id, value, found, extra = "") => `<div class="field"><label for="${id}">${label} <span class="${found ? "found" : "missing"}">${found ? "✓ found" : "— not found"}</span></label>${extra || `<input id="${id}" type="text" value="${esc(value)}">`}</div>`;
  const words = R.words(f.body);
  const m = modal({
    title: "Review the import", wide: true,
    body: `<p>Detected format: <b>${esc(kind)}</b> · ${words.toLocaleString()} words. Check each field. Anything not found is left empty, never guessed.</p>
      ${f.notes && f.notes.length ? `<div class="notice warn">${f.notes.map(esc).join("<br>")}</div>` : ""}
      <div class="imp-grid"><div>
        ${row("Headline", "rv-h", f.headline, !!f.headline)}
        ${row("Subtitle", "rv-s", f.subtitle, !!f.subtitle)}
        ${row("Byline", "rv-b", f.byline, !!f.byline, `<input id="rv-b" type="text" value="${esc(f.byline)}"><span class="hint">${r.author_id ? "Matched to an IMMA News author." : f.byline ? "Not an IMMA News author on file: choose the author in the editor." : ""}</span>`)}
        ${row("Subcategory", "rv-sc", f.subcategory || "", !!f.subcategory)}
        ${row("Category", "rv-c", f.category, !!r.category, `<input id="rv-c" type="text" value="${esc(f.category)}"><span class="hint">${r.category ? `Matched to “${esc(r.category)}”.` : f.category ? "Not one of the site's categories: choose it in the editor." : ""}</span>`)}
        ${row("Homepage excerpt", "rv-e", f.excerpt, !!f.excerpt)}
        ${row("SEO title", "rv-st", f.seo_title, !!f.seo_title)}
        ${row("Meta description", "rv-md", f.meta_description, !!f.meta_description)}
        ${row("Tags", "rv-t", (f.tags || []).join(", "), !!(f.tags && f.tags.length))}
        ${row("Image credit (for your reference)", "rv-ic", f.image_credit, !!f.image_credit)}
        <div class="field"><span class="label">Sources <span class="${f.sources.length ? "found" : "missing"}">${f.sources.length ? `✓ ${f.sources.length} found` : "— not found"}</span></span>
          <ul class="hint">${f.sources.map((s) => `<li>${esc(s.name)}${s.url ? ` — ${esc(s.url)}` : " (no link)"}</li>`).join("")}</ul></div>
        <label class="check"><input type="checkbox" id="rv-sens"${f.sensitive ? " checked" : ""}> Sensitive story (death, medical claim or allegation): needs extra verification before approval</label>
      </div><div><span class="label">Article body as it will appear</span><div class="imp-preview">${R.render(f.body, { allowHtml: false })}</div></div></div>`,
    foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok>Create draft from this</button>`,
  });
  m.el.querySelector("[data-no]").onclick = () => m.close();
  m.el.querySelector("[data-ok]").onclick = () => {
    const v = (id) => m.el.querySelector(id).value.trim();
    const out = {
      title: v("#rv-h"), subtitle: v("#rv-s"), subcategory: v("#rv-sc"), byline: v("#rv-b"), category: r.category && v("#rv-c") === f.category ? r.category : "", pillar: r.pillar,
      author_id: r.author_id && v("#rv-b") === f.byline ? r.author_id : "", excerpt: v("#rv-e"), seo_title: v("#rv-st"), meta_description: v("#rv-md"),
      tags: v("#rv-t").split(",").map((t) => t.trim()).filter(Boolean), image_credit_note: v("#rv-ic"), sources: f.sources, body_md: f.body,
      sensitive: m.el.querySelector("#rv-sens").checked,
    };
    m.close();
    onUse(out);
  };
}
