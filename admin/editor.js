// IMMA News Editorial Studio — the visual article editor (Tiptap/ProseMirror, MIT licence)
// and the conversions between the editor and the site's article format (Markdown + IMMA blocks).
import { Editor, StarterKit, Link, Underline, Table, TableRow, TableCell, TableHeader, Image, Placeholder, DOMPurify, TurndownService, gfm, marked } from "./vendor/studio-libs.js";
import { esc, ico, toast, modal } from "./util.js";

// ---------- Safe HTML: what may come in through paste, import or Word files ----------
const ALLOWED_TAGS = ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s", "strike", "del", "a", "ul", "ol", "li", "blockquote", "hr", "table", "thead", "tbody", "tr", "th", "td", "code", "pre", "img", "figure", "figcaption", "sup", "sub"];
const ALLOWED_ATTR = ["href", "src", "alt", "title", "colspan", "rowspan", "data-media-id"];

// Google Docs and Word express bold/italic with inline styles; turn those into real tags first
function normaliseOfficeHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("*").forEach((el) => { for (const at of [...el.attributes]) if (/^on/i.test(at.name) || /^s*javascript:/i.test(at.value)) el.removeAttribute(at.name); });
  doc.querySelectorAll("b[id^='docs-internal-guid']").forEach((b) => b.replaceWith(...b.childNodes));
  doc.querySelectorAll("[style]").forEach((el) => {
    const st = el.getAttribute("style") || "";
    let inner = null;
    const wrap = (tag) => { const w = doc.createElement(tag); while (el.firstChild) w.appendChild(el.firstChild); el.appendChild(w); inner = w; };
    if (/font-weight:\s*(bold|[6-9]00)/i.test(st) && !/^(H[1-6]|STRONG|B|TH)$/.test(el.tagName)) wrap("strong");
    if (/font-style:\s*italic/i.test(st)) wrap("em");
    if (/text-decoration[^;]*underline/i.test(st) && el.tagName !== "A") wrap("u");
    if (/text-decoration[^;]*line-through/i.test(st)) wrap("s");
    void inner;
  });
  doc.querySelectorAll("o\\:p, style, script, meta, link, xml").forEach((x) => x.remove());
  return doc.body.innerHTML;
}
export function cleanHtml(html, { keepImages = false } = {}) {
  const clean = DOMPurify.sanitize(normaliseOfficeHtml(String(html || "")), {
    ALLOWED_TAGS: keepImages ? ALLOWED_TAGS : ALLOWED_TAGS.filter((t) => t !== "img" && t !== "figure" && t !== "figcaption"),
    ALLOWED_ATTR, ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|\/|#|cms-media:)/i, KEEP_CONTENT: true,
  });
  return clean;
}

