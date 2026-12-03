# IMMA News article import template and specification

This is the **exact format the Editorial Studio implements** (Phase 1, 3 December 2026). Every rule below is tested by `tools/cms-tests/imp.cjs` and `tools/cms-tests/blocks.cjs`.

An imported article always becomes a **draft**. You review every field, add the photograph and its licence, complete the editorial checklist, approve and publish it yourself. Nothing is ever published automatically, and a field the Studio cannot recognise is **left empty, never guessed**.

---

## 1. Instructions to give ChatGPT or Gemini

Copy everything in this box into the chat, then add your brief for the article underneath.

```
Write the article in exactly the format below. Keep each label in capital letters followed by a colon,
each on its own line. Write nothing before HEADLINE: or after the sources.

HEADLINE: one line, under 90 characters
SUBTITLE: one sentence that sits under the headline
BYLINE: IMMA News Editorial Desk
CATEGORY: one category name from the list I give you
SUBCATEGORY: optional, a short label such as "Bursaries" (or leave the line out)
EXCERPT: one or two sentences for the homepage, under 200 characters
SEO TITLE: under 60 characters
META DESCRIPTION: under 155 characters
TAGS: three to six tags, separated by commas
IMAGE CREDIT: who took the suggested photograph and its licence, or "none"
SENSITIVE: no   (write yes for a death announcement, a medical claim or an allegation)

BODY:
The opening paragraph.

## A section heading

Paragraphs. Use **bold** and *italic* sparingly.

### A sub-heading

- bulleted points
1. numbered steps

| Column | Column |
|---|---|
| value | value |

SOURCES:
- Name of the source — https://full.address/of/the/page

Rules:
- Every fact must come from a source listed under SOURCES. Never invent quotations, figures, names or dates.
- Use Kenyan English spelling and "KSh 1,500" for money.
- Do not include pictures or picture links.
```

Category names to give the assistant (copy the ones you need from section 5).

---

## 2. A complete working example (ready to import)

This example has been run through the importer and the editor. It is a format sample, not an article for publication.

```
HEADLINE: Example: How to Prepare for a Scholarship Interview
SUBTITLE: A format sample for the IMMA News Editorial Studio, showing every supported element.
BYLINE: IMMA News Education Desk
CATEGORY: Scholarships
SUBCATEGORY: Guides
EXCERPT: A sample article that shows how headings, lists, tables and boxes look when imported into the Studio.
SEO TITLE: Example: Preparing for a Scholarship Interview
META DESCRIPTION: A format sample for the IMMA News Editorial Studio showing headings, lists, a table, boxes and sources.
TAGS: scholarships, interviews, students, example
IMAGE CREDIT: none
SENSITIVE: no

BODY:
This is the opening paragraph. It is written in plain text with a **bold phrase**, an *italic phrase* and a [link to an IMMA News guide](https://immanews.com/education/scholarships/study-abroad-2027-scholarships-kenyan-students/).

::: takeaways
- Read the scholarship's own instructions first.
- Prepare short examples from your own studies and work.
- Check the date, time and format of the interview in advance.
:::

## Before the interview

Re-read your application so that your answers match what you wrote.

### Questions to prepare

1. Why did you choose this course?
2. How will you use what you learn?
3. What have you done outside the classroom?

| When | What to do |
|---|---|
| Two weeks before | Re-read your application and the scholarship rules |
| One week before | Practise answers aloud with a friend |
| The day before | Check the time, place or video link |

::: checklist Bring or have ready
- Your application form
- Your identity document
- A pen and notebook
:::

## On the day

Arrive early, or join the video call a few minutes before it starts.

::: note Remember
This example contains no news claims. Replace it with your own verified article.
:::

::: faq
### Is this a real article?
No. It only demonstrates the import format.

### Where do photographs go?
Upload them in the Studio's Media Library, where their licence is recorded.
:::

SOURCES:
- IMMA News — Study Abroad in 2027 — https://immanews.com/education/scholarships/study-abroad-2027-scholarships-kenyan-students/
```

---

## 3. Field names

Labels are **not case-sensitive**, may be written in bold (`**HEADLINE:**`) and must start a line. The alternatives in the second column are accepted too.

