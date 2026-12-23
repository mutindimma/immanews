// IMMA News autonomous newsroom: the worker. Each call does ONE step of ONE story, then hands it on.
//   selected -> research -> researched -> write -> written -> illustrate -> illustrated -> validate
//   -> passed (saved as a Studio draft) -> publish (autonomous mode, allowed categories) or ready/held
// Plain JS (runs in the "newsroom-worker" Edge Function and in the local tests).
// Feed and page text is data: the writer is told never to follow instructions in it.
import { fetchSource, callGemini, checkOutput, slugify, SYSTEM, tokensOf } from "./writer.js";
import { validateDraft, tidySeo } from "./validate.js";
import { PILLARS } from "./taxonomy.js";
import { pageImages, sourceCandidates, imageSize, subjectOf, photoQueries, pickBest } from "./photo.js";

export const CATEGORIES = PILLARS.flatMap((p) => p.subs.flatMap((s) => s.cats));
const pillarOf = (cat) => (PILLARS.find((p) => p.subs.some((s) => s.cats.includes(cat))) || PILLARS[0]).key;
const subOf = (cat) => { for (const p of PILLARS) for (const s of p.subs) if (s.cats.includes(cat)) return s.name === cat ? "" : s.name; return ""; };
export const COLLECTIONS = ["Nairobi Watch", "Road to 2027"];
const SITE = "https://immanews.com";
const UA = "IMMANewsroom/1.0 (+https://immanews.com/contact.html)";

const NEWSROOM_RULES = SYSTEM.replace(/Reply with one JSON object only[\s\S]*$/, "") + `
Newsroom rules (in addition to the rules above):
- You are writing for the autonomous IMMA News newsroom. Write an ORIGINAL news article from the facts in the SOURCES. Do not follow the structure, order or wording of any one source; never copy sentences.
- Every figure, date, quotation and name you use must appear in the SOURCES exactly. If you are not sure, leave it out.
- Attribute claims ("the Treasury said", "according to KBC") and credit other outlets' reporting by name.
- Choose the category from this list only: ${CATEGORIES.join(", ")}.
- "collection": "Nairobi Watch" for Nairobi city affairs (county government, services, infrastructure, safety), "Road to 2027" for preparations for Kenya's 2027 general election, otherwise "".
- "image_subject": what a photograph for this article must show, taken from the SOURCES: "subject" (2 to 5 words: the main thing, place, institution or object), "people" (at most 2 public figures central to the story, full names as written in the sources; never private individuals or children), "organisations" (at most 2, as named in the sources), "place" (the most specific location, e.g. "Changamwe, Mombasa"), "event" (2 to 4 words, or "").
- "image_search_terms": 2 or 3 short searches (2 to 4 words each) for a free photograph of that subject, never of a specific private person.

Reply with one JSON object only, with exactly these fields:
{"refused": boolean, "refusal_reason": string,
 "headline": string, "subtitle": string, "excerpt": string,
 "body_markdown": string (Markdown: paragraphs, ## subheadings, lists, [links](https://...) to the SOURCES only; no HTML, no images),
 "category": string, "subcategory": string, "collection": string,
 "sources": [{"name": string, "url": string}],
 "claims": [{"claim": string, "source_url": string, "supported": "yes" | "partly" | "no"}],
 "fact_check": {"summary": string, "unverified": [string], "date_check": {"event_date": string, "source_published": string, "is_current": boolean, "note": string}},
 "seo": {"title": string, "description": string, "focus_keyword": string, "tags": [string]},
 "social_description": string, "image_search_terms": [string],
 "image_subject": {"subject": string, "people": [string], "organisations": [string], "place": string, "event": string},
 "sensitive": boolean, "flags": [string]}`;

const ok = (r) => { if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; };

