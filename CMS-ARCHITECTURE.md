# IMMA News Editorial Studio — architecture

**Status: Phase 1 built and tested on branch `feature/imma-editorial-studio` (3 December 2026). Not yet live.** The architecture below was approved by the editor-in-chief on 3 December 2026; the migration of the 21 earlier articles (section 5) has **not** been approved yet and has not been done. Production commit when work began: `7376043`.

## 0. Where everything is

| Part | Files |
|---|---|
| Studio interface (`/admin/`) | `admin/index.html`, `admin/studio.js` (shell, sign-in, dashboard, lists, editor, workflow, publishing), `admin/editor.js` (visual editor and Markdown conversion), `admin/import.js`, `admin/media.js`, `admin/preview.js`, `admin/util.js`, `admin/studio.css`, `admin/boot.js` |
| Self-hosted libraries | `admin/vendor/studio-libs.js` (Tiptap 2.27, DOMPurify 3.5, Turndown 7.2 + GFM plugin, marked 12, bundled with esbuild), `admin/vendor/mammoth.browser.min.js` (1.13), `admin/vendor/supabase-2.45.4.min.js` |
| Shared renderer | `article-render.js`, used by both the site build and the Studio preview |
| Database | `supabase/cms.sql` |
| Trusted function | `supabase/functions/cms-publish/index.ts` |
| Publisher | `.github/workflows/cms-publish.yml`, `tools/cms_publish.js` |
| Build hooks | `tools/build_articles.js` and `tools/build_footer.js` read `content/articles/*.json` |
| Tests | `tools/cms-tests/` |

### Content model (one article)

| Field | Where |
|---|---|
| Permanent ID, slug, headline, category, subcategory, pillar, author, desk, tags | columns of `cms_articles` |
| Subtitle, excerpt, body (Markdown + IMMA blocks), sources, SEO (title, description, canonical, focus keyword, social title/description/picture, noindex), photo caption, sensitive flag, editorial note, media IDs | `cms_articles.doc` (JSON) |
| Featured photograph | `featured_media` → `cms_media` (with the full licence record) |
| Status, version, approval (version, who, when, checklist), live version, live path and URL, created/updated/first-published/published/scheduled times, trash time | columns |
| Every saved version | `cms_revisions` (full snapshot) |
| Published copy | `content/articles/<slug>.json` in Git: the same fields as `news.js`, plus `cms: { id, revision }` |

Pictures in the body are written as `![alt](cms-media:<id> "caption || credit")` while drafting. The publisher replaces each with the site's own copy (`/images/stories/cms-<id>-480|800|1200|1600.webp`).

---

## 1. Audit: what exists today

| Area | Current state | What it means for the CMS |
|---|---|---|
| Hosting | GitHub Pages serves the public repo `mutindimma/immanews` from `main` at immanews.com. It is static: no server code, and it cannot set HTTP headers. | Privileged actions (publishing, private drafts) **cannot** live in browser code alone. A small trusted backend is required. |
| Articles | 21 stories in **`news.js`** (173 KB, one JavaScript array). The body is Markdown plus IMMA blocks such as `[[deadline:key]]`, `[[gallery:…]]` and `[[link:…]]`, with about 35 optional fields. | The format is good and portable, but a single hand-edited file will not scale to thousands of stories or survive automated editing safely. |
| Build | `node tools/build_articles.js` generates every article page, the section, pillar and collection pages, the homepage HTML, the RSS and news feeds, the sitemaps, structured data and Open Graph tags (plus the header, footer and CSS bundle). | **Reuse unchanged.** The CMS feeds this build; it does not replace it. That keeps the approved design and every URL. |
| Automation | One GitHub Actions workflow (Today in History) runs every 3 hours, reads published editions from Supabase with the public key, rebuilds and commits. | **Proven pattern.** The CMS publisher works the same way. |
| Backend | **Supabase is already in use (free plan)**: Google sign-in, `profiles` with roles `reader` / `staff` / `admin`, `is_admin()`, row-level security, Storage for advert images, and tables for adverts, directory, footer, homepage settings, history, resources, videos and readership counts. | No new database or vendor is needed. The CMS adds tables to the existing project. |
| Existing admin screens | Homepage (inside the site), Ads admin, Directory admin, Today in History admin, Resource Centre admin, Footer settings, News intelligence. All are protected by Supabase sign-in and `is_admin()`. | These keep working. The Studio links to them from its sidebar now and absorbs them in Phase 3. |
| Images | Story images are committed to `/images/stories` as resized WebP files (12 MB so far). | Published images stay in the repo, so the site never depends on Supabase to show a photo. |

