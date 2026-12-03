# IMMA News article import template

Give this to ChatGPT, Gemini or any writer. When the finished article follows this layout, the Editorial Studio's **Import Article** fills in every field reliably. Anything the Studio cannot recognise is left empty for you to fill in; it never guesses.

Copy everything between the lines into your request, followed by your instructions for the article.

---

Please write the article in exactly this format. Keep the labels in capital letters, each followed by a colon. Do not add commentary before or after.

```
HEADLINE: (one line, under 90 characters)
SUBTITLE: (one sentence that sits under the headline)
BYLINE: IMMA News Editorial Desk
CATEGORY: (one of: Kenya, Nairobi, Politics, Africa, International, Business, Technology, Sports, IMMA Living, IMMA Style, Food & Recipes, Health, Travel, Family & Relationships, Personal Finance, Science & Discovery, General Knowledge, Schools & Universities, Careers & Skills, Scholarships, Explainers)
EXCERPT: (one or two sentences for the homepage, under 200 characters)
SEO TITLE: (under 60 characters)
META DESCRIPTION: (under 155 characters)
TAGS: tag one, tag two, tag three
IMAGE CREDIT: (who took the suggested photo and its licence, or "none")
SENSITIVE: no   (write "yes" for a death announcement, medical claim or allegation)

BODY:
The opening paragraph…

## A section heading

Paragraphs…

### A smaller sub-heading

- A bulleted point
- Another point

1. A numbered step
2. Another step

| Column | Column |
|---|---|
| Value | Value |

> A quotation.
> — Name, role

SOURCES:
- Name of source — https://full.address/of/the/source
- Another source — https://…
```

Rules for the writer:

- Every fact must come from a source listed under SOURCES. Do not invent quotes, figures, names or dates.
- Use Kenyan English spelling and KSh for money ("KSh 1,500").
- Do not include pictures or picture links; the editor adds photographs with recorded licences.

---

### Other formats the Studio understands

- **A normal ChatGPT or Gemini answer** with a `# Headline`, an *italic* line under it (taken as the subtitle), `## headings`, lists and tables.
- **Formatted text** copied from Google Docs, Microsoft Word or a chat window (headings, bold, lists, tables and links are kept; colours, fonts and hidden code are removed).
- **A Word file (.docx)**, a Markdown file (.md) or a text file (.txt).
- **JSON**:

```json
{
  "headline": "…", "subtitle": "…", "byline": "IMMA News Editorial Desk", "category": "Kenya",
  "excerpt": "…", "seo_title": "…", "meta_description": "…", "tags": ["…", "…"],
  "image_credit": "…", "sensitive": false,
  "body": "Markdown or HTML text…",
  "sources": [{ "name": "…", "url": "https://…" }]
}
```

Imported articles always arrive as **drafts**. They must be checked, approved through the editorial checklist and published by you.
