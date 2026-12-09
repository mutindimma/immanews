# IMMA News autonomous newsroom: inspection, architecture and plan

Prepared 8 December 2026 on branch `feature/autonomous-newsroom`. **Nothing has been built or changed in production yet.**

**Backup:**
- tag `backup/pre-autonomous-2026-12-08-1458Z` (production `4ff06fd`);
- offline copy `backups/immanews-production-pre-autonomous-2026-12-08-1458Z.bundle`, 24 MB, checked.

## 1. What already exists (inspected)

| Part | Status | Reuse |
|---|---|---|
| News Intelligence Centre: 37 approved feeds, collection every 5 minutes by the database scheduler (pg_cron + pg_net) | Live, about 430 headlines a day | Story discovery as it is |
| Same-event grouping (trigram clusters), Kenya relevance, priority score, breaking flag, conflict flag, feed health (last success, errors) | Live | Story selection and feed health |
| Editorial Studio: articles, revisions, approval checklist, image licence rules, audit log | Live | Unchanged; autonomous articles use the same records |
| Publisher: GitHub Actions, one publish at a time, builds the site (pages, sections, homepage, RSS, sitemaps, structured data, related articles), verifies the live page | Live | Unchanged, plus a server-side way to request it |
| AI Writer (Gemini 3.5 Flash-Lite): budget reservation, daily limit, duplicate guard, source reading, output checks | Live; 4 drafts so far at about KSh 0.65 each | The writing step |
| Free photos from Wikimedia Commons with the licence filled in | Live (manual) | Automatic photo selection |
| Today in History, Before They Became Famous | Live, with their own pipeline | Left alone; the newsroom must not duplicate them |
| Collections "Nairobi Watch" and "Road to 2027" | **Do not exist** in the code or database | Decision needed (section 6) |
| Vault (encrypted server secrets) | Installed | Holds the worker's secret |

## 2. Architecture

Everything runs on what you already have (Supabase, GitHub, Gemini), so **no new paid services**. It keeps working with your computer off.

```
pg_cron (every 5 min) ─► newsroom_tick()  [database: picks due work, enforces limits, locks]
                              │  pg_net + secret from vault
                              ▼
                    Edge Function "newsroom-worker"  (one step of one story per call, < 150 s)
   select ─► research ─► write ─► illustrate ─► validate ─┬─► PASS  ─► publish request ─► GitHub publisher ─► live check
                                   ▲                       ├─► RETRY ─┘ (fix and validate again, limited)
                                   └───────────────────────┴─► HOLD  (private, with the reason; you may be notified)
```

- **Job queue (`newsroom_jobs`).** It holds each story's stage, attempts, a lease (so an interrupted step is picked up again after a timeout), and the evidence and verdicts.
- **Audit trail (`newsroom_events`).** Every step is recorded, with tokens and cost.
- **Modes:**
  - **Manual:** the pipeline is off.
  - **AI-Assisted:** it runs up to a validated private draft and you publish.
  - **Autonomous:** articles that PASS are published without you.

  There's a global pause switch, an on/off switch per category, and daily and per-category limits.

## 3. The pipeline, step by step

1. **Selection.** This step is deterministic, not AI judgement. A cluster qualifies when:
   - it has high priority, is recent, and is relevant to Kenya, Africa or IMMA's audience;
   - it isn't flagged as conflict;
   - it is covered by at least 2 independent outlets, **or** 1 primary official source (government, Central Bank, WHO, UN and similar);
   - it isn't already covered on IMMA News (trigram match against published headlines and recorded clusters);
   - it is within the category quotas and publishing interval.
2. **Research.** The step reads the cluster's articles and official sources, publicly accessible pages only, with no paywall bypass. Pages that refuse are skipped. The text is stored as evidence, and feed text is treated as data, never as instructions.
3. **Writing.** Gemini writes from the evidence in IMMA's voice and fills in every field: headline, subtitle, excerpt, body, pillar, category, subcategory, tags, slug, SEO title, meta and social descriptions, sources and image search terms. Reading time and dates are computed by code.
4. **Photo.** Automatic selection, in this order:
   1. Wikimedia Commons, then Openverse (both free, no key needed). Only public domain, CC0, CC BY and CC BY-SA, with a recorded author. Files that Commons marks as showing identifiable people are skipped automatically.
   2. Otherwise, an **IMMA News category graphic** (navy and yellow, owned by IMMA, labelled as a graphic).

   No AI-generated "news photos", ever. Unsplash and Pexels can come later; they need free accounts and API keys.
