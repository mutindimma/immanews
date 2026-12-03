// IMMA News — turns the SVG sources in /assets into PNG/WebP copies with the site's own fonts,
// and makes the favicon / app icons from the supplied emblem.
// Needs puppeteer-core, chrome-launcher and sharp (dev tools only; nothing here ships to readers):
//   npm i --no-save puppeteer-core chrome-launcher sharp   then   node tools/render_assets.cjs
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const puppeteer = require("puppeteer-core");
const { Launcher } = require("chrome-launcher");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const A = path.join(ROOT, "assets");
const fontsCss = pathToFileURL(path.join(ROOT, "fonts/fonts.css")).href;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);

(async () => {
  // Icons
  const em = path.join(ROOT, "images/imma-news-emblem.png");
  const icons = path.join(A, "icons");
  fs.mkdirSync(icons, { recursive: true });
  const square = (size, pad, bg) => sharp(em).resize(Math.round(size * (1 - pad * 2)), Math.round(size * (1 - pad * 2)), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: "lanczos3" }).toBuffer()
    .then((b) => sharp({ create: { width: size, height: size, channels: 4, background: bg } }).composite([{ input: b, gravity: "center" }]).png().toFile(path.join(icons, `${size === 180 ? "apple-touch-icon" : "icon"}-${size}${pad > 0.12 ? "-maskable" : ""}.png`)));
  const clear = { r: 0, g: 0, b: 0, alpha: 0 }, white = { r: 255, g: 255, b: 255, alpha: 1 };
  await Promise.all([square(16, 0, clear), square(32, 0, clear), square(48, 0.02, clear), square(180, 0.1, white), square(192, 0.04, clear), square(512, 0.04, clear), square(512, 0.18, white)]);

  // SVG → PNG (+ WebP for adverts, which the ad manager accepts under 2 MB)
  const svgs = walk(A).filter((f) => f.endsWith(".svg"));
  const b = await puppeteer.launch({ executablePath: Launcher.getInstallations()[0], headless: "new" });
  const p = await b.newPage();
  const tmp = path.join(os.tmpdir(), "imma-asset-render.html");
  for (const f of svgs) {
    const src = fs.readFileSync(f, "utf8");
    const w = +src.match(/width="(\d+)"/)[1], h = +src.match(/height="(\d+)"/)[1];
    fs.writeFileSync(tmp, `<!doctype html><link rel="stylesheet" href="${fontsCss}"><style>html,body{margin:0}svg{display:block}</style>${src}`);
    await p.setViewport({ width: w, height: h, deviceScaleFactor: /ads[\\/]/.test(f) ? 2 : 1 });
    await p.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
    await p.evaluate(() => document.fonts.ready);
    const png = f.replace(/\.svg$/, ".png");
    await p.screenshot({ path: png, clip: { x: 0, y: 0, width: w, height: h } });
    if (/ads[\\/]/.test(f)) await sharp(png).webp({ quality: 88 }).toFile(f.replace(/\.svg$/, ".webp"));
    if (/placeholders[\\/]/.test(f)) { await sharp(png).webp({ quality: 82 }).toFile(f.replace(/\.svg$/, ".webp")); fs.unlinkSync(png); }
    console.log("rendered", path.relative(ROOT, png));
  }
  await b.close();
})();
