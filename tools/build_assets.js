// IMMA News — design asset library generator (2027 redesign).
// Writes vector (SVG) sources into /assets. Run:  node tools/build_assets.js
// Then, to make PNG copies for the ad manager and social posts:  node tools/render_assets.cjs
// (render_assets needs puppeteer-core and a local server; see assets/README.md).
//
// Rules this file follows (from the redesign brief):
//  - The IMMA News brand mark is used exactly as supplied (images/imma-news-emblem.png), never redrawn.
//  - No invented phone numbers, addresses, prices or claims in any advert.
//  - No photographs; illustrations are simple vector shapes.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "assets");
const C = { navy: "#071C46", royal: "#003B99", vibrant: "#0755D9", yellow: "#FFD600", ink: "#101828", red: "#D71920", ivory: "#FAFAF7", slate: "#526070", green: "#16A34A" };
const SERIF = "'Source Serif 4', Georgia, 'Times New Roman', serif";
const SANS = "Inter, 'Segoe UI', Arial, sans-serif";

const emblem = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "images/imma-news-emblem.png")).toString("base64");   // 200 × 192
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const write = (rel, s) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s.trim() + "\n"); return rel; };
const svg = (w, h, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${body}</svg>`;

// Dotted Africa motif (same idea as the masthead): a field of dots clipped to a simple continent outline
const AFRICA = "M38 8 L58 4 L74 10 L84 8 L92 18 L90 30 L98 40 L94 52 L82 62 L80 76 L70 92 L60 98 L54 88 L52 74 L44 62 L46 50 L36 46 L22 44 L12 34 L14 22 L26 12 Z";
function africaDots(x, y, size, opacity) {
  const s = size / 100;
  let dots = "";
  for (let i = 0; i <= 100; i += 4) for (let j = 0; j <= 100; j += 4) dots += `<circle cx="${i}" cy="${j}" r="1.1"/>`;
  const id = "af" + Math.round(x) + "_" + Math.round(y) + "_" + Math.round(size);
  return `<defs><clipPath id="${id}"><path d="${AFRICA}"/></clipPath></defs><g transform="translate(${x} ${y}) scale(${s})" fill="#fff" fill-opacity="${opacity}" clip-path="url(#${id})">${dots}</g>`;
}
const navyBg = (w, h, id) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.navy}"/><stop offset=".62" stop-color="${C.royal}"/><stop offset="1" stop-color="${C.vibrant}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id})"/>`;

const manifest = { generated: new Date().toISOString().slice(0, 10), palette: C, fonts: { headlines: "Source Serif 4 (SIL Open Font License 1.1, self-hosted in /fonts)", interface: "Inter (SIL Open Font License 1.1, self-hosted in /fonts)" }, files: [] };
const add = (file, purpose, extra) => manifest.files.push(Object.assign({ file: "assets/" + file, purpose }, extra || {}));

// ---------------------------------------------------------------- Advert sizes (match supabase/advertising.sql)
const SIZES = [
  { w: 970, h: 250, use: "Homepage premium banner (desktop)" },
  { w: 970, h: 90, use: "Top leaderboard (desktop)" },
  { w: 728, h: 90, use: "In-article, category and footer banners" },
  { w: 300, h: 250, use: "Sidebar advertisement" },
  { w: 300, h: 600, use: "Large sidebar advertisement" },
  { w: 320, h: 100, use: "Mobile banner and the mobile version of every wide banner" },
];

// Patricia Bakes — vector pastry illustration (cupcake + croissant), no photographs
function cupcake(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M14 52 L86 52 L76 100 L24 100 Z" fill="#E8A87C"/>
    <path d="M24 52 L30 100 M38 52 L41 100 M50 52 L50 100 M62 52 L59 100 M76 52 L70 100" stroke="#C9825A" stroke-width="3"/>
    <path d="M8 54 C4 36 22 30 26 34 C24 16 46 10 52 22 C58 8 82 14 78 32 C92 30 98 50 90 54 Z" fill="#FFF3E6" stroke="#F2D5B8" stroke-width="2"/>
    <circle cx="52" cy="10" r="8" fill="#C0395A"/><path d="M52 2 C54 -6 62 -8 64 -6" stroke="#2F6B3A" stroke-width="3" fill="none"/>
    <g fill="#C0395A"><rect x="30" y="38" width="7" height="3" rx="1.5" transform="rotate(-20 33 39)"/><rect x="62" y="34" width="7" height="3" rx="1.5" transform="rotate(25 65 35)"/><rect x="48" y="44" width="7" height="3" rx="1.5"/></g>
    <g fill="${C.yellow}"><rect x="40" y="28" width="7" height="3" rx="1.5" transform="rotate(30 43 29)"/><rect x="72" y="46" width="7" height="3" rx="1.5" transform="rotate(-30 75 47)"/></g>
  </g>`;
}
function croissant(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M6 58 C2 40 20 22 50 20 C80 22 98 40 94 58 C86 50 76 50 70 54 C64 44 36 44 30 54 C24 50 14 50 6 58 Z" fill="#D9963F"/>
    <path d="M30 54 C34 36 66 36 70 54 C62 60 38 60 30 54 Z" fill="#E8B05C"/>
    <path d="M38 28 C40 38 40 46 38 52 M62 28 C60 38 60 46 62 52 M50 22 L50 46" stroke="#B87628" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </g>`;
}
function patricia({ w, h, use }) {
  const P = { cream: "#FFF7EC", cocoa: "#4A2C17", berry: "#B02E52", gold: "#C98A2B" };
  const tag = "Baked treats for everyday enjoyment, celebrations and special occasions.";
  const cta = "Find out more";
  let body = `<rect width="${w}" height="${h}" fill="${P.cream}"/>
    <g fill="${P.gold}" fill-opacity=".14">${Array.from({ length: Math.ceil(w / 28) * Math.ceil(h / 28) }, (_, i) => `<circle cx="${(i % Math.ceil(w / 28)) * 28 + 14}" cy="${Math.floor(i / Math.ceil(w / 28)) * 28 + 14}" r="2"/>`).join("")}</g>
    <rect x="0" y="${h - 6}" width="${w}" height="6" fill="${P.berry}"/>`;
  const name = (x, y, size, anchor = "start") => `<text x="${x}" y="${y}" font-family="${SERIF}" font-weight="800" font-size="${size}" fill="${P.cocoa}" text-anchor="${anchor}">Patricia <tspan fill="${P.berry}">Bakes</tspan></text>`;
  const btn = (x, y, bw, bh, fs) => `<g><rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="${P.berry}"/><text x="${x + bw / 2}" y="${y + bh / 2 + fs * 0.36}" font-family="${SANS}" font-weight="700" font-size="${fs}" fill="#fff" text-anchor="middle">${cta}</text></g>`;
  const small = (x, y, fs, anchor = "start") => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="${fs}" fill="${P.cocoa}" fill-opacity=".72" text-anchor="${anchor}">On the IMMA Business Directory</text>`;
  if (w === 970 && h === 250) body += croissant(40, 70, 1.5) + cupcake(170, 40, 1.65) + name(360, 112, 54) + `<text x="362" y="148" font-family="${SANS}" font-size="20" fill="${P.cocoa}">Baked treats for everyday enjoyment,</text><text x="362" y="174" font-family="${SANS}" font-size="20" fill="${P.cocoa}">celebrations and special occasions.</text>` + small(362, 206, 15) + btn(790, 160, 150, 48, 17);
  else if (h === 90) body += cupcake(w === 970 ? 30 : 20, 8, 0.72) + croissant(w === 970 ? 108 : 92, 26, 0.62) + name(w === 970 ? 190 : 168, 50, 34) + `<text x="${w === 970 ? 192 : 170}" y="74" font-family="${SANS}" font-size="${w === 970 ? 15 : 12.5}" fill="${P.cocoa}">${w === 970 ? tag : "Baked treats for celebrations and every day."}</text>` + btn(w - (w === 970 ? 180 : 150), 25, w === 970 ? 150 : 128, 40, 15);
  else if (w === 300 && h === 250) body += cupcake(30, 26, 1.1) + croissant(150, 70, 1.05) + name(150, 168, 34, "middle") + `<text x="150" y="192" font-family="${SANS}" font-size="13" fill="${P.cocoa}" text-anchor="middle">Treats for every day and every occasion</text>` + btn(80, 204, 140, 34, 14);
  else if (w === 300 && h === 600) body += cupcake(70, 80, 1.6) + croissant(70, 260, 1.6) + name(150, 418, 40, "middle") + `<foreignObject x="30" y="436" width="240" height="70"><div xmlns="http://www.w3.org/1999/xhtml" style="font:16px/1.4 ${SANS.replace(/'/g, "")};color:${P.cocoa};text-align:center">${tag}</div></foreignObject>` + small(150, 528, 12.5, "middle") + btn(65, 542, 170, 42, 16);
  else if (w === 320 && h === 100) body += cupcake(10, 16, 0.66) + name(92, 46, 26) + `<text x="93" y="70" font-family="${SANS}" font-size="11" fill="${P.cocoa}">For every occasion</text>` + btn(212, 54, 98, 30, 12);
  const file = write(`ads/patricia-bakes/patricia-bakes-${w}x${h}.svg`, svg(w, h, body, "Patricia Bakes advertisement: " + tag));
  add(file, "Patricia Bakes advert — " + use, { size: `${w}x${h}`, link: "/business-directory/patricia-bakes/", status: "draft: needs Patricia Bakes' approval and a booking in Ads admin before it runs" });
}

// House adverts ("Advertise with IMMA News"), the same message as ads.js houseAd()
function house({ w, h, use }) {
  const id = "hg" + w + h;
  let body = navyBg(w, h, id) + africaDots(w - Math.min(w, h) * 1.05, -h * 0.05, Math.min(w, h) * 1.1, 0.16) + `<rect x="0" y="${h - 5}" width="${w}" height="5" fill="${C.yellow}"/>`;
  const em = (x, y, eh) => `<image href="${emblem}" x="${x}" y="${y}" width="${eh * 200 / 192}" height="${eh}"/>`;
  const head = (x, y, fs, anchor = "start", text = "Reach readers across Kenya and Africa") => `<text x="${x}" y="${y}" font-family="${SERIF}" font-weight="800" font-size="${fs}" fill="#fff" text-anchor="${anchor}">${text}</text>`;
  const sub = (x, y, fs, anchor = "start") => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="${fs}" fill="#C9D4EA" text-anchor="${anchor}">Advertise with IMMA News</text>`;
  const btn = (x, y, bw, bh, fs) => `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="6" fill="${C.yellow}"/><text x="${x + bw / 2}" y="${y + bh / 2 + fs * 0.36}" font-family="${SANS}" font-weight="800" font-size="${fs}" fill="${C.navy}" text-anchor="middle">Advertise Now</text>`;
  if (w === 970 && h === 250) body += em(48, 55, 140) + head(230, 92, 42, "start", "Reach readers across") + head(230, 140, 42, "start", "Kenya and Africa") + sub(232, 176, 20) + btn(232, 190, 180, 42, 17);
  else if (h === 90) body += em(20, 13, 64) + head(102, 46, w === 970 ? 30 : 23) + sub(103, 72, w === 970 ? 16 : 14) + btn(w - 160, 24, 138, 40, 15);
  else if (w === 300 && h === 250) body += em(115, 22, 72) + head(150, 134, 22, "middle", "Reach readers across") + head(150, 160, 22, "middle", "Kenya and Africa") + sub(150, 186, 14, "middle") + btn(80, 200, 140, 36, 14);
  else if (w === 300 && h === 600) body += em(80, 70, 135) + head(150, 280, 30, "middle", "Reach readers") + head(150, 316, 30, "middle", "across Kenya") + head(150, 352, 30, "middle", "and Africa") + sub(150, 392, 16, "middle") + btn(65, 430, 170, 46, 17);
  else if (w === 320 && h === 100) body += em(12, 18, 64) + head(88, 36, 17, "start", "Reach readers in Kenya") + sub(89, 54, 12) + btn(88, 64, 120, 26, 12);
  const file = write(`ads/house/imma-house-${w}x${h}.svg`, svg(w, h, body, "Advertise with IMMA News"));
  add(file, "House advert — " + use, { size: `${w}x${h}`, link: "/advertise.html" });
}

// ---------------------------------------------------------------- Section placeholders (16:9), used when a story has no picture
const SECTIONS = [["kenya", "Kenya"], ["africa", "Africa"], ["world", "World"], ["business", "Business"], ["sports", "Sports"], ["lifestyle", "Lifestyle"], ["education", "Education"], ["history", "History & Heritage"], ["technology", "Technology"], ["health", "Health & Wellness"]];
for (const [slug, label] of SECTIONS) {
  const w = 1600, h = 900;
  const body = navyBg(w, h, "pg") + africaDots(880, 60, 760, 0.13)
    + `<rect x="120" y="610" width="96" height="10" fill="${C.yellow}"/>`
    + `<text x="120" y="720" font-family="${SERIF}" font-weight="800" font-size="${label.length > 12 ? 104 : 132}" fill="#fff">${esc(label)}</text>`
    + `<image href="${emblem}" x="120" y="150" width="${150 * 200 / 192}" height="150"/>`
    + `<text x="290" y="246" font-family="${SANS}" font-weight="700" font-size="40" fill="#fff" letter-spacing="6">IMMA NEWS</text>`;
  const file = write(`placeholders/${slug}.svg`, svg(w, h, body, `IMMA News ${label}`));
  add(file, `Placeholder picture for ${label} stories without a photograph`, { size: "1600x900" });
}

// ---------------------------------------------------------------- Social and sharing templates ({{HEADLINE}} / {{SECTION}} are replaced when used)
function social(w, h, name, use) {
  const big = w === h ? 76 : w > h ? 64 : 92;
  const body = navyBg(w, h, "sg") + africaDots(w * 0.48, h * 0.04, Math.min(w, h) * 0.62, 0.12)
    + `<image href="${emblem}" x="${w * 0.07}" y="${h * 0.08}" width="${Math.min(w, h) * 0.12 * 200 / 192}" height="${Math.min(w, h) * 0.12}"/>`
    + `<rect x="${w * 0.07}" y="${h * 0.48}" width="${w * 0.2}" height="${Math.round(big * 0.6)}" rx="4" fill="${C.yellow}"/>`
    + `<text x="${w * 0.07 + 16}" y="${h * 0.48 + big * 0.43}" font-family="${SANS}" font-weight="800" font-size="${Math.round(big * 0.36)}" fill="${C.navy}">{{SECTION}}</text>`
    + `<foreignObject x="${w * 0.07}" y="${h * 0.48 + big * 0.85}" width="${w * 0.86}" height="${h * 0.42 - big}"><div xmlns="http://www.w3.org/1999/xhtml" style="font:800 ${big}px/1.12 'Source Serif 4',Georgia,serif;color:#fff">{{HEADLINE}}</div></foreignObject>`
    + `<rect x="0" y="${h - 14}" width="${w}" height="14" fill="${C.yellow}"/>`
    + `<text x="${w * 0.93}" y="${h - 40}" font-family="${SANS}" font-weight="700" font-size="${Math.round(big * 0.34)}" fill="#fff" text-anchor="end">immanews.com</text>`;
  const file = write(`social/${name}.svg`, svg(w, h, body, "IMMA News share card"));
  add(file, use, { size: `${w}x${h}`, note: "Template: replace {{SECTION}} and {{HEADLINE}} with real, verified story text" });
}
social(1200, 630, "og-card-1200x630", "Link preview card (Facebook, X, WhatsApp, LinkedIn)");
social(1080, 1080, "post-square-1080", "Square social post (Instagram, Facebook)");
social(1080, 1350, "post-portrait-1080x1350", "Portrait social post (Instagram feed)");
social(1080, 1920, "story-1080x1920", "Vertical story (Instagram, WhatsApp Status, TikTok cover)");

for (const s of SIZES) { patricia(s); house(s); }

// ---------------------------------------------------------------- Icons (derived from the supplied emblem, which is 200 × 192 px)
add("icons/", "Favicon, Apple touch and app icons; made by tools/render_assets.cjs from images/imma-news-emblem.png", { sizes: ["16", "32", "48", "180 (Apple)", "192", "512", "512 maskable"], note: "The largest supplied emblem is about 200 px, so the 512 px icons are enlarged. Supply a larger or vector original for crisper app icons." });

fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("assets: wrote", manifest.files.length, "entries to assets/manifest.json");