// ---------- Editor → site Markdown ----------
const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", emDelimiter: "*", strongDelimiter: "**", hr: "---", codeBlockStyle: "fenced" });
td.use(gfm);
td.escape = (s) => s;   // the site's renderer does not use backslash escapes
td.addRule("h2", { filter: ["h1", "h2"], replacement: (c) => `\n\n## ${c.trim()}\n\n` });
td.addRule("h3", { filter: ["h3", "h4", "h5", "h6"], replacement: (c) => `\n\n#### ${c.trim()}\n\n` });   // "####" is a sub-heading on the site
td.addRule("underline", { filter: ["u"], replacement: (c) => (c.trim() ? `++${c}++` : c) });
td.addRule("strike", { filter: ["s", "strike", "del"], replacement: (c) => (c.trim() ? `~~${c}~~` : c) });
td.addRule("image", {
  filter: "img",
  replacement: (c, node) => {
    const id = node.getAttribute("data-media-id");
    const src = id ? `cms-media:${id}` : node.getAttribute("src") || "";
    if (!id && !/^\/images\//.test(src)) return "";   // only photos from the media library (licences are recorded there)
    const alt = (node.getAttribute("alt") || "").replace(/[\[\]]/g, "");
    const title = (node.getAttribute("title") || "").replace(/"/g, "”");
    return `\n\n![${alt}](${src}${title ? ` "${title}"` : ""})\n\n`;
  },
});
td.addRule("blockquote", {
  filter: "blockquote",
  replacement: (c) => "\n\n" + c.trim().split("\n").filter((l) => l.trim()).map((l) => "> " + l.trim()).join("\n") + "\n\n",
});
export function htmlToMd(html) {
  let md = td.turndown(html || "");
  md = md.replace(/^(\s*)[-*]\s{2,}/gm, "$1- ").replace(/^(\s*\d+\.)\s{2,}/gm, "$1 ")   // tidy list spacing
         .replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").trim();
  // A paragraph that starts with "<" would be read as HTML by the site: the renderer refuses it for Studio
  // articles anyway, but keep it as text by adding a zero-width space.
  md = md.replace(/(^|\n\n)</g, "$1​<");
  return md + "\n";
}

// ---------- Site Markdown → editor HTML ----------
// stored: true for Markdown saved by the Studio ("##" = heading, "####" = sub-heading);
// false for imported Markdown ("#" title, "##" heading, "###" sub-heading).
export function mdToHtml(md, { stored = true, signed = {} } = {}) {
  let src = String(md || "").replace(/\r/g, "").replace(/​/g, "");
  if (stored) src = src.replace(/^#### /gm, "@@H3@@ ").replace(/^### /gm, "## ").replace(/^@@H3@@ /gm, "### ");
  src = src.replace(/\+\+([^+\n]+)\+\+/g, "<u>$1</u>");
  let html = marked.parse(src, { gfm: true, breaks: false });
  html = cleanHtml(html, { keepImages: true });
  // photos: show the private library copy while editing, keep the library id for publishing
  html = html.replace(/<img([^>]*?)src="cms-media:([0-9a-f-]{36})"([^>]*)>/g, (m, a, id, b) => `<img${a}src="${esc(signed[id] || "")}" data-media-id="${id}"${b}>`);
  return html;
}
export const mediaIdsIn = (md) => [...new Set([...String(md || "").matchAll(/cms-media:([0-9a-f-]{36})/g)].map((m) => m[1]))];

// ---------- The editor ----------
const MediaImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), "data-media-id": { default: null, parseHTML: (el) => el.getAttribute("data-media-id"), renderHTML: (a) => (a["data-media-id"] ? { "data-media-id": a["data-media-id"] } : {}) } };
  },
});