---

## 2. Proposed architecture

```
 Editor's browser (immanews.com/admin/)
   │  Google sign-in + authenticator-app code (Supabase Auth, MFA)
   ▼
 Supabase (existing free project)
   ├─ Postgres: articles, revisions, media, checklist approvals, activity log, publish jobs
   │    row-level security: only admins with a verified MFA session can read drafts or write
   ├─ Storage: private bucket for uploads; the publisher gets 2-hour signed download links
   └─ Edge Function "publish" (holds the GitHub token as a secret, never in the browser)
         │  checks the caller is admin + MFA, then asks GitHub to run the publisher
         ▼
 GitHub Actions "Publish articles" (free for public repos)
   1. reads articles that are approved for publication
   2. downloads their images, makes web sizes (sharp)
   3. writes content/articles/<slug>.json  (portable copy of each published story)
   4. runs the existing build (article, sections, homepage, RSS, sitemap, SEO)
   5. runs validation tests; stops on any failure
   6. commits and pushes to main → GitHub Pages deploys
   7. waits for the deploy, opens the live URL, checks it shows this revision
   8. reports each step back to Supabase → the editor sees real progress
```

### Technology stack (all free and open source)

| Part | Choice | Licence |
|---|---|---|
| Studio interface | Plain HTML, CSS and JavaScript modules, the same as the rest of the site. No framework build step. | — |
| Rich-text editor | **Tiptap** (built on ProseMirror). Headings, lists, tables, links, images and undo history. | MIT |
| Paste and import clean-up | **DOMPurify** (removes unsafe HTML), **Turndown** (HTML → Markdown), **marked** (Markdown → HTML), **mammoth.js** (Word .docx → HTML) | Apache-2.0 / MPL-2.0, MIT, MIT, BSD-2 |
| Image processing | In the browser: resize, crop and convert before upload. In the publisher: **sharp** for the final sizes. | Apache-2.0 |
| Sign-in | Supabase Auth with Google (already used) **plus TOTP multi-factor** (an authenticator-app code) | Supabase free plan |
| Trusted backend | One Supabase Edge Function (Deno) | Supabase free plan |
| Publisher | GitHub Actions + the existing Node build | Free for public repos |

### Data storage

- **Working copy (drafts, reviews, schedules, revisions, media register, approvals, activity log): Supabase Postgres.** Drafts must be private, and a public repository can never hold private drafts. Postgres row-level security enforces this on the server.
- **Published copy: the Git repository.** Each published story becomes `content/articles/<slug>.json` with exactly the fields that `news.js` uses today, plus its images under `/images/stories/`. The public site is built only from the repository, so if Supabase were ever unavailable the live site would be unaffected and every published article stays in Git history.
- **Article body format:** the editor saves the same Markdown + `[[block]]` format the build already understands, so the CMS and the hand-written stories render identically. Rich text is converted to and from Markdown automatically. The editor never sees Markdown.

Main tables (all in the existing Supabase project):

| Table | Purpose |
|---|---|
| `cms_articles` | One row per article: permanent ID, slug, headline, subtitle, excerpt, author, desk, pillar, category, subcategory, collections, tags, body, blocks data, media references, sources, SEO fields, status, timestamps (created, modified, published, scheduled), approval record, and a `version` number used to stop silent overwrites |
| `cms_revisions` | A full snapshot on every save, publish and unpublish, for "Restore previous version" |
| `cms_media` | Every image with title, alt text, caption, photographer, copyright holder, source URL, licence type and URL, attribution, commercial-use and modification permissions, date verified, notes, and where it is used |
| `cms_checklists` | The pre-publication checklist answers, who confirmed them and when |
| `cms_publish_jobs` | One row per publish or unpublish request, with live step-by-step progress, the result, the live URL or the error |
| `cms_activity` | Audit log of every sign-in, save, approval, publish, unpublish and deletion |

