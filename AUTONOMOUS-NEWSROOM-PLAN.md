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
