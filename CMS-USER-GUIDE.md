# IMMA News Editorial Studio — user guide

Everything here is done in the browser at **https://immanews.com/admin/**. No code, GitHub or terminal is needed.

## Signing in
1. Open the address and press **Continue with Google**. Use the Google account that runs IMMA News.
2. Enter the 6-digit code from your authenticator app. (The very first time, scan the QR code shown, then enter the code.)
3. The Studio signs you out after 30 minutes without activity. Change this in **Settings & Backups**. Unsaved text stays on your computer and is offered back next time.

## Writing an article
1. **Create Article** (left menu).
2. Type the **headline** and the **subtitle** at the top.
3. Write in the large box. The toolbar has undo/redo, paragraph style (heading, sub-heading), bold, italic, underline, strikethrough, lists, quotation, divider, link, photo, YouTube video, table, special characters and find & replace. Hover over a button to see what it does.
4. You can paste straight from ChatGPT, Gemini, Google Docs or Word. Headings, lists, tables, links, bold and italic are kept; colours, fonts and hidden code are removed. Pasted pictures are left out on purpose: add photos from the Media Library so their licence is recorded.
5. The panel on the right:
   - **Details:** category (this sets the pillar: News, Lifestyle or Education), subcategory, author, desk, homepage excerpt, tags, web address, the *sensitive story* tick-box, and an optional note to readers.
   - **Photo:** the featured photograph and an optional caption for this article.
   - **SEO:** search title, description, focus keyword, social sharing title, description and picture, canonical address, hide-from-search, and a live Google-style preview.
   - **Sources:** the sources you relied on (shown under the article).
   - **History:** every saved version. View any of them, or restore one.
6. Saving happens automatically a few seconds after you stop typing. **Save draft** saves straight away. The bottom of the page shows the word count, reading time, characters and when it was last saved.
7. **Distraction-free writing:** the arrows button at the top right hides everything except the text. Press it again to return.

## Importing an article
1. **Import Article** → paste the whole article into the box (or choose a .docx, .md, .txt or .json file) → **Review import**.
2. Each field shows ✓ found or — not found. Nothing is guessed: fill in or correct anything missing.
3. **Create draft from this** opens it in the editor as a draft. It is never published automatically.
4. For the best results, give ChatGPT or Gemini the template in `ARTICLE-IMPORT-TEMPLATE.md`.

## Photos and licences
1. **Media Library** (or **Photo → Choose or upload a photograph** in an article). Drag pictures in or choose files. On a phone you can take a photo.
2. After uploading, fill in the **licence form**: alternative text (what the picture shows), photographer or copyright holder, where it came from, the licence, the date you verified it, and any attribution or restrictions.
3. A picture marked **Licence needed** cannot be published. Never assume a picture from Google or social media is free to use.
4. **Download licence register (CSV)** gives the full record for every picture.
5. A picture used in an article cannot be deleted until you choose a replacement.

## Preview
Press **Preview** at any time. You see the article inside the real immanews.com article page, on a desktop, tablet or phone, in light or dark mode, plus the homepage card, the social sharing card and the Google result. Previews are private: adverts and reader counting are switched off.

## Checking, approving and publishing
1. When the article is ready, **Submit for review** (optional when you work alone).
2. **Approve…** opens the editorial checklist: facts, primary sources, names and dates, quotations, originality, picture permissions, grammar, headline, SEO and final approval. Every box must be ticked honestly. Sensitive stories (deaths, medical claims, allegations) have one more confirmation. The approval records your name, the time and the exact version.
3. **Publish now** → confirm. A progress window shows each real step: queued, processing images, building, testing, saving, deploying. It usually takes 2–4 minutes. Only when immanews.com shows this exact version does the window say **Published and verified**, with **Open the live article**.
4. You may close the window: publishing continues, and the result appears on the dashboard.
5. If something fails, the window says what went wrong. Your article is safe; press **Try again**. While an update fails, the previous version stays online.

## Changing a published article
Open it, make the change and save. The page stays as it is online, and the article shows **Unpublished changes**. **Approve…** the new version, then **Publish changes**. The web address never changes after publication, so links keep working.

## Unpublishing, archiving and the Trash
- **More… → Unpublish** removes the article from immanews.com (its page, section page, homepage, RSS and sitemap). It returns to your drafts and can be published again.
- **More… → Archive** hides an unpublished article. **Restore to drafts** brings it back.
- **More… → Move to Trash** hides an unpublished article. Find it under **Articles → Trash** and press **Restore from Trash**. Nothing is permanently deleted from the Studio.
- **More… → Duplicate** makes a separate draft copy.

## If two windows edit the same article
If you (or someone else) saved the article in another window, the Studio will not overwrite it. You can **load the newer version** or **save your version as a separate draft**.

## Dashboard
Real counts only: published articles (including the 21 published before the Studio), today, this week, drafts, awaiting approval, approved, pictures and pictures needing a licence, the latest publications and recent activity, and the News, Lifestyle and Education balance. Visitor numbers will appear only when a real analytics service is connected.

## Backups
**Settings & Backups → Export all articles and versions** downloads everything, including every version and the picture licence register. Do this at least weekly and keep the file somewhere safe, for example Google Drive. See `CMS-BACKUP-RECOVERY.md`.

## Other tools
The homepage, adverts, business directory, Today in History and Resource Centre keep their existing admin pages, linked from the left menu. They join the Studio in Phase 3.
