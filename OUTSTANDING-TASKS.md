# IMMA News: outstanding tasks

Items agreed for a later development phase. Remove an item once it is done.

## Next development phase

1. **Advert creative size.** The Patricia Bakes phone creative in the advert store is a 1.4 MB PNG shown at about 320 px. Ask the advertiser for a compressed WebP or JPEG version, or re-upload one with their approval, so phones download less.

## Done

- Article text-size buttons (A− / A+) now include their visible text in their accessible names. Article pages use the 2026 brand colours. Both were fixed in the article page redesign (Phase 6), December 2026.

## Notes for future work

- **Below-the-fold sections and screenshots.** The homepage skips drawing sections below the screen until a reader scrolls near them (`content-visibility` in `home.css`). Full-page screenshot tools may show those sections as blank. Readers are not affected. To capture the whole page, add the style `*{content-visibility:visible!important}` before taking the capture.
- **Homepage stylesheet.** The homepage loads one stylesheet, `home.bundle.css`, built by `tools/build_home_css.js`.
  - Edit the source files instead: `styles.css`, `home.css`, `footer.css` and the others.
  - `node tools/build_articles.js` rebuilds the bundle automatically.
