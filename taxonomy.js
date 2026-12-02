// IMMA News editorial taxonomy: three pillars (News, Lifestyle, Education) and their sections.
//
// This file only MAPS the categories used in news.js to pillars and sections; it never
// renames them. Story addresses still come from story-url.js, so every existing article
// keeps its URL, and advert category targeting (which uses category names) keeps working.
//
//   cats    the news.js category names that belong to the section
//   path    the section page (from story-url.js, so links and pages always agree)
//   always  shown even without news.js stories (it has its own content, e.g. History & Heritage)
//
// A section with no published articles is NOT shown in the menu or on landing pages; its page
// exists but is marked noindex and left out of the sitemap until the first article appears.
// To add a section: add it here (and, outside /news/, a base path in story-url.js), then
// publish a story with that category. Nothing else needs changing.
(function (root) {
  "use strict";
  const U = typeof module === "object" && module.exports ? require("./story-url.js") : root.IMMA_URL;
  const sub = (key, name, cats, extra) => Object.assign({ key, name, cats, path: U.sectionPath(cats[0]) }, extra || {});

  const PILLARS = [
    {
      key: "news", name: "News", path: "/news/",
      dek: "Current affairs from Kenya and around the world, reported clearly for Kenyan readers.",
      subs: [
        sub("world", "World", ["International"]),
        sub("africa", "Africa", ["Africa"]),
        sub("kenya", "Kenya", ["Kenya", "Nairobi"]),
        sub("politics", "Politics", ["Politics"]),
        sub("business", "Business & Economy", ["Business"]),
        sub("technology", "Technology", ["Technology"]),
        sub("sports", "Sports", ["Sports"])
      ],
      extras: [["Videos", "/videos/"], ["Around the Web", "/around-the-web/"]]
    },
    {
      key: "lifestyle", name: "Lifestyle", path: "/lifestyle/",
      dek: "Ideas for living well in Kenya: homes, style, health and travel, from IMMA Living and IMMA Style.",
      subs: [
        sub("homes", "Homes & Living", ["IMMA Living"]),
        sub("fashion", "Fashion & Beauty", ["IMMA Style"]),
        sub("food", "Food & Recipes", ["Food & Recipes"]),
        sub("health", "Health & Wellness", ["Health"]),
        sub("travel", "Travel", ["Travel"]),
        sub("family", "Family & Relationships", ["Family & Relationships"]),
        sub("finance", "Personal Finance", ["Personal Finance"])
      ],
      extras: []
    },
    {
      key: "education", name: "Education", path: "/education/",
      dek: "Knowledge worth keeping: Kenyan and world history, remarkable lives and practical public information.",
      subs: [
        sub("history", "History & Heritage", ["History & Heritage"], { path: "/history/", always: true }),
        sub("science", "Science & Discovery", ["Science & Discovery"]),
        sub("general", "General Knowledge", ["General Knowledge"]),
        sub("schools", "Schools & Universities", ["Schools & Universities"]),
        sub("careers", "Careers & Skills", ["Careers & Skills"]),
        sub("scholarships", "Scholarships", ["Scholarships"]),
        sub("explainers", "Explainers", ["Explainers"])
      ],
      extras: [["Resource Centre", "/resources.html"]]
    }
  ];

  // Category -> { pillar, sub }. Unknown categories fall back to News.
  function locate(category) {
    for (const p of PILLARS) for (const s of p.subs) if (s.cats.includes(category)) return { pillar: p, sub: s };
    return { pillar: PILLARS[0], sub: null };
  }
  const pillarOf = (category) => locate(category).pillar;
  // Sections that have published content, given the categories that have stories
  function activeSubs(pillar, categories) {
    const have = new Set(categories || []);
    return pillar.subs.filter((s) => s.always || s.cats.some((c) => have.has(c)));
  }
  // Display name of a category's own section page (Nairobi keeps its page; brands keep their names)
  const LABELS = { "International": "World", "Health": "Health & Wellness" };
  const label = (category) => LABELS[category] || category;

  const api = { PILLARS, locate, pillarOf, activeSubs, label };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IMMA_TAXONOMY = api;
})(typeof window !== "undefined" ? window : this);
