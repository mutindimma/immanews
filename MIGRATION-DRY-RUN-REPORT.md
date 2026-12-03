# Migration of the 21 earlier articles into the Editorial Studio: dry-run report

Prepared 3 December 2026. Branch `feature/studio-migration`, based on main at `09d085f`.
**Status: awaiting your approval. Nothing has been changed on the live site or in the Supabase database.**

## What the migration does

1. Each of the 21 articles in `news.js` becomes its own file, `content/articles/<web-address>.json`, in the same format the Studio already publishes. Every original field is copied unchanged, including:
   - dates, author, category, subcategory, keywords, SEO fields, image, caption and credit;
   - sources, editorial notes, body text and format;
   - all special features (photo galleries, budget calculator, colour palettes, capsule wardrobe, body shapes, scholarship deadlines, extra images, cover style, edition).

   Each file gains only a small `cms` block (Studio id, revision 1, "legacy", and its original position, so lists keep the same order).
2. `news.js` becomes a generated file. Every build writes it from `content/articles`, so the 20 pages that read it keep working.
3. The Studio gets a record for each article (`supabase/migrate-legacy.sql`). Each record is marked as published at its existing web address, with a full copy of the original.
4. Earlier articles can then be edited in the Studio:
   - **The text is edited as plain text, exactly as stored.** This protects the HTML blocks and `[[…]]` blocks the special features rely on.
   - **Pictures cannot be added to the text.**
   - **Republishing follows the image-licence rules you approved.** See IMAGE-LICENCE-AUDIT.md.

## Dry-run results (built on copies of the site, not the repository)

| Check | Result |
|---|---|
| Articles before | 21 in news.js + 3 Studio articles = **24** |
| Articles after | **24** (all now in content/articles) |
| Unique web addresses | 24, **0 duplicates** |
| Field-by-field differences in the 21 | **0** |
| Original order | Preserved |
| Kalonzo/IEBC article | Present and unchanged |
| Pages that differ after the migration | **Exactly 21.** The 21 migrated articles differ by one hidden line each: `<meta name="imma-revision">`, which lets the publisher confirm a page is live. Readers see no difference. |
| Homepage, section pages, RSS feeds, sitemaps, Google News sitemap, the 3 Studio articles and all other pages | **Identical** |
| New build tools on today's site (before migrating) | Every page identical to production |
| Flagged "requires image licence verification" | 13 (not 14, as I said earlier; see the audit) |

## Tests

- **Database (42 checks, unchanged):** access control, authenticator-code requirement, versions, approval, licences, duplicate-publish protection, publisher key, unpublish, failures. **All pass.**
- **Migration and image rules (24 new checks, `tools/cms-tests/legacy.mjs`). All pass.** They confirm:
  - the 21 records are inserted;
  - **running the script twice creates no duplicates**;
  - each record matches its file;
  - anonymous users, non-administrators and administrators without the authenticator code cannot see the records;
  - 13 images are flagged, and the gallery licence is recognised;
  - editing and saving privately leaves the live page untouched;
  - **republishing with an unverified image is blocked**;
  - an incomplete licence record is refused;
  - **an urgent correction without the image is published without it**, keeping the address, date and order;
  - a recorded licence allows the original image, with its credit;
  - removing the image also drops the 2 unlicensed extra pictures in the weight-loss article;
  - an unverified replacement is blocked, and a verified replacement is published with its credit;
  - **all 8 articles without an unverified image republish identically**;
  - the publisher refuses unverified images a second time;
  - a new picture cannot be slipped into the text.
- **Full build of an urgent correction (Hustler Fund):**
  - the correction appears;
  - the unverified image is gone from the article, homepage, section pages and RSS;
  - the revision and the "updated" date are set;
  - nothing else changes.
- **Not yet tested in a browser:** the new Photo tab for earlier articles (Record licence, Replace, Remove) and the plain-text editor. The code passes syntax checks, and nothing changes for Studio articles. I will check these in the live acceptance test after the migration.

## Changes on the branch

