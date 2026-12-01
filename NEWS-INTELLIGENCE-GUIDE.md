# News Intelligence Centre and RSS feeds

## What it is

- **`/news-intel.html`**: a private newsroom dashboard. It shows stories discovered from verified RSS feeds, and editors use it to triage, research and draft. Only administrators can use it (`profiles.role = 'admin'`). Every table and function checks `public.is_admin()` on the server, and the page is `noindex` and listed in `robots.txt`.
- **`/rss/`**: the public "Follow IMMA News" page.
- **`/feed.xml`** and **`/rss/*.xml`**: IMMA News' own outgoing feeds.

Nothing is ever republished automatically. Incoming stories are leads for research. IMMA articles are written by IMMA editors, approved by an administrator, and then published through the normal publishing step.

## How collection works (no extra servers, no secret keys)

Collection runs entirely inside the existing Supabase project, in the database:

| Piece | What it does |
|---|---|
| `pg_cron` job `intel-ingest` | Runs `public.intel_run()` every 5 minutes. |
| `intel_dispatch()` | Sends requests for sources that are due. Each source has its own interval (default 15 minutes, minimum 15). At most 25 requests go out per run, and only one per website. Requests carry `If-None-Match`/`If-Modified-Since`, so unchanged feeds answer `304` and nothing is downloaded. |
| `pg_net` | Makes the HTTP request from Supabase's server, so the browser never fetches feeds. |
| `intel_collect()` | Reads the responses and parses RSS 2.0, RSS 1.0 (RDF) and Atom in Postgres. Failures back off exponentially (×2 each time, up to once a day). |
| `intel_ingest()` | Removes duplicates using the normalised link (lower-case host; tracking parameters and fragments removed) and the same headline from the same source within a week. It stores plain text only, with all HTML removed, and keeps a summary only if the source's licence settings allow it. |
| `intel_rescore()` | Groups coverage of the same event (trigram similarity of headlines within 72 hours) and scores each story. It marks breaking candidates and flags conflict stories under the IMMA editorial policy. |

### Security

- **Server-side request forgery:**
  - Only public `http(s)` hosts are allowed.
  - These are refused: IP addresses, `localhost` and internal domains, user:password addresses, unusual ports, and Supabase hosts.
  - Redirects are not followed. The dashboard shows where a redirect points, so an editor can check the new address before adding it.
- **Malicious XML:**
  - Any `<!DOCTYPE>` or `<!ENTITY>` is refused, which blocks XXE and "billion laughs" attacks.
  - Responses over 5 MB are refused.
  - At most 100 items are read from each feed.
- **Data:** HTML is removed from every stored field, and the dashboard escapes everything it shows.
- **Keys:** no keys are needed. The page uses the publishable key already in `config.js`, and every action is checked on the server.

## Database files (run in the Supabase SQL editor, in this order)

1. `supabase/news-intel.sql`: tables, functions, security and the schedule. Safe to run again.
2. `supabase/news-intel-sources.sql`: the starting source register. Existing rows are left unchanged.
3. `supabase/news-intel-tests.sql`: tests that roll back afterwards. Expect "news intelligence tests passed".

The extensions used are `pg_net`, `pg_cron` and `pg_trgm`. All three are included in every Supabase plan, so there is no extra cost.

## Source register and licensing

- Every enabled feed was fetched and parsed successfully on 1 December 2026 before it was enabled.
- Feeds that failed are kept, disabled, with the reason recorded, so nobody re-adds them on trust:
  - **World Athletics:** stale since 2022.
  - **WHO global:** stale.
  - **African Development Bank:** blocks Supabase's server with HTTP 403.
- Sources checked with no usable public feed:
  - The Star (malformed feed), Citizen Digital (400), KNBS (certificate error), Ministry of Health (404), Kenya Meteorological Department (404) and IMF (404).
  - World Bank: no working RSS. Its public search API exists, but its Kenya filter did not work in testing, so it is not integrated.

Licensing defaults:

- Each publisher's terms are marked **not yet reviewed**. Until an editor reads them and ticks "An editor has read this publisher's terms", IMMA keeps only the headline, link, date and a short summary (300 characters at most) for internal research.
- "Republishing allowed" is off everywhere.
- To store headlines and links only, untick "Store the publisher's summary" or set the length to 0.

## Editorial workflow

1. **Incoming stories:** filter by search, category, source, status, date, priority, Kenyan relevance and breaking candidates.
   - Conflict stories are hidden by default (IMMA editorial policy). A filter shows them.
   - Actions: View original, Save, Research, Create draft, change the category, Related coverage, Duplicate, Reject, Archive, and Back to review.
2. **Research:** the dialog lists other coverage of the same event and searches for primary sources (government `.go.ke` sites, KNBS, Kenya Law, Parliament, UN/WHO).
3. **Drafts:** write in IMMA's own words. Then:
   - Link every source.
   - List anything still unverified.
   - Complete the 10-point fact-checking checklist.
   - If there is a photo, complete the 7-point image licensing checklist.
4. **Approve:** the server refuses approval unless all of these are true:
   - The draft has a headline and at least 600 characters of text.
   - It has at least 2 sources.
   - Nothing is listed as unverified.
   - Every checklist item is ticked.

   Approval is recorded against the editor's account.