---

## 3. Security model

| Threat | Protection |
|---|---|
| Someone finds `/admin/` | The address is not a protection. Every read of a draft and every write is checked **in the database** (row-level security: `is_admin()` **and** a multi-factor session). The admin page itself holds no secrets. |
| Stolen Google password | A second factor (authenticator app) is required for any CMS action. Your Google account's own 2-step verification adds a second layer. |
| Unauthorised publishing | Only the Edge Function can start the publisher. It verifies the signed-in user's token server-side (admin + MFA) and rate-limits requests. The GitHub token lives only in Supabase's encrypted secrets, scoped to this one repository with the minimum permissions (start workflows, read run status). |
| Publisher writing back | The workflow reports progress with a separate random key stored as a GitHub Actions secret. It can only update publish-job rows. It cannot read drafts or change content. |
| Malicious pasted HTML (XSS) | Every paste and import is cleaned by DOMPurify, then converted to Markdown, so scripts, event handlers, styles and iframes are removed. The build escapes text again when it generates pages. Video embeds are allowed only as a YouTube ID, the same as today. |
| Forged requests (CSRF) | The API uses bearer tokens in headers, not cookies, so another site cannot make your browser act for you. |
| Unsafe uploads | Only JPG, PNG and WebP are accepted, checked by content (not just the file name), with a size limit. Images are re-encoded (which strips hidden data) and stored under random names. Storage policies enforce the same limits on the server. |
| Sessions | Short-lived access tokens with automatic refresh, a configurable idle timeout, a working Sign out, and "sign out everywhere". |
| Concurrent edits | Each save sends the version it started from. If someone (or another tab) saved in between, the save is refused and both versions are shown, so nothing is silently overwritten. |
| Clickjacking | GitHub Pages cannot send `X-Frame-Options` headers. The Studio refuses to run inside a frame, and every action also needs the signed-in session. This is a known limitation of the free hosting. |
| Audit | Every privileged action is written to `cms_activity` with time and user. |

Future roles (Editor-in-chief, Managing editor, Journalist, Contributor, Advertising manager) map onto a `cms_role` column and per-action database checks. Only the Administrator role is switched on in Phase 1.

---

## 4. Publishing workflow

1. **Publish Now** (or a schedule time) is pressed on an approved article.
2. The database checks: required fields, approval recorded, all checklist items confirmed, every image licence verified (anything marked *Unverified* blocks publication), slug unique and not changing an existing URL. Duplicate clicks are ignored, because each article can have only one active publish job.
3. The Edge Function starts the GitHub workflow.
4. The workflow runs steps 1–8 from the diagram and reports each one. The progress bar shows real steps: *Queued → Building → Testing → Deploying → Verifying live page → Published*.
5. Only after the live URL returns the new revision is the article marked **Published** and the link shown. Any failure marks it **Publication failed** with the reason and a **Retry** button. The article is never lost.

**Typical time:** 2–4 minutes from click to verified live page.

**Scheduled publishing:** a GitHub Actions timer checks every 15 minutes for approved articles whose time has come, so it works with your computer switched off. GitHub does not guarantee timer precision: runs are often 5–15 minutes late and occasionally later at busy times. The Studio will promise **"within about 30 minutes of the scheduled time"**, not to the minute. Only approved articles can publish automatically. Overlapping runs are queued one at a time, so nothing publishes twice.

**Unpublish** removes the page through the same verified pipeline. **Editing a published article** creates a new revision that goes live only when you publish it. Slugs of published articles are locked. Changing one needs explicit confirmation, and a redirect page is then left at the old address (the method GitHub Pages supports).

---

## 5. Migration of the 21 existing articles (needs your approval)

To edit existing stories in the Studio, they need to move from `news.js` into the CMS.

1. Import each story into `cms_articles` with its exact slug, date, fields and body, and write the matching `content/articles/<slug>.json`.
2. Point the build at `content/articles/` (it keeps reading `news.js` during the transition).
3. **Proof before switching:** build the whole site before and after, and compare every generated page. The URLs and article content must be byte-for-byte identical. Any difference blocks the switch.
4. Empty `news.js` only after the comparison passes. Git keeps the old file forever.

