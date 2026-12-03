# IMMA News Editorial Studio — security and one-time setup

## How the Studio is protected

| Layer | Protection |
|---|---|
| Sign-in | Google sign-in through Supabase Auth (already used by the site), then a 6-digit code from an authenticator app (TOTP multi-factor). The Studio refuses to work until both are done. |
| Authorisation | Enforced **in the database**, not in the page: every table has row-level security, and every Studio function checks `is_admin()` **and** that the session passed multi-factor (`aal2`). A copied page, a hidden address or a modified browser cannot read drafts or change anything. |
| Writing content | Articles, versions, publish jobs and the activity log cannot be written directly. Only checked functions can (`cms_save_article`, `cms_workflow`, `cms_request_publish`, `cms_restore_revision`). They enforce versions, workflow rules, the checklist and image licences. |
| Publishing | Only the `cms-publish` Edge Function can start the GitHub publisher. It accepts requests only from immanews.com and passes every request to the database checks above (sign-in token, administrator, authenticator code), so a missing or forged sign-in is refused before anything happens. The GitHub token is stored only in Supabase's encrypted function secrets, never in the website, the browser or the repository. |
| Publisher reporting | GitHub reports progress with a separate random key (`CMS_PUBLISH_KEY`). The database keeps only its SHA-256 fingerprint. With it, the publisher can claim queued jobs and report on them, nothing else. |
| Pasted or imported text | Cleaned with DOMPurify, converted to Markdown, and rendered by the site's renderer with raw HTML switched off for Studio articles. The publisher also refuses to deploy a page whose article body contains scripts, frames, event handlers or `javascript:` links. |
| Uploads | JPG, PNG and WebP only, checked by the file's actual bytes (not its name), 15 MB maximum, at least 600 px wide. Pictures are re-encoded in the browser (removing hidden data such as GPS location), stored under random names in a **private** bucket, and limited by storage policies on the server too. |
| Browser hardening | A strict Content Security Policy on `/admin/` (scripts only from immanews.com, connections only to the Supabase project), no inline scripts, frame-busting (GitHub Pages cannot send `X-Frame-Options`), `noindex`, and `robots.txt` exclusion. |
| CSRF | The Studio sends bearer tokens in headers, not cookies, so another website cannot act through your browser. |
| Sessions | Short-lived tokens with automatic refresh, automatic sign-out after 15–120 minutes without activity (your choice; default 30), Sign out, and "Sign out on every device". |
| Rate limits | Supabase Auth limits sign-in attempts. The Studio limits code attempts, and the database limits publishing to 30 requests an hour. |
| Concurrency | Saves carry the version they started from; a stale save is refused and you choose what to do. Only one publish job per article can run. |
| Audit | Every save, approval, publication, unpublication, export and key change is recorded in `cms_activity` with the time and account. Nobody can edit the log from the Studio. |

### Known limitations

- **Headers:** GitHub Pages cannot send security headers, so the policy is set with a `<meta>` tag, which cannot cover framing. Frame-busting script and server-side checks cover this.
- **Roles:** only the Administrator role is used in Phase 1. Editor-in-chief, managing editor, journalist, contributor and advertising manager roles come later.
- **The publisher key and the GitHub token** are long-lived secrets: replace the GitHub token before it expires (GitHub asks for an expiry date) and replace the publisher key in Settings if you ever think it was exposed.

## One-time setup (about 20 minutes)

The steps that involve your passwords and secret keys are yours to do. Nobody else should handle them.

### 1. Database (Supabase SQL Editor)
Supabase → **SQL Editor** → New query → paste the whole of `supabase/cms.sql` → **Run**. It is safe to run again. (I can paste it for you in the browser while you are signed in.)

### 2. Sign-in settings (Supabase → Authentication)
- **URL Configuration → Redirect URLs:** add `https://immanews.com/admin/`.
- **Multi-Factor:** make sure **TOTP (App Authenticator)** is enabled (it is on by default).
- **Users:** your account must have `role = 'admin'` in the `profiles` table (it already does if you can open Ads admin).

