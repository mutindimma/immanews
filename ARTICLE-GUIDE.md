# IMMA News article pages: how they work

Every article uses one template, so a single change updates the whole site:
- **News, IMMA Living and IMMA Style:** `tools/build_articles.js`
- **Before They Became Famous:** `tools/build_series.py`
- **Today in History:** `tools/history_pages.js`
- **Resource Centre guides:** `resource.html`

`article.css` gives them a shared layout, typography and colours. `tools/build_footer.js` attaches it automatically.

Publishing is unchanged: add the story to `news.js`, then run `node tools/build_articles.js`.

## What each article page shows

1. **Breadcrumbs:** Home › pillar › section › headline.
2. **Category label and headline.** The label uses the category name as published.
3. **Summary.** This is the story's `summary`.
4. **Byline:**
   - The author's name, with a photo only if the author record in `tools/authors.json` has one.
   - The publication date. An "Updated" date appears only when the story has a real `updated` date.
   - The reading time, worked out from the word count.
5. **Share and reading tools:**
   - Share buttons: WhatsApp, Facebook, X, Email and Copy link.
   - Reading tools: A− / A+ text size, Listen (read aloud), Print, Report an error.
6. **Featured image.** It loads straight away, never lazily, and shows its caption and credit when supplied.
7. **Article text.** About 70 characters a line, 19px on desktop and 18px on phones.
8. **Share bar, Sources and author box.** Sources and the author box appear only when the story supplies them.
9. **Sidebar, desktop only:**
   - The sidebar advert.
   - Latest News.
   - "The IMMA Edit" sign-up link, which goes to the footer newsletter form.
10. **Related articles:** 3 or 4 stories chosen by section, pillar, keywords and shared headline words. The section is hidden when fewer than 3 are genuinely related.

## Adverts on article pages

| Position | Advert space (Advertising Management) |
|---|---|
| Before the article | Top leaderboard (phones: mobile banner) |
| Inside the article | In-article advertisement |
| Sidebar, desktop only | Sidebar advertisement |
| After the article | Footer banner |

- **Unbooked spaces:** on article pages an unbooked space collapses completely. The "Advertise with us" filler is not shown.
- **Short articles:** the in-article advert appears only in articles with at least 6 paragraphs and 350 words. It goes after the third paragraph.

## Editorial components (markdown articles only: `format: "markdown"`)

A component appears only when it is written into the article. Leave it out and nothing shows.

**Key takeaways**
```
::: takeaways
- First point
- Second point
:::
```

**Explainer** (a boxed explanation with your own title)
```
::: explainer What is the Hustler Fund?
A short explanation in plain words.
:::
```

**Timeline**
```
::: timeline
- **1963** Kenya becomes independent.
- **2010** A new constitution is adopted.
:::
```

**Recipe**
```
::: recipe Githeri
### Ingredients
- 2 cups maize
### Method
1. Soak overnight.
:::
```

**Frequently asked questions**
```
::: faq
### How long does it take?
Usually 14 working days.
:::
```

**A boxed note:** `::: note Title` … `:::`

**Quotation with attribution** (works in plain news stories too)
```
> The service remains available and safe to use.
> — State Department for Immigration
```

**Video**: `[[video:YOUTUBE_ID|Title of the video]]`
- Only a thumbnail loads.
- YouTube (privacy-enhanced mode) loads only when the reader presses play.

**Gallery**: `[[gallery:photo-a,photo-b,photo-c]]`
- This uses photos from the story's `photos` list, with captions and credits.

**Data tables**
- These are markdown tables (`| a | b |`).
- On phones they scroll sideways inside their own box.

Only use real, verified content in these components. Never add an author biography, date, source or credit that has not been supplied and checked.

## Deadlines, key facts, official links and checklists (added December 2026)

- **Deadline notice:** add `deadlines: { key: { title, closes: "2026-12-08T19:00:00+03:00", open, closed, link, linkLabel } }` to the story and put `[[deadline:key]]` on its own line. It reads "Deadline approaching" until `closes`, then "Applications closed" with the `closed` text, both in the reader's browser and whenever the site is rebuilt.
- **Wording that changes at a deadline:** `{{until:2026-12-08T19:00:00+03:00::text before::text after}}` (works in paragraphs, key facts and tables).
- **Key facts:** `::: facts` then `Label: value` lines, closed with `:::`.
- **Official-site button:** `[[link:Button label|https://official.example/]]` on its own line.
- **Checklist:** `::: checklist Title` then `- item` lines, closed with `:::`. Readers can tick items; ticks stay on their device only.
- **Tables:** `---:` in the separator row right-aligns a column of figures. Text tables with four or more columns turn into one card per row on phones.
- **Banners with words in them:** `imageSize: [1200, 630]` and `imageFit: "contain"` keep them whole (never cropped) on the article and on cards.
- **Homepage Education feature:** `eduFeature: true` puts an Education story at the top of the homepage Education section.
