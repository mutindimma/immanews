# IMMA News design asset library (2027 redesign)

Everything here is generated from `tools/build_assets.js` (vector sources) and `tools/render_assets.cjs` (PNG/WebP copies and icons). Edit the generator, not the output files, then run both scripts again. `manifest.json` lists every file, its size and its purpose.

## Palette

| Token | Hex | Use |
|---|---|---|
| Midnight navy | `#071C46` | Utility bar, market bar, footer, primary dark |
| Royal blue | `#003B99` | Masthead gradient, links |
| Vibrant blue | `#0755D9` | Gradient highlight, focus accents |
| Signature yellow | `#FFD600` | Navigation bar, labels, buttons on navy |
| Editorial black | `#101828` | Body text, headlines |
| Breaking red | `#D71920` | Breaking-news and urgent labels only |
| Soft ivory | `#FAFAF7` | Panels and quiet backgrounds |
| Slate | `#526070` | Secondary text, timestamps |
| Success green | `#16A34A` | Market rises, confirmations |

Fonts: Source Serif 4 (headlines) and Inter (interface), both self-hosted; see `/fonts/LICENSES.md`.

## What is here

| Folder | Contents | Status |
|---|---|---|
| `icons/` | Favicons (16, 32, 48), Apple touch icon (180), app icons (192, 512, 512 maskable), made from the supplied emblem | **In use** via `/site.webmanifest` and every page's `<head>` |
| `placeholders/` | 16:9 section pictures (Kenya, Africa, World, Business, Sports, Lifestyle, Education, History & Heritage, Technology, Health) as SVG + WebP | Library: for stories with no photograph |
| `social/` | Share-card templates: 1200×630 link preview, 1080×1080, 1080×1350, 1080×1920 | Templates: replace `{{SECTION}}` and `{{HEADLINE}}` with real, verified text |
| `ads/house/` | "Advertise with IMMA News" adverts in the six booking sizes | Library: upload in Ads admin if wanted (the site already draws its own house advert in empty spaces) |
| `ads/patricia-bakes/` | Patricia Bakes adverts in the six booking sizes (SVG, PNG at 2×, WebP) | **Draft**: needs Patricia Bakes' approval and a booking in Ads admin before it runs |

### Advert sizes (from `supabase/advertising.sql`)

| Size | Placement |
|---|---|
| 970 × 250 | Homepage premium banner (below the lead section) |
| 970 × 90 | Top leaderboard |
| 728 × 90 | In-article, category page and footer banners |
| 300 × 250 | Sidebar |
| 300 × 600 | Large sidebar |
| 320 × 100 | Mobile banner, and the phone version of every wide banner |

To run the Patricia Bakes advert: Ads admin → new booking → placement **Homepage premium banner** → upload `patricia-bakes-970x250.webp` as the desktop image and `patricia-bakes-320x100.webp` as the phone image → link `/business-directory/patricia-bakes/`. The slot shows the "Advertisement" label automatically.

## Rules

- The IMMA News emblem and wordmark are used exactly as supplied. Do not redraw, recolour or replace them without the editor-in-chief's approval. The mockup's Africa-map logo has **not** been adopted.
- The supplied emblem is only about 200 px wide, so the 512 px app icons are enlarged and slightly soft. A larger or vector original would make them crisp.
- Adverts contain no phone numbers, addresses, prices or claims that the advertiser has not supplied.
- Illustrations are simple vector shapes. No photographs are scraped, and no AI-generated realistic portraits are used as documentary pictures of real people. Any AI-generated editorial illustration must be labelled as such where it appears.
- Share cards must only carry headlines of published, verified stories.

## Regenerating

```
node tools/build_assets.js
npm i --no-save puppeteer-core chrome-launcher sharp
node tools/render_assets.cjs
```