export function createEditor(el, { html, onChange, pickImage }) {
  const editor = new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true, protocols: ["https", "http", "mailto"], HTMLAttributes: { rel: "noopener", target: null } }),
      Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
      MediaImage.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({ placeholder: "Start writing, or paste your article here…" }),
    ],
    content: html || "",
    editorProps: {
      attributes: { "aria-label": "Article text", role: "textbox", "aria-multiline": "true", spellcheck: "true" },
      transformPastedHTML(pasted) {
        const hadImg = /<img/i.test(pasted);
        const out = cleanHtml(pasted);
        if (hadImg) toast("Pasted pictures were left out. Add photos from the Media Library so their licence is recorded.", "");
        return out;
      },
    },
    onUpdate: () => onChange && onChange(),
  });

  const tb = document.createElement("div");
  tb.className = "tb";
  tb.setAttribute("role", "toolbar");
  tb.setAttribute("aria-label", "Formatting");
  const B = (key, label, run, active) => ({ key, label, run, active });
  const items = [
    B("undo", "Undo (Ctrl+Z)", () => editor.chain().focus().undo().run()),
    B("redo", "Redo (Ctrl+Y)", () => editor.chain().focus().redo().run()),
    "sep",
    "block",
    B("bold", "Bold (Ctrl+B)", () => editor.chain().focus().toggleBold().run(), () => editor.isActive("bold")),
    B("italic", "Italic (Ctrl+I)", () => editor.chain().focus().toggleItalic().run(), () => editor.isActive("italic")),
    B("underline", "Underline (Ctrl+U)", () => editor.chain().focus().toggleUnderline().run(), () => editor.isActive("underline")),
    B("strike", "Strikethrough", () => editor.chain().focus().toggleStrike().run(), () => editor.isActive("strike")),
    "sep",
    B("ul", "Bulleted list", () => editor.chain().focus().toggleBulletList().run(), () => editor.isActive("bulletList")),
    B("ol", "Numbered list", () => editor.chain().focus().toggleOrderedList().run(), () => editor.isActive("orderedList")),
    B("quote", "Quotation", () => editor.chain().focus().toggleBlockquote().run(), () => editor.isActive("blockquote")),
    B("hr", "Divider", () => editor.chain().focus().setHorizontalRule().run()),
    "sep",
    B("link", "Link (Ctrl+K)", () => linkDialog(editor), () => editor.isActive("link")),
    B("image", "Photo from the Media Library", () => pickImage && pickImage((m) => editor.chain().focus().setImage({ src: m.url, alt: m.alt, title: [m.caption, m.credit].filter(Boolean).join(" || "), "data-media-id": m.id }).run())),
    B("video", "YouTube video", () => videoDialog(editor)),
    B("table", "Table", () => tableMenu(editor)),
    B("omega", "Special characters", () => charDialog(editor)),
    "sep",
    B("search", "Find and replace (Ctrl+H)", () => findDialog(editor)),
  ];
  for (const it of items) {
    if (it === "sep") { tb.insertAdjacentHTML("beforeend", '<span class="sep" aria-hidden="true"></span>'); continue; }
    if (it === "block") {
      const s = document.createElement("select");
      s.setAttribute("aria-label", "Paragraph style");
      s.innerHTML = '<option value="p">Paragraph</option><option value="2">Heading</option><option value="3">Sub-heading</option>';
      s.onchange = () => { const v = s.value; const c = editor.chain().focus(); v === "p" ? c.setParagraph().run() : c.toggleHeading({ level: Number(v) }).run(); };
      tb.appendChild(s);
      continue;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = ico(it.key) + `<span class="sr-only">${esc(it.label)}</span>`;
    b.title = it.label;
    if (it.active) b.setAttribute("aria-pressed", "false");
    b.onclick = it.run;
    it.btn = b;
    tb.appendChild(b);
  }
  const sel = tb.querySelector("select");
  const sync = () => {
    for (const it of items) if (it.active && it.btn) it.btn.setAttribute("aria-pressed", String(!!it.active()));
    sel.value = editor.isActive("heading", { level: 2 }) ? "2" : editor.isActive("heading", { level: 3 }) ? "3" : "p";
  };
  editor.on("selectionUpdate", sync);
  editor.on("transaction", sync);
  el.parentNode.insertBefore(tb, el);
  el.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); linkDialog(editor); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") { e.preventDefault(); findDialog(editor); }
  });
  return editor;
}