5. **Publish:** "Download for publishing" produces the story in the `news.js` format. Add it to the site with the normal publishing step, then "Mark as published".

### AI assistance

- No AI provider is connected, so the centre does not generate text, and the dashboard says so.
- The monthly AI spending limit (Feed monitoring → AI usage) is stored now, and is $0 until changed.
- If an AI provider is added later:
  - It must run on the server, as a Supabase Edge Function with the key stored as a Supabase secret, never in the page.
  - It must respect `intel_settings.ai.monthly_limit_usd`.
  - Its output must go into a draft that still needs the checklists and an administrator's approval.

## Outgoing IMMA News feeds

`tools/build_feeds.js` is run by `tools/build_footer.js`, so every publishing build refreshes the feeds. That includes the Today in History sync, which commits every change. The feeds are:

| Feed | Address |
|---|---|
| All articles | `/feed.xml` |
| Kenya (incl. Nairobi and politics) | `/rss/kenya.xml` |
| World | `/rss/world.xml` |
| Business | `/rss/business.xml` |
| Sports | `/rss/sports.xml` |
| Technology | `/rss/technology.xml` |
| Health | `/rss/health.xml` |
| History & Heritage | `/rss/history-heritage.xml` |
| Today in History | `/rss/today-in-history.xml` |
| Before They Became Famous | `/rss/before-they-became-famous.xml` |
| IMMA Living | `/rss/living.xml` |
| IMMA Style | `/rss/style.xml` |

What goes into the feeds:

- **Included:** only published stories.
  - Today in History editions appear once they are published and their date has arrived in Nairobi.
  - Series drafts are excluded.
- **Each item has:** title, canonical link, permanent GUID, publication date, author (`dc:creator`), category and IMMA's own summary.
- **Images:** listed (`media:content`) only when the story records the photographer, together with the credit and licence.
- **Autodiscovery:** every public page advertises `/feed.xml`. Section pages also advertise their own section feed.
- **Content type:** GitHub Pages serves `.xml` files as `application/xml`. All RSS readers and Google accept that, but GitHub Pages cannot be set to `application/rss+xml`.

## Monitoring

The "Feed monitoring" tab shows:

- Active and failed sources.
- Stories retrieved and duplicates skipped (last 24 hours).
- Requests, unchanged (304) answers and data downloaded.
- The last fetch, the next scheduled fetch, the schedule and the last scheduled run.
- Feed API usage (30 days).
- AI usage and the spending limit.

## Around the Web (automatic, public)

`/around-the-web/` and the "Around the Web" box in the homepage sidebar list **other outlets' headlines with links**, updated automatically every few minutes from the same feeds. Readers see only the headline, the outlet name, the time and the category. Every link opens the story on the publisher's own site (`target="_blank" rel="noopener nofollow"`). No article text, summaries or photos are shown.

- **Data:** `public.around_the_web()` in `supabase/around-the-web.sql`, tested by `supabase/around-the-web-tests.sql`. It is the only public way into the intelligence data.
- **What is shown:**
  - Headlines from the last 48 hours, from enabled sources with **"Show this source's headlines in Around the Web"** ticked. This is on by default and set in Sources & licensing.
  - One headline per event, ranked by editorial priority. Readers can switch to the latest headlines first.
- **What is left out automatically:**
  - Conflict-flagged stories.
  - Headlines that match the stricter public exclusion list (`intel_settings.policy.public_exclude_pattern`), which covers violence, terrorism, war and war-related places and groups.
- **To remove one headline:** click **Reject** on it in the dashboard. It disappears from the list within seconds.
- **Search engines:** the page is `noindex, follow`. It holds other publishers' headlines rather than IMMA journalism, so it stays out of Google's index and can't be treated as thin or duplicate content.

## Videos (automatic, public)

`/videos/` (linked in the main menu and the footer) shows recent videos from official YouTube channels. They are collected automatically through YouTube's public channel feeds (`https://www.youtube.com/feeds/videos.xml?channel_id=…`), by the same scheduled job as the news feeds. No YouTube API key is needed.

- **Starting channels** (each verified on 1 Dec 2026):
  - BBC News Africa, DW Africa, United Nations and WHO.
  - World Athletics, FIFA and Olympic Games.
  - CAF was left out: no active official channel could be confirmed.
- **Playback:**
  - Before a reader presses play, only YouTube's thumbnail image loads (from `i.ytimg.com`).
  - Pressing play opens YouTube's official embedded player in privacy-enhanced mode (`youtube-nocookie.com`).
  - Videos are never downloaded or re-uploaded, and every card links to the video and the channel on YouTube.
- **Shown:** videos from the last 30 days, newest first.
- **Filtered:** the same public exclusion list as Around the Web (no war, conflict or violence). Click **Reject** on a video in the dashboard to remove it.
- **To add a channel:** Sources & licensing → Add, set **Type: YouTube channel**, and use the address `https://www.youtube.com/feeds/videos.xml?channel_id=UC…`. Test it before enabling it.
- **Data:** `public.imma_videos()` in `supabase/videos.sql`, tested by `supabase/videos-tests.sql`.
- **Search engines:** the page is `noindex, follow`, because the videos are other organisations' content.
- **Rate limit:** all channels share one website (youtube.com), so the one-request-per-website rule fetches one channel every 5 minutes. With 7 channels, each is refreshed roughly every 35–60 minutes.
