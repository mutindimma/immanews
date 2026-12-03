# Moving the 21 earlier articles into the Editorial Studio — plan for approval

**Status: proposal. Nothing has been changed on the live site.** Prepared 3 December 2026.

## Inventory (before)
| Where | Count |
|---|---|
| `news.js` (earlier articles) | 21 |
| `content/articles/` (published from the Studio) | 3 (Turkana oil, Nairobi manholes, Kalonzo/IEBC) |
| **Total public articles** | **24** |

The 21 earlier articles: 10 use the newer text format and 11 plain paragraphs. One contains hand-written photo layout code. Six use special features (photo galleries, colour palettes, capsule wardrobe, shape guide, budget calculator, scholarship deadline notice). **13 have no image credit or licence record**: 12 use Unsplash/Pexels links, and 1 is a local picture.

## What the migration does
1. **Each article becomes its own file** `content/articles/<web-address>.json`, containing **every original field unchanged**: date, author, category, subcategory, image, caption, credit, special features, SEO title and description, keywords and sources. `news.js` is emptied but kept, so nothing that loads it breaks.
2. **Each article gets a Studio record**: status *Published*, the same web address (locked), the original publication date and author, and the full original article kept as a "legacy" copy, so special features keep working.
3. **Nothing is invented.** Where an image has no licence record, the Studio shows **"Image licence record missing — editorial review"**. The image stays on the article. No credit or licence is guessed.

## Studio changes needed so the earlier articles can be edited safely
- **Publishing a migrated article starts from its original fields** and applies only what you changed, so galleries, palettes, the calculator and deadline notices are kept.
- **Hand-written code blocks and special-feature markers** are shown as protected blocks in the editor, so they cannot be damaged by editing.
- **Plain-paragraph articles** switch to the standard format the first time you edit them. The only visible difference: a bold "Heading:" at the start of a paragraph becomes a normal sub-heading style.
- **Your decision:** should a migrated article whose image has no licence record be **blocked from republishing until you record the licence** (same rule as new articles; recommended), or **allowed with a warning** (faster corrections)?

## Safety checks (dry run first, on a copy, no live effect)
1. Build the whole site before and after the migration and compare every generated page. **Expected difference:** each of the 21 article pages gains one hidden line (`<meta name="imma-revision" …>`, which the Studio uses to confirm publication). Anything else is a failure, and the migration does not proceed.
2. Count check: 24 articles before = 24 after, each address appearing exactly once (no duplicates). The Kalonzo/IEBC, oil and manhole articles are untouched.
3. Every one of the 24 article addresses, the section pages, the homepage, RSS and the sitemaps are compared before and after.
4. The Studio records: 21 new *Published* rows, no duplicates by address.

You receive the dry-run report before anything goes live.

## Going live (after your approval)
Backup tag first, then one commit to `main`, then the 21 database records. Check every live address afterwards.

## Rollback
- **Website:** revert the migration commit (one command, documented). `news.js` and every page return exactly as before; the backup tag also restores it.
- **Studio records:** the 21 migrated rows are marked as migrated and can be removed in one step without touching the 3 Studio articles or any drafts.