5. **Validation.** These are deterministic code checks wherever possible:
   - **Facts:** every number, date, amount and quotation in the draft must appear in at least one retrieved source. Names must appear in the sources.
   - **Conflicting figures** across sources mean HOLD.
   - **Originality:** limits on how many 8-word sequences the draft shares with each source, and on headline similarity.
   - **Duplicates:** no existing article on the same event.
   - **Risk screen:** accusations, crime, courts, elections, health claims, named private individuals and minors need at least 2 credible independent sources with attribution, or they HOLD. War and conflict stories are excluded.
   - **Also checked:** category validity, SEO completeness, links working, formatting, photo licence complete, no unsafe code.
   - **Outcome:** PASS, RETRY (with the specific problems sent back to the writer, at most 2 times), or HOLD (with the reason).
6. **Publication (Autonomous mode).** Through the existing publisher, so the same build, tests and live-page check apply.
   - A new server-only database function requests publication, only for a job whose validation is recorded as PASS.
   - It keeps a publication lock and duplicate prevention.
   - An unpublish path is available for rollback.
   - Login protection for people is unchanged, and no key ever reaches a browser.
7. **After publication (later phase).** Developing-story updates with correction notices and revision history, plus broken link and image checks.

## 4. Honest limits and risks

- **"Verified" means checked against the retrieved sources, not proven true.** If several outlets carry the same error, the checks pass. Subtle misreadings (who said what, the wrong context) can slip through, because only numbers, dates, quotes and names are checked by code.
- **Legal exposure is yours as publisher.** That includes defamation and Kenya's law on false publication (the Computer Misuse and Cybercrimes Act). This is why high-risk topics HOLD by default and why I recommend a dry run and a narrow start.
- **Some outlets block automated reading or are paywalled.** Those stories are skipped, so coverage will lean towards official and open sources.
- **Photos.** Many news events have no suitable free photo, so many articles will use the IMMA category graphic.
- **Limits of the free tools:**
  - each server step must finish within about 150 seconds;
  - the scheduler runs every 5 minutes, so a story takes roughly 15 to 40 minutes from discovery to live;
  - publishing takes 2 to 4 minutes per article.
- **Quality varies.** Gemini Flash-Lite is cheap and fast; for harder stories, a stronger model can be set per category at a higher cost.

## 5. Estimated monthly costs

| Volume | Gemini (est.) | Other |
|---|---|---|
| 5 articles a day | about KSh 300–450 | KSh 0 (Supabase Free, GitHub Actions free for public repositories, free photo sources) |
| 18 a day | about KSh 1,100–1,600 | KSh 0 |
| 30 a day | about KSh 1,800–2,700 | KSh 0; **above the current KSh 2,000 budget** |

These assume about 10,000 input and 3,000 output tokens per article, including one retry and an AI review pass, at today's prices. The budget stops paid processing at the limit, with a daily limit as well, and the Google cap ($15) is a second stop.

## 6. Decisions needed before building

1. **Launch scope for autonomous publishing.** Recommended: start with official and low-risk news (government and institutional announcements, Business, Health from official sources, Sports, Technology). Politics, elections, crime and courts stay on hold for review until the dry run shows quality.
2. **Dry-run length.** The pipeline runs fully but publishes nothing, and you get a report. Recommended: 5 days.
3. **War and conflict stories.** Your earlier rule excludes them, but a Ukraine story was published recently. Should autonomous mode keep excluding them?
4. **Nairobi Watch and Road to 2027.** They don't exist yet. They could be created as collections (tagged articles with their own listing pages) without changing the navigation.

**Notifications.** GitHub can email you for free via an issue in your repository. That needs one more permission ("Issues: write") on the existing GitHub token. Otherwise, alerts appear only in the Control Centre.

## 7. Phases

| Phase | What | Done when |
|---|---|---|
| A. Foundation | Tables, scheduler, worker, selection, research, writing, automatic photos, validation, Control Centre (status, queue, held items, feed health, costs, controls, audit trail), AI-Assisted mode | Tested locally end to end with simulated feeds and Gemini, including duplicates, wrong sources, missing photos, API failures, budget exhaustion and rollback |
| B. Dry run in production | AI-Assisted mode only: real feeds, real Gemini, private results with PASS or HOLD verdicts | You've reviewed the dry-run report |
| C. Autonomous publishing | Server-side publication, locks, rollback, notifications, daily summary; switched on for the approved categories | Live checks of the first autonomous articles |
| D. After publication, then scaling | Developing stories, corrections, link and image checks; gradual increase towards 18–30 a day | Monitored |

## 8. Phase A results (9 December 2026, branch only, nothing in production)

