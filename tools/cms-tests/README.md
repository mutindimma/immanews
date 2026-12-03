# Editorial Studio tests

Developer tests. Nothing here is used by the live site.

| File | What it checks |
|---|---|
| `db.mjs` + `prelude.sql` | 42 database checks of `supabase/cms.sql` on a real Postgres (PGlite in memory): access control, MFA requirement, versions and conflicts, approval rules, image licences, duplicate publish protection, publisher key, unpublish, failure, restore, trash, export. |
| `shim.mjs` | A local stand-in for Supabase (REST, storage, auth user, the `cms-publish` function) backed by PGlite. It runs the real `tools/cms_publish.js` in dry-run mode (no git push, no live check) on a copy of the site. |
| `ui.cjs` | 78 browser checks of the Studio in headless Chrome against the stand-in: sign-in gates, import, unsafe paste, uploads and licences, drafts, recovery, preview, checklist, publish, edit and republish, failure and retry, unpublish, restore, concurrent editing, network loss, layouts at 1440/1024/768/375 px. |
| `imp.cjs` | 13 checks of the import parser (template, ChatGPT-style Markdown, JSON). |
| `axe.cjs` | WCAG 2.2 AA audit (axe-core) of seven Studio screens, light and dark, desktop and phone. |

Setup (in a scratch folder, not in the repository):

```
npm i @electric-sql/pglite@0.2.17 puppeteer-core chrome-launcher sharp axe-core
node db.mjs <path-to-repo>
node shim.mjs <path-to-repo> <path-to-a-copy-of-the-site> 8094     # leave running
node ui.cjs <path-to-the-copy> <folder-for-screenshots>
node imp.cjs
node axe.cjs
```

Start every `ui.cjs` run with a fresh copy of the site and a fresh `shim.mjs` (the stand-in keeps its database in memory).
| `blocks.cjs` | Every body format and content block through import, editor, save and the site renderer (21 cases). |
| `example.cjs` | The working example in ARTICLE-IMPORT-TEMPLATE.md: all fields recognised, body unchanged after editing. |
| `ai.mjs` | 60 checks of the AI Writer (database + server logic) with simulated Gemini replies: the 14 Phase 2 scenarios (success, bad sources, duplicates, bad key, rate limits, budget, unsupported claims, unauthorised access, editing and regeneration, approval before publishing, image licences, concurrency, failures, existing functions). `node ai.mjs <repo>` |
| `ai-ui.cjs` | 22 browser checks of the AI Writer page (start shim.mjs with `SHIM_SEED=<repo>/supabase/ai-writer.sql`; Gemini is simulated). |
