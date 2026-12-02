"""
Build the "Before They Became Famous" series pages from
series/before-they-became-famous/editions.json.

    python tools/build_series.py            # published editions only (use before publishing)
    python tools/build_series.py --preview  # also builds drafts, marked DRAFT + noindex, for local review
    node tools/series_images.js             # after adding photos: responsive WebP sizes + images.json

Outputs:
    history/before-they-became-famous/index.html        series landing page
    history/before-they-became-famous/<slug>.html       one page per edition
    series-feed.js                                      homepage feature + History & Heritage tab
    sitemap.xml                                         published editions added
"""
import html, json, math, pathlib, re, sys, datetime
from urllib.parse import quote

ROOT = pathlib.Path(__file__).resolve().parent.parent
if sys.platform == "win32" and not str(ROOT).startswith("\\\\?\\"):
    ROOT = pathlib.Path("\\\\?\\" + str(ROOT))   # allow paths longer than 260 characters on Windows
SITE = "https://immanews.com"
DATA = ROOT / "series" / "before-they-became-famous" / "editions.json"
OUT = ROOT / "history" / "before-they-became-famous"
PREVIEW = "--preview" in sys.argv

e = lambda s: html.escape(str(s or ""), quote=True)


def fmt_date(d):
    if not d:
        return "Unpublished draft"
    x = datetime.date.fromisoformat(d)
    return f"{x.day} {x.strftime('%B %Y')}"


def words(text):
    return len(re.findall(r"[A-Za-z0-9’']+", re.sub(r"\{\{figure:\w+\}\}", "", text)))


def inline(text):
    """Escape, then allow **bold** and *italic* (nothing else)."""
    t = e(text)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", t)
    return re.sub(r"(?<![*\w])\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", t)


def render_timeline(ed):
    """Optional historical timeline: [{"year": "1984", "title": "...", "text": "..."}]"""
    items = ed.get("timeline") or []
    if not items:
        return ""
    lis = ""
    for i in items:
        text = f"<p>{inline(i['text'])}</p>" if i.get("text") else ""
        lis += f'\n          <li><span class="bf-tl-year">{e(i.get("year", ""))}</span><div><b>{e(i["title"])}</b>{text}</div></li>'
    return ('\n      <section class="bf-timeline" aria-labelledby="bf-tl-title">'
            '\n        <div class="bf-rule" aria-hidden="true"><span>✦</span></div>'
            '\n        <h2 id="bf-tl-title">Historical timeline</h2>'
            f'\n        <ol>{lis}\n        </ol>\n      </section>')


def head(title, desc, url, image, image_alt, extra="", noindex=False, og_type="website"):
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{e(title)}</title>
  <meta name="description" content="{e(desc)}">
  {'<meta name="robots" content="noindex, nofollow">' if noindex else ''}
  <link rel="canonical" href="{e(url)}">
  <link rel="icon" type="image/png" href="/images/favicon.png">
  <meta property="og:type" content="{og_type}">
  <meta property="og:site_name" content="IMMA News">
  <meta property="og:title" content="{e(title)}">
  <meta property="og:description" content="{e(desc)}">
  <meta property="og:url" content="{e(url)}">
  <meta property="og:image" content="{e(SITE + image)}">
  <meta property="og:image:alt" content="{e(image_alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{e(title)}">
  <meta name="twitter:description" content="{e(desc)}">
  <meta name="twitter:image" content="{e(SITE + image)}">
  <meta name="theme-color" content="#04163a">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,600;1,700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/pages.css">
  <link rel="stylesheet" href="/series.css">
  <link rel="stylesheet" href="/footer.css">
  <link rel="stylesheet" href="/ads.css">
{extra}</head>
<body class="bf">
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a href="/index.html" class="logo" aria-label="IMMA News home"><img src="/images/imma-news-emblem.png" alt=""><span class="logo-text"><b>IMMA</b><i>NEWS</i></span></a>
      <form class="searchbox" action="/index.html" method="get" role="search">
        <input type="search" name="q" placeholder="Search the news" aria-label="Search the news">
        <button type="submit" aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/></svg></button>
      </form>
      <div class="top-links">
        <a href="/about.html">About Us</a>
        <a href="/advertise.html" class="adv-link">Advertise</a>
        <a href="/signin.html" data-auth-link>Sign in</a>
        <a href="/contact.html" class="pill">Contact</a>
      </div>
    </div>
    <nav class="catbar" aria-label="News categories"><div class="wrap catbar-inner" id="filters" data-links></div></nav>
  </header>