**Your decisions:**
1. Low-risk categories publish on their own first.
2. A 5-day dry run.
3. War and conflict stories stay excluded.
4. Nairobi Watch and Road to 2027 are created.

**What was built:**

| Part | Files |
|---|---|
| Database: modes, global pause, category controls, limits, job queue with leases, audit trail, fixed-rule story selection, daily and monthly budget, automated publication through the normal publisher, schedule, Control Centre status and controls | `supabase/newsroom.sql`, `supabase/newsroom-setup.sql` |
| Worker: research, writing, free photo or IMMA graphic, checks, saving, publication and follow-up | `supabase/functions/newsroom-worker/` (index.ts, newsroom.js, validate.js, writer.js, taxonomy.js) |
| 22 IMMA category graphics (navy and yellow, labelled "IMMA News graphic") | `images/newsroom/*.jpg`, `tools/make-newsroom-graphics.js` |
| Collections Nairobi Watch and Road to 2027: listing pages (only once they have articles), "Part of …" on articles, sitemap entries, no menu changes | `tools/build_articles.js`, `tools/cms_publish.js`, Studio Details tab |
| AI Newsroom Control Centre in the Studio | `admin/newsroom.js` |

**Tests, all with outside services simulated (no real API, nothing spent):**

| Suite | Result |
|---|---|
| `newsroom.mjs` | **56 of 56** |
| `newsroom-ui.cjs` (Control Centre in a browser) | **16 of 16** |
| Existing suites | database 42 of 42, AI Writer 60 of 60, Studio 76 of 78 (the 2 failures are older test-environment issues) |

What the newsroom tests cover:
- **The full chain:** feeds, selection, research, writing, photo, category, checks, publication.
- **Selection:**
  - a weak single outlet, conflict stories, stories already covered and old stories are all skipped;
  - the same story can't be queued twice.
- **Checks:**
  - an invented figure triggers a RETRY and a fixed rewrite;
  - unreadable sources hold the story before any AI cost;
  - an election story is held;
  - Politics is never published automatically.
- **Photos:** a non-commercial photo is skipped; with no free photo, the IMMA graphic is used.
- **Failures:**
  - an AI outage is retried, then marked failed;
  - when the budget runs out, no AI call is made;
  - leases stop two workers taking the same step;
  - an interrupted step is resumed.
- **Publishing:**
  - one publication at a time, with the interval respected;
  - an editor can unpublish an automatic article (rollback).
- **Security:** visitors and non-editors are refused, and the worker-only functions can't be called by editors.

**Not built yet (later phases):**
- email alerts;
- the daily summary;
- monitoring after publication (developing stories, corrections, link and image checks);
- Unsplash and Pexels (they need API keys).

**Not tested yet:** real feeds, real pages, real Gemini and real Commons, Openverse and GitHub. That is what the 5-day dry run (Phase B) is for.

## 9. Phase B: installing for the dry run (each step needs your approval)

| Step | What | Affects the live site? | Undo |
|---|---|---|---|
| 1 | Supabase backup of the Studio and newsroom tables (like migration Stage 1) | No | Drop the backup |
| 2 | Run `supabase/newsroom.sql` (new tables and functions only) | No | Drop the new objects |
| 3 | Deploy the `newsroom-worker` function (Verify JWT off) | No | Delete the function |
| 4 | Merge the branch: Studio page, graphics, collections, publisher field | Studio only; public pages unchanged until a collection is used | Revert the merge |
| 5 | Run `supabase/newsroom-setup.sql` (vault key, worker address, 5-minute schedule; stays Manual and paused) | No | Remove the schedule |
| 6 | You switch the Control Centre to **AI-Assisted** and press **Resume**: real stories become private drafts or holds, and nothing is published | No | Pause or set Manual |
| 7 | After 5 days: a dry-run report (quality, holds, costs). Then, with your approval, **Fully Autonomous** for the allowed categories | Yes, from then on | Pause or set Manual |

**Credentials:** none new. The worker uses the existing `GEMINI_API_KEY` and `CMS_GITHUB_TOKEN`, and its own key is created inside the vault. Email alerts would later need the "Issues: write" permission added to the GitHub token.

**Estimated monthly cost:**
- at 5 articles a day: about KSh 300–450 for Gemini, plus nothing else;
- the dry run itself: about KSh 60–100 in total.

## 10. Phase B log

