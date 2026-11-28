# Today in History — daily edition guide

*The past is never forgotten.* A daily History & Heritage edition at
`/history/today-in-history/<slug>/`, with an archive at `/history/today-in-history/` and a band on the homepage.

## How it works
- **Content lives in Supabase**, table `public.history_editions` (`supabase/history.sql`; checks in `supabase/history-tests.sql`).
  Readers, and the site builder, only ever receive editions that are **published** *and* whose date has arrived in **Nairobi time**.
  Drafts and future (scheduled) editions stay private.
- **Admin:** `history-admin.html` (administrators only). Create an edition, add sections and events, image credits and sources,
  then preview. Set **Status = published** to publish; with a future date it is scheduled.
- **Static pages are built automatically:** the GitHub Action `.github/workflows/today-in-history.yml` runs every 3 hours
  (including 00:05 Nairobi time), fetches the published editions and pushes any changes. To do it at once by hand, run

      node tools/fetch_history.js

  then commit and push. Until then the homepage band and `/history/today-in-history/edition.html?s=<slug>` already show it live,
  and the 404 page forwards the edition's address there.

## Sections (each one is hidden when it has no events)
`lead` (lead historical story, with optional label such as "Africa on this day"), `kenya`, `africa`, `world`, `born`,
`remembering`, `didyouknow`, then the closing words and **Sources and historical references**.
Each event: year, title, text (paragraphs; links as `[text](https://…)`), country, topic, optional image.

## Editorial rules
- Every event must come from a published source listed in the edition. Do not invent events, dates, quotes or figures.
- Images: only files whose rights are verified. Record creator, source page, copyright status/licence and alt text for each.
  Do not use Getty Images or other agency photographs, or images whose licence is unclear.
- Nothing is generated automatically: if no edition is published for a day, the homepage shows the latest edition with its own date.
- Prefer lesser-known Kenyan and African history.

## Local preview of a draft
Save the draft as `drafts/history/<date>.json` (git-ignored) and run `IMMA_DRAFTS=1 node tools/build_articles.js` in a copy of the site.