'''


FOOT = '''
  <div class="wrap"><div class="ad-slot ad-slot--footer" data-ad-slot="footer_banner"><span class="ad-label">&nbsp;</span><div class="ad-frame"></div></div></div>

  <!-- SITE-FOOTER:START (generated by tools/build_footer.js from footer.js; do not edit here) -->
  <!-- SITE-FOOTER:END -->
  <script src="/config.js"></script>
  <script src="/news.js"></script>
  <script src="/series-feed.js"></script>
  <script src="/series-feed-merge.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>
  <script src="/auth.js"></script>
  <script src="/site.js"></script>
  <script src="/series.js"></script>
  <script src="/ads.js"></script>
  <script src="/footer.js"></script>
</body>
</html>
'''


# ---------------------------------------------------------------------------
# Redesign (December 2026): masthead, Sunday Feature, searchable archive,
# richer edition pages. Everything below reads editions.json only — nothing
# is invented. Categories come from each edition's "category" field.
# ---------------------------------------------------------------------------
FILTERS = ["Politics & Leadership", "Sport", "Business", "Arts & Culture", "Science & Innovation", "Media & Entertainment"]
TOPIC_TO_CATEGORY = {"Kenyan History": "Politics & Leadership", "Kenyan Sport": "Sport"}
PAGE_SIZE = 9


def _manifest():
    p = ROOT / "series" / "before-they-became-famous" / "images.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


MANIFEST = _manifest()


def category_of(ed):
    return ed.get("category") or TOPIC_TO_CATEGORY.get(ed.get("topic"), "Politics & Leadership")


def read_mins(ed):
    return max(1, math.ceil(words(ed["body"]) / 220))


def ed_url(series, ed):
    return f"/history/{series['slug']}/{ed['slug']}.html"


def picture(img, sizes, eager=False, cls="", alt=None):
    """<img> with WebP srcset, intrinsic width/height (no layout shift) and lazy loading below the fold."""
    m = MANIFEST.get(img["src"])
    a = [f'src="{e(img["src"])}"', f'alt="{e(img["alt"] if alt is None else alt)}"']
    if m:
        cands = [f'{e(v["src"])} {v["w"]}w' for v in m["variants"]] + [f'{e(img["src"])} {m["width"]}w']
        a += [f'srcset="{", ".join(cands)}"', f'sizes="{sizes}"', f'width="{m["width"]}"', f'height="{m["height"]}"']
    a += ['fetchpriority="high"' if eager else 'loading="lazy"', 'decoding="async"']
    if cls:
        a.append(f'class="{cls}"')
    return f"<img {' '.join(a)}>"


def credit_line(img):
    mod = f" {e(img['modified'])}" if img.get("modified") else ""
    return (f'Photo: <a href="{e(img["sourceUrl"])}" target="_blank" rel="noopener">{e(img["credit"])}</a> · '
            f'<a href="{e(img["licenceUrl"])}" target="_blank" rel="noopener license">{e(img["licence"])}</a>.{mod}')


def figure(img, eager=False, cls="bf-figure", sizes="(min-width: 800px) 720px, 100vw"):
    return f'''
      <figure class="{cls}">
        {picture(img, sizes, eager)}
        <figcaption>
          <span class="bf-cap">{e(img['caption'])}</span>
          <span class="bf-credit">{credit_line(img)}</span>
        </figcaption>
      </figure>'''


def pull_quote(q):
    """Only for verified quotations: {"text": "...", "who": "...", "source": "...", "url": "..."}."""
    if not (q.get("text") and q.get("who") and q.get("url")):
        raise SystemExit("A pull quote needs text, who and a source url — never publish an unsourced quotation.")
    return (f'\n      <figure class="bfx-quote"><blockquote><p>{inline(q["text"])}</p></blockquote>'
            f'<figcaption>— {e(q["who"])}, <a href="{e(q["url"])}" target="_blank" rel="noopener">{e(q.get("source") or "source")}</a></figcaption></figure>')


def render_body(ed):
    out, first = [], True
    for block in ed["body"].split("\n\n"):
        block = block.strip()
        m = re.fullmatch(r"\{\{(figure|quote):(\w+)\}\}", block)
        if m and m.group(1) == "figure":
            out.append(figure(ed["images"][m.group(2)]))
        elif m:
            out.append(pull_quote(ed["quotes"][m.group(2)]))
        elif block.startswith("## "):
            out.append(f'      <h2>{e(block[3:])}</h2>')
        elif block:
            cls = ' class="bf-lede"' if first else ""
            out.append(f"      <p{cls}>{inline(block)}</p>")
            first = False
    return "\n".join(out)


def engage(series):
    """Newsletter (existing Supabase sign-up) + reader suggestions (public.series_suggest)."""
    opts = "".join(f'<option>{e(c)}</option>' for c in FILTERS) + "<option>Other</option>"
    return f'''
    <section class="bfx-engage" aria-label="Stay in touch with the series">
      <div class="wrap bfx-engage-inner">
        <div class="bfx-panel bfx-panel--news">
          <p class="bfx-eyebrow">Never Miss a Story</p>
          <h2 id="bfx-nl-h">A new beginning, every Sunday</h2>
          <p>Get each new edition of {e(series['name'])} with the IMMA News newsletter. No spam, and you can unsubscribe at any time.</p>
          <form class="bfx-form bfx-nl" data-bf-newsletter novalidate aria-labelledby="bfx-nl-h">
            <label for="bfx-nl-email">Email address</label>
            <div class="bfx-inline">
              <input id="bfx-nl-email" type="email" name="email" required autocomplete="email" placeholder="you@example.com">
              <button class="bfx-btn bfx-btn--gold" type="submit">Subscribe</button>
            </div>
            <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="bfx-hp">
            <label class="bfx-check"><input type="checkbox" name="consent" required> <span>I agree to receive the IMMA News newsletter and accept the <a href="/privacy.html#newsletter">Privacy Policy</a>.</span></label>
            <p class="sf-status" role="status" aria-live="polite"></p>
          </form>
        </div>
        <div class="bfx-panel" id="suggest">
          <p class="bfx-eyebrow">Your Nominations</p>
          <h2 id="bfx-sg-h">Who should we feature next?</h2>
          <p>Recommend a remarkable Kenyan or African personality whose early life deserves telling. Every suggestion is read by our editors; we research and verify before we publish.</p>
          <form class="bfx-form bfx-suggest" data-bf-suggest novalidate aria-labelledby="bfx-sg-h">
            <div class="bfx-field">
              <label for="bfx-sg-person">Person's name <span aria-hidden="true">*</span></label>
              <input id="bfx-sg-person" name="person" required minlength="2" maxlength="120" autocomplete="off" aria-describedby="bfx-sg-person-err">
              <p class="bfx-err" id="bfx-sg-person-err" hidden>Please enter the person's name.</p>
            </div>
            <div class="bfx-field">
              <label for="bfx-sg-field">Field</label>
              <select id="bfx-sg-field" name="field"><option value="">Choose a field (optional)</option>{opts}</select>
            </div>
            <div class="bfx-field">
              <label for="bfx-sg-reason">Why should we tell their story? <span aria-hidden="true">*</span></label>
              <textarea id="bfx-sg-reason" name="reason" rows="4" required minlength="20" maxlength="1500" aria-describedby="bfx-sg-reason-err bfx-sg-reason-hint"></textarea>
              <p class="bfx-hint" id="bfx-sg-reason-hint">At least 20 characters. Sources or links are welcome.</p>
              <p class="bfx-err" id="bfx-sg-reason-err" hidden>Please tell us a little more (at least 20 characters).</p>
            </div>
            <div class="bfx-two">
              <div class="bfx-field">
                <label for="bfx-sg-name">Your name</label>
                <input id="bfx-sg-name" name="name" maxlength="100" autocomplete="name">
              </div>
              <div class="bfx-field">
                <label for="bfx-sg-email">Your email</label>
                <input id="bfx-sg-email" name="email" type="email" maxlength="254" autocomplete="email" aria-describedby="bfx-sg-email-err">
                <p class="bfx-err" id="bfx-sg-email-err" hidden>Please enter a valid email address, or leave it empty.</p>
              </div>
            </div>
            <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="bfx-hp">
            <p class="bfx-hint">Optional details are only used if an editor needs to contact you. See our <a href="/privacy.html">Privacy Policy</a>.</p>
            <button class="bfx-btn" type="submit">Send suggestion</button>
            <p class="bfx-status" role="status" aria-live="polite"></p>
          </form>
        </div>
      </div>
    </section>'''


def article_page(series, ed, eds):
    url = f"{SITE}{ed_url(series, ed)}"
    cover = ed["images"][ed["cover"]]
    mins = read_mins(ed)
    cat = category_of(ed)
    draft = ed["status"] != "published"
    ld_article = {
        "@context": "https://schema.org", "@type": "Article",
        "headline": ed["title"], "description": ed["metaDescription"],
        "image": [SITE + cover["src"]],
        "author": {"@type": "Organization", "name": ed["author"], "url": SITE + "/about.html"},
        "publisher": {"@type": "Organization", "name": "IMMA News", "logo": {"@type": "ImageObject", "url": SITE + "/images/imma-news-logo.png"}},
        "mainEntityOfPage": url, "articleSection": series["category"], "keywords": ", ".join(ed["tags"]),
        "wordCount": words(ed["body"]), "inLanguage": "en-KE", "about": {"@type": "Person", "name": ed["subject"]},
        "isPartOf": {"@type": "CreativeWorkSeries", "name": series["name"], "url": f"{SITE}/history/{series['slug']}/"},
    }
    if ed.get("date"):
        ld_article["datePublished"] = ed["date"]
        ld_article["dateModified"] = ed.get("updated") or ed["date"]
    ld_crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": "Education", "item": SITE + "/education/"},
        {"@type": "ListItem", "position": 3, "name": series["category"], "item": SITE + "/history/"},
        {"@type": "ListItem", "position": 4, "name": series["name"], "item": f"{SITE}/history/{series['slug']}/"},
        {"@type": "ListItem", "position": 5, "name": f"Edition {ed['edition']}", "item": url}]}
    extra = (f'  <meta property="article:section" content="{e(series["category"])}">\n'
             + (f'  <meta property="article:published_time" content="{e(ed["date"])}">\n' if ed.get("date") else "")
             + f'  <script type="application/ld+json">{json.dumps(ld_article, ensure_ascii=False)}</script>\n'
             + f'  <script type="application/ld+json">{json.dumps(ld_crumbs, ensure_ascii=False)}</script>\n')

    # Previous / next edition (by edition number), and related stories (same category first)
    order = sorted(eds, key=lambda x: x["edition"])
    i = order.index(ed)
    older = order[i - 1] if i > 0 else None
    newer = order[i + 1] if i + 1 < len(order) else None
    def nav(o, label, cls):
        if not o:
            return f'<span class="bfx-ednav-{cls} bfx-ednav-empty"></span>'
        return (f'<a class="bfx-ednav-{cls}" href="{ed_url(series, o)}" rel="{"prev" if cls == "prev" else "next"}">'
                f'<small>{label} · Edition {e(o["edition"])}</small><b>{e(o["title"])}</b></a>')
    ednav = "" if not (older or newer) else f'''
    <nav class="bfx-ednav wrap" aria-label="Edition navigation">
      {nav(older, "← Previous edition", "prev")}
      {nav(newer, "Next edition →", "next")}
    </nav>'''
    others = sorted([o for o in eds if o is not ed], key=lambda o: (category_of(o) != cat, -int(o["edition"])))[:3]
    related = "".join(archive_card(series, o, compact=True) for o in others)
    related_block = f'''
    <section class="bfx-related wrap" aria-labelledby="bfx-rel-h">
      <div class="bfx-head"><h2 id="bfx-rel-h">More from the series</h2><a class="bfx-link" href="/history/{series['slug']}/">Explore the archive →</a></div>
      <div class="bfx-grid bfx-grid--related">{related}
      </div>
    </section>''' if related else f'''
    <p class="bf-soon wrap">More editions are on the way: a new story every Sunday. <a class="bfx-link" href="/history/{series['slug']}/">Visit the series page →</a></p>'''

    share_text = f"{ed['title']} — {series['name']}, IMMA News"
    sources = "".join(f'''
          <li><a href="{e(s['url'])}" target="_blank" rel="noopener">{e(s['name'])}</a><span>{e(s['supports'])}</span></li>''' for s in ed["sources"])
    return head(ed["seoTitle"] + " · IMMA News", ed["metaDescription"], url, cover["src"], cover["alt"], extra, noindex=draft, og_type="article") + f'''
  <main class="bf-page bfx" id="main">
    {'<p class="bf-draft-banner" role="status">DRAFT PREVIEW — not published. Only visible on your computer.</p>' if draft else ''}
    <nav class="bf-crumbs wrap" aria-label="Breadcrumb">
      <a href="/index.html">Home</a><span aria-hidden="true">›</span>
      <a href="/education/">Education</a><span aria-hidden="true">›</span>
      <a href="/history/">{e(series['category'])}</a><span aria-hidden="true">›</span>
      <a href="/history/{series['slug']}/">{e(series['name'])}</a><span aria-hidden="true">›</span>
      <span aria-current="page">Edition {e(ed['edition'])}</span>
    </nav>

    <div class="bfx-artgrid">
    <article class="bf-article bfx-article">
      <header class="bf-head bfx-arthead">
        <p class="bfx-series"><a href="/history/{series['slug']}/">{e(series['name'])}</a></p>
        <p class="bf-kicker">Edition {e(ed['edition'])} <i>·</i> {e(cat)}</p>
        <h1>{e(ed['title'])}</h1>
        <p class="bf-dek">{e(ed['dek'])}</p>
        <p class="bf-meta">By <b>{e(ed['author'])}</b> <i>·</i> <time{f' datetime="{e(ed["date"])}"' if ed.get('date') else ''}>{e(fmt_date(ed.get('date')))}</time> <i>·</i> {mins} min read</p>
      </header>
{figure(cover, eager=True, cls="bf-figure bfx-hero", sizes="(min-width: 1000px) 900px, 100vw")}

      <div class="bf-body" data-story-body>
{render_body(ed)}
      </div>
{render_timeline(ed)}

      <div class="bf-share" aria-label="Share this article">
        <span>Share</span>
        <a class="bf-share-btn" target="_blank" rel="noopener" href="https://wa.me/?text={e(quote(share_text + ' ' + url))}">WhatsApp</a>
        <a class="bf-share-btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u={e(quote(url, safe=''))}">Facebook</a>
        <a class="bf-share-btn" target="_blank" rel="noopener" href="https://x.com/intent/post?url={e(quote(url, safe=''))}&amp;text={e(quote(share_text))}">X</a>
        <a class="bf-share-btn" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url={e(quote(url, safe=''))}">LinkedIn</a>
        <button type="button" class="bf-share-btn" data-copy-link="{e(url)}">Copy link</button>
      </div>

      <section class="bf-sources" aria-labelledby="bf-src-title">
        <h2 id="bf-src-title">Sources &amp; Historical References</h2>
        <ol>{sources}
        </ol>
        <p class="bf-note">{e(series['editorialNote'])} The written article is © IMMA Media; each photograph remains under the licence shown in its caption.</p>
      </section>
    </article>
    <aside class="bfx-rail" data-bf-rail aria-label="Advertisement"></aside>
    </div>
{ednav}
{related_block}
{engage(series)}
  </main>
