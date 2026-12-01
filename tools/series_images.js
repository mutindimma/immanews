// Responsive WebP versions of the "Before They Became Famous" photographs.
//
//   node tools/series_images.js
//
// For every image in series/before-they-became-famous/editions.json this writes
// <name>-480.webp, <name>-800.webp and <name>-1200.webp next to the original (never
// larger than the original) and records each image's size in
// series/before-they-became-famous/images.json, which tools/build_series.py reads to
// add srcset, width and height (no layout shift). Originals are never changed.
// Needs the "sharp" package: npm i sharp (or set NODE_PATH to a folder that has it).
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "series", "before-they-became-famous", "editions.json");
const OUT = path.join(ROOT, "series", "before-they-became-famous", "images.json");
const WIDTHS = [480, 800, 1200];

(async () => {
  const data = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const manifest = {};
  for (const ed of data.editions) {
    for (const img of Object.values(ed.images)) {
      const file = path.join(ROOT, img.src);
      if (!fs.existsSync(file)) { console.warn("missing", img.src); continue; }
      const buf = fs.readFileSync(file);   // buffers, so long Windows paths work
      const meta = await sharp(buf).metadata();
      const base = img.src.replace(/\.(jpe?g|png|webp)$/i, "");
      const variants = [];
      for (const w of WIDTHS) {
        if (w >= meta.width) continue;
        const rel = `${base}-${w}.webp`;
        const dest = path.join(ROOT, rel);
        if (!fs.existsSync(dest)) fs.writeFileSync(dest, await sharp(buf).resize({ width: w }).webp({ quality: 78 }).toBuffer());
        variants.push({ src: rel, w });
      }
      manifest[img.src] = { width: meta.width, height: meta.height, variants };
      console.log(img.src, `${meta.width}x${meta.height}`, variants.map((v) => v.w).join(", ") || "(original only)");
    }
  }
  fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + "\n");
  console.log("wrote", path.relative(ROOT, OUT));
})();
