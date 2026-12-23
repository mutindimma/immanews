// IMMA News newsroom: choosing a featured photograph that shows what the article is about.
// Pure functions (no network), used by newsroom.js and the local tests.
//
//   1. The source story's own picture, when the page states a free licence for it (or it is a Wikimedia
//      Commons file) and it is not a logo, banner, advert or generic thumbnail.
//   2. Otherwise a free photograph from the image providers, searched for the article's subject, people,
//      organisations, place and event, ranked on its caption and metadata. A candidate that shows a
//      different person, place or event is rejected.
//   3. If nothing matches with confidence, no photograph: the featured image stays empty (and the newsroom
//      holds the story for an editor, under the free-photographs rule).

// ---------------------------------------------------------------- the source page's pictures
// Logos, site-wide banners, adverts, icons and stock thumbnails: never a story's photograph
export const GENERIC_IMAGE = /(^|[\/_.-])(logo|logos|favicon|sprite|icons?|avatar|placeholder|default|fallback|banner|masthead|header[-_]?image|watermark|adverts?|ads?|advertising|sponsor(ed)?|promo|share[-_]?image|og[-_]?(image|default)|social[-_]?(card|share)|blank|spacer|pixel|1x1|no[-_]?image|missing)([\/_.-]|$)/i;
const AD_HOSTS = /(doubleclick\.net|googlesyndication\.com|adservice\.google|amazon-adsystem\.com|taboola\.com|outbrain\.com|adnxs\.com|criteo\.)/i;

const unent = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, " ");
const stripTags = (s) => unent(String(s || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag); return m ? unent(m[2] ?? m[3] ?? m[4] ?? "").trim() : ""; };
const abs = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
const textOf = (v) => (v == null ? "" : typeof v === "string" ? v : Array.isArray(v) ? v.map(textOf).filter(Boolean).join(", ") : typeof v === "object" ? textOf(v.name || v.text || v["@value"] || "") : String(v));