- **New:**
  - `tools/migrate_legacy.js`, the one-time migration script;
  - its outputs: 21 article files, `supabase/migrate-legacy.sql` and `tools/migration-inventory.json`;
  - `supabase/migration-2026-12/2-publish-rules.sql` (reverse: `2-rollback.sql`);
  - `tools/cms-tests/legacy.mjs`;
  - this report and IMAGE-LICENCE-AUDIT.md.
- **Changed:**
  - `tools/build_articles.js`: reads the migrated files and generates news.js. It refuses to build if the articles would appear twice.
  - `tools/build_footer.js`: no double counting.
  - `tools/cms_publish.js`: republishes earlier articles from their original record and applies the image rules.
  - `supabase/cms.sql`: the publish check.
  - `admin/studio.js`, `admin/util.js` and `admin/studio.css`: the editor and Photo tab for earlier articles.
- **On the live site:** the same 21 pages, each with a new hidden revision line, and `news.js` in its generated form.

## Production procedure (only after your approval)

The steps run in this order so the live site is never in a mixed state.

| Step | Who | What | Affects the live site? |
|---|---|---|---|
| 0 | Me | Tag the current main as `backup/pre-migration-2026-12-03` and push the tag | No |
| 1 | You, in the Supabase SQL editor (I can fill it in, as before) | Run `supabase/migration-2026-12/2-publish-rules.sql` (reverse: `2-rollback.sql`). It updates the publish check, which only applies to migrated articles, so the 3 Studio articles are checked exactly as now. | No |
| 2 | Me, after you confirm | Merge `feature/studio-migration` into main. GitHub Pages redeploys. | Yes: the 21 pages gain their hidden revision line; news.js is regenerated |
| 3 | Me | Check all 24 web addresses on immanews.com (each page loads and shows the right title and revision), plus the homepage, sections, RSS and sitemaps | No |
| 4 | You, in the SQL editor | Run `supabase/migrate-legacy.sql`. It adds the 21 Studio records. It is safe to run twice and should report `migrated_rows = 21`. | No |
| 5 | Me and you | Open the Studio. The 21 articles now appear in the article list, and the dashboard total stays 24. Open one flagged article and check the Photo tab. | No |

**Why the merge comes before the records:** until the new publisher is live, the Studio must not be able to republish an earlier article. If someone pressed Publish on one too early, the old publisher would fail safely, but this order avoids the question entirely.

### Rollback

| If… | Do this | Effect |
|---|---|---|
| Something looks wrong after step 2 or 3 | `git revert -m 1 <merge commit>` and push (I do it) | The site returns to exactly the tagged state within a few minutes. news.js is hand-written again. |
| The Studio records need to go (after step 4) | In the SQL editor: `delete from public.cms_articles where doc->>'migrated' = 'true';` | Removes only the 21 migrated records. The 3 Studio articles and their history are untouched. |
| The publish check needs to go back | Run `cms_request_publish` from `supabase/cms.sql` at tag `backup/pre-migration-2026-12-03` | Restores the previous check exactly |
| Worst case | Reset main to the backup tag | The whole repository returns to its state before the migration |

**Caution:** after the migration, an earlier article republished or corrected through the Studio exists only as its file in `content/articles`. A rollback after such an edit would bring back the old version in news.js. If you need to roll back after editing, tell me and I will carry the edit across.

## Decisions for you

1. **Approve the production procedure** above, steps 0–5.
2. **The two own graphics** (Chameleone, Real Cost of Christmas) are treated as recorded. Should the Chameleone graphic be flagged until you confirm it contains no third-party photo?
3. After the migration, the remaining Studio live acceptance test (edit, republish, unpublish, unauthorised access) runs as planned. It can include one earlier article.

## Production log

### Backups (3 December 2026, approved)

