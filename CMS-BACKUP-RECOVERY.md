# IMMA News Editorial Studio — backup and recovery

## What is kept where

| Content | Kept in | History |
|---|---|---|
| Published articles | Git: `content/articles/<slug>.json` and the generated pages | Every publication is a commit, kept forever and recoverable |
| Published pictures | Git: `images/stories/cms-*.webp` | Same |
| Drafts, versions, approvals, publish jobs, activity log | Supabase database | A full version for every save (autosaves at most every 10 minutes) |
| Original uploads and the licence register | Supabase storage (private) and the `cms_media` table | Pictures are never deleted, only hidden |
| Earlier articles (before the Studio) | Git: `news.js` | Git history |

**Important:** Supabase's free plan does **not** make automatic database backups. Download the Studio export regularly.

## Making a backup (once a week)
1. Studio → **Settings & Backups → Export all articles and versions (JSON)**. This file holds every article, every version and the full picture licence register, in an open format.
2. Also press **Image licence register (CSV)** if you want a spreadsheet copy.
3. Save both files somewhere safe outside your computer, such as Google Drive.

The JSON format (`imma-editorial-studio/1`) is plain data: any developer can read it or import it into another system. Nothing is locked in.

## Recovering from common problems

| What happened | How to fix it |
|---|---|
| I deleted an article by mistake | Articles → **Trash** → open it → **Restore from Trash**. |
| I archived an article | Articles → **Archived** → open it → **Restore to drafts**. |
| I published a mistake | Fix it and **Publish changes**, or **More… → Unpublish** to take it down at once. |
| I want an older wording back | Open the article → **History** → **View** to compare → **Restore**. This creates a new version and deletes nothing. Approve and publish it if it should go live. |
| Publishing failed | The article and the live version are untouched. Read the message, then **Try again**. If GitHub was slow, the job is marked failed after 30 minutes and can be retried. Check GitHub → Actions → "Editorial Studio publish" for details. |
| The whole site looks wrong after a publication | Roll back the site to the last good commit (any developer, or GitHub's web editor): `git revert <bad-commit>` then push. The commit message of every Studio publication names the article and job. |
| The Studio database was lost | The live site is not affected: it is built only from Git. Recreate the tables with `supabase/cms.sql`. Published articles remain in `content/articles/`. Drafts and versions can be restored from your latest export by a developer (the export holds the exact rows). |
| Lost authenticator phone | See "Recovery" in `CMS-SECURITY.md`. |

## Rolling back the Studio itself
The Studio was added on branch `feature/imma-editorial-studio`. Before it is merged, a backup tag of the live site is created. To remove the Studio completely, restore that tag (see the deployment notes in `CMS-README.md`). The public site's articles and URLs do not depend on the Studio.
