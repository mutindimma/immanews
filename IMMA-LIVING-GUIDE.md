# IMMA Living: publishing a Saturday article

IMMA Living articles live at `/news/living/<slug>/`. They have the lifestyle-magazine design:

* warm ivory `#F8F5EF`, olive `#69725B`, champagne `#B8A078` and charcoal `#292929`
* a drop cap and thin dividers
* credited photographs
* sources and the editorial statement
* the newsletter sign-up and a "Back to IMMA Living" link

**The newest article is featured automatically** on:

* the IMMA Living landing page (`/news/living/`)
* the homepage's IMMA Living section

You don't need to change any code. IMMA Living articles never take the homepage's main news lead automatically, but you can still choose one in Advertising admin → Homepage & design.

## Steps

1. **Check the photographs**, which must be your own or freely licensed:
   * Open each photo's original page, such as Wikimedia Commons.
   * Confirm the licence allows commercial use (CC0, public domain, CC BY or CC BY-SA, with credit given).
   * Check there are no identifiable people without consent, no visible logos or trademarks, and that nobody else's artwork is the main subject.
   * For Unsplash photos on Commons, check they were published **before 5 June 2017**.
2. **Make the web sizes.** Save each photo as `images/stories/<name>-480.webp`, `-800`, `-1200` and `-1600`. Your developer can do this, or use any image tool.
3. **Add the article** to the top of `news.js` by copying the template below. Keep your original wording.
4. **Run** `node tools/build_articles.js`, check the page, then commit and push.

## Template (`news.js`)

```js
{
  title: "Headline",
  category: "IMMA Living",
  subcategory: "Homes & Interiors",   // or Home Organisation, Food & Recipes, Entertaining, Gardening,
                                      // Health & Wellness, Family & Lifestyle, Cleaning & Home Care
  author: "living-desk",              // IMMA Living Editorial Desk
  slug: "short-web-address",          // never change after publishing
  seoTitle: "Search title | IMMA Living",
  description: "Search snippet, 155 characters or fewer.",
  keywords: ["keyword one", "keyword two"],
  date: "2026-12-05",                 // Saturday's date
  format: "markdown",
  image: "/images/stories/cover-name-1600.webp",
  imageAlt: "What the cover photo shows",
  caption: "Short caption.",
  imageCredit: { credit: "Photographer", source: "https://commons.wikimedia.org/wiki/File:...", licence: "CC0 1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
  summary: "The subtitle shown under the headline.",
  photos: {                           // used in the text as [[photo:name]]
    name: { image: "/images/stories/name-1600.webp", alt: "…", caption: "…", credit: "…", source: "https://…", licence: "CC0 1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", portrait: false }
  },
  palettes: [                         // optional; shown where the text says [[palettes]]
    { name: "Palette name", colours: [["Ivory", "#F2EDE3"], ["Taupe", "#B5A28A"], ["Walnut", "#5B4031"]] }
  ],
  body: `Opening paragraph (gets the drop cap).

### First subheading

Text…

[[photo:name]]

### Second subheading

[[palettes]]`,
  sources: [{ name: "Reference title", url: "https://…" }],
  editorialNote: "IMMA Living publishes original editorial content designed to inspire beautiful, practical and intentional living. Third-party photographs are used under their respective licences."
},
```

Reading time is worked out from the word count.

Every article gets the following automatically:

* search title, meta description and keywords
* canonical URL
* Open Graph and X previews
* Article and Breadcrumb structured data
* sitemap entry
* sharing on WhatsApp and Facebook, plus Copy link and Print
* reading progress bar
* related IMMA Living articles