- **Git:** tag `backup/pre-migration-2026-12-03-1849Z` points to production commit `09d085f` (pushed). There is also an offline copy (`backups/immanews-production-pre-migration-2026-12-03-1849Z.bundle`, outside the repository, checked).
- **Inventory:** `backups/pre-migration-inventory-2026-12-03-1849Z.json`. It lists 24 articles (21 earlier + 3 Studio), with 24 unique addresses. All 24 pages load and declare the right canonical address. RSS lists 24, the sitemap lists 24, the homepage links 24, and 6 articles have special features.
- **Rollbacks checked on copies:**
  - merging the branch and then reverting the merge gives exactly the backup tag (0 files differ);
  - the database rollback removes only the 21 migrated ids. All 3 Studio articles survived, even one deliberately marked "migrated".

### Stage 1: Supabase backup (completed 3 December 2026)

Script: `supabase/migration-2026-12/1-backup.sql`, run on project `gbajbqczpwdxghgpgsoo` (immanews, main). Supabase warned about tables without row security. We chose "Run without RLS" because the script switches row security on itself, in the same transaction, and the check confirmed it is on for all 14 tables.

| Item | Live | Backup |
|---|---|---|
| Articles (all, including drafts and Trash) | 5 | 5 |
| Published Studio articles | 3 | 3 |
| Media library records | 5 | 5 |
| Revisions | 10 | 10 |
| Publish jobs | 9 | 9 |
| Activity log | 30 | 30 |
| Stored image records (cms-media) | 5 | 5 |
| Functions saved | | 19 |
| Policies saved | | 21 |
| Triggers saved | | 1 |

**Read-only check afterwards:**
- the backup schema `cms_backup_20261203` holds 14 tables, all with row security on;
- `anon` and `authenticated` have no use of the schema and 0 table permissions.

The 3 published articles are intact, and each backup copy is identical to the live record:

| Article | Version |
|---|---|
| Turkana oil | v2, live v2 |
| Nairobi manholes | v5, live v5 |
| Kalonzo/IEBC | v4, live v4 |

**Not included:** the image files themselves. Only their records were backed up. The published web sizes are in the git backup; the originals stay in private storage, which no stage of the migration touches.

**Reverse:** `drop schema cms_backup_20261203 cascade;`. This removes only the backup.

### Stage 2: publish check (completed 3 December 2026)

Script: `supabase/migration-2026-12/2-publish-rules.sql`. I ran it at your request.

**Before running** (read-only):
- the backup exists and the counts match: articles 5/5, revisions 10/10, media 5/5, jobs 9/9, activity 30/30;
- the 3 published articles are identical to their backups;
- the live function was byte-for-byte the backup-tag version (md5 `5d3a2f38…`, 4,007 characters).

**Result line:**

`new image-licence check installed: true | same as Stage 1 backup: false | signed-in editors may call it: true | published Studio articles: 3 | migrated articles so far: 0`

**Checks afterwards:**

- **Function security settings are unchanged:**

  | Setting | Value |
  |---|---|
  | Owner | `postgres` |
  | Runs with owner's rights | yes |
  | `search_path` | `public` |
  | Permissions | `{=X/postgres, postgres=X/postgres, authenticated=X/postgres}` |
  | Functions with this name | exactly one |

- **Everything else is untouched:** every other Studio function matches its Stage 1 copy, and the access-policy count matches the backup.
- **Unauthorised requests are refused:**
  - a visitor calling the function directly gets **403 "Please sign in."**, before any article is read;
  - the publishing function without sign-in returns **401 "Please sign in."**
- **The public site is unchanged.** All 24 articles return 200 with the correct canonical address. RSS lists 24, the sitemap 24, the homepage 24. These pages are byte-identical to the backup tag:
  - the homepage, `feed.xml` and `sitemap.xml`;
  - the news, Kenya, politics, education and lifestyle pages;
  - `rss/kenya.xml`.
- **The Studio loads** at /admin/ and asks for the authenticator code. Checking its dashboard needs the editor's code.

**Note:** the visitor role can technically call this function. That is Postgres's default for every function and is unchanged by Stage 2. The function's first step refuses anyone who isn't a signed-in administrator with a verified authenticator code. Withdrawing the default permission would be optional extra hardening.

**Reverse:** `supabase/migration-2026-12/2-rollback.sql`.