**Step 1: Supabase backup.** Completed 9 December 2026 and verified.
- Ran `supabase/newsroom-0-backup.sql` on the production project, creating schema `cms_backup_20261209`.

  | Item | Live | Backup |
  |---|---|---|
  | Articles | 16 | 16 |
  | Published | 12 | 12 |
  | Media | 18 | 18 |
  | Revisions | 34 | 34 |
  | Publish jobs | 19 | 19 |
  | Activity | 95 | 95 |
  | AI requests | 5 | 5 |
  | Feeds | 40 | 40 |
  | Stored images | 18 | 18 |
  | Scheduled jobs | 1 | 1 |

- 49 function definitions and 28 access rules saved.
- All 17 backup tables are locked (RLS on). Visitors and signed-in users have no access to the schema.
- The 12 published articles are unchanged.
- Supabase's "tables without RLS" warning appeared; we chose "Run without RLS" because the script locks its own tables, which the check confirmed.
- Undo: `drop schema cms_backup_20261209 cascade;`

**Pre-check for step 2 (read-only):**
- no newsroom objects yet;
- pg_trgm and pgcrypto are installed (in the `extensions` schema);
- pg_net and the vault are present;
- the feed tables have every column the newsroom uses;
- `ai_finish` exists.

**Step 2: newsroom database part.** Completed 9 December 2026 and verified.
- Ran `supabase/newsroom.sql` (commit 6bcd3e4, exactly as tested) on production. Result: "Success. No rows returned", after the expected "destructive operations" warning.
- Installed:
  - 3 tables (`newsroom_settings`, `newsroom_jobs`, `newsroom_events`), all locked;
  - 18 functions.
- State: **Manual, paused**, target 5 a day, KSh 100 daily budget, conflict stories excluded.
  - Automatic publication allowed for: Business, Sports, Technology, Health, Kenya, Nairobi, Africa, International. Health, Kenya, Nairobi, Africa and International need an official source.
  - Held: Politics.
  - Not scheduled; no stories.
- Permissions:
  - worker-only functions are refused to visitors and editors, and allowed to the server;
  - from outside, a visitor got 403 "Please sign in." on status, settings and actions, and 401 on the schedule, the publish request and all three tables.
- The 12 published articles are unchanged.
- Undo: `supabase/newsroom-rollback.sql`.

**Step 3: newsroom worker.** Deployed 9 December 2026 and verified.
- Edge Function `newsroom-worker` was deployed from the dashboard editor. Its 5 files (`index.ts`, `newsroom.js`, `validate.js`, `writer.js`, `taxonomy.js`) were loaded from commit d45b079, and each was checked by length and hash before deploying.
- "Verify JWT with legacy secret" is turned **off**, and it is still off after a reload. The worker authorises callers itself with the vault key.
- Checks from outside:
  - GET: 405;
  - no or malformed job: 400 "Bad request";
  - valid job with no key, a wrong key or a login token: 403 "Not authorised".

  All of these are refused before any database work or AI call.
- The vault key doesn't exist until step 5, so nothing can drive the worker yet.
- Undo: delete `newsroom-worker` under Supabase → Edge Functions.

**Step 4: merge into main.** Completed 9 December 2026 and verified.
- Merge commit `15bc31e` (main had been at `95d652c`; there were no conflicts). GitHub "pages build and deployment" finished with success.
- Live checks:
  - all 22 `/images/newsroom/*.jpg` graphics return 200 image/jpeg;
  - `/admin/newsroom.js` is identical to the branch;
  - `studio.js` has the "AI Newsroom" menu entry;
  - the homepage, the admin page, the sitemap and an existing article return 200;
  - no collection pages yet (no article is assigned to a collection);
  - a visitor opening `/admin/#/newsroom` sees only the sign-in page.
- Undo: revert `15bc31e` on main.

**Step 5: schedule connected.** Completed 9 December 2026 and verified.
- Ran `supabase/newsroom-setup.sql` (commit dc663b5, checksum matched). Result: "worker key in vault: true | worker address set: true | scheduled: true | mode: manual (paused)".
- First `newsroom-tick` run at 10:05 UTC succeeded and did nothing, as expected while paused:
  - 0 jobs and 0 events;
  - 0 web calls to the worker;
  - AI requests still 5;
  - published articles still 12.
- A wrong key is still refused by the worker (403).
- Undo: `select cron.unschedule('newsroom-tick');`