function linkDialog(editor) {
  const prev = editor.getAttributes("link").href || "";
  const m = modal({ title: "Link", body: `<div class="field"><label for="lk">Web address</label><input id="lk" type="url" placeholder="https://…" value="${esc(prev)}"><span class="hint">Use the full address of a trustworthy source, or a page on immanews.com starting with /.</span></div>`,
    foot: `${prev ? '<button type="button" class="btn btn-danger" data-rm>Remove link</button>' : ""}<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok>Apply</button>` });
  const inp = m.el.querySelector("#lk"); inp.focus();
  m.el.querySelector("[data-no]").onclick = () => m.close();
  const rm = m.el.querySelector("[data-rm]"); if (rm) rm.onclick = () => { editor.chain().focus().unsetLink().run(); m.close(); };
  const ok = () => {
    const v = inp.value.trim();
    if (!/^(https?:\/\/[^\s]+|\/[^\s]*|mailto:[^\s]+)$/.test(v)) { inp.setCustomValidity("Enter an address starting with https://, / or mailto:"); inp.reportValidity(); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: v }).run(); m.close();
  };
  m.el.querySelector("[data-ok]").onclick = ok;
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok(); } });
}
function videoDialog(editor) {
  const m = modal({ title: "YouTube video", body: `<div class="field"><label for="yt">YouTube link</label><input id="yt" type="url" placeholder="https://www.youtube.com/watch?v=…"></div><div class="field"><label for="ytt">Title shown under the video</label><input id="ytt" type="text"></div><p class="hint">The video loads only when a reader presses play (privacy-enhanced mode), exactly as on the site.</p>`,
    foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok>Insert</button>` });
  m.el.querySelector("#yt").focus();
  m.el.querySelector("[data-no]").onclick = () => m.close();
  m.el.querySelector("[data-ok]").onclick = () => {
    const u = m.el.querySelector("#yt").value.trim();
    const id = (u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{6,20})/) || [])[1] || (/^[A-Za-z0-9_-]{11}$/.test(u) ? u : "");
    if (!id) { toast("That does not look like a YouTube link.", "bad"); return; }
    const title = m.el.querySelector("#ytt").value.trim().replace(/[|\]]/g, "");
    editor.chain().focus().insertContent(`<p>[[video:${id}|${esc(title)}]]</p>`).run();
    m.close();
  };
}
function tableMenu(editor) {
  if (!editor.isActive("table")) { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); return; }
  const m = modal({ title: "Table", body: `<div class="quick">
    <button class="btn" data-a="addRowAfter">Add row</button><button class="btn" data-a="addColumnAfter">Add column</button>
    <button class="btn" data-a="deleteRow">Delete row</button><button class="btn" data-a="deleteColumn">Delete column</button>
    <button class="btn btn-danger" data-a="deleteTable">Delete table</button></div><p class="hint">The first row is the header row. Columns of figures can be right-aligned later in the Markdown view if needed.</p>` });
  m.el.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => { editor.chain().focus()[b.dataset.a]().run(); m.close(); }));
}
const CHARS = "– — ‘ ’ “ ” … • · × ÷ ± ° ½ ¼ ¾ € £ $ ¥ ₦ © ® ™ § ¶ † é è ê ë á à â ä ó ò ô ö ú ù û ü í ï ñ ç ā ē ī ō ū".split(" ");
function charDialog(editor) {
  const m = modal({ title: "Special characters", body: `<div class="quick">${CHARS.map((c) => `<button type="button" class="btn btn-sm" data-c="${esc(c)}" aria-label="Insert ${esc(c)}">${esc(c)}</button>`).join("")}</div><p class="hint">KSh needs no special character. Use “KSh 1,500”.</p>` });
  m.el.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { editor.chain().focus().insertContent(b.dataset.c).run(); }));
}
function findDialog(editor) {
  const m = modal({ title: "Find and replace", body: `<div class="field"><label for="fd">Find</label><input id="fd" type="text"></div><div class="field"><label for="rp">Replace with</label><input id="rp" type="text"></div><label class="check"><input type="checkbox" id="mc"> Match capital letters</label><p class="hint" id="fr-out" role="status"></p>`,
    foot: `<button type="button" class="btn" data-count>Count</button><button type="button" class="btn btn-primary" data-all>Replace all</button>` });
  const q = () => m.el.querySelector("#fd").value, r = () => m.el.querySelector("#rp").value, mc = () => m.el.querySelector("#mc").checked;
  const out = m.el.querySelector("#fr-out");
  m.el.querySelector("#fd").focus();
  const matches = () => {
    const res = [];
    if (!q()) return res;
    const needle = mc() ? q() : q().toLowerCase();
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText) return;
      const hay = mc() ? node.text : node.text.toLowerCase();
      let i = hay.indexOf(needle);
      while (i >= 0) { res.push({ from: pos + i, to: pos + i + needle.length }); i = hay.indexOf(needle, i + needle.length); }
    });
    return res;
  };
  m.el.querySelector("[data-count]").onclick = () => { out.textContent = `${matches().length} found.`; };
  m.el.querySelector("[data-all]").onclick = () => {
    const list = matches();
    if (!list.length) { out.textContent = "Nothing found."; return; }
    let tr = editor.state.tr;
    for (const x of list.reverse()) tr = r() ? tr.insertText(r(), x.from, x.to) : tr.delete(x.from, x.to);   // marks on the first character are kept
    editor.view.dispatch(tr);
    out.textContent = `Replaced ${list.length}. Undo (Ctrl+Z) reverses this.`;
  };
}
