// IMMA News autonomous newsroom: the quality checks. Plain code, no AI judgement, so the same article
// always gets the same result. Each problem is either RETRY (the writer can fix it) or HOLD (a person
// must look: legal, factual or editorial risk). An article passes only with no problems at all.
//
// What "verified" means here: every figure, date, quotation and name in the article is found in
// the source pages that were actually retrieved. It does not prove the sources themselves are right.

const norm = (s) => String(s || "").normalize("NFKC").replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"').replace(/\s+/g, " ").toLowerCase();
const words = (s) => norm(s).replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter(Boolean);
const stripLinks = (md) => String(md || "").replace(/\]\([^)]*\)/g, "]").replace(/https?:\/\/\S+/g, " ");

// Laws and topics IMMA does not publish without a person checking (launch scope)
export const HOLD_PATTERNS = [
  ["crime, courts or accusations", /\b(accus(?:ed|es|ation)s?|alleg(?:ed|edly|ation|ations)|charged with|arrest(?:ed|s)?|suspects?|fraud\w*|corrupt\w*|graft|embezzl\w*|murder\w*|manslaughter|rape[ds]?|defile\w*|assault\w*|lawsuit|sued|su(?:es|ing) |convict\w*|acquit\w*|sentenced|bribe\w*|scandal\w*|court ruling|high court|court of appeal|supreme court|magistrate)\b/i],
  ["elections and campaigns", /\b(iebc|elections?|electoral|ballots?|by-elections?|campaign(?:s|ing)?|aspirants?|running mate|nomination(?:s)? for (?:governor|president|senator|mp)|2027 (?:general )?(?:election|polls))\b/i],
  ["sensitive personal information", /\b(a minor|minors|\d{1,2}-year-old (?:girl|boy|pupil|student|child)|(?:girl|boy),? aged \d{1,2}|hiv status|home address|phone number|id number|medical records? of)\b/i],
];
const CLICKBAIT = /(you won'?t believe|shocking|jaw-?dropping|what happened next|mind-?blowing|!|\?\s*$)/i;
const ATTRIBUTION = /\b(said|says|according to|told|stated|announced|reported|confirmed|noted|added)\b/i;

function numbersIn(text) {
  // figures worth checking: two or more digits, decimals, or anything with a %, currency or a scale word
  const t = stripLinks(text);
  const out = new Set();
  for (const m of t.matchAll(/(?:ksh|sh|us\$|\$|€|£)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|per ?cent|million|billion|trillion|bn|m\b)?/gi)) {
    const raw = m[0].trim();
    const digits = raw.replace(/[^\d.]/g, "").replace(/\.$/, "");
    if (!digits) continue;
    if (digits.replace(".", "").length >= 2 || /%|cent|million|billion|trillion|bn|ksh|sh|\$|€|£/i.test(raw)) out.add(digits);
  }
  return [...out];
}
function quotesIn(text) {
  return [...String(text || "").matchAll(/[“"]([^”"]{12,400})[”"]/g)].map((m) => m[1].trim()).filter((q) => q.split(/\s+/).length >= 4);
}
const STOP = new Set("the a an and or of in on at to for by with from as is are was were this that these those it its his her their our new kenya kenyan nairobi africa african imma news january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday mr mrs ms dr prof president cabinet secretary governor minister county national government ministry".split(" "));
function namesIn(text) {
  // two or three capitalised words in a row, not at the start of a sentence (likely people or bodies)
  const out = new Set();
  const t = stripLinks(text).replace(/^#+.*$/gm, " ");
  for (const m of t.matchAll(/(?<![.!?]\s|^|\n)\b([A-Z][a-z'’-]{2,}(?:\s+[A-Z][a-z'’-]{2,}){1,2})\b/g)) {
    const ws = m[1].split(/\s+/);
    if (ws.every((w) => STOP.has(w.toLowerCase()))) continue;
    out.add(m[1]);
  }
  return [...out];
}
function shingles(ws, n = 8) { const s = new Set(); for (let i = 0; i + n <= ws.length; i++) s.add(ws.slice(i, i + n).join(" ")); return s; }

// draft: { headline, subtitle, excerpt, body, sources[], seo{}, category, collection, ai_flags[] }
// evidence: [{ url, publisher, primary, text }], ctx: { categories[], collections[], conflictPattern, image, sensitive }
export function validateDraft(draft, evidence, ctx = {}) {
  const problems = [];
  const add = (severity, code, message) => problems.push({ severity, code, message });
  const evAll = norm(evidence.map((e) => `${e.title || ""} ${e.text || ""}`).join(" \n "));
  const evDigits = evAll.replace(/(\d),(\d)/g, "$1$2");
  const article = [draft.headline, draft.subtitle, draft.excerpt, draft.body].join("\n");
  const plain = stripLinks(article);

  // 1. facts: figures, quotations and names must be found in the retrieved sources
  const missingNums = numbersIn(article).filter((n) => !evDigits.includes(n.replace(/,/g, "")));
  if (missingNums.length) add("retry", "figures", `These figures are not in the sources: ${missingNums.slice(0, 8).join(", ")}. Use only figures the sources give, exactly.`);
  const missingQuotes = quotesIn(article).filter((q) => !evAll.includes(norm(q)));
  if (missingQuotes.length) add("retry", "quotes", `These quotations are not word for word in the sources: ${missingQuotes.slice(0, 3).map((q) => `"${q.slice(0, 60)}…"`).join("; ")}. Quote exactly or paraphrase with attribution.`);
  const missingNames = namesIn(article).filter((n) => !evAll.includes(norm(n)) && !n.split(/\s+/).filter((w) => !STOP.has(w.toLowerCase())).every((w) => evAll.includes(norm(w))));
  if (missingNames.length) add("retry", "names", `These names are not in the sources: ${missingNames.slice(0, 8).join(", ")}. Remove them or use the names exactly as the sources give them.`);
  if ((draft.ai_flags || []).some((f) => /not fully supported/.test(f))) add("retry", "claims", "Some claims are not supported by the sources: remove them or base them on what the sources say.");
  if ((draft.ai_flags || []).some((f) => /do not point to a source/.test(f))) add("retry", "links", "The text links to pages that are not among the sources: remove those links.");
  if ((draft.ai_flags || []).some((f) => /may not be recent/.test(f))) add("hold", "old-news", "The event may not be recent: a person should check the date before it is published.");

  // 2. originality: no long passages shared with any one source
  const dws = words(plain), dsh = shingles(dws);
  for (const e of evidence) {
    const esh = shingles(words(e.text));
    let shared = 0; for (const s of dsh) if (esh.has(s)) shared++;
    const ratio = dsh.size ? shared / dsh.size : 0;
    if (ratio > 0.05) add("retry", "originality", `The text is too close to ${e.publisher || "a source"} (${Math.round(ratio * 100)}% of 8-word passages shared). Rewrite entirely in IMMA's own words and structure.`);
  }
  const hw = new Set(words(draft.headline));
  for (const e of evidence) { const tw = words(e.title); if (tw.length >= 5 && tw.filter((w) => hw.has(w)).length / tw.length > 0.8) add("retry", "headline-copy", `The headline is nearly the same as ${e.publisher || "a source"}'s. Write an original headline.`); }

  // 3. headline and format
  if (!draft.headline || draft.headline.length < 30 || draft.headline.length > 110) add("retry", "headline-length", "The headline must be 30 to 110 characters.");
  if (CLICKBAIT.test(draft.headline || "")) add("retry", "clickbait", "The headline must state the news plainly (no exclamation, question or sensational wording).");
  const wc = dws.length;
  if (wc < 250) add("retry", "length", `The article is too short (${wc} words); it needs at least 250 words of substance from the sources.`);
  if (String(draft.body || "").split(/\n\s*\n/).filter((p) => p.trim()).length < 3) add("retry", "format", "Use at least three paragraphs.");
  if (/<[a-z][^>]*>/i.test(draft.body || "")) add("retry", "html", "No HTML in the text.");
  if (!draft.subtitle || draft.subtitle.length < 20) add("retry", "subtitle", "Add a subtitle of at least 20 characters.");
  if (!(draft.sources || []).length) add("retry", "sources", "List the sources the article is based on.");

  // 4. legal and editorial risk (launch scope: a person decides)
  for (const [label, rx] of HOLD_PATTERNS) { const m = plain.match(rx); if (m) add("hold", "risk", `Mentions ${label} ("${m[0]}"): held for a person to check.`); }
  if (ctx.conflictPattern) { try { const cm = plain.match(new RegExp(ctx.conflictPattern.replace(/\\m|\\M/g, "\\b"), "i")); if (cm) add("hold", "conflict", `War or armed conflict ("${cm[0]}"): IMMA News does not publish these automatically.`); } catch { /* bad pattern: skip */ } }
  // statements of opinion must be attributed
  const opinion = plain.split(/(?<=[.!?])\s+/).filter((s) => /\b(should|must|ought to|best|worst|disaster|failure|success)\b/i.test(s) && !ATTRIBUTION.test(s));
  if (opinion.length > 1) add("retry", "opinion", `Some sentences read as IMMA's opinion: attribute them to a source or rewrite as facts (for example: "${opinion[0].slice(0, 80)}…").`);

  // 5. category, collection, image
  if (!(ctx.categories || []).includes(draft.category)) add("retry", "category", `Choose one of the site's categories (got "${draft.category}").`);
  if (draft.collection && !(ctx.collections || []).includes(draft.collection)) add("retry", "collection", "Use only an existing collection, or none.");
  if (ctx.image === null) add("hold", "image", "No photograph or IMMA graphic could be attached.");

  const hold = problems.some((p) => p.severity === "hold");
  return { verdict: hold ? "HOLD" : problems.length ? "RETRY" : "PASS", problems, words: wc,
    counts: { figures: numbersIn(article).length, quotes: quotesIn(article).length, names: namesIn(article).length } };
}

// Deterministic tidying that needs no AI: SEO lengths and descriptions
export function tidySeo(d) {
  const cut = (s, n) => { s = String(s || "").trim(); if (s.length <= n) return s; const c = s.slice(0, n - 1); return c.slice(0, c.lastIndexOf(" ") > n * 0.6 ? c.lastIndexOf(" ") : n - 1).replace(/[,;:\s]+$/, "") + "…"; };
  const seo = d.seo || {};
  const desc = seo.description && seo.description.length >= 50 ? seo.description : d.excerpt || d.subtitle || "";
  return { title: cut(seo.title || d.headline, 60), description: cut(desc, 155), focus_keyword: cut(seo.focus_keyword || "", 60),
    social_description: cut(d.social_description || desc, 200), tags: (seo.tags || []).slice(0, 8) };
}
