# IMMA News: 2027 master redesign (staging report, 3 December 2026)

**Status: staging only. Nothing is live.** The work is on branch `redesign/master-2026`. The live site (`main`, commit `ce69a8f`) is unchanged and only changes after the editor-in-chief approves.

## 1. What was built

| Area | Result |
|---|---|
| Design system | The brief's palette is set once as tokens (midnight navy `#071C46`, royal `#003B99`, vibrant `#0755D9`, yellow `#FFD600`, editorial black `#101828`, red `#D71920`, ivory `#FAFAF7`, slate `#526070`, green `#16A34A`). Source Serif 4 is used for headlines (700–900) and Inter for the interface, both self-hosted. The page container is now up to 1,600 px wide. Dark mode has its own token set. |
| Header (every page) | A navy utility bar with the date, Nairobi weather, Advertise, Newsletter, search, dark mode and account. A gradient masthead with a dotted Africa motif, the existing logo, the motto, the tagline and Subscribe. A navy market bar. A sticky yellow menu (Home, Kenya, Africa, World, Business, Sports, Lifestyle, Education, History & Heritage, Business Directory) with keyboard dropdowns and the current section in navy. The public notices strip. |
| Phones | A menu button, search and Subscribe in the masthead. A full-height navy menu drawer with icons, expandable sub-sections, focus trap, scroll lock and Escape to close. A bottom bar with Home, Latest, Business, Video and More. |
| Homepage | Four columns (38/24/20/18 %): the lead story, secondary stories, the Latest News panel, and a sidebar with the election countdown, weather and Stay Connected. Below that: the premium advert slot, a six-section grid, "Explore More", then the editor-ordered blocks. Stories are not repeated between these blocks. |
| Section and pillar pages | New section headers with a navy and yellow rule, picture-card grids, and the hub pages in navy and yellow. |
| Plain pages | About, Contact, FAQ, 404, sign-in, account, the trust pages and the advertising pages use the new hero (navy-to-royal gradient with a yellow rule), yellow accents in place of the old champagne gold, and solid yellow buttons. |
| Footer | Midnight navy with yellow accents. |
| Asset library | `assets/`: app icons and web manifest (in use), section placeholders, social share templates, house adverts, and Patricia Bakes adverts in the six booking sizes. See `assets/README.md` and `assets/manifest.json`. |
| Font licences | `fonts/LICENSES.md` (all SIL Open Font License 1.1). |

## 2. Decisions for the editor-in-chief

1. **Headline font.** The brief specifies Source Serif 4, which replaces the Nunito Sans headings approved on 2 December. Nunito Sans is still available under Admin → Homepage → Headline font.
2. **Logo kept.** The mockup shows an Africa-map logo. The brief forbids changing the brand mark without approval, so the current satellite-dish logo is used everywhere.
3. **Bottom bar.** The mockup's "Markets" item is shown as "Business", because the site has no markets page.
4. **No house advert above the lead story.** The top leaderboard collapses when nothing is booked, so the lead story stays at the top of the page.
5. **Stay Connected** lists only WhatsApp, because no other social accounts are configured in the footer settings. Others appear automatically once they are added in Admin.
6. **Patricia Bakes adverts are drafts.** They use only the business description already on its directory listing (no phone numbers, prices or addresses). They need the business's approval and a booking in Ads admin before they run.
7. **The mockup's sample content was not used.** Headlines, dates, market figures, weather and the countdown all come from live content and data sources.

## 3. Test results (staging copy, 3 December 2026)

| Test | Result |
|---|---|
| Sideways scrolling | **0 issues** across 16 page types × 12 screen sizes (192 checks): 320, 360, 390 and 414 px phones, 844 × 390 phone landscape, 768 tablet portrait, 1024 tablet landscape, 1280, 1366, 1440, 1920 and 2560 px. **No JavaScript errors.** |
| Story pages | Earlier check: nothing sticks out of the reading column on any of the 25 articles. |
| Accessibility (axe, WCAG 2.x A/AA) | **0 violations** on 14 page types in desktop light, phone and desktop dark. Fixed in this pass: a directory button in dark mode and the breadcrumb link on the Videos page. |
| Menu drawer | Focus moves into the drawer, the page cannot scroll behind it, and Escape returns focus to the menu button. |
| Lighthouse, homepage | Mobile: performance 92, accessibility 100, best practices 100, SEO 100. Desktop: 99 / 96–100 / 100 / 100. |
| Lighthouse, About (mobile) | 94 / 100 / 100 / 100 |
| Lighthouse, article (mobile) | 93 / 100 / 100 / 100 |
| LCP (mobile, simulated slow 4G) | 2.8–3.0 s, against a target of 2.5 s. Desktop is 0.7 s. |

**Known issue outside the code:** an advert booked in Ads admin has a **1.4 MB PNG** as its phone image (1254 × 386 px, shown at about 320 px wide). It is the heaviest file on the mobile homepage and slows the main picture. Re-uploading it as a WebP under 150 KB in Ads admin would bring the mobile LCP down. This was not changed, because adverts are stored in the database.

## 4. Files changed

- **Design and layout:** `styles.css`, `home.css`, `pages.css`, `series.css`, `footer.css`, `advertise.css`, `directory.css`, `videos.css`, `fonts/fonts.css`, built into `home.bundle.css`.
- **Behaviour:** `header.js` (header, drawer, bottom bar, countdown, weather), `home-render.js` (front page), `footer.js` (colours), `ads.js` (lighter house advert emblem), `home-admin.js` (font menu).
- **Build:** `tools/build_articles.js`, `tools/build_footer.js`, `tools/build_directory.js`, `tools/build_feeds.js`.
- **New:** `tools/build_assets.js`, `tools/render_assets.cjs`, `assets/` (library), `site.webmanifest`, `fonts/LICENSES.md`, `images/imma-news-emblem-160.webp`, this report.
- **Regenerated pages:** every public HTML page, because the shared header and the icon links are built into each one.

**Not changed:** article text, URLs, the database (Supabase), sign-in, admin pages' functions, adverts and bookings, the newsletter, analytics and consent, SEO data, the weather, market and notices data sources.

## 5. Deploying (only after approval)

From the repository folder:

```
git checkout main
git pull
git tag backup/pre-redesign-2027-$(date +%Y-%m-%d) main
git merge --ff-only redesign/master-2026
git push origin main
git push origin --tags
```

GitHub Pages publishes within a few minutes. Then check immanews.com on a phone and a computer, including dark mode and the menu drawer, and hard-refresh (Ctrl + F5) if the old design still shows.

## 6. Rolling back

If anything is wrong after going live, return the site to the exact previous version:

```
git checkout main
git revert --no-edit ce69a8f..HEAD
git push origin main
```

Or, to restore the files without rewriting history:

```
git checkout backup/pre-redesign-2027-YYYY-MM-DD -- .
git commit -m "Roll back 2027 redesign"
git push origin main
```

No database changes need undoing, because none were made.
