# IMMA AI Newsroom — assessment and proposal

**Status: Phase 1 (assessment) of the AI Newsroom brief. No AI code has been written, no API key exists, nothing is paid for.**
Prepared 3 December 2026 on branch `feature/ai-newsroom`. Production at the time: commit `09d085f`; backup tag `backup/pre-ai-newsroom-2026-12-03` (on GitHub) plus an offline copy `backups/immanews-production-pre-ai-newsroom-2026-12-03.bundle`.

Prices and rules below were read from Google's official pages on 3 December 2026 (ai.google.dev now redirects to aistudio.google.com/docs). They change; the system will keep them in editable settings.

---

## 1. Current architecture

| Part | Today | Fit for an AI newsroom |
|---|---|---|
| Public site | Static pages on GitHub Pages, built by `tools/build_articles.js` | Good. Fast, free, secure. Unchanged by this work. |
| Articles | 21 earlier stories in `news.js`; 3 Studio stories in `content/articles/*.json` (one file each) | One-file-per-story scales to roughly 10,000 articles. `news.js` should be retired by the approved migration. |
| Editorial Studio (`/admin/`) | Live since today. Google sign-in + authenticator, private drafts in Supabase, checklist, approval, verified publishing via GitHub Actions | The natural home for AI drafts: same sign-in, same approval and publishing. |
| Backend | Supabase free plan (database, storage, one Edge Function) | Adequate. AI calls run in an Edge Function so the key never reaches a browser. |
| Scheduler | GitHub Actions (free for a public repository) | Adequate. Timers can run 5–15+ minutes late. |
| Images | Published copies in the repository (`/images/stories`) | Fine for about 3,000 illustrated stories (1 GB site limit). Object storage later (needs approval). |

**Outstanding before this work should go live:** the Studio's own live test (edit, republish, unpublish) and the migration of the 21 earlier articles. Both are short and should come first.

## 2. Recommended architecture: an "AI Newsroom" section inside the Editorial Studio

Not a second admin system. One sign-in, one approval checklist, one publishing pipeline.

```
GitHub Actions timer (06:00 09:00 12:00 15:00 18:00 21:00 EAT)
        │  (a private key, no AI key)
        ▼
Supabase Edge Function "ai-newsroom"  ← also called by the Studio's "Generate draft" button (admin + authenticator)
   ├─ reads the approved source registry (RSS feeds / official pages you approve)
   ├─ removes duplicates (headline, link and event similarity against all stories and drafts)
   ├─ asks Gemini (via a provider adapter) for: triage → draft (structured JSON) → claim check
   ├─ records tokens, estimated cost and errors; stops at the budget limit
   └─ saves results as PRIVATE DRAFTS in the Studio database (never published)
        ▼
Editor-in-chief in the Studio: source review → edit → photo + licence → checklist → approve → publish
```

Key points:
- **The Gemini key is stored once, as a Supabase Edge Function secret** (`GEMINI_API_KEY`), not in GitHub. Only the server function uses it. (The instructions you received said GitHub secrets; that works only for GitHub's automated jobs, not for the Studio's "Generate" button, and would put the key in two places.)
- **Provider adapter:** one small module per AI provider (`gemini` first; `openai` and `anthropic` later) behind the same "generate / check" interface, with model names and prices in settings.
- **Nothing publishes automatically.** AI drafts follow the lifecycle *Discovered → Researching → Draft generated → Fact review → Image review → Editorial review*, then the Studio's existing *Approved → Scheduled → Published*. Also *Rejected, Archived, Correction required, Generation failed*.

### What Google Search grounding can and cannot do (important)
Google's terms for "Grounding with Google Search" allow grounded results to be shown **only to the person who asked, with Google's search suggestions, unmodified**, and forbid caching, syndicating, modifying or interspersing them. Publishing grounded text as articles would breach those terms.
**Recommendation:** use grounding only as a private research panel for you in the Studio (shown as Google requires). Articles are written from source documents the system fetches itself (approved RSS feeds and official pages), with every claim tied to those sources.

## 3. Services and accounts needed

| Service | Purpose | Account |
|---|---|---|
| Google AI Studio / Gemini API | Text generation | Your Google account; an API key in a dedicated "IMMA Media" project. **Paid tier needs a Google Cloud billing account with a card.** |
| Supabase (existing) | Drafts, settings, usage records, the AI Edge Function | Existing |
| GitHub (existing) | Timer, publishing | Existing |
| Optional later: Cloudflare R2 or similar | Image storage beyond ~3,000 stories | Not now (needs approval) |

## 4. Estimated costs (USD, converted at an editable rate; KSh 129 = USD 1 assumed)

Gemini models as listed by Google on 3 Dec 2026 (paid tier, per 1 million tokens):

| Model | Input | Output | Note |
|---|---|---|---|
| gemini-3.5-flash-lite (stable) | $0.30 | $2.50 | **Recommended default** |
| gemini-3.8-flash (stable) | $0.75 → **$1.50 from 1 Jan 2027** | $3.75 → **$7.50 from 1 Jan 2027** | For occasional long features only |
| gemini-2.5-flash | deprecated (requests are re-routed) | | Do not use |

Grounding (paid tier only): 5,000 searches a month free, then $14 per 1,000 searches, charged per search the model runs.

Estimated cost per finished draft with 3.5 Flash-Lite (triage share + writing + claim check), about **USD 0.02 (≈ KSh 2.5)**:

| Drafts per day | Per month | Estimated cost / month |
|---|---|---|
| 5 | 150 | ≈ USD 3.3 (≈ KSh 430) |
| 10 | 300 | ≈ USD 6 (≈ KSh 780) |
| 20 (your maximum) | 600 | ≈ USD 11.5 (≈ KSh 1,500) |
| 20 on 3.8 Flash after 1 Jan 2027 | 600 | ≈ USD 40 (≈ KSh 5,200): **over budget** |