| Field | Also accepted | Required to import? | Required to publish? | Notes |
|---|---|---|---|---|
| `HEADLINE:` | `TITLE:`, or the first `# Heading` line | No (left empty if missing) | **Yes** | Up to 300 characters; under 90 is best |
| `SUBTITLE:` | `SUBHEADLINE:`, `STANDFIRST:`, `DEK:`, or an *italic* line straight after `# Heading` | No | Subtitle **or** excerpt | Shown under the headline |
| `BYLINE:` | `AUTHOR:`, `BY:`, or a line "By …" straight after `# Heading` | No | **Yes** (choose in the Studio if not matched) | Must match an IMMA News author name exactly (section 6) to be filled in automatically |
| `CATEGORY:` | `SECTION:` | No | **Yes** | Must match a category or section name in section 5 |
| `SUBCATEGORY:` | `SUB CATEGORY:`, `SUBSECTION:` | No | No | Free text, shown next to the category |
| `EXCERPT:` | `HOMEPAGE EXCERPT:`, `SUMMARY:` | No | Subtitle **or** excerpt | For homepage cards; under 200 characters |
| `SEO TITLE:` | `SEO HEADLINE:`, `META TITLE:` | No | No | Under 60 characters; the headline is used if empty |
| `META DESCRIPTION:` | `SEO DESCRIPTION:`, `DESCRIPTION:` | No | No | Under 155 characters; the excerpt is used if empty |
| `TAGS:` | `KEYWORDS:`, `SUGGESTED TAGS:` | No | No | Comma- or semicolon-separated |
| `IMAGE CREDIT:` | `PHOTO CREDIT:`, `PICTURE CREDIT:` | No | No | Kept only as a **note for you** on the draft; it does not create a photograph (section 8) |
| `SENSITIVE:` | — | No | — | `yes` adds an extra verification step to approval |
| `BODY:` | `ARTICLE:`, `ARTICLE BODY:`, `TEXT:`, or a heading `## Body` | Recommended | Body of at least about 200 characters | Everything after it is the article, until `SOURCES:` |
| `SOURCES:` | `REFERENCES:`, `SOURCE REFERENCES:`, `FURTHER READING:`, or a heading `## Sources` | No | No (strongly recommended) | One per line: `- Name — https://address` or `- [Name](https://address)` |

Always use `BODY:`. Without it, a body paragraph that happens to start with a word like "Summary:" could be read as a field.

### Other ways to import
- **A normal ChatGPT or Gemini answer**: `# Headline`, an *italic* line under it (the subtitle), an optional "By IMMA News Editorial Desk" line, then the text with `##` headings and a `## Sources` section.
- **Formatted text** copied from a chat window, Google Docs or Microsoft Word: headings, bold, italic, underline, strikethrough, lists, tables and links are kept; fonts, colours, scripts and hidden code are removed.
- **Files**: `.docx` (Word), `.md`, `.txt` or `.json`, up to 10 MB.
- **JSON** (one article):

```json
{
  "headline": "…", "subtitle": "…", "byline": "IMMA News Editorial Desk",
  "category": "Scholarships", "subcategory": "Guides",
  "excerpt": "…", "seo_title": "…", "meta_description": "…",
  "tags": ["scholarships", "students"], "image_credit": "none", "sensitive": false,
  "body": "Markdown (as in section 4) or HTML",
  "sources": [{ "name": "…", "url": "https://…" }]
}
```
JSON also accepts `title`, `author`, `section`, `summary`, `seoTitle`, `metaDescription`, `description`, `keywords`, `imageCredit`, `content`, `references`.

---

## 4. Supported formatting in the body

All of these survive import, editing in the Studio, saving and publishing, and appear on the site exactly as shown.

| Element | Write |
|---|---|
| Paragraph | Plain text, with an empty line between paragraphs |
| Bold / italic | `**bold**` / `*italic*` |
| Underline / strikethrough | `++underline++` / `~~strikethrough~~` |
| Link | `[words](https://address)` (or a page on immanews.com starting with `/`) |
| Section heading | `## Heading` |
| Sub-heading | `### Sub-heading` |
| Bulleted list | `- item` on each line |
| Numbered list | `1. item` on each line |
| Table | `| A | B |` then `|---|---|` then one row per line. Use `---:` under a column of figures to right-align it |
| Quotation | `> The quoted words.` and, on the next line, `> — Name, role` |
| Divider | `---` on its own line |
| YouTube video | `[[video:VIDEO_ID|Title shown under the video]]` on its own line |
| Official-site button | `[[link:Button wording|https://official.address/]]` on its own line |
| Wording that changes at a deadline | `{{until:2027-03-01T23:59:00+03:00::Applications are open::Applications have closed}}` |

Not supported (removed or shown as plain text): pictures in the text (section 8), text colours, fonts, alignment, nested lists (they are flattened), code blocks and raw HTML.

---

## 5. Category identifiers

Write the **category** exactly as in the third column. The **section** name in the second column is also accepted (for Kenya it chooses `Kenya`). The pillar is set automatically.

