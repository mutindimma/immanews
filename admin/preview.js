// IMMA News Editorial Studio — private preview.
// The article preview takes a real published article page from immanews.com (the live template,
// header, footer, sidebar and styles) and replaces its story with this draft, rendered by the same
// renderer the site build uses (article-render.js). Scripts are removed and the frame is sandboxed,
// so a preview cannot count as a reader visit, show adverts or run code. Nothing leaves the browser.
import { esc, modal, U, T, R } from "./util.js";

let templateCache;
async function template() {
  if (templateCache) return templateCache;
  // the newest article in the RSS feed is a page built by the current template
  let url = "/education/scholarships/study-abroad-2027-scholarships-kenyan-students/";
  try {
    const rss = await (await fetch("/feed.xml", { cache: "no-cache" })).text();
    const m = rss.match(/<item>[\s\S]*?<link>https:\/\/immanews\.com(\/[^<]+)<\/link>/);
    if (m) url = m[1];
  } catch (e) { /* use the fallback */ }
  templateCache = await (await fetch(url, { cache: "no-cache" })).text();
  return templateCache;
}

const longDate = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

// a: { title, subtitle, excerpt, category, subcategory, authorName, body_md, sources[], image: {url, alt, caption, credit, licence}, seo{} }
export async function articleHtml(a, { dark = false, signed = {} } = {}) {
  const doc = new DOMParser().parseFromString(await template(), "text/html");
  doc.querySelectorAll("script, noscript, link[rel=preload], link[rel=modulepreload], iframe").forEach((x) => x.remove());
  // no inline event handlers either (the preview runs no code at all)
  doc.querySelectorAll("*").forEach((el) => { for (const at of [...el.attributes]) if (/^on/i.test(at.name)) el.removeAttribute(at.name); });
  const base = doc.createElement("base"); base.href = location.origin + "/"; doc.head.prepend(base);
  if (dark) doc.documentElement.setAttribute("data-theme", "dark"); else doc.documentElement.setAttribute("data-theme", "light");
  doc.title = (a.seo && a.seo.title ? a.seo.title : a.title) + " | IMMA News (preview)";
  const P = T.pillarOf(a.category), secPath = U.sectionPath(a.category || "Kenya");
  const set = (sel, fn) => doc.querySelectorAll(sel).forEach(fn);
  set(".bf-crumbs", (n) => { n.innerHTML = `<a href="/">Home</a><span aria-hidden="true">›</span><a href="${P.path}">${esc(P.name)}</a><span aria-hidden="true">›</span><a href="${secPath}">${esc(a.category || "—")}</a><span aria-hidden="true">›</span><span aria-current="page">${esc(a.title)}</span>`; });
  set(".bf-kicker", (n) => { n.innerHTML = `<a href="${secPath}">${esc(a.category || "Category")}</a>${a.subcategory ? ` <i>·</i> ${esc(a.subcategory)}` : ""}`; });
  set(".bf-head h1", (n) => (n.textContent = a.title || "Headline"));
  set(".bf-dek", (n) => (n.textContent = a.subtitle || a.excerpt || ""));
  set(".art-by b", (n) => (n.textContent = a.authorName || "IMMA News"));
  set(".art-byline-photo", (n) => n.remove());
  const mins = Math.max(1, Math.round(R.words(a.body_md) / 220));
  set(".art-when", (n) => { n.innerHTML = `<time>${longDate(a.date || Date.now())}</time> <i>·</i> ${mins} min read`; });
  set(".art-hero", (fig) => {
    if (!a.image || !a.image.url) { fig.innerHTML = '<div style="aspect-ratio:16/9;display:grid;place-items:center;background:#eef1f6;color:#475467;font:600 1rem Inter,sans-serif">No featured photograph yet</div>'; return; }
    fig.innerHTML = `<img src="${esc(a.image.url)}" alt="${esc(a.image.alt || "")}" style="width:100%;height:auto"><figcaption>${a.image.caption ? `<span class="bf-cap">${esc(a.image.caption)}</span>` : ""}${a.image.credit ? ` <span class="bf-credit">Photo: ${esc(a.image.credit)}${a.image.licence ? `. Licence: ${esc(a.image.licence)}` : ""}.</span>` : ""}</figcaption>`;
  });
  doc.querySelectorAll(".art-toc").forEach((n) => n.remove());
  const md = String(a.body_md || "").replace(/cms-media:([0-9a-f-]{36})/g, (m, id) => signed[id] || "");
  set("[data-story-body]", (n) => { n.innerHTML = R.render(md, { allowHtml: false }) || "<p><em>The article text will appear here.</em></p>"; });
  set(".bf-sources", (n) => {
    const s = (a.sources || []).filter((x) => x.name);
    if (!s.length) { n.remove(); return; }
    const list = n.querySelector("ul, ol");
    if (list) list.innerHTML = s.map((x) => `<li>${x.url ? `<a href="${esc(x.url)}" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}</li>`).join("");
  });
  // Related stories and the reader's "latest" list are real site content: keep them, but mark the page clearly
  const flag = doc.createElement("div");
  flag.setAttribute("style", "position:sticky;top:0;z-index:9999;background:#D71920;color:#fff;font:700 13px/1 Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;text-align:center;padding:8px");
  flag.textContent = "Private preview: not published";
  doc.body.prepend(flag);
  doc.querySelectorAll("a[href]").forEach((x) => x.setAttribute("target", "_blank"));
  return "<!doctype html>" + doc.documentElement.outerHTML;
}

function cardHtml(a) {
  return `<!doctype html><html data-theme="light"><head><base href="${location.origin}/"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/home.bundle.css"></head>
  <body style="background:#fff;padding:24px"><div style="max-width:360px"><article class="hp-card">
    <a class="hp-pic" style="display:block;aspect-ratio:16/10;overflow:hidden;background:#eef1f6">${a.image && a.image.url ? `<img src="${esc(a.image.url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ""}</a>
    <p class="hp-kick" style="margin:10px 0 4px;font:700 .72rem Inter,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#D71920">${esc(a.category || "Category")}</p>
    <h3 style="font:800 1.25rem/1.2 'Source Serif 4',serif;margin:0 0 6px;color:#101828">${esc(a.title || "Headline")}</h3>
    <p style="font:400 .95rem/1.5 'Source Serif 4',serif;color:#475467;margin:0">${esc(a.excerpt || a.subtitle || "")}</p></article></div></body></html>`;
}

export async function openPreview(a, signed) {
  const path = U.sectionPath(a.category || "Kenya") + (a.slug || "your-article") + "/";
  const seoTitle = (a.seo && a.seo.title) || a.title || "";
  const fullTitle = (seoTitle + " | IMMA News").length <= 60 ? seoTitle + " | IMMA News" : seoTitle;
  const desc = (a.seo && a.seo.description) || a.excerpt || a.subtitle || "";
  const socialT = (a.seo && a.seo.social_title) || a.title, socialD = (a.seo && a.seo.social_description) || desc;
  const m = modal({
    title: "Preview", wide: true,
    body: `<div class="pv-bar" role="toolbar" aria-label="Preview options"><span class="pv-label">Private</span>
        <div class="chips" style="margin:0" id="pv-view">${[["article", "Article"], ["card", "Homepage card"], ["social", "Social sharing"], ["search", "Search result"]].map(([k, v], i) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${i === 0}">${v}</button>`).join("")}</div>
        <span style="flex:1"></span>
        <div class="chips" style="margin:0" id="pv-dev">${[["1280", "Desktop"], ["820", "Tablet"], ["390", "Phone"]].map(([k, v], i) => `<button type="button" class="chip" data-w="${k}" aria-pressed="${i === 0}">${v}</button>`).join("")}</div>
        <button type="button" class="chip" id="pv-dark" aria-pressed="false">Dark mode</button></div>
      <div class="pv-stage" id="pv-stage"><p>Building the preview…</p></div>
      <p class="hint">The article view uses the live article template from immanews.com, with this draft in place of the story. Adverts and reader counting are switched off in previews.</p>`,
  });
  const stage = m.el.querySelector("#pv-stage");
  let view = "article", width = 1280, dark = false;
  const draw = async () => {
    if (view === "article" || view === "card") {
      const html = view === "article" ? await articleHtml(a, { dark, signed }) : cardHtml(a);
      const f = document.createElement("iframe");
      f.setAttribute("sandbox", "allow-same-origin");
      f.setAttribute("title", view === "article" ? "Article preview" : "Homepage card preview");
      f.style.width = (view === "card" ? 420 : width) + "px";
      f.srcdoc = html;
      stage.replaceChildren(f);
    } else if (view === "social") {
      stage.innerHTML = `<div class="social-card"><img src="${esc((a.socialImage && a.socialImage.url) || (a.image && a.image.url) || "/images/og-image.png")}" alt=""><div><small>immanews.com</small><b>${esc(socialT)}</b><p>${esc(socialD.slice(0, 160))}</p></div></div>`;
    } else {
      stage.innerHTML = `<div class="serp" style="width:min(600px,100%)"><div class="u">immanews.com › ${esc(path.split("/").filter(Boolean).slice(0, -1).join(" › "))}</div><div class="t">${esc(fullTitle.length > 60 ? fullTitle.slice(0, 58) + "…" : fullTitle)}</div><div class="d">${esc(desc.length > 158 ? desc.slice(0, 155) + "…" : desc)}</div></div>`;
    }
  };
  m.el.querySelectorAll("#pv-view .chip").forEach((b) => (b.onclick = () => { view = b.dataset.v; m.el.querySelectorAll("#pv-view .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); }));
  m.el.querySelectorAll("#pv-dev .chip").forEach((b) => (b.onclick = () => { width = Number(b.dataset.w); m.el.querySelectorAll("#pv-dev .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); }));
  m.el.querySelector("#pv-dark").onclick = (e) => { dark = !dark; e.currentTarget.setAttribute("aria-pressed", String(dark)); draw(); };
  try { await draw(); } catch (e) { stage.innerHTML = `<p class="error-text">The preview could not load the article template from immanews.com (${esc(e.message)}).</p>`; }
}