These are **estimates**: "thinking" tokens and source length vary, and Google's bill is the final word. Everything else stays **KSh 0/month** (Supabase free, GitHub free).

**Spending cap:** Google does not document a cap you can set yourself (Tier 1 accounts have a fixed $250 billing-tier cap, far above your budget). The Newsroom will enforce your KSh 2,000 limit itself (warnings at 50/75/90 %, automatic suspension at 100 %, counting requests in progress). A Google Cloud budget alert can be added, but it only sends emails.

**Free tier option:** KSh 0, but Google states free-tier prompts and outputs are used to improve its products and may be read by human reviewers (that includes your unpublished drafts), lower limits, and no grounding. Suitable only for testing with public material.

## 5. Proposed data structure (Supabase; all private, row-level security as in the Studio)

| Table | Contents |
|---|---|
| `cms_articles` (existing) | AI drafts become ordinary Studio drafts; `doc.ai` holds model, tokens, cost, sources, claim map, verification results, social captions, AI status |
| `ai_sources` | The editable source registry: name, site, feed URL, coverage, category, type, reliability, usage permission, active, last success, last error |
| `ai_discoveries` | Items found by discovery: source, link, title, published time, event key, duplicate-of, decision (drafted / skipped / rejected) and reason |
| `ai_runs` | Every AI request: purpose, model, input/output/thinking tokens, searches, estimated USD, duration, result, error |
| `ai_settings` | Automation on/off, schedule, daily targets per category, max drafts per day (initially 5), max tokens per article, max retries, budget, exchange rate, model prices, editorial instructions |

Article fields requested in the brief map onto the existing Studio model (headline, subtitle, excerpt, pillar, category, subcategory, author/desk, slug, body, tags, SEO, canonical, image with licence fields, sources, timestamps), plus `doc.ai.*` for AI-specific data. Public URLs and templates are unchanged.

## 6. Security approach
- Gemini key only in Supabase secrets; never in the repository, the browser or GitHub logs.
- Generation is allowed only for an administrator with authenticator code (manual) or the timer's private key (scheduled), with per-day and per-run limits.
- **External content is treated as data, never instructions:** source text is passed in clearly delimited form, the model must answer in a fixed JSON schema, the output is validated and cleaned (no HTML), and instructions inside sources are ignored by design.
- Drafts stay in the private database; only the existing publisher writes public files, and only for approved articles.
- Editorial safeguards built in: no fabricated quotes, sources or interviews (quotes must match source text exactly or are removed); claims mapped to sources; high-risk topics (allegations, crime, health, finance, elections) flagged for manual verification; **war and armed-conflict stories are excluded at discovery**, in line with your standing rule.

## 7. Roadmap (each phase ends with your review)
1. **Assessment** (this document).
2. **Gemini integration:** database tables, the Edge Function with the Gemini adapter, manual "Generate draft" form in the Studio, structured output, token and cost tracking, then five unpublished test drafts on topics you choose.
3. **Newsroom dashboard:** queue, AI statuses, source review panel, section regeneration, approve/reject.
4. **Discovery:** source registry (each feed checked for access and terms), duplicate detection, the timer, the claim checker.
5. **Media and costs:** image suggestions only from licensed sources (never auto-downloaded from news sites), cost dashboard, budget enforcement.
6. **Testing and deployment** with a rollback plan.

## 8. Files to be created or changed
**New:** `supabase/ai-newsroom.sql`, `supabase/functions/ai-newsroom/index.ts` (with `providers/gemini.ts`), `.github/workflows/ai-discovery.yml`, `admin/newsroom.js`, `AI-NEWSROOM-README.md`, `AI-NEWSROOM-USER-GUIDE.md`, tests under `tools/ai-tests/`.
**Small changes:** `admin/studio.js` (menu entries), `admin/studio.css`.
**Not touched:** public page templates, `news.js`, existing articles, design, navigation, adverts, Business Directory, SEO set-up.

## 9. Risks and limitations
- **Accuracy:** AI drafts can contain errors even with sources. A second AI pass is not independent verification; your checklist remains the safeguard.
- **Workload:** 20 drafts a day is a lot for one editor to verify properly. Start at 5.
- **Source terms:** some outlets forbid reuse of their text; each source's terms must be checked before activation, and articles must be original syntheses, not rewrites.
- **Grounding terms** (section 2) and the free tier's data use (section 4).
- **Cost** can exceed estimates; internal limits reduce but cannot remove that risk. The 3.8 Flash price doubles on 1 Jan 2027.
- **Timers** may run late; GitHub disables scheduled jobs in repositories with no activity for 60 days (not likely here).
- **Supabase free plan:** Edge Functions have per-request time limits, so long features are generated in steps.
- **Scale:** beyond about 10,000 articles the full-site rebuild will need incremental builds; beyond about 3,000 illustrated stories images should move to object storage.

## 10. What can be built at no monthly cost
Everything except the Gemini calls themselves:
- the Newsroom screens;
- the source registry;
- RSS discovery and duplicate detection;
- the editorial queue and statuses;
- cost and usage tracking;
- budget enforcement;
- the claim-to-source checker for numbers, dates and quotes;
- the timer;
- the documentation.

The free Gemini tier can also be used for testing, with the data-use caveat above.

## Decisions needed
1. Approve the architecture: inside the Studio, with the key stored in Supabase rather than GitHub.
2. Paid Gemini tier (card required; about KSh 430–1,500 a month on 3.5 Flash-Lite), or the free tier for testing first.
3. Starting volume: 5 drafts a day is recommended.
4. Grounding: a private research panel only (paid tier), or not at all.