**Next (the user's step):** in the Studio, open AI Newsroom, choose AI-Assisted and press Resume. That starts the 5-day dry run, in which nothing is published. After the 5 days: the dry-run report, then a decision on autonomous mode.

## 11. Dry run (AI-Assisted, nothing published)

**Started 9 December 2026, about 10:07 UTC**, by the user in the Control Centre. It ends 14 December 2026.

**First 15 minutes:**
- 10:10: selection picked 5 stories (priorities 82–91; Business and Kenya). The worker authenticated with the vault key, and every reply was HTTP 200.
- **4 of 5 were held at research**, all because the sources couldn't be read (0–1 readable, where 2 outlets or 1 official source are needed):
  - 34 motorists arrested in traffic crackdown;
  - KPC first crude oil offloading at KPRL;
  - Government spends Sh72 of every Sh100 on debt;
  - CJ advocates criminal justice law reforms.

  That is the correct, safe behaviour.
- 10:15: "Kenya signs extradition treaty with India" was researched (2 readable sources).
- 10:20: the same story was written on attempt 1 with gemini-3.5-flash-lite: 4,314 input and 1,623 output tokens, about $0.0054 (about KSh 0.70).
- Published articles: still 12.

**Watch in the report:** the source-readability hold rate. Many Kenyan outlet pages may block server fetches or be paywalled, which would limit how many drafts reach "ready". Group the held stories by outlet before deciding whether to add readable official or wire sources. Never bypass paywalls.

## 12. Autonomous mode and the first improvement

**10:30 UTC, 9 December 2026:** the user switched the Control Centre to **Autonomous** themselves, ending the dry run early. At 10:31 they approved and published the held extradition draft by hand.

**Diagnosis of the first holds:**
- Capital FM refuses server readers (HTTP 403).
- kenyanews.go.ke and KBC timed out at 12 seconds.
- The extradition draft was held for "convicted" before its fixable problems were rewritten:
  - a quote that isn't word for word in the sources;
  - names that aren't in the sources;
  - 6% overlap with the Nation story.

**Worker update, commit e9fae36,** deployed at about 10:47 UTC and verified.
- **Source reading:**
  - outlets are read in parallel;
  - each gets 25 seconds and one more try on a timeout or 5xx error;
  - tracking parameters are removed from links;
  - a site that refuses is never fetched another way. Its own RSS text (400+ characters) may stand in, labelled for the writer and never counted as an official source.
- **Rewrite before hold:** a draft with fixable (RETRY) problems is rewritten before it is held. The hold note lists anything still failing.
- **Tests:** newsroom 61/61, AI Writer 60/60.
- **After deploying:** Verify JWT is still off, and calls with no key or a wrong key get 403.
- **Next selection:** about 11:10 UTC. The 5 already-held stories are not re-run automatically; the Control Centre's Retry button re-runs them.
- **Undo:** redeploy the worker files from commit dc663b5.

## 13. Full autonomy (9 Dec 2026, approved: "Use recommendations")

Applied in production at about 19:20 UTC with `supabase/newsroom-2-autonomy.sql` (commit 340e10c). Undo: `supabase/newsroom-2-autonomy-rollback.sql` (tested locally: apply, undo, re-apply).

1. **Daily target counts real stories.** The target of 5 counts stories published today plus those still on their way. Held, failed and skipped stories no longer use it up. All picks are capped at max(4 x target, 20) a day, and the KSh 100 daily AI budget still applies.
2. **Two readable outlets are enough outside Health.** `official_only_categories` is now `{Health}`. Kenya, Nairobi, Africa and International publish when two independent outlets were read. Every other check is unchanged.
3. **Legal holds unchanged:** Politics, elections, crime/courts/accusations, sensitive personal details, war.
4. **Feeds.** Candidates were tested from Supabase's servers (net.http_get), and article pages were tested with the worker's own reader. Added (enabled, licence fields copied from the same publisher's existing feed):
   - The Standard — Business
   - The Standard — Sports
   - The EastAfrican (feed readable; its article pages return HTTP 403, so its own RSS text is used as feed-only evidence)
   - Not usable (404): The Star, Citizen Digital, Kenyans.co.ke Business, Treasury, Ministry of Health. People Daily's feed was empty.
   - KNA pages were readable at the time of the test; KBC article pages still time out.
5. Tests: newsroom.mjs 64/64 (3 new "Daily target" tests).
6. First result: selection run at 19:30 UTC picked 4 stories (90 eligible clusters waiting).
7. 19:35 UTC: 3 of the 4 picks were held. Each was a Capital FM story plus an AllAfrica reprint of it (one real outlet), and Capital answers HTTP 403. With the user's approval, the 3 Capital FM feeds were turned off and their 67 unused items from the last 48 hours archived. Enabled feeds: 37. Undo:
   `update public.intel_sources set enabled = true where publisher = 'Capital Group';`
   `update public.intel_items set status = 'new' where status = 'archived' and source_id in (select id from public.intel_sources where publisher = 'Capital Group') and published_at > timestamptz '2026-12-07 19:00+00';`