''' + FOOT


def archive_card(series, ed, compact=False):
    img = ed["images"][ed["cover"]]
    cat = category_of(ed)
    hay = " ".join([ed["title"], ed["subject"], ed["excerpt"], cat, " ".join(ed["tags"])]).lower()
    return f'''
        <article class="bfx-card" data-cat="{e(cat)}" data-text="{e(hay)}">
          <a class="bfx-card-img" href="{ed_url(series, ed)}" tabindex="-1" aria-hidden="true">{picture(img, "(min-width: 1100px) 340px, (min-width: 700px) 45vw, 100vw", alt="")}</a>
          <div class="bfx-card-body">
            <p class="bfx-card-meta"><span>{e(cat)}</span> <i>·</i> Edition {e(ed['edition'])}</p>
            <h3><a href="{ed_url(series, ed)}">{e(ed['title'])}</a></h3>
            {'' if compact else f'<p class="bfx-card-dek">{e(ed["excerpt"])}</p>'}
            <p class="bfx-card-foot"><time datetime="{e(ed.get('date') or '')}">{e(fmt_date(ed.get('date')))}</time> <i>·</i> {read_mins(ed)} min read</p>
          </div>
        </article>'''


def landing_page(series, eds):
    url = f"{SITE}/history/{series['slug']}/"
    latest = eds[0] if eds else None
    feat = ""
    if latest:
        img = latest["images"][latest["cover"]]
        feat = f'''
    <section class="bfx-feature wrap" aria-labelledby="bfx-feat-h">
      <div class="bfx-head"><h2 class="bfx-section-title">The Sunday Feature</h2><p class="bfx-head-note">Latest edition</p></div>
      <div class="bfx-feature-grid">
        <figure class="bfx-feature-fig">
          <a href="{ed_url(series, latest)}" tabindex="-1" aria-hidden="true">{picture(img, "(min-width: 1000px) 600px, 100vw", eager=True)}</a>
          <figcaption>{credit_line(img)}</figcaption>
        </figure>
        <div class="bfx-feature-text">
          <p class="bfx-feature-label"><span>Latest edition</span> Edition {e(latest['edition'])}</p>
          <p class="bf-kicker">{e(category_of(latest))} <i>·</i> <time datetime="{e(latest.get('date') or '')}">{e(fmt_date(latest.get('date')))}</time></p>
          <h3 id="bfx-feat-h"><a href="{ed_url(series, latest)}">{e(latest['title'])}</a></h3>
          <p class="bfx-feature-dek">{e(latest['dek'])}</p>
          <p class="bfx-byline">By <b>{e(latest['author'])}</b> <i>·</i> {read_mins(latest)} min read</p>
          <a class="bfx-btn" href="{ed_url(series, latest)}">Read the full story <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </section>'''
    cats = [c for c in FILTERS if any(category_of(x) == c for x in eds)]
    chips = '<button type="button" class="bfx-chip" aria-pressed="true" data-filter="">All Stories</button>' + "".join(
        f'<button type="button" class="bfx-chip" aria-pressed="false" data-filter="{e(c)}">{e(c)}</button>' for c in cats)
    cards = "".join(archive_card(series, x) for x in eds)
    ld_page = {"@context": "https://schema.org", "@type": "CollectionPage", "name": series["name"], "url": url,
               "description": series["description"], "inLanguage": "en-KE",
               "isPartOf": {"@type": "WebSite", "name": "IMMA News", "url": SITE + "/"},
               "mainEntity": {"@type": "ItemList", "itemListElement": [
                   {"@type": "ListItem", "position": n + 1, "url": SITE + ed_url(series, x), "name": x["title"]} for n, x in enumerate(eds)]}}
    ld_crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": "Education", "item": SITE + "/education/"},
        {"@type": "ListItem", "position": 3, "name": series["category"], "item": SITE + "/history/"},
        {"@type": "ListItem", "position": 4, "name": series["name"], "item": url}]}
    extra = (f'  <script type="application/ld+json">{json.dumps(ld_page, ensure_ascii=False)}</script>\n'
             f'  <script type="application/ld+json">{json.dumps(ld_crumbs, ensure_ascii=False)}</script>\n')
    return head(f"{series['name']} · IMMA News", series["description"], url, (latest["images"][latest["cover"]]["src"] if latest else "/images/og-image.png"),
                "Before They Became Famous", extra, noindex=bool(latest and latest["status"] != "published")) + f'''
  <main class="bf-page bfx" id="main">
    <header class="bfx-mast">
      <div class="wrap bfx-mast-inner">
        <nav class="bf-crumbs bfx-crumbs" aria-label="Breadcrumb">
          <a href="/index.html">Home</a><span aria-hidden="true">›</span>
          <a href="/education/">Education</a><span aria-hidden="true">›</span>
      <a href="/history/">{e(series['category'])}</a><span aria-hidden="true">›</span>
          <span aria-current="page">{e(series['name'])}</span>
        </nav>
        <p class="bfx-eyebrow">A Signature IMMA News Series</p>
        <h1>{e(series['name'])}</h1>
        <p class="bfx-tagline">{e(series['tagline'])}</p>
        <div class="bfx-mast-rule" aria-hidden="true"></div>
        <p class="bfx-intro">{e(series.get('intro') or series['description'])}</p>
        <p class="bfx-sunday"><span>New editions every Sunday</span></p>
      </div>
    </header>
{feat}
    <div class="wrap bfx-adwrap"><div class="ad-slot ad-slot--inline" data-ad-slot="category_banner" data-ad-category="{e(series['category'])}" hidden></div></div>

    <section class="bfx-archive wrap" aria-labelledby="bfx-arch-h">
      <div class="bfx-head"><h2 class="bfx-section-title" id="bfx-arch-h">Explore the Archive</h2><p class="bfx-head-note">{len(eds)} edition{'s' if len(eds) != 1 else ''} published</p></div>
      <div class="bfx-tools" data-bf-tools hidden>
        <div class="bfx-search">
          <label for="bfx-q">Search the archive</label>
          <input id="bfx-q" type="search" placeholder="Search by name, place or theme" autocomplete="off">
        </div>
        <div class="bfx-chips" role="group" aria-label="Filter by category">{chips}</div>
      </div>
      <p class="bfx-count" data-bf-count aria-live="polite"></p>
      <div class="bfx-grid" data-bf-grid data-page-size="{PAGE_SIZE}">{cards}
      </div>
      <p class="bfx-empty" data-bf-empty hidden>No editions match your search yet. Try another name or category — or <a href="#suggest">suggest who we should feature</a>.</p>
      <p class="bfx-more-wrap"><button type="button" class="bfx-btn bfx-btn--ghost" data-bf-more hidden>Load more stories</button></p>
    </section>
{engage(series)}
  </main>
