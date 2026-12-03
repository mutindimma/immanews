# IMMA News Editorial Studio

IMMA News's own content management system, at **https://immanews.com/admin/**. It lets the editor-in-chief write, import, illustrate, check, approve, publish, update and unpublish articles without code, GitHub or a terminal.

*Inform. Inspire. Educate. Rooted in Africa. Connected to the World.*

| Document | For |
|---|---|
| `CMS-USER-GUIDE.md` | Everyday use (non-technical) |
| `ARTICLE-IMPORT-TEMPLATE.md` | The template to give ChatGPT or Gemini |
| `CMS-SECURITY.md` | Security model, one-time setup, account recovery |
| `CMS-ARCHITECTURE.md` | How it works, data model, costs, free-plan limits |
| `CMS-BACKUP-RECOVERY.md` | Backups, exports, undoing mistakes |
| `CMS-TEST-REPORT.md` | What was tested and the results |
| `tools/cms-tests/README.md` | Running the automated tests |

## Phase 1 functionality

| Feature | Status |
|---|---|
| Secure sign-in (Google + authenticator app), database-enforced permissions | ✅ Built and tested locally |
| Dashboard with real counts, pillar balance, publishing status, activity | ✅ |
| Create Article: headline, subtitle, excerpt, author, desk, pillar (from category), category, subcategory, tags, featured photograph, web address | ✅ |
| Visual editor: undo/redo, bold, italic, underline, strikethrough, paragraph/heading/sub-heading, bulleted and numbered lists, links, quotations, tables, dividers, photos with captions, YouTube videos, special characters, find & replace | ✅ |
| Clean paste from ChatGPT, Gemini, Google Docs, Word | ✅ |
| Writing aids: live word count, reading time, characters, autosave, last saved time, distraction-free mode, unsaved-changes warning | ✅ |
| Import Article: template, Markdown, formatted text, JSON, .docx, with a review screen | ✅ |
| Media uploads with full licence record; unverified licences block publication; licence register CSV; deletion blocked while in use | ✅ |
| Drafts, versions, restore previous version, duplicate, archive, Trash, conflict protection | ✅ |
| Private preview in the live article template: desktop, tablet, phone, light, dark, homepage card, social card, search result | ✅ |
| SEO panel with counters and Google preview; structured data, Open Graph, breadcrumbs, sitemap and RSS generated on publish | ✅ |
| Editorial checklist with approver and time; extra verification for sensitive stories | ✅ |
| Publish with real progress, verified live, retry on failure, duplicate-click protection | ✅ locally (dry run); live test after setup |
| Edit published articles and republish; unpublish | ✅ locally; live test after setup |
| Export (articles, versions, licence register) | ✅ |
| Activity log | ✅ |

### Not in Phase 1 (planned)
- **Phase 2:** scheduled publishing and the editorial calendar, homepage manager, editorial collections, reusable content blocks in the editor (key takeaways, timelines, FAQs, recipe cards and so on: the site already supports them), image cropping and alternative sizes, advanced search and filters.
- **Phase 3:** advertising, business directory, pages and newsletter inside the Studio (today they keep their existing admin pages, linked from the menu), analytics, extra roles, reporting.
- **Migration of the 21 earlier articles** from `news.js` into the Studio: proposed in `CMS-ARCHITECTURE.md`, waiting for approval. Until then they stay read-only in the Studio and unchanged on the site.

## Known limitations
- **Live publishing has not run yet.** It needs the one-time setup in `CMS-SECURITY.md` and the Studio files on `main`, because GitHub only runs workflows that are on the main branch.
- **Publishing time:** usually 2–4 minutes. GitHub Pages can occasionally take longer; the Studio waits up to 14 minutes, then reports a failure you can retry.
- **Text alignment** is not offered: the article template uses house alignment for readability.
- **Video embeds** are YouTube only (privacy-enhanced, loaded on play), as on the rest of the site.
- **Body pictures** must come from the Media Library (licence record required); pictures pasted from elsewhere are removed.
- **Security headers:** GitHub Pages cannot send them; see `CMS-SECURITY.md` for the compensating measures.
- **Database backups:** Supabase's free plan has none; use the weekly export.

