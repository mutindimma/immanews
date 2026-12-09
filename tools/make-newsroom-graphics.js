// Makes the IMMA News category graphics (images/newsroom/<category>.jpg, 1600 x 900) that the autonomous
// newsroom uses when no suitable free photograph exists. They are IMMA's own work, in the site's navy and
// yellow, and clearly a graphic (not a photograph of an event).
//   node tools/make-newsroom-graphics.js        (needs the "sharp" package)
"use strict";
const fs = require("fs"), path = require("path");
const sharp = require("sharp");
const ROOT = path.resolve(__dirname, "..");
const T = require(path.join(ROOT, "taxonomy.js"));
const OUT = path.join(ROOT, "images", "newsroom");
fs.mkdirSync(OUT, { recursive: true });
const slugify = (t) => String(t).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
(async () => {
  const emblem = await sharp(path.join(ROOT, "images", "imma-news-emblem.png")).resize(150).png().toBuffer();
  let n = 0;
  for (const p of T.PILLARS) for (const s of p.subs) for (const cat of s.cats) {
    const big = cat.length > 18 ? 104 : 128;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#071C46"/><stop offset="1" stop-color="#003B99"/></linearGradient></defs>
      <rect width="1600" height="900" fill="url(#g)"/>
      <g opacity="0.07" fill="#FFFFFF">${Array.from({ length: 9 }, (_, i) => `<circle cx="${1300 + (i % 3) * 120}" cy="${180 + Math.floor(i / 3) * 120}" r="38"/>`).join("")}</g>
      <rect x="0" y="0" width="28" height="900" fill="#FFD600"/>
      <text x="290" y="200" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="700" letter-spacing="8" fill="#FFD600">IMMA NEWS</text>
      <text x="120" y="520" font-family="Georgia, 'Times New Roman', serif" font-size="${big}" font-weight="700" fill="#FFFFFF">${esc(cat)}</text>
      <rect x="120" y="580" width="220" height="10" fill="#FFD600"/>
      <text x="120" y="670" font-family="Arial, Helvetica, sans-serif" font-size="44" fill="#E9EDF5">${esc(p.name)}${s.name !== cat ? " · " + esc(s.name) : ""}</text>
      <text x="120" y="830" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#D9BC80">IMMA News graphic</text>
    </svg>`;
    await sharp(Buffer.from(svg)).composite([{ input: emblem, left: 110, top: 105 }]).jpeg({ quality: 86, mozjpeg: true })
      .toFile(path.join(OUT, slugify(cat) + ".jpg"));
    n++;
  }
  console.log(`made ${n} graphics in images/newsroom/`);
})().catch((e) => { console.error(e); process.exit(1); });
