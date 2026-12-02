# IMMA News: outstanding tasks

Items agreed for a later development phase. Remove an item once it is done.

## Next development phase

1. **Article pages: text-size buttons (accessibility).**
   - The A− and A+ buttons in the article reading tools have accessible names that do not include their visible text. The axe rule is `label-content-name-mismatch`, under WCAG 2.5.3 Label in Name.
   - Fix: make each button's accessible name start with its visible text, for example "A− Smaller text", or drop the `aria-label` and add visually hidden text.
   - Recorded 2 December 2026 during the homepage redesign review.
2. **Article pages: older colours inside the article.** Gold labels and navy accents should be brought in line with the 2026 brand: cobalt, scarlet and sunshine yellow. The header and footer are already updated.
3. **Notices bar pause button.** Lighthouse sometimes reports the public-notices pause button as "partially obscured" at phone width. It could not be reproduced in a real browser. Recheck after the next change to the ticker.
4. **Advert creative size.** The Patricia Bakes phone creative in the advert store is a 1.4 MB PNG shown at about 320 px. Ask the advertiser for a compressed WebP or JPEG version, or re-upload one with their approval, so phones download less.

## Notes for future work

- **Below-the-fold sections and screenshots.** The homepage skips drawing sections below the screen until a reader scrolls near them (`content-visibility` in `home.css`). Full-page screenshot tools may show those sections as blank. Readers are not affected. To capture the whole page, add the style `*{content-visibility:visible!important}` before taking the capture.
- **Homepage stylesheet.** The homepage loads one stylesheet, `home.bundle.css`, built by `tools/build_home_css.js`.
  - Edit the source files instead: `styles.css`, `home.css`, `footer.css` and the others.
  - `node tools/build_articles.js` rebuilds the bundle automatically.