Until this is approved, Phase 1 works for **new** articles, and the existing 21 stay exactly as they are.

---

## 6. Operating costs

| Service | Plan | Monthly cost |
|---|---|---|
| GitHub (repository, Pages, Actions) | Free (public repository: unlimited Action minutes) | KES 0 |
| Supabase (database, sign-in with MFA, storage, Edge Functions) | Free (already in use) | KES 0 |
| Editor libraries | Open source, self-hosted in the repo | KES 0 |
| **Total** | | **KES 0** |

### Free-tier limits to know about

| Limit | Value | Expected IMMA use |
|---|---|---|
| Supabase database | 500 MB | Text of thousands of articles plus revisions: well under 100 MB |
| Supabase file storage | 1 GB | Original uploads. Old originals can be cleared after publishing, since published copies live in Git. |
| Supabase egress | 5 GB / month | Low: readers get images from GitHub Pages, not Supabase |
| Supabase inactivity pause | A free project pauses after 7 days with no activity | Not a risk while the site is live: every page view (adverts, weather settings, readership counts) counts as activity |
| Edge Function calls | 500,000 / month | A few hundred |
| GitHub Pages site size | 1 GB recommended | About 12 MB of images today. At roughly 300 KB per story, there is room for about 3,000 illustrated stories before images would need to move. |
| GitHub Pages builds | About 10 per hour (soft limit) | Publishes are queued, so a busy hour simply waits |
| GitHub timer precision | Not guaranteed | See scheduled publishing above |

If IMMA ever outgrows these, the upgrade path is Supabase Pro (USD 25/month) or moving images to a CDN. Neither is needed now, and nothing would be bought without your approval.

---

## 7. Backup and recovery

- **Published content:** every publish is a Git commit. Any past version of any page can be restored, and each publish is tagged.
- **Drafts and revisions:** in Supabase, with a revision for every save. Supabase's free plan has **no automatic database backups**, so the Studio adds a **one-click Export** (all articles, revisions and the image-licence register as JSON and CSV), and a dashboard reminder when the last export is more than 7 days old. An automatic weekly off-site export is possible later, but it would need a database key stored in GitHub, so it is optional and only added with your approval.
- **Deleted articles:** go to Trash first and can be restored. Permanent deletion needs a second confirmation.
- **Bad publication or failed deploy:** Unpublish, Restore previous version, or the documented Git rollback to the last good commit.

---

## 8. What I need from you (one-time setup, about 20 minutes)

These steps involve your accounts and secret keys, so you do them yourself. I'll give click-by-click instructions in `CMS-SECURITY.md` when we reach them.

1. **Approve this architecture** and the migration plan (section 5).
2. **Set up the authenticator app:** after the first sign-in to the Studio, scan a QR code with Google Authenticator, Microsoft Authenticator or similar.
3. **Create a GitHub fine-grained token** limited to `mutindimma/immanews` with *Actions: read and write* and *Contents: read*, and paste it into Supabase → Edge Functions → Secrets. I never see or handle it.
4. **Add one GitHub Actions secret** (`CMS_PUBLISH_KEY`) that the Studio generates for you.
5. **Run the database setup script** in the Supabase SQL Editor (I can prepare and paste it in the built-in browser while you are signed in, as I've done for earlier features).

---

## 9. Phase 1 scope (after approval)

Secure sign-in with MFA · dashboard with real counts · Create Article · rich-text editor with clean paste · Import Article (text, Markdown, JSON, .docx) with a review screen and the IMMA import template · category and pillar selection · featured image upload with full copyright fields · autosaved drafts · private preview using the real article template (desktop, tablet, phone, light and dark) · SEO panel · pre-publication checklist and approval · Publish with verified progress · edit published articles · unpublish · restore a previous version · automated deployment · the seven documentation files.

The test article will be clearly labelled **"IMMA Editorial Studio test — not a news story"**, with no real-world claims.

Phase 2 (scheduling, calendar, homepage manager, collections, content blocks, media library tools) and Phase 3 (adverts, directory, pages, newsletter, analytics, extra roles) follow only after Phase 1 passes your acceptance test.