### 3. The publish function (Supabase → Edge Functions)
- **Deploy a new function** named exactly `cms-publish`, using the editor, and paste the contents of `supabase/functions/cms-publish/index.ts`.
- **Function → Settings → "Verify JWT with legacy secret": OFF.** The IMMA project signs sign-ins with an ECC key (Settings → JWT Keys), and that front-door check only accepts the old shared secret, so it would refuse genuine sign-ins. The function does its own checks instead: every request goes to the database, which verifies the sign-in token (ECC keys included), the administrator role and the authenticator code before anything happens. Supabase recommends exactly this ("OFF with JWT and custom auth logic").
- **Do not disable the legacy API keys** (Settings → API Keys → Legacy) without first updating the function: it uses the automatically provided `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.

### Setup record (3 December 2026)
| Step | Done | Verified |
|---|---|---|
| 1. Database | `supabase/cms.sql` run in the SQL Editor (Free plan, project `gbajbqczpwdxghgpgsoo`); file fingerprint `af9f3070…` | 6 tables with RLS on, 10 policies, 18 functions, private `cms-media` bucket; anonymous reads and calls refused on production |
| 2. Sign-in settings | No change needed: redirect `https://immanews.com/**` already allowed; TOTP enabled | Checked in the dashboard |
| 3. Publish function | `cms-publish` deployed (fingerprint `3bdd9c40…`), legacy JWT check OFF (approved by the editor-in-chief) | No sign-in, forged tokens (HS256 and ES256), the public key, other websites and wrong methods all refused |
| 4. GitHub token | Fine-grained token "IMMA Editorial Studio": `mutindimma/immanews` only; Actions read & write, Contents read, Metadata read; no account permissions; expires 1 Dec 2027. Saved by the editor-in-chief as the Supabase secret `CMS_GITHUB_TOKEN` | Secret listed in Supabase; permissions confirmed on GitHub |
| 5. Studio sign-in and publisher key | Editor-in-chief signed in with Google and enrolled an authenticator app (1 verified TOTP factor); created the publisher key in the Studio and saved it as the GitHub Actions secret `CMS_PUBLISH_KEY` | A manual run of "Editorial Studio publish" with no job reported "No queued Editorial Studio jobs." (the keys match); nothing was published |

### 4. The GitHub token (you create it; it goes only into Supabase)
1. GitHub → your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name: `IMMA Editorial Studio`. Expiration: up to 1 year (put a reminder in your calendar).
3. **Repository access → Only select repositories → `mutindimma/immanews`.**
4. **Repository permissions:** Actions → **Read and write**; Contents → **Read-only**. Leave everything else at No access.
5. Generate, copy it, then in Supabase → **Edge Functions → Secrets** add `CMS_GITHUB_TOKEN` with that value. Do not paste it anywhere else.

### 5. The publisher key (you create it in the Studio; it goes only into GitHub)
1. Open `https://immanews.com/admin/` → **Settings & Backups → Create the publisher key** and copy it.
2. GitHub → `mutindimma/immanews` → **Settings → Secrets and variables → Actions → New repository secret** → name `CMS_PUBLISH_KEY`, paste the key.

### 6. First live test
Publish the clearly labelled test article, check it on immanews.com, then unpublish it.

## Recovery

| Problem | What to do |
|---|---|
| Lost or replaced phone (no authenticator codes) | Sign in to supabase.com with the account that owns the project → **SQL Editor** → run: `delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'YOUR-EMAIL');` Then open the Studio: it will show a new QR code to set up again. Keep the supabase.com login protected with its own two-step verification. |
| Lost access to the Google account | Recover the Google account first (Google account recovery), then sign in as usual. |
| Suspect someone has the publisher key | Studio → Settings → **Replace the publisher key**, then update `CMS_PUBLISH_KEY` in GitHub. The old key stops working at once. |
| Suspect the GitHub token leaked | GitHub → Fine-grained tokens → **Revoke**, create a new one (step 4) and replace `CMS_GITHUB_TOKEN` in Supabase. |
| Someone else is an admin who should not be | Supabase → Table Editor → `profiles` → set their `role` back to `reader`, then use "Sign out on every device" for your own account if needed. |