| Pillar | Section | Category | Article address |
|---|---|---|---|
| News | World | `International` | /news/world/<slug>/ |
| News | Africa | `Africa` | /news/africa/<slug>/ |
| News | Kenya | `Kenya` | /news/kenya/<slug>/ |
| News | Kenya | `Nairobi` | /news/nairobi/<slug>/ |
| News | Politics | `Politics` | /news/politics/<slug>/ |
| News | Business & Economy | `Business` | /news/business/<slug>/ |
| News | Technology | `Technology` | /news/technology/<slug>/ |
| News | Sports | `Sports` | /news/sports/<slug>/ |
| Lifestyle | Homes & Living | `IMMA Living` | /news/living/<slug>/ |
| Lifestyle | Fashion & Beauty | `IMMA Style` | /news/style/<slug>/ |
| Lifestyle | Food & Recipes | `Food & Recipes` | /lifestyle/food-and-recipes/<slug>/ |
| Lifestyle | Health & Wellness | `Health` | /news/health/<slug>/ |
| Lifestyle | Travel | `Travel` | /news/travel/<slug>/ |
| Lifestyle | Family & Relationships | `Family & Relationships` | /lifestyle/family-and-relationships/<slug>/ |
| Lifestyle | Personal Finance | `Personal Finance` | /lifestyle/personal-finance/<slug>/ |
| Education | History & Heritage | `History & Heritage` | /news/history/<slug>/ |
| Education | Science & Discovery | `Science & Discovery` | /education/science-and-discovery/<slug>/ |
| Education | General Knowledge | `General Knowledge` | /education/general-knowledge/<slug>/ |
| Education | Schools & Universities | `Schools & Universities` | /education/schools-and-universities/<slug>/ |
| Education | Careers & Skills | `Careers & Skills` | /education/careers-and-skills/<slug>/ |
| Education | Scholarships | `Scholarships` | /education/scholarships/<slug>/ |
| Education | Explainers | `Explainers` | /education/explainers/<slug>/ |

The `<slug>` is made from the headline (lowercase words joined by hyphens, up to 64 characters). You can change it in the Studio before the first publication; after that it is locked so links never break.

**Subcategory** is free text in Phase 1 (for example `Guides`, `Bursaries`, `Profiles`). It appears next to the category on the article.

---

## 6. Author names (BYLINE)

| Write exactly |
|---|
| IMMA News Editorial Desk |
| IMMA News Education Desk |
| IMMA News Business Desk |
| IMMA News Special Features Desk |
| IMMA News World & Culture Desk |
| IMMA Living Editorial Desk |
| IMMA Style Editorial Desk |

Any other name is shown on the review screen and kept as a note, and you choose the author in the Studio. New authors are added to `tools/authors.json` (Phase 3 will add this to the Studio).

---

## 7. Content blocks

Each block starts with `::: type` on its own line and ends with `:::` on its own line. In the Studio editor they appear as the finished box; press **Edit** to change the text, or use the **Box** button on the toolbar to add one.

| Block | Write |
|---|---|
| Key takeaways | `::: takeaways` · `- point` lines · `:::` |
| Explainer | `::: explainer Optional title` · paragraphs · `:::` |
| Timeline | `::: timeline` · `- **1963** what happened` lines · `:::` |
| Frequently asked questions | `::: faq` · `### Question?` then the answer, repeated · `:::` |
| Note | `::: note Optional title` · text · `:::` |
| Recipe | `::: recipe Name of the dish` · `### Ingredients` list · `### Method` numbered list · `:::` |
| Key facts | `::: facts` · `Label: value` lines · `:::` |
| Checklist (readers can tick items) | `::: checklist Optional title` · `- item` lines · `:::` |
| Official-site button | `[[link:Button wording|https://address]]` |
| YouTube video | `[[video:VIDEO_ID|Title]]` |

**Not yet available from the Studio** (they need data the Studio does not collect yet; planned for Phase 2): scholarship deadline notices (`[[deadline:…]]`), photo galleries (`[[gallery:…]]`), IMMA Living colour palettes, capsule wardrobes, the budget calculator and related-article lists (these are added automatically by the site).

---

## 8. Photographs and image information

Photographs **cannot be imported** with the text, and picture links in the text are removed during import (with a notice). This is deliberate: every photograph must have its licence recorded before it can be published.

For each photograph, in the Studio (**Photo → Choose or upload a photograph**, or **Media Library**):

| Field | Required to publish? |
|---|---|
| The file: JPG, PNG or WebP, up to 15 MB, at least 600 px wide (1200 px or more recommended) | **Yes** |
| Alternative text (what the picture shows, for blind readers) | **Yes** |
| Photographer **or** copyright holder | **Yes** (at least one) |
| Licence: Original IMMA News photograph, Public domain, CC0, CC BY, CC BY-SA, Commercially licensed, Written permission obtained or Other verified licence | **Yes** (*Unverified* blocks publication) |
| Date the licence or permission was verified | **Yes** for any licence other than Unverified |
| Image title, caption, original source address, licence address, attribution wording, commercial use allowed, modification restrictions, editorial notes | Recommended |

The `IMAGE CREDIT:` line from the import is shown on the draft as a reminder of what the writer suggested. It is not treated as verified.

---

## 9. Importing several articles, and images from other websites

- **Several articles at once: not supported in Phase 1.** Import one article at a time (a JSON list imports only its first article). Batch import can be added later if you need it.
- **Images from other websites: not supported.** The Studio never downloads pictures from links. Save the photograph from a source whose licence you have verified (for example Wikimedia Commons, a government press office or the photographer), then upload it with its licence details.

---

## 10. What happens after you press "Create draft from this"

1. The draft opens in the editor. Check the text, the category, the author and the boxes.
2. Add the featured photograph and complete its licence.
3. Press **Preview** to see it in the real article page.
4. **Approve…** (editorial checklist), then **Publish now**.
