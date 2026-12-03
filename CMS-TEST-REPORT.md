# IMMA News Editorial Studio — test report (Phase 1, 3 December 2026)

## Summary

| Suite | Result |
|---|---|
| Database rules on real Postgres (`tools/cms-tests/db.mjs`) | **42 / 42 passed** |
| Studio in headless Chrome, end to end (`ui.cjs`) | **78 / 78 passed** |
| Import parser: template, ChatGPT Markdown, JSON (`imp.cjs`) | **13 / 13 passed** |
| Every body format and content block through import → editor → save → site renderer (`blocks.cjs`) | **21 / 21 unchanged** |
| The working example in ARTICLE-IMPORT-TEMPLATE.md (`example.cjs`) | **All fields recognised; body unchanged after editing** |
| Accessibility, WCAG 2.2 AA (axe-core) on 7 screens × light/dark × 1440/375 px | **0 violations** in 28 checks |
| Existing site after the build changes | **Every existing article page rebuilt byte-for-byte identical** (only build timestamps differ) |

### How it was tested, and what this does not cover yet
The tests ran on this computer against a **local stand-in for Supabase** (the real `supabase/cms.sql` on an in-memory Postgres, with stand-ins for Supabase's sign-in, storage and the `cms-publish` function). The real publisher script (`tools/cms_publish.js`) ran on a copy of the site in **dry-run mode**: it processed images, wrote the article file, ran the real site build and the safety checks, but did **not** push to GitHub or wait for immanews.com.

**Not yet tested, because it needs your accounts and the live site** (planned as the final acceptance test once you complete the setup in `CMS-SECURITY.md`):
- real Google sign-in and authenticator-app enrolment against Supabase;
- the real Edge Function calling GitHub;
- the GitHub Action pushing to `main`, GitHub Pages deploying, and the live-page check;
- an expired real session token.

## Acceptance steps (brief §28)

| # | Step | Local test | Live test |
|---|---|---|---|
| 1 | Open the administration address | ✅ | after setup |
| 2 | Log in securely | ✅ gates tested (no session, non-admin, no MFA, admin + MFA); real Google + TOTP not yet | after setup |
| 3 | Create Article | ✅ | after setup |
| 4 | Paste an article from ChatGPT | ✅ (formatted paste and Markdown) | after setup |
| 5 | Review the imported formatting | ✅ | after setup |
| 6 | Choose pillar and category | ✅ | after setup |
| 7 | Upload a photograph | ✅ | after setup |
| 8 | Enter copyright and attribution | ✅ | after setup |
| 9 | Save as a draft | ✅ | after setup |
| 10 | Log out and back in | ✅ | after setup |
| 11 | Recover the saved draft | ✅ | after setup |
| 12 | Preview on desktop and mobile | ✅ (also tablet, dark mode, card, social, search) | after setup |
| 13 | Complete the editorial checklist | ✅ | after setup |
| 14 | Approve | ✅ | after setup |
| 15 | Publish | ✅ (dry run) | after setup |
| 16 | Observe real progress | ✅ steps reported by the publisher | after setup |
| 17 | Receive the live URL | ✅ | after setup |
| 18 | Open it on immanews.com | — needs the live site | after setup |
| 19 | See it on the category page | ✅ (generated Kenya page contains it) | after setup |
| 20 | Edit the published article | ✅ | after setup |
| 21 | Publish the changes | ✅ same address, new headline | after setup |
| 22 | Unpublish | ✅ page removed | after setup |
| 23 | Restore a previous version | ✅ | after setup |

## Additional tests (brief §28)

| Test | Result |
|---|---|
| Unauthorised access | ✅ Anonymous visitors cannot read Studio tables; non-admins and admins without MFA are refused by the database; direct table writes refused; wrong publisher key refused |
| Invalid image uploads | ✅ A text file named `.jpg` is refused; type checked by content |
| Unsafe pasted HTML | ✅ `<script>`, `onclick`, `onerror` and pasted images removed in import and in the editor; the generated page contains none; the browser's security policy additionally blocked the 5 handlers in the deliberately malicious paste (none ran) |
| Expired sessions | ✅ Idle sign-out built (15–120 min); server rejects requests without a valid MFA session. A real expired Supabase token is not testable locally |
| Failed deployments | ✅ A broken image download made publishing fail; the message was shown, the live version stayed online, **Try again** succeeded |
| Duplicate publishing | ✅ A second request for the same article returns the same job; only one job can run per article |
| Network interruptions | ✅ Offline save keeps the text on the device; it saves automatically when the connection returns; after closing the tab while the server was unreachable, the text was offered back and restored |
| Draft recovery | ✅ Saved drafts survive sign-out; unsaved text is recovered from the device |
| Concurrent editing | ✅ A stale save in a second window is refused with a choice: load the newer version or save a separate copy |
| Broken article links | ✅ Published addresses cannot change (slug locked); duplicate addresses refused |
| Existing website regressions | ✅ All existing article pages rebuild identically after moving the renderer into `article-render.js` and adding the Studio hooks |
| Layouts | ✅ No sideways scrolling on dashboard, editor and article list at 1440, 1024, 768 and 375 px |

## Defects found and fixed during testing
1. The toolbar crashed when building the paragraph-style menu (a property was set on a string): fixed.
2. The editor crashed when an imported article had sources (an event handler referenced a function before it existed): fixed.
3. The RSS feed and category links ignored Studio articles (`tools/build_footer.js` read only `news.js`): fixed.
4. The publisher's category check could never fail (the taxonomy falls back to News): fixed to check the real category list.
5. Text that failed to save offline was not retried when the connection returned: an automatic retry was added.
6. The "recover unsaved text" offer used a time margin that could hide a genuine change: it now compares the actual text.
7. The template importer did not stop the body at a `SOURCES:` label: fixed.
8. Inline handlers in the live article template caused security-policy noise in previews: they are now removed from the preview.
9. **Serious, found before deployment:** after an imported article was opened and saved in the editor, lists split into one-item lists, tables turned into visible code, quotation attributions merged into the quote, and boxes (key takeaways, FAQ and the others) lost their box. Fixed: boxes and buttons are now protected editor elements (shown as the finished box, edited in a form), and lists, tables (including right-aligned figure columns) and attributions convert correctly. A regression check was added to `ui.cjs`, and `blocks.cjs` checks all 21 formats.
10. Text that only looked like a box could pass through the renderer as HTML. The renderer now trusts only boxes it made itself (a private marker), so pasted text can never inject markup.
11. Picture links in imported text could have been published without a licence record. They are now removed on import with a notice, and the publisher refuses any picture that is not from the Media Library.
12. A subcategory could not be imported: a `SUBCATEGORY:` field was added.

## Screenshots
Desktop and mobile screenshots of the dashboard, import review, editor, preview (desktop and phone dark), publishing progress, published confirmation and failure message were produced by `ui.cjs` and shared with the editor-in-chief.