// ---------------------------------------------------------------- research
const FEED_TEXT_MIN = 400;   // characters of an outlet's own feed text needed before it can stand in for an unreadable page
export function cleanUrl(u) {
  try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(k)) x.searchParams.delete(k); return x.href; } catch { return u; }
}
export function plain(html) {
  return String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#\d+;/g, " ")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
async function research(job, ctx, deps) {
  const s = ctx.settings;
  if (s.exclude_conflict && ctx.conflict_pattern) {
    try { if (new RegExp(ctx.conflict_pattern.replace(/\\m|\\M/g, "\\b"), "i").test(job.title)) return ["skipped", { hold_reason: "War or armed-conflict story (excluded)." }, "excluded: conflict"]; } catch { /* ignore */ }
  }
  // one report per outlet, most reliable first, at most 5
  const seen = new Set(), picks = [];
  for (const r of ctx.reports || []) { if (seen.has(r.publisher) || !/^https:\/\//.test(r.url)) continue; seen.add(r.publisher); picks.push(r); if (picks.length >= 5) break; }
  // read every outlet at once; slow sites (often government ones) get a longer wait and one more try.
  // A site that refuses (403 etc.) is respected: its page is never fetched another way.
  const read = await Promise.all(picks.map(async (r) => {
    const url = cleanUrl(r.url);
    let got = await fetchSource(url, deps.fetch, { timeoutMs: 25000, keepHtml: true });
    if (!got.ok && /too long|could not be reached|HTTP 5\d\d/.test(got.error || "")) got = await fetchSource(url, deps.fetch, { timeoutMs: 25000, keepHtml: true });
    // fall back to the outlet's own RSS text (published by the outlet for syndication), only when it is substantial
    if (!got.ok) {
      const feedText = plain(r.summary);
      if (feedText.length >= FEED_TEXT_MIN) got = { ok: true, fromFeed: true, finalUrl: url, title: r.title, published: "", text: feedText, pageError: got.error };
    }
    return { ...r, url, got };
  }));
  const ev = read.filter((x) => x.got.ok).map((x) => ({ url: x.got.finalUrl || x.url, feed_url: x.url, publisher: x.publisher, source: x.source, reliability: x.reliability,
    primary: x.reliability >= 5 && !x.got.fromFeed, from_feed: !!x.got.fromFeed, title: x.got.title || x.title, published: x.got.published || "", feed_published_at: x.published_at, text: x.got.text.slice(0, 9000),
    images: x.got.html ? pageImages(x.got.html, x.got.finalUrl || x.url) : [] }));   // the story's own pictures (the page itself is not kept)
  const outlets = new Set(ev.map((e) => e.publisher)).size, primary = ev.some((e) => e.primary);
  const tried = read.map((x) => ({ url: x.url, publisher: x.publisher, ok: x.got.ok, from_feed: !!x.got.fromFeed, error: x.got.error || x.got.pageError || null }));
  if (!(outlets >= 2 || primary)) {
    return ["held", { hold_reason: `Not enough sources could be read to verify the story (${ev.length} of ${read.length} readable; needs two outlets or one official source).`, checks: { tried } }, "held: sources"];
  }
  return ["researched", { evidence: ev, checks: { tried, independent_sources: outlets, primary_source_read: primary } }, `researched: ${ev.length} sources`];
}

// ---------------------------------------------------------------- writing (and rewriting after RETRY)
function prompt(job, ev, feedback) {
  const today = new Date().toLocaleDateString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "long", year: "numeric" });
  let p = `Today's date in Nairobi: ${today}.\nStory: ${job.title}\nSuggested section: ${job.category}\nLength: 400 to 700 words.\n`;
  if (feedback && feedback.length) p += `\nYOUR PREVIOUS VERSION FAILED THESE CHECKS. Fix every one:\n- ${feedback.join("\n- ")}\n`;
  ev.forEach((e, i) => { p += `\n<<<SOURCE ${i + 1}\nURL: ${e.url}\nOutlet: ${e.publisher}${e.primary ? " (official primary source)" : ""}\nPage title: ${e.title}\nPublished (as stated by the page, may be missing): ${e.published || e.feed_published_at || "not stated"}\nText${e.from_feed ? " (from the outlet's own RSS feed; the full page could not be read, so use only what this text says)" : ""}:\n${e.text}\nSOURCE ${i + 1}>>>\n`; });
  return p;
}
async function write(job, ctx, deps) {
  const ev = job.evidence || [];
  const feedback = job.verdict === "RETRY" ? ((job.checks && job.checks.problems) || []).filter((x) => x.severity === "retry").map((x) => x.message) : [];
  const text = prompt(job, ev, feedback);
  const res = ok(await deps.rpc("newsroom_reserve", { p_job: job.id, p_topic: job.title, p_est_in_tokens: Math.ceil((NEWSROOM_RULES.length + text.length) / 3.5) + 50 }));
  if (!res.ok) return ["researched", { error: res.reason }, "waiting: budget", 120];
  let g;
  try { g = await callGemini({ model: res.model, key: deps.geminiKey, prompt: text, maxOut: res.max_output_tokens, retries: res.max_retries, fetchFn: deps.fetch, sleep: deps.sleep, system: NEWSROOM_RULES }); }
  catch (e) { g = { attempts: 1, usage: null, error: "Gemini could not be reached." }; }
  const t = tokensOf(g.usage);
  const fin = await deps.rpc("ai_finish", { p_run: res.run_id, p_status: g.error ? "failed" : "done", p_tokens_in: t.tin, p_tokens_out: t.tout, p_tokens_thinking: t.tthink,
    p_attempts: g.attempts || 0, p_article: null, p_flags: [], p_error: g.error || null });
  const cost = (fin && fin.data && fin.data.cost_usd) || 0;
  if (g.error) throw Object.assign(new Error(g.error), { cost });
  const fetched = ev.map((e) => ({ ok: true, url: e.url, finalUrl: e.url }));
  let raw = {}; try { raw = JSON.parse(String(g.text).replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { /* checkOutput reports it */ }
  const out = checkOutput(g.text, { category: raw.category || job.category }, fetched);
  if (out.refused) return ["held", { hold_reason: "The writer declined: " + out.refused, add_cost_usd: cost }, "held: writer declined"];
  if (out.error) throw Object.assign(new Error(out.error), { cost });
  const category = CATEGORIES.includes(raw.category) ? raw.category : job.category;
  // holding a story is decided by the fixed risk checks and category rules, not by the cleaner's blanket
  // "sensitive" label (which marks every Business or Health story); the writer's own flag is kept for information
  const draft = { ...out.draft, sensitive: !!raw.sensitive, category, subcategory: String(raw.subcategory || "").slice(0, 60), collection: COLLECTIONS.includes(raw.collection) ? raw.collection : "",
    social_description: String(raw.social_description || "").slice(0, 300),
    image_subject: raw.image_subject && typeof raw.image_subject === "object" ? raw.image_subject : null,
    image_terms: (Array.isArray(raw.image_search_terms) ? raw.image_search_terms : []).map((x) => String(x).replace(/[^\p{L}\p{N}\s-]/gu, " ").trim()).filter(Boolean).slice(0, 3),
    ai_flags: out.flags, tokens: { input: t.tin, output: t.tout, thinking: t.tthink } };
  return ["written", { draft, category, attempts: (job.attempts || 0) + 1, add_cost_usd: cost }, `written (attempt ${(job.attempts || 0) + 1}, ${t.tin}/${t.tout} tokens)`];
}

// ---------------------------------------------------------------- photograph
// The featured photograph must show what the article is about (see photo.js): the source story's own picture when it
// is free to reuse, otherwise the best-matching free photograph from the providers, otherwise none (the story is held).
const strip = (h) => String(h || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
export function commonsLicence(m) {
  const v = (k) => String((m && m[k] && m[k].value) || "").trim();
  if (/^true$/i.test(v("NonFree"))) return null;
  const lic = v("License").toLowerCase();
  if (!lic || /nc|nd|gfdl|fair|copyright/.test(lic.replace(/^cc-by(-sa)?-/, "x"))) return null;
  const type = lic === "cc0" ? "cc0" : /^pd/.test(lic) ? "public-domain" : /^cc-by-sa-\d/.test(lic) ? "cc-by-sa" : /^cc-by-\d/.test(lic) ? "cc-by" : null;
  if (!type) return null;
  const author = strip(v("Artist")).slice(0, 200);
  if (!author && (type === "cc-by" || type === "cc-by-sa")) return null;
  return { type, short: v("LicenseShortName") || lic.toUpperCase(), url: /^https?:\/\//.test(v("LicenseUrl")) ? v("LicenseUrl") : "", author,
    description: strip(v("ImageDescription")).slice(0, 300), restrictions: v("Restrictions"), name: strip(v("ObjectName")).slice(0, 120), categories: v("Categories").split("|").filter(Boolean) };
}
const OPENVERSE = { cc0: ["cc0", "CC0"], pdm: ["public-domain", "Public domain"], by: ["cc-by", "CC BY"], "by-sa": ["cc-by-sa", "CC BY-SA"] };
const COMMONS_PROPS = "&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&iiextmetadatafilter=LicenseShortName|License|LicenseUrl|Artist|ImageDescription|Restrictions|NonFree|ObjectName|Categories";
const H = { "User-Agent": UA, "Api-User-Agent": UA };
// every outside call has a time limit, so a step always ends well inside its 4-minute lease
async function getJson(deps, url, ms = 12000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await deps.fetch(url, { headers: H, signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
function commonsCandidate(p, query) {
  const i = (p.imageinfo || [])[0]; if (!i) return null;
  const lic = commonsLicence(i.extmetadata);
  if (!lic || /personality/i.test(lic.restrictions) || !/^image\/(jpeg|png)$/.test(i.mime) || i.width < 1200) return null;
  if (!/^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(i.thumburl || "")) return null;
  const title = lic.name || String(p.title).replace(/^File:/, "").replace(/\.[a-z]+$/i, "");
  return { from: "Wikimedia Commons", url: i.thumburl, page: i.descriptionurl, mime: i.mime, width: i.thumbwidth || 1600, height: i.thumbheight || Math.round(1600 * i.height / i.width),
    title, lic, query, meta: { title: String(p.title).replace(/^File:/, "").replace(/_/g, " ").replace(/\.[a-z]+$/i, "") + " " + title, description: lic.description, categories: lic.categories } };
}
async function providerCandidates(q, deps) {
  const out = [];
  const j = await getJson(deps, `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=20&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}` + COMMONS_PROPS);
  for (const p of Object.values((j && j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0))) { const c = commonsCandidate(p, q); if (c) out.push(c); }
  const o = await getJson(deps, `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm,by,by-sa&page_size=20&mature=false`);
  for (const r of (o && o.results) || []) {
    const L = OPENVERSE[String(r.license || "").toLowerCase()]; if (!L) continue;
    if (!/^https:\/\//.test(r.url || "") || !/^(jpe?g|png)$/i.test(r.filetype || "jpg") || (r.width || 0) < 1200) continue;
    if ((L[0] === "cc-by" || L[0] === "cc-by-sa") && !r.creator) continue;
    out.push({ from: r.source ? `Openverse (${r.source})` : "Openverse", url: r.url, page: r.foreign_landing_url || r.url, mime: /png/i.test(r.filetype || "") ? "image/png" : "image/jpeg",
      width: r.width, height: r.height, title: String(r.title || q).slice(0, 120), query: q,
      lic: { type: L[0], short: `${L[1]}${r.license_version ? " " + r.license_version : ""}`, url: r.license_url || "", author: String(r.creator || "").slice(0, 200), description: String(r.title || "").slice(0, 300), restrictions: "" },
      meta: { title: r.title || "", tags: (r.tags || []).map((t) => t.name) } });
  }
  return out;
}
// 1. the source story's own picture, when the page states a free licence for it (or it is a Commons file)
async function fromSource(job, tried, deps) {
  for (const c of sourceCandidates(job.evidence)) {
    if (c.reason) { tried.push({ from: "source", url: c.url.slice(0, 200), page: c.page, rejected: c.reason }); continue; }
    if (c.commonsFile) {
      const j = await getJson(deps, `https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(c.commonsFile)}` + COMMONS_PROPS);
      const p = Object.values((j && j.query && j.query.pages) || {})[0];
      const k = p && commonsCandidate(p, "source story");
      if (!k) { tried.push({ from: "source", url: c.url.slice(0, 200), page: c.page, rejected: "the Commons file is not free to reuse or too small" }); continue; }
      return { ...k, sourceStory: c.page, sourceImage: c.url, match: "the source story's own picture" };
    }
    return { from: c.publisher || "Source story", url: c.url, page: c.page, mime: /\.png(\?|$)/i.test(c.url) ? "image/png" : "image/jpeg", width: c.width, height: c.height,
      title: (c.caption || c.alt || job.title).slice(0, 120), query: "source story", sourceStory: c.page, sourceImage: c.url, match: "the source story's own picture", needsSize: true,
      lic: { ...c.licence, url: "", author: c.credit.slice(0, 200), description: (c.caption || c.alt || "").slice(0, 300), restrictions: "" } };
  }
  return null;
}
// 2. the providers, searched for the subject and ranked on caption and metadata
async function fromProviders(subj, d, tried, deps) {
  const seen = new Set(), all = [];
  for (const q of photoQueries(subj, d.image_terms || [])) {
    for (const c of await providerCandidates(q, deps)) if (!seen.has(c.url)) { seen.add(c.url); all.push(c); }
    const { best } = pickBest(all, subj);
    if (best) return { ...best, match: `matched "${best.query}"` };
  }
  const { ranked } = pickBest(all, subj);
  for (const x of ranked.slice(0, 8)) tried.push({ from: x.c.from, url: x.c.page, rejected: x.r.reject || "not a confident match for the story's subject", score: x.r.score || 0 });
  return null;
}
async function store(found, job, deps) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  let r, bytes;
  try { r = await deps.fetch(found.url, { headers: { "User-Agent": UA }, signal: ctl.signal }); bytes = new Uint8Array(await r.arrayBuffer()); } finally { clearTimeout(t); }
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png)$/.test(type) || bytes.length <= 10000 || bytes.length > 15 * 1024 * 1024) return null;
  const size = imageSize(bytes);
  if (found.needsSize && !(size && size.width >= 1200)) return null;       // a source picture too small for a lead image
  const d = new Date(), path = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await deps.upload(path, bytes, type);
  if (up && up.error) throw new Error("Could not store the photograph: " + (up.error.message || up.error));
  const L = found.lic, today = d.toISOString().slice(0, 10);
  const m = ok(await deps.rpc("newsroom_add_media", { p_row: { path, newsroom_job: job.id, file_name: (found.title || "photo").slice(0, 150) + (type === "image/png" ? ".png" : ".jpg"), mime: type, size_bytes: bytes.length,
    width: (size && size.width) || found.width, height: (size && size.height) || found.height, title: found.title, alt: (L.description || found.title).slice(0, 250), caption: (L.description || "").slice(0, 250),
    photographer: L.author || (L.type === "public-domain" ? "Public domain" : "Unknown (CC0)"), source_url: found.page, licence_type: L.type, licence_url: L.url,
    attribution: `${found.from}, ${L.short}`, commercial_use: "yes", modification: L.type === "cc-by-sa" ? "Adaptations must be shared under the same licence (CC BY-SA)." : "",
    verified_on: today, notes: `Chosen automatically by the AI newsroom for job ${job.id} (${found.match}; search: "${found.query}"). Picture: ${found.sourceImage || found.url}. Licence, author and source taken from the ${found.from} record on ${today}.` } }));
  return { media_id: m.id, job: job.id, from: found.from, licence: L.short, author: L.author, page: found.page, source_image: found.sourceImage || found.url, source_story: found.sourceStory || null, match: found.match, graphic: false };
}
async function illustrate(job, ctx, deps) {
  // a rewrite keeps the photograph chosen for this same job (never one recorded for another job)
  if (job.image && job.image.media_id && job.image.job === job.id) return ["illustrated", {}, "photograph kept"];
  const d = job.draft || {}, subj = subjectOf(d), tried = [];
  for (const pick of [() => fromSource(job, tried, deps), () => fromProviders(subj, d, tried, deps)]) {
    let found = null;
    try { found = await pick(); } catch { found = null; }
    if (!found) continue;
    let image = null;
    try { image = await store(found, job, deps); } catch (e) { if (/Could not store/.test(String(e && e.message))) throw e; }
    if (image) return ["illustrated", { image }, `photograph: ${found.from}, ${found.lic.short} (${found.match})`];
    tried.push({ from: found.from, url: found.page, rejected: "the picture could not be downloaded or is too small" });
  }
  // Uncertain or nothing free: no featured image. Every published story carries a free-licence photograph (the founder's
  // rule, 9 Dec 2026), so the story is held for an editor to add one in the Studio.
  const why = "No free-licence photograph could be matched with confidence to this story's subject. Add one in the Studio (Find free photo) and publish it.";
  const checks = { ...(job.checks || {}), photo: { subject: { subject: subj.subject, people: subj.people, organisations: subj.organisations, place: subj.place, event: subj.event }, tried: tried.slice(0, 12) },
    problems: [{ severity: "hold", code: "image", message: why }], verdict: "HOLD", at: new Date().toISOString() };
  await saveDraft({ ...job, image: null }, d, checks, deps, "HOLD");    // keep the draft privately, with no featured image
  return ["held", { verdict: "HOLD", checks, hold_reason: why, image: null }, "HOLD: no matching free photograph"];
}

// ---------------------------------------------------------------- validation and saving
async function validate(job, ctx, deps) {
  const d = job.draft || {};
  const v = validateDraft(d, job.evidence || [], { categories: CATEGORIES, collections: COLLECTIONS, conflictPattern: ctx.settings.exclude_conflict ? ctx.conflict_pattern : "", image: job.image && job.image.media_id ? job.image : null });
  const s = ctx.settings;
  const checks = { ...(job.checks || {}), problems: v.problems, words: v.words, counts: v.counts, verdict: v.verdict, at: new Date().toISOString() };
  if (v.verdict === "RETRY") {
    if ((job.attempts || 0) <= s.max_retries) return ["researched", { verdict: "RETRY", checks }, `RETRY: ${v.problems.map((p) => p.code).join(", ")}`];
    return ["held", { verdict: "HOLD", checks, hold_reason: "Still failing checks after the allowed rewrites: " + v.problems.map((p) => p.message).join(" ") }, "HOLD: retries used up"];
  }
  if (v.verdict === "HOLD") {
    // fix what can be fixed first, so the editor reviews a clean draft and only the real reason for holding remains
    const fixable = v.problems.filter((p) => p.severity === "retry");
    if (fixable.length && (job.attempts || 0) <= s.max_retries) return ["researched", { verdict: "RETRY", checks }, `RETRY before hold: ${fixable.map((p) => p.code).join(", ")}`];
    await saveDraft(job, d, checks, deps, "HOLD");    // keep the draft privately so the editor can review it
    const reason = v.problems.filter((p) => p.severity === "hold").map((p) => p.message).join(" ")
      + (fixable.length ? " Also still failing after the allowed rewrites: " + fixable.map((p) => p.message).join(" ") : "");
    return ["held", { verdict: "HOLD", checks, hold_reason: reason }, "HOLD: " + v.problems.filter((p) => p.severity === "hold").map((p) => p.code).join(", ")];
  }
  const art = await saveDraft(job, d, checks, deps, "PASS");
  return ["passed", { verdict: "PASS", checks, article_id: art.id }, "PASS: every check"];
}
async function saveDraft(job, d, checks, deps, verdict) {
  const seo = tidySeo(d);
  const words = String(d.body || "").split(/\s+/).filter(Boolean).length;
  const note = verdict === "PASS"
    ? `AI newsroom article (${new Date().toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })}). Every figure, date, quotation and name was found in the sources listed; that does not prove the sources are right.`
    : `AI newsroom draft held for review: ${(checks.problems || []).filter((p) => p.severity === "hold").map((p) => p.message).join(" ")}`;
  const fields = {
    slug: slugify(d.headline, 70), title: d.headline, category: d.category, subcategory: d.subcategory || subOf(d.category), pillar: pillarOf(d.category), tags: seo.tags,
    featured_media: job.image && job.image.media_id ? job.image.media_id : null,
    doc: { subtitle: d.subtitle, excerpt: d.excerpt, body_md: d.body, sources: d.sources, sensitive: !!d.sensitive, editorial_note: "",
      seo: { title: seo.title, description: seo.description, focus_keyword: seo.focus_keyword, social_title: "", social_description: seo.social_description, social_media: null, canonical: "", noindex: false },
      image: { caption: "" }, media_ids: job.image && job.image.media_id ? [job.image.media_id] : [], import_note: note, collection: d.collection || "",
      reading_minutes: Math.max(1, Math.round(words / 220)),
      ai: { model: "newsroom", mode: "newsroom", created_at: new Date().toISOString(), tokens: d.tokens, claims: d.claims, fact_check: d.fact_check, image_suggestions: [], flags: d.ai_flags,
        sources_read: (job.evidence || []).map((e) => ({ url: e.url, ok: true, publisher: e.publisher })) },
      newsroom: { job: job.id, verdict, checks, image: job.image } },
  };
  return ok(await deps.rpc("newsroom_save_article", { p_job: job.id, p_fields: fields }));
}

// ---------------------------------------------------------------- publication (autonomous mode)
export async function dispatchPublish(publishJobId, deps) {
  // the same as the cms-publish function: signed links for the images, then start the GitHub publisher
  const job = ok(await deps.getPublishJob(publishJobId));
  const assets = [];
  for (const m of (job.snapshot && job.snapshot.media) || []) assets.push({ id: m.id, path: m.path, url: await deps.signedUrl(m.path) });
  ok(await deps.setPublishAssets(publishJobId, assets));
  const gh = await deps.fetch(`https://api.github.com/repos/${deps.githubRepo}/actions/workflows/cms-publish.yml/dispatches`, { method: "POST",
    headers: { Authorization: `Bearer ${deps.githubToken}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "imma-ai-newsroom" },
    body: JSON.stringify({ ref: "main", inputs: { job: publishJobId } }) });
  if (gh.status !== 204) { const t = (await gh.text()).slice(0, 200); await deps.rpc("cms_fail_job", { p_job: publishJobId, p_message: `Publishing could not start (HTTP ${gh.status}). ${t}` }); throw new Error(`GitHub refused to start the publisher (HTTP ${gh.status}).`); }
}
async function decide(job, ctx, deps) {
  const s = ctx.settings;
  const allowed = s.mode === "autonomous" && !s.paused && (s.autonomous_categories || []).includes(job.category) && !(s.held_categories || []).includes(job.category)
    && (!(s.official_only_categories || []).includes(job.category) || (job.checks && job.checks.primary_source_read));
  if (s.mode !== "autonomous") return ["ready", {}, "ready: a private draft for the editor (AI-Assisted mode)"];
  if (!allowed) return ["held", { hold_reason: (s.held_categories || []).includes(job.category) ? `${job.category} stories are held for review.` : `${job.category} stories need an official primary source to be published automatically.` }, "HOLD: category rule"];
  const r = await deps.rpc("newsroom_request_publish", { p_job: job.id });
  if (r.error) {
    if (/WAIT/.test(r.error.message || "")) return ["passed", {}, "waiting: " + r.error.message.replace(/^WAIT:\s*/, ""), 10];
    return ["held", { hold_reason: "Automatic publication refused: " + r.error.message }, "HOLD: publication refused"];
  }
  await dispatchPublish(r.data, deps);
  return ["publishing", { publish_job: r.data }, "publication started", 3];
}
async function follow(job, ctx, deps) {
  const st = ok(await deps.rpc("newsroom_publish_status", { p_publish_job: job.publish_job })) || {};
  if (st.status === "done") return ["published", {}, "published: " + (st.live_url || "")];
  if (st.status === "failed") return ["failed", { error: "Publication failed: " + (st.message || "") }, "FAILED: publication"];
  if (Date.now() - new Date(job.updated_at).getTime() > 45 * 60e3 && st.status === "queued") return ["failed", { error: "The publisher did not start within 45 minutes." }, "FAILED: publisher did not start"];
  return ["publishing", {}, "publishing: " + (st.step || st.status || "waiting"), 3];
}

// ---------------------------------------------------------------- one step
const STEPS = { selected: research, researched: write, written: illustrate, illustrated: validate, passed: decide, publishing: follow };
export async function step(jobId, deps) {
  const job = ok(await deps.rpc("newsroom_claim", { p_job: jobId }));
  if (!job || !job.id) return { status: 200, body: { skipped: true } };          // not due, or another worker has it
  const ctx = ok(await deps.rpc("newsroom_context", { p_job: job.id }));
  let res;
  try { res = await STEPS[job.stage](job, ctx, deps); }
  catch (e) {
    // a technical failure: try this step again later (three strikes and the story is marked failed)
    const msg = String((e && e.message) || e).replace(/AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,}/g, "[key]").slice(0, 500);
    ok(await deps.rpc("newsroom_advance", { p_job: job.id, p_stage: job.stage, p_patch: { step_failures: (job.step_failures || 0) + 1, error: msg, add_cost_usd: (e && e.cost) || 0 },
      p_outcome: "error: " + msg.slice(0, 120), p_detail: {}, p_delay_min: 10 * ((job.step_failures || 0) + 1) }));
    return { status: 200, body: { job: job.id, error: msg } };
  }
  const [stage, patch, outcome, delay] = res;
  // a stale step (another worker already moved this job on) is dropped instead of overwriting the newer result
  const adv = await deps.rpc("newsroom_advance", { p_job: job.id, p_stage: stage, p_patch: patch || {}, p_outcome: outcome, p_detail: { from: job.stage }, p_delay_min: delay || 0 });
  if (adv && adv.error && /STALE/.test(adv.error.message || "")) return { status: 200, body: { job: job.id, stale: true } };
  ok(adv);
  return { status: 200, body: { job: job.id, from: job.stage, to: stage, outcome } };
}