## Monthly operating cost

| Item | Cost |
|---|---|
| GitHub (repository, Pages, Actions; public repository) | KES 0 |
| Supabase free plan (database, sign-in with MFA, storage, Edge Function), already in use | KES 0 |
| Libraries (Tiptap, DOMPurify, Turndown, marked, mammoth, supabase-js; all open source, self-hosted) | KES 0 |
| **Total** | **KES 0** |

## Dependencies and licences

| Library | Version | Licence | Where |
|---|---|---|---|
| Tiptap (ProseMirror) | 2.27.3 | MIT | `admin/vendor/studio-libs.js` |
| DOMPurify | 3.5.1 | MPL-2.0 or Apache-2.0 | `admin/vendor/studio-libs.js` |
| Turndown + turndown-plugin-gfm | 7.2.5 / 1.0 | MIT | `admin/vendor/studio-libs.js` |
| marked | 12.0.2 | MIT | `admin/vendor/studio-libs.js` |
| mammoth | 1.13.0 | BSD-2-Clause | `admin/vendor/mammoth.browser.min.js` (loaded only for .docx) |
| supabase-js | 2.45.4 | MIT | `admin/vendor/supabase-2.45.4.min.js` |
| sharp (publisher only, installed in GitHub Actions) | 0.33.5 | Apache-2.0 | not in the repository |

## Deployment record (3 December 2026)

| Item | Value |
|---|---|
| Production before the Studio | commit `7376043853d397b5ac963bcad2e0c55273fd9ca2` |
| Backup tag (on GitHub) | `backup/pre-editorial-studio-2026-12-03` |
| Offline backup | `backups/immanews-production-pre-cms-2026-12-03.bundle` (18 MB, a complete copy of the repository; kept outside the repository) |
| Merged to `main` (fast-forward, approved by the editor-in-chief) | commit `ad43277` |
| Public pages changed by the merge | None except `robots.txt` (adds `Disallow: /admin/`). Every article and section page builds identically. |
| Security state at deployment | The Studio tables and the `cms-publish` function did not exist yet, so nothing privileged could run; no drafts, articles or credentials were in the repository. |

### Rolling back the Studio
Either of these restores the site exactly as it was before the Studio:

1. **Revert (keeps history):** `git checkout main`, then `git revert --no-edit 7376043..ad43277`, then `git push origin main`.
2. **Restore the backup tag's files:** `git checkout backup/pre-editorial-studio-2026-12-03 -- .`, then commit and push.

Then, if wanted: delete the `cms-publish` Edge Function and the `CMS_GITHUB_TOKEN` secret in Supabase, delete the `CMS_PUBLISH_KEY` secret in GitHub, and revoke the GitHub token. The Studio tables can stay (they are private) or be dropped. Articles published from the Studio are files in `content/articles/`; remove them and rebuild to take them off the site.

From the offline bundle (if GitHub were unavailable): `git clone immanews-production-pre-cms-2026-12-03.bundle immanews-restore`.

## Deployment steps (for future reference)
1. Back up the live site: tag the current `main` (for example `backup/pre-editorial-studio-YYYY-MM-DD`) and push the tag.
2. Fast-forward `main` to `feature/imma-editorial-studio` and push. This adds `/admin/`, the publisher workflow and the build hooks; **no public page changes** (verified: every article page builds identically).
3. Complete the one-time setup in `CMS-SECURITY.md`.
4. Run the live acceptance test with the labelled test article, then unpublish it.

To roll back: `git checkout backup/pre-editorial-studio-YYYY-MM-DD -- .`, commit and push (or revert the merge). Published Studio articles live in `content/articles/`, so remove those files too if you want them gone from the site.