''' + FOOT


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    series = data["series"]
    allowed = [x for x in data["editions"] if x["status"] == "published" or PREVIEW]
    allowed.sort(key=lambda x: x["edition"], reverse=True)
    OUT.mkdir(parents=True, exist_ok=True)
    # Remove pages for editions that are no longer allowed (e.g. drafts when not previewing)
    # The series page only exists once there is at least one edition to show.
    keep = {f"{x['slug']}.html" for x in allowed} | ({"index.html"} if allowed else set())
    for f in OUT.glob("*.html"):
        if f.name not in keep:
            f.unlink(); print("removed", f.relative_to(ROOT).as_posix())
    for ed in allowed:
        (OUT / f"{ed['slug']}.html").write_text(article_page(series, ed, allowed), encoding="utf-8")
        print("wrote", f"history/{series['slug']}/{ed['slug']}.html", "(DRAFT preview)" if ed["status"] != "published" else "")
    if allowed:
        (OUT / "index.html").write_text(landing_page(series, allowed), encoding="utf-8")
        print("wrote", f"history/{series['slug']}/index.html")

    feed = [{
        "title": x["title"], "category": series["category"], "date": x.get("date") or datetime.date.today().isoformat(),
        "image": x["images"][x["cover"]]["src"], "summary": x["excerpt"], "url": f"/history/{series['slug']}/{x['slug']}.html",
        "series": series["name"], "edition": x["edition"], "draft": x["status"] != "published",
        "credit": f"{x['images'][x['cover']]['credit']} · {x['images'][x['cover']]['licence']}",
    } for x in allowed]
    (ROOT / "series-feed.js").write_text(
        "// Generated by tools/build_series.py — do not edit by hand.\n"
        f"window.SERIES_FEED = {json.dumps(feed, ensure_ascii=False, indent=2)};\n"
        f"window.SERIES_INFO = {json.dumps({'name': series['name'], 'tagline': series['tagline'], 'url': '/history/' + series['slug'] + '/'}, ensure_ascii=False)};\n",
        encoding="utf-8")
    print("wrote series-feed.js with", len(feed), "edition(s)")

    sm = ROOT / "sitemap.xml"
    s = re.sub(r"\s*<url><loc>https://immanews\.com/history/[^<]*</loc></url>", "", sm.read_text(encoding="utf-8"))
    pub = [x for x in data["editions"] if x["status"] == "published"]
    if pub:
        urls = [f"{SITE}/history/{series['slug']}/"] + [f"{SITE}/history/{series['slug']}/{x['slug']}.html" for x in pub]
        s = s.replace("</urlset>", "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>")
    sm.write_text(s, encoding="utf-8")
    print("sitemap: published editions =", len(pub))

    # Bake the global footer into the generated pages and refresh the RSS feed
    try:
        import os, subprocess
        subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_articles.js")], check=True)
    except Exception as e:
        print("Run `node tools/build_articles.js` to add the footer:", e)


if __name__ == "__main__":
    main()