// Every picture the page offers for itself: og:image / twitter:image, JSON-LD image objects, and figures in the article.
export function pageImages(html, pageUrl) {
  const out = new Map();
  const add = (url, info) => {
    const u = abs(url, pageUrl); if (!u) return;
    const cur = out.get(u) || { url: u, alt: "", caption: "", width: 0, height: 0, license: "", credit: "", from: [] };
    for (const [k, v] of Object.entries(info)) {
      if (k === "from") { if (!cur.from.includes(v)) cur.from.push(v); }
      else if (v && !cur[k]) cur[k] = k === "width" || k === "height" ? Number(v) || 0 : String(v).slice(0, 300);
    }
    out.set(u, cur);
  };
  const h = String(html || "");
  const metas = [...h.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const meta = (p) => { const t = metas.find((x) => new RegExp(`(property|name)\\s*=\\s*["']${p}["']`, "i").test(x)); return t ? attr(t, "content") : ""; };
  if (meta("og:image")) add(meta("og:image"), { from: "og", alt: meta("og:image:alt"), width: meta("og:image:width"), height: meta("og:image:height") });
  if (meta("twitter:image")) add(meta("twitter:image"), { from: "twitter", alt: meta("twitter:image:alt") });
  // JSON-LD: NewsArticle.image, ImageObject (licence and credit are often stated here)
  for (const m of h.matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (node, depth) => {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
      if (typeof node !== "object") return;
      const type = [].concat(node["@type"] || []).join(" ");
      if (/ImageObject/.test(type) && (node.contentUrl || node.url)) {
        add(node.contentUrl || node.url, { from: "jsonld", caption: textOf(node.caption || node.description || node.name), width: textOf(node.width).replace(/\D/g, ""), height: textOf(node.height).replace(/\D/g, ""),
          license: textOf(node.license), credit: textOf(node.creditText || node.author || node.creator || node.copyrightHolder) });
      }
      if (node.image) { const im = node.image; if (typeof im === "string") add(im, { from: "jsonld" }); else walk(im, depth + 1); }
      if (node["@graph"]) walk(node["@graph"], depth + 1);
    };
    walk(data, 0);
  }
  // figures inside the article body (the story's own pictures, with their captions)
  const article = (/<article\b[\s\S]*?<\/article>/i.exec(h) || [h])[0];
  for (const f of article.matchAll(/<figure\b[\s\S]*?<\/figure>/gi)) {
    const img = (/<img\b[^>]*>/i.exec(f[0]) || [])[0]; if (!img) continue;
    const src = attr(img, "data-src") || attr(img, "src");
    add(src, { from: "figure", alt: attr(img, "alt"), width: attr(img, "width"), height: attr(img, "height"), caption: stripTags((/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(f[0]) || [])[1]) });
  }
  return [...out.values()].slice(0, 12);
}

// A picture that is the site's furniture rather than the story's photograph
export function isGenericImage(c) {
  const u = String(c.url || "");
  let path = u; try { const x = new URL(u); path = x.pathname; if (AD_HOSTS.test(x.hostname)) return "advert"; } catch { return "bad address"; }
  if (!/^https:/.test(u)) return "not https";
  if (/\.(svg|gif|ico)(\?|$)/i.test(path)) return "not a photograph";
  if (GENERIC_IMAGE.test(decodeURIComponent(path))) return "logo, banner, advert or generic thumbnail";
  if (/\b(logo|banner|advert|advertisement|sponsored)\b/i.test(`${c.alt} ${c.caption}`)) return "logo, banner or advert";
  if (c.width && c.width < 1200) return "too small";
  return "";
}

// The licence a page states for one picture. Only open licences that allow commercial use and changes.
export function statedLicence(url) {
  const u = String(url || "").toLowerCase();
  if (!/creativecommons\.org\//.test(u)) return null;
  if (/publicdomain\/zero/.test(u)) return { type: "cc0", short: "CC0 1.0" };
  if (/publicdomain\/mark/.test(u)) return { type: "public-domain", short: "Public domain" };
  const m = /licenses\/([a-z-]+)\/(\d\.\d)/.exec(u); if (!m) return null;
  if (m[1] === "by") return { type: "cc-by", short: `CC BY ${m[2]}` };
  if (m[1] === "by-sa") return { type: "cc-by-sa", short: `CC BY-SA ${m[2]}` };
  return null;   // NC / ND and anything else: not reusable here
}
// A Wikimedia Commons file used on the page: its own licence record is looked up
export function commonsFileOf(url) {
  const m = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i.exec(String(url || ""));
  return m ? "File:" + decodeURIComponent(m[1]) : "";
}
// What may be used from one evidence page: [{ ...candidate, licence | commonsFile, reason }]
export function sourceCandidates(evidence) {
  const out = [];
  for (const e of evidence || []) {
    for (const c of e.images || []) {
      const generic = isGenericImage(c);
      const commonsFile = commonsFileOf(c.url);
      const lic = statedLicence(c.license);
      const reason = generic || (!commonsFile && !lic ? "no free licence stated for this picture" : "")
        || (lic && (lic.type === "cc-by" || lic.type === "cc-by-sa") && !c.credit ? "no credit stated" : "");
      out.push({ ...c, page: e.url, publisher: e.publisher, licence: lic, commonsFile, reason });
    }
  }
  return out;
}

// Width and height from the bytes (JPEG or PNG), so a small picture is never stretched into a lead image
export function imageSize(b) {
  if (!b || b.length < 24) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { width: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, height: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1], len = b[i + 2] << 8 | b[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: b[i + 5] << 8 | b[i + 6], width: b[i + 7] << 8 | b[i + 8] };
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    i += 2 + len;
  }
  return null;
}

// ---------------------------------------------------------------- what the article is about
const STOP = new Set("a an the of in on at to for and or with by from as is are was were be its it this that new over after into about amid says said will has have more than up out".split(" "));
const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
const words = (s) => norm(s).split(/[\s-]+/).filter((w) => w.length > 1 && !STOP.has(w));
const has = (hay, phrase) => { const w = words(phrase); return w.length > 0 && w.every((x) => new RegExp(`\\b${x}\\b`).test(hay)); };

// Places a picture can contradict: Kenyan counties and towns, African countries and capitals, and large world cities
export const PLACES = ["Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Thika", "Machakos", "Kiambu", "Kajiado", "Nyeri", "Meru", "Embu", "Kitui", "Makueni", "Garissa", "Wajir", "Mandera",
  "Marsabit", "Isiolo", "Turkana", "Lodwar", "Samburu", "Laikipia", "Nanyuki", "Nyandarua", "Murang'a", "Kirinyaga", "Tharaka", "Kakamega", "Bungoma", "Busia", "Vihiga", "Siaya", "Homa Bay",
  "Migori", "Kisii", "Nyamira", "Kericho", "Bomet", "Narok", "Nandi", "Baringo", "Elgeyo", "Marakwet", "West Pokot", "Trans Nzoia", "Kitale", "Uasin Gishu", "Kilifi", "Malindi", "Kwale", "Lamu",
  "Taita Taveta", "Voi", "Tana River", "Naivasha", "Changamwe", "Kenya", "Uganda", "Kampala", "Tanzania", "Dar es Salaam", "Dodoma", "Rwanda", "Kigali", "Burundi", "Ethiopia", "Addis Ababa",
  "Somalia", "Mogadishu", "South Sudan", "Juba", "Sudan", "Khartoum", "Egypt", "Cairo", "Nigeria", "Lagos", "Abuja", "Ghana", "Accra", "South Africa", "Johannesburg", "Cape Town", "Pretoria",
  "Senegal", "Dakar", "Morocco", "Rabat", "Zambia", "Lusaka", "Zimbabwe", "Harare", "Malawi", "Mozambique", "Maputo", "Angola", "Luanda", "Namibia", "Botswana", "Madagascar", "Congo", "Kinshasa",
  "Cameroon", "Ivory Coast", "Abidjan", "Mali", "Niger", "Chad", "Libya", "Tunisia", "Algeria", "Eritrea", "Djibouti", "United States", "Washington", "New York", "London", "Paris", "Berlin",
  "Brussels", "Geneva", "Rome", "Madrid", "Moscow", "Beijing", "Shanghai", "Tokyo", "Delhi", "Mumbai", "Dubai", "Abu Dhabi", "Doha", "Riyadh", "Istanbul", "Sydney", "Toronto", "Brazil",
  "Rio de Janeiro", "Mexico", "China", "India", "Japan", "Germany", "France", "Italy", "Spain", "Russia", "Canada", "Australia", "Saudi Arabia", "Qatar", "Turkey", "California", "Texas", "Florida"];
// Every other country with its capital (and a few large cities), so a picture of a different country is recognised
export const COUNTRY_CITIES = {
  Afghanistan: ["Kabul"], Albania: ["Tirana"], Andorra: [], Argentina: ["Buenos Aires"], Armenia: ["Yerevan"], Austria: ["Vienna"], Azerbaijan: ["Baku"], Bahamas: ["Nassau"],
  Bahrain: ["Manama"], Bangladesh: ["Dhaka"], Barbados: ["Bridgetown"], Belarus: ["Minsk"], Belgium: ["Brussels", "Antwerp"], Belize: [], Benin: ["Cotonou", "Porto-Novo"], Bhutan: ["Thimphu"],
  Bolivia: ["La Paz"], "Bosnia and Herzegovina": ["Sarajevo"], Brazil: ["Rio de Janeiro", "Sao Paulo", "Brasilia"], Brunei: [], Bulgaria: ["Sofia"], "Burkina Faso": ["Ouagadougou"], Cambodia: ["Phnom Penh"],
  "Cape Verde": ["Praia"], "Central African Republic": ["Bangui"], Chile: ["Santiago"], China: ["Beijing", "Shanghai", "Hong Kong", "Guangzhou"], Colombia: ["Bogota"], Comoros: ["Moroni"],
  "Costa Rica": ["San Jose"], Croatia: ["Zagreb", "Split"], Cuba: ["Havana"], Cyprus: ["Nicosia"], "Czech Republic": ["Prague"], Denmark: ["Copenhagen"], Dominica: [], "Dominican Republic": ["Santo Domingo"],
  Ecuador: ["Quito"], "El Salvador": ["San Salvador"], "Equatorial Guinea": ["Malabo"], Estonia: ["Tallinn"], Eswatini: ["Mbabane"], Fiji: ["Suva"], Finland: ["Helsinki"],
  France: ["Paris", "Marseille", "Lyon"], Gabon: ["Libreville"], Gambia: ["Banjul"], Georgia: ["Tbilisi"], Germany: ["Berlin", "Munich", "Hamburg", "Frankfurt"], Greece: ["Athens"], Guatemala: [],
  Guinea: ["Conakry"], "Guinea-Bissau": ["Bissau"], Guyana: ["Georgetown"], Haiti: ["Port-au-Prince"], Honduras: ["Tegucigalpa"], Hungary: ["Budapest"], Iceland: ["Reykjavik"],
  India: ["Delhi", "New Delhi", "Mumbai", "Kolkata", "Bangalore"], Indonesia: ["Jakarta", "Bali"], Iran: ["Tehran"], Iraq: ["Baghdad"], Ireland: ["Dublin"], Israel: ["Jerusalem", "Tel Aviv"],
  Italy: ["Rome", "Milan", "Venice", "Naples"], Jamaica: ["Kingston"], Japan: ["Tokyo", "Osaka", "Kyoto"], Jordan: ["Amman"], Kazakhstan: ["Astana", "Almaty"], Kosovo: ["Pristina"], Kuwait: [],
  Kyrgyzstan: ["Bishkek"], Laos: ["Vientiane"], Latvia: ["Riga"], Lebanon: ["Beirut"], Lesotho: ["Maseru"], Liberia: ["Monrovia"], Liechtenstein: [], Lithuania: ["Vilnius"], Luxembourg: [],
  Malaysia: ["Kuala Lumpur"], Maldives: ["Male"], Malta: ["Valletta"], Mauritania: ["Nouakchott"], Mauritius: ["Port Louis"], Moldova: ["Chisinau"], Monaco: [], Mongolia: ["Ulaanbaatar"],
  Montenegro: ["Podgorica"], Myanmar: ["Yangon", "Naypyidaw"], Nepal: ["Kathmandu"], Netherlands: ["Amsterdam", "Rotterdam", "The Hague"], "New Zealand": ["Wellington", "Auckland"],
  Nicaragua: ["Managua"], "North Korea": ["Pyongyang"], "North Macedonia": ["Skopje"], Norway: ["Oslo"], Oman: ["Muscat"], Pakistan: ["Islamabad", "Karachi", "Lahore"], Panama: [],
  "Papua New Guinea": ["Port Moresby"], Paraguay: ["Asuncion"], Peru: ["Lima"], Philippines: ["Manila"], Poland: ["Warsaw", "Krakow", "Gdansk"], Portugal: ["Lisbon", "Porto"],
  Romania: ["Bucharest"], Russia: ["Moscow", "Saint Petersburg"], "San Marino": [], "Sao Tome and Principe": [], Serbia: ["Belgrade", "Novi Sad", "Obrenovac", "Baric"],
  Seychelles: ["Victoria"], "Sierra Leone": ["Freetown"], Singapore: [], Slovakia: ["Bratislava"], Slovenia: ["Ljubljana"], "Solomon Islands": [], "South Korea": ["Seoul", "Busan"],
  "Sri Lanka": ["Colombo"], Suriname: ["Paramaribo"], Sweden: ["Stockholm"], Switzerland: ["Geneva", "Zurich", "Bern"], Syria: ["Damascus"], Taiwan: ["Taipei"], Tajikistan: ["Dushanbe"],
  Thailand: ["Bangkok"], "Timor-Leste": ["Dili"], Togo: ["Lome"], Tonga: [], "Trinidad and Tobago": ["Port of Spain"], Turkmenistan: ["Ashgabat"], Ukraine: ["Kyiv", "Kiev", "Odesa"],
  "United Kingdom": ["London", "Manchester", "Edinburgh", "Birmingham", "Liverpool", "Glasgow"], England: ["London", "Manchester", "Birmingham", "Liverpool"], Scotland: ["Edinburgh", "Glasgow"],
  Uruguay: ["Montevideo"], Uzbekistan: ["Tashkent"], Vanuatu: [], Venezuela: ["Caracas"], Vietnam: ["Hanoi", "Ho Chi Minh City"], Yemen: ["Sanaa"],
};
for (const [c, cities] of Object.entries(COUNTRY_CITIES)) for (const p of [c, ...cities]) if (!PLACES.includes(p)) PLACES.push(p);
const PLACE_N = PLACES.map((p) => [p, norm(p)]);
export const placesIn = (text) => { const t = ` ${norm(text)} `; return PLACE_N.filter(([, n]) => t.includes(` ${n} `)).map(([p]) => p); };
const CONTAINS = { Kenya: PLACES.slice(0, PLACES.indexOf("Kenya")), "United States": ["Washington", "New York", "California", "Texas", "Florida"], "United Arab Emirates": ["Dubai", "Abu Dhabi"],
  Tanzania: ["Dar es Salaam", "Dodoma"], Uganda: ["Kampala"], Nigeria: ["Lagos", "Abuja"], "South Africa": ["Johannesburg", "Cape Town", "Pretoria"], Ethiopia: ["Addis Ababa"], Senegal: ["Dakar"] };
for (const [c, cities] of Object.entries(COUNTRY_CITIES)) CONTAINS[c] = [...new Set([...(CONTAINS[c] || []), ...cities])];
for (const [c, cities] of [["United Arab Emirates", ["Ras Al Khaimah", "Sharjah"]], ["Egypt", ["Alexandria"]], ["Nigeria", ["Kano"]], ["Morocco", ["Casablanca", "Marrakesh"]], ["Saudi Arabia", ["Jeddah", "Mecca"]], ["Turkey", ["Ankara"]]]) {
  for (const p of [c, ...cities]) if (!PLACES.includes(p)) { PLACES.push(p); PLACE_N.push([p, norm(p)]); }
  CONTAINS[c] = [...new Set([...(CONTAINS[c] || []), ...cities])];
}
Object.assign(CONTAINS, { "United States": [...CONTAINS["United States"]], "Saudi Arabia": [...(CONTAINS["Saudi Arabia"] || []), "Riyadh"], Qatar: ["Doha"], Egypt: [...CONTAINS.Egypt, "Cairo"],
  Morocco: [...CONTAINS.Morocco, "Rabat"], Turkey: [...CONTAINS.Turkey, "Istanbul"], Canada: ["Toronto"], Australia: ["Sydney"], Ghana: ["Accra"], Zambia: ["Lusaka"], Zimbabwe: ["Harare"],
  Mozambique: ["Maputo"], Angola: ["Luanda"], Rwanda: ["Kigali"], Somalia: ["Mogadishu"], "South Sudan": ["Juba"], Sudan: ["Khartoum"], Congo: ["Kinshasa"], "Ivory Coast": ["Abidjan"], Mexico: [] });
// a picture's place fits the story when it is one of the story's places or contains one (the country of a town); a town inside
// one of the story's countries fits only when the story names no more specific place in that country
const compatiblePlace = (p, allowed) => allowed.includes(p) || allowed.some((a) => (CONTAINS[p] || []).includes(a))
  || allowed.some((a) => (CONTAINS[a] || []).includes(p) && !allowed.some((b) => (CONTAINS[a] || []).includes(b)));

// Words that tie a photograph to one particular event; a picture of a different kind of event is rejected
export const EVENT_WORDS = ["funeral", "burial", "memorial", "wedding", "protest", "protests", "demonstration", "riot", "concert", "festival", "match", "final", "marathon", "election", "rally",
  "campaign", "crash", "accident", "fire", "flood", "floods", "earthquake", "ceremony", "inauguration", "summit", "parade", "strike", "graduation", "launch", "conference", "trial", "court"];
const PORTRAIT = /\b(portrait|headshot|head shot|speaking|speaks|delivers|addresses|poses|posing|smiling|official photo|mugshot)\b/i;
const NOT_A_NAME = new Set("national international university college school hospital street road avenue building tower house hall park stadium market mall church mosque cathedral museum station airport port bridge river lake mount mountain island beach bay hotel centre center city county ministry office court parliament assembly bank exchange company limited plant factory farm view night day photo picture image file commons wikimedia flickr december january february march april may june july august september october november north south east west central new old the".split(" "));

// The writer's description of the subject, with what can be read from the headline as a fallback
export function subjectOf(draft) {
  const d = draft || {}, s = d.image_subject && typeof d.image_subject === "object" ? d.image_subject : {};
  const list = (v, n) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).replace(/[^\p{L}\p{N}\s.'&-]/gu, " ").replace(/\s+/g, " ").trim()).filter((x) => x.length > 1).slice(0, n);
  const text = `${d.headline || ""} ${d.subtitle || ""} ${d.excerpt || ""} ${d.body || ""}`;
  const place = list(s.place, 1)[0] || placesIn(`${d.headline} ${d.subtitle}`)[0] || "";
  return { subject: list(s.subject, 1)[0] || words(d.headline).slice(0, 4).join(" "), people: list(s.people, 2), organisations: list(s.organisations, 2), place, event: list(s.event, 1)[0] || "",
    places: [...new Set([place, ...placesIn(text)].filter(Boolean))], text: norm(text + " " + Object.values(s).flat().join(" ")) };
}
// Searches built from the subject: the most specific first
export function photoQueries(subj, extra = []) {
  const q = [];
  for (const p of subj.people) q.push(p);
  for (const o of subj.organisations) q.push(subj.place && !has(norm(o), subj.place) ? `${o} ${subj.place}` : o);
  if (subj.subject) q.push(subj.place && !has(norm(subj.subject), subj.place) ? `${subj.subject} ${subj.place}` : subj.subject);
  if (subj.event) q.push(subj.place ? `${subj.event} ${subj.place}` : subj.event);
  for (const e of extra) q.push(e);
  return [...new Set(q.map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => words(x).length))].slice(0, 5);
}

// How well a candidate's caption and metadata match the subject; { reject } when it shows something else
export function rankCandidate(meta, subj) {
  const raw = `${meta.title || ""} ${meta.description || ""} ${(meta.categories || []).join(" ")} ${(meta.tags || []).join(" ")}`;
  const hay = norm(raw);
  if (!hay) return { score: 0, reject: "no description" };
  // a different place
  const theirPlaces = placesIn(raw);
  const allowed = subj.places.length ? subj.places : [];
  const otherPlace = allowed.length ? theirPlaces.find((p) => !compatiblePlace(p, allowed)) : "";
  if (otherPlace) return { score: 0, reject: `shows ${otherPlace}, not ${allowed[0] || "the story's place"}` };
  // a different event
  const ev = EVENT_WORDS.find((w) => new RegExp(`\\b${w}\\b`).test(hay) && !new RegExp(`\\b${w.replace(/s$/, "")}(s|es)?\\b`).test(subj.text));
  if (ev) return { score: 0, reject: `shows a ${ev}, which the story is not about` };
  // a different person
  const personHit = subj.people.some((p) => { const w = words(p); return w.length && has(hay, w[w.length - 1]) && (w.length === 1 || w.slice(0, -1).some((x) => has(hay, x))); });
  const names = [...String(meta.title || "").concat(" ", meta.description || "").matchAll(/\b([A-Z][a-z'’]+(?:\s+[A-Z][a-z'’]+){1,2})\b/g)].map((m) => m[1])
    .filter((n) => !norm(n).split(" ").some((w) => NOT_A_NAME.has(w)) && !placesIn(n).length && !subj.organisations.some((o) => has(norm(o), n)) && !has(subj.text, n));
  if (subj.people.length && !personHit && (names.length || PORTRAIT.test(raw))) return { score: 0, reject: `shows ${names[0] || "a different person"}` };
  if (!subj.people.length && PORTRAIT.test(raw) && names.length) return { score: 0, reject: `a portrait of ${names[0]}, who is not in the story` };
  // what it does show
  const orgHit = subj.organisations.some((o) => has(hay, o) || (/^[A-Z]{2,6}$/.test(o) && new RegExp(`\\b${o.toLowerCase()}\\b`).test(hay)));
  const placeHit = allowed.some((p) => has(hay, p));
  const sw = words(subj.subject).filter((w) => !placesIn(w).length);
  const subjectShare = sw.length ? sw.filter((w) => new RegExp(`\\b${w}`).test(hay)).length / sw.length : 0;
  const subjectHit = subjectShare >= 0.6 || (sw.length >= 3 && subjectShare >= 0.5);
  const eventHit = !!subj.event && has(hay, subj.event);
  const score = (personHit ? 6 : 0) + (orgHit ? 4 : 0) + (subjectHit ? 3 + subjectShare : 0) + (eventHit ? 2 : 0) + (placeHit ? 2 : 0);
  const confident = personHit || (orgHit && (placeHit || subjectHit || !allowed.length)) || (subjectHit && (placeHit || !allowed.length || eventHit));
  return { score, confident, personHit, orgHit, placeHit, subjectHit };
}
// The best confident candidate, or null (uncertain: leave the featured image empty)
export function pickBest(candidates, subj) {
  const ranked = candidates.map((c) => ({ c, r: rankCandidate(c.meta, subj) }));
  const good = ranked.filter((x) => !x.r.reject && x.r.confident).sort((a, b) => b.r.score - a.r.score);
  return { best: good.length ? good[0].c : null, ranked };
}
