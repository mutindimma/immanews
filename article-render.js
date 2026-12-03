// IMMA News — article body renderer, shared by tools/build_articles.js (the live site) and
// the Editorial Studio preview (admin/), so a preview shows exactly what will be published.
//
// The body format is a small Markdown subset plus IMMA editorial blocks:
//   ## / ### headings, - lists, 1. lists, | tables |, > quotes (> — Name for attribution),
//   **bold**, *italic*, ++underline++, ~~strikethrough~~, [links](https://…), `code`,
//   ![Alt text](/images/stories/name-1600.webp "Caption || Credit")  a photograph with caption and credit,
//   ---  a divider,  [[video:YOUTUBE_ID|Title]],  ::: takeaways / explainer / timeline / recipe / faq / note / facts / checklist  blocks.
// Raw HTML blocks are allowed only for hand-written stories (news.js); Studio articles are rendered
// with { allowHtml: false }, so pasted HTML can never reach a page as markup.
(function (root) {
  "use strict";
  const U = typeof module === "object" && module.exports ? require("./story-url.js") : root.IMMA_URL;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => /^(https?:\/\/|\/(?!\/)|#|mailto:)/i.test(u) ? u : "";

  function inline(t) {
    return esc(t)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*|mailto:[^)\s]+)\)/g, (m, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ""}>${a}</a>`)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\+\+([^+\n]+)\+\+/g, "<u>$1</u>")
      .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  // Box HTML made by components() carries this private marker (stripped from all input first), so text
  // that merely looks like a box can never pass as trusted HTML.
  const MARK = "\u0001";
  const BOXES = { takeaways: "Key takeaways", explainer: "Explainer", timeline: "Timeline", recipe: "Recipe", faq: "Frequently asked questions", note: "Note" };
  function components(src, opts) {
    return String(src).replace(/\r/g, "").replace(/\u0001/g, "")
      .replace(/^:::[ \t]*facts[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm, (m, inner) => {
        const rows = inner.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
        return `\n\n${MARK}<dl class="art-facts">${rows.map(([k, v]) => `<div><dt>${inline(k)}</dt><dd>${inline(v)}</dd></div>`).join("")}</dl>\n\n`;
      })
      .replace(/^:::[ \t]*checklist[ \t]*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (m, title, inner) => {
        const heading = (title || "").trim() || "Checklist";
        const id = "ck-" + U.slugify(heading, 30);
        const items = inner.split("\n").map((l) => l.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean);
        return `\n\n${MARK}<aside class="art-box art-box--checklist" aria-labelledby="${id}"><p class="art-box-h" id="${id}">${esc(heading)}</p><ul class="art-checklist" data-checklist="${id}">${items.map((x, i) => `<li><label><input type="checkbox" data-ck="${i}"> <span>${inline(x)}</span></label></li>`).join("")}</ul></aside>\n\n`;
      })
      .replace(/^:::[ \t]*(takeaways|explainer|timeline|recipe|faq|note)[ \t]*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (m, kind, title, inner) => {
        const heading = (title || "").trim() || BOXES[kind];
        let html = markdown(inner, opts).replace(/<(\/?)h2>/g, "<$1h3>");
        if (kind === "faq") html = html.replace(/<h[23]>([\s\S]*?)<\/h[23]>/g, '<h3 class="art-faq-q">$1</h3>');
        return `\n\n${MARK}<aside class="art-box art-box--${kind}" aria-label="${esc(heading)}"><p class="art-box-h">${esc(heading)}</p>${html}</aside>\n\n`;
      });
  }
  function quoteBlock(lines) {
    const text = [], by = [];
    lines.forEach((l) => { const t = l.replace(/^>\s?/, ""); (/^(—|--|-)\s/.test(t) ? by : text).push(t.replace(/^(—|--|-)\s/, "")); });
    return `<blockquote class="art-quote"><p>${inline(text.join(" "))}</p>${by.length ? `<footer>— ${inline(by.join(" "))}</footer>` : ""}</blockquote>`;
  }
  function videoEmbed(id, title) {
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return "";
    return `<figure class="art-video"><button type="button" class="art-video-play" data-yt="${esc(id)}" aria-label="Play video: ${esc(title || "video")}"><img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async"><span class="art-video-icon" aria-hidden="true"></span></button>${title ? `<figcaption><span class="bf-cap">${esc(title)}</span> <span class="bf-credit">Video: YouTube</span></figcaption>` : ""}</figure>`;
  }
  // ![Alt](src "Caption || Credit") on its own line: a photograph. Local photo sets get a srcset.
  function imageFigure(alt, src, title) {
    src = safeUrl(src);
    if (!src) return "";
    const [cap, credit] = String(title || "").split("||").map((x) => x.trim());
    const set = U.isLocalSet(src) ? ` srcset="${[480, 800, 1200, 1600].map((w) => `${U.imageUrl(src, w)} ${w}w`).join(", ")}" sizes="(max-width: 760px) 100vw, 720px"` : "";
    const shown = U.isLocalSet(src) ? U.imageUrl(src, 1200) : src;
    return `<figure class="bf-figure art-photo"><img src="${esc(shown)}"${set} alt="${esc(alt)}" loading="lazy" decoding="async">${cap || credit ? `<figcaption>${cap ? `<span class="bf-cap">${inline(cap)}</span>` : ""}${credit ? ` <span class="bf-credit">${inline(credit)}</span>` : ""}</figcaption>` : ""}</figure>`;
  }

  function markdown(src, opts) {
    const allowHtml = !opts || opts.allowHtml !== false;
    const out = [];
    const blocks = String(src).replace(/\r/g, "").split(/\n\s*\n/);
    for (let b of blocks) {
      b = b.trim();
      if (!b) continue;
      if (b[0] === MARK) { out.push(b.slice(1).replace(/\u0001/g, "")); continue; }   // a box made by components()
      if (/^>/.test(b)) { out.push(quoteBlock(b.split("\n"))); continue; }
      let v;
      if ((v = /^\[\[video:([^|\]]+)(?:\|([^\]]*))?\]\]$/.exec(b))) { out.push(videoEmbed(v[1].trim(), (v[2] || "").trim())); continue; }
      if ((v = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(b))) { out.push(imageFigure(v[1], v[2], v[3])); continue; }
      if (/^(-{3,}|\*{3,})$/.test(b)) { out.push('<hr class="art-rule">'); continue; }
      if (/^</.test(b)) {
        // Components above produce trusted HTML; anything else only for hand-written stories
        if (allowHtml) {
          out.push(b.replace(/<img(?![^>]*loading=)/g, '<img loading="lazy"').replace(/<img(?![^>]*decoding=)/g, '<img decoding="async"'));
          continue;
        }
      }
      const lines = b.split("\n");
      let i = 0;
      while (i < lines.length) {
        const l = lines[i];
        let m;
        if ((m = /^(#{2,4})\s+(.*)$/.exec(l))) { const n = Math.min(4, m[1].length === 4 ? 3 : 2); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
        if (/^\s*[-*]\s+/.test(l)) {
          const items = [];
          while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
          out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`); continue;
        }
        if (/^\s*\d+\.\s+/.test(l)) {
          const items = [];
          const start = parseInt(l, 10);
          while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+\.\s+/, ""));
          out.push(`<ol${start > 1 ? ` start="${start}"` : ""}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`); continue;
        }
        if (/^\|/.test(l)) {
          const rows = [];
          while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
          const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
          const hasSep = /^\|?\s*:?-{3,}/.test(rows[1] || "");
          const right = hasSep ? cells(rows[1]).map((c) => /^-{3,}:$/.test(c)) : [];
          const al = (j) => (right[j] ? ' class="num"' : "");
          const head = cells(rows[0]), body = rows.slice(hasSep ? 2 : 1).map(cells);
          const stack = head.length >= 4 && !right.some(Boolean);
          const lab = (j) => ` data-label="${esc(String(head[j] || "").replace(/[*_]/g, ""))}"`;
          out.push(`<div class="art-table${stack ? " art-table--stack" : ""}" tabindex="0" role="region" aria-label="${esc(String(head[0] || "Table").replace(/[*_]/g, ""))} table"><table><thead><tr>${head.map((c, j) => `<th scope="col"${al(j)}>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c, j) => `<td${al(j)}${stack ? lab(j) : ""}>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
          continue;
        }
        const para = [];
        while (i < lines.length && !/^(#{2,4}\s|\s*[-*]\s+|\s*\d+\.\s+|\|)/.test(lines[i])) para.push(lines[i++].trim());
        if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
      }
    }
    return out.join("\n      ");
  }

  // The final touches the site build applies in storyPage (tools/build_articles.js), for previews:
  // the official-site button and wording that changes when a deadline passes
  function finish(html) {
    return html
      .replace(/<p>\[\[link:([^|\]]+)\|(https?:\/\/[^\]\s]+)\]\]<\/p>/g, (m, label, url) => { const host = url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]; return `<p class="art-cta"><a class="art-cta-link" href="${url}" target="_blank" rel="noopener">${label.trim()} <span class="art-cta-host">${esc(host)}</span><span class="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a></p>`; })
      .replace(/\{\{until:(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?[+-]\d\d:\d\d)::([\s\S]*?)::([\s\S]*?)\}\}/g, (m, iso, before, after) => (Date.now() >= Date.parse(iso) ? after : before));
  }

  // Words, for reading time (the same rule as the build)
  const words = (md) => String(md || "").replace(/<[^>]+>/g, " ").replace(/[#*_`|>\[\]()~+-]+/g, " ").split(/\s+/).filter(Boolean).length;

  const api = { esc, inline, components, quoteBlock, videoEmbed, imageFigure, markdown, words, render: (md, opts) => finish(markdown(components(md, opts), opts)) };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IMMA_RENDER = api;
})(typeof window !== "undefined" ? window : this);
