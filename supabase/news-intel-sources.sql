-- News Intelligence Centre: starting source register.
-- Every enabled address below was fetched and parsed as a valid RSS/RDF feed with recent
-- stories on 1 December 2026 (IMMANewsFeedReader/1.0). Feeds that failed, were stale or do
-- not exist are listed at the end, disabled, with the reason — never enabled on trust.
-- Licensing: terms are marked "not yet reviewed" until an editor reads each publisher's
-- terms; until then only headline, link, date and a short summary are kept for internal
-- research, and nothing is republished. Safe to run again (existing rows are not changed).

insert into public.intel_sources (name, publisher, feed_url, site_url, category, country, region, enabled, refresh_minutes, priority, reliability, verified_at, notes) values
  -- Kenya: news organisations
  ('Daily Nation — Kenya',          'Nation Media Group',    'https://nation.africa/kenya/rss.xml',                         'https://nation.africa/kenya',           'Kenya',    'Kenya', 'Africa', true, 15, 5, 4, now(), null),
  ('The Standard — Headlines',      'Standard Group',        'https://www.standardmedia.co.ke/rss/headlines.php',           'https://www.standardmedia.co.ke',       'Kenya',    'Kenya', 'Africa', true, 15, 5, 4, now(), null),
  ('The Standard — Kenya',          'Standard Group',        'https://www.standardmedia.co.ke/rss/kenya.php',               'https://www.standardmedia.co.ke',       'Kenya',    'Kenya', 'Africa', true, 15, 4, 4, now(), null),
  ('Capital FM — News',             'Capital Group',         'https://capitalfm.africa/news/feed/',                         'https://capitalfm.africa/news/',        'Kenya',    'Kenya', 'Africa', true, 15, 4, 4, now(), 'The old capitalfm.co.ke address redirects here.'),
  ('Capital FM — Business',         'Capital Group',         'https://capitalfm.africa/business/feed/',                     'https://capitalfm.africa/business/',    'Business', 'Kenya', 'Africa', true, 30, 3, 4, now(), null),
  ('Capital FM — Sports',           'Capital Group',         'https://capitalfm.africa/sports/feed/',                       'https://capitalfm.africa/sports/',      'Sports',   'Kenya', 'Africa', true, 30, 3, 4, now(), null),
  ('KBC Digital',                   'Kenya Broadcasting Corporation', 'https://www.kbc.co.ke/feed/',                        'https://www.kbc.co.ke',                 'Kenya',    'Kenya', 'Africa', true, 15, 4, 4, now(), 'State broadcaster.'),
  ('Kenyans.co.ke — News',          'Kenyans.co.ke',         'https://www.kenyans.co.ke/feeds/news',                        'https://www.kenyans.co.ke',             'Kenya',    'Kenya', 'Africa', true, 15, 3, 3, now(), null),
  ('Business Daily',                'Nation Media Group',    'https://www.businessdailyafrica.com/bd/rss.xml',              'https://www.businessdailyafrica.com',   'Business', 'Kenya', 'Africa', true, 30, 4, 4, now(), null),
  -- Kenya: government and institutions (primary sources)
  ('Kenya News Agency',             'Government of Kenya (MICDE)', 'https://www.kenyanews.go.ke/feed/',                     'https://www.kenyanews.go.ke',           'Kenya',    'Kenya', 'Africa', true, 60, 5, 5, now(), 'Official government news agency: primary source.'),
  ('Office of the President',       'Government of Kenya',   'https://www.president.go.ke/feed/',                           'https://www.president.go.ke',           'Politics', 'Kenya', 'Africa', true, 360, 4, 5, now(), 'Primary source. Updates are infrequent (latest item 4 Aug 2026 when verified).'),
  ('Central Bank of Kenya',         'Central Bank of Kenya', 'https://www.centralbank.go.ke/feed/',                         'https://www.centralbank.go.ke',         'Business', 'Kenya', 'Africa', true, 360, 4, 5, now(), 'Primary source for monetary policy, rates and notices.'),
  -- Africa
  ('AllAfrica — Kenya',             'AllAfrica Global Media','https://allafrica.com/tools/headlines/rdf/kenya/headlines.rdf','https://allafrica.com/kenya/',         'Kenya',    'Kenya', 'Africa', true, 30, 3, 3, now(), 'Aggregator: always trace stories back to the original publisher.'),
  ('AllAfrica — Africa',            'AllAfrica Global Media','https://allafrica.com/tools/headlines/rdf/africa/headlines.rdf','https://allafrica.com/',             'Africa',   'Africa','Africa', true, 30, 2, 3, now(), 'Aggregator: always trace stories back to the original publisher.'),
  ('BBC News — Africa',             'BBC',                   'https://feeds.bbci.co.uk/news/world/africa/rss.xml',          'https://www.bbc.com/news/world/africa', 'Africa',   'Africa','Africa', true, 15, 4, 5, now(), null),
  ('Africanews',                    'Africanews',            'https://www.africanews.com/feed/rss',                         'https://www.africanews.com',            'Africa',   'Africa','Africa', true, 30, 3, 4, now(), null),
  ('TechCabal',                     'TechCabal',             'https://techcabal.com/feed/',                                 'https://techcabal.com',                 'Technology','Africa','Africa', true, 30, 3, 4, now(), null),
  ('African Development Bank',      'African Development Bank Group', 'https://www.afdb.org/en/news-and-events/rss',        'https://www.afdb.org',                  'Business', 'Africa','Africa', false, 120, 3, 5, now(), 'Valid RSS when checked from an ordinary connection on 1 Dec 2026, but afdb.org answers the Supabase server with HTTP 403 (it appears to block automated or data-centre requests). Disabled rather than retried; check AfDB news manually or ask AfDB for access.'),
  ('WHO Africa — Featured news',    'World Health Organization, Regional Office for Africa', 'https://www.afro.who.int/rss/featured-news.xml', 'https://www.afro.who.int', 'Health', 'Africa', 'Africa', true, 60, 4, 5, now(), 'Primary source.'),
  ('WHO Africa — Latest',           'World Health Organization, Regional Office for Africa', 'https://www.afro.who.int/rss.xml', 'https://www.afro.who.int',         'Health',   'Africa','Africa', true, 60, 3, 5, now(), 'Primary source.'),
  ('UNAIDS',                        'UNAIDS',                'https://www.unaids.org/en/rss.xml',                           'https://www.unaids.org',                'Health',   'International', 'World', true, 60, 3, 5, now(), 'Primary source.'),
  ('UN News — Africa',              'United Nations',        'https://news.un.org/feed/subscribe/en/news/region/africa/feed/rss.xml', 'https://news.un.org/en/news/region/africa', 'Africa', 'Africa', 'Africa', true, 30, 3, 5, now(), null),
  ('UN News — Health',              'United Nations',        'https://news.un.org/feed/subscribe/en/news/topic/health/feed/rss.xml',  'https://news.un.org/en/news/topic/health',  'Health', 'International', 'World', true, 60, 3, 5, now(), null),
  ('UN News — All',                 'United Nations',        'https://news.un.org/feed/subscribe/en/news/all/rss.xml',      'https://news.un.org/en/',               'World',    'International', 'World', true, 30, 2, 5, now(), null),
  -- International
  ('BBC News — World',              'BBC',                   'https://feeds.bbci.co.uk/news/world/rss.xml',                 'https://www.bbc.com/news/world',        'World',    'International', 'World', true, 15, 3, 5, now(), null),
  ('BBC News — Business',           'BBC',                   'https://feeds.bbci.co.uk/news/business/rss.xml',              'https://www.bbc.com/news/business',     'Business', 'International', 'World', true, 30, 2, 5, now(), null),
  ('BBC News — Technology',         'BBC',                   'https://feeds.bbci.co.uk/news/technology/rss.xml',            'https://www.bbc.com/news/technology',   'Technology','International','World', true, 30, 2, 5, now(), null),
  ('BBC News — Health',             'BBC',                   'https://feeds.bbci.co.uk/news/health/rss.xml',                'https://www.bbc.com/news/health',       'Health',   'International', 'World', true, 30, 2, 5, now(), null),
  ('BBC Sport — Athletics',         'BBC',                   'https://feeds.bbci.co.uk/sport/athletics/rss.xml',            'https://www.bbc.com/sport/athletics',   'Sports',   'International', 'World', true, 30, 3, 5, now(), 'Best available athletics feed: World Athletics'' own feed is stale (see below).'),
  ('BBC Sport — Football',          'BBC',                   'https://feeds.bbci.co.uk/sport/football/rss.xml',             'https://www.bbc.com/sport/football',    'Sports',   'International', 'World', true, 30, 2, 5, now(), null),
  ('Al Jazeera — All',              'Al Jazeera Media Network', 'https://www.aljazeera.com/xml/rss/all.xml',                'https://www.aljazeera.com',             'World',    'International', 'World', true, 30, 2, 4, now(), 'Carries much conflict coverage: those stories are flagged and hidden by default under the IMMA editorial policy.')
on conflict (feed_url) do nothing;

-- Checked and NOT enabled (kept in the register so nobody re-adds them on trust)
insert into public.intel_sources (name, publisher, feed_url, site_url, category, country, region, enabled, refresh_minutes, priority, reliability, notes, last_error) values
  ('World Athletics — News (stale)', 'World Athletics', 'https://worldathletics.org/news/rss', 'https://worldathletics.org', 'Sports', 'International', 'World', false, 1440, 3, 5,
   'Valid RSS, but the newest story was from July 2022 when checked on 1 Dec 2026. World Athletics offers no other public feed or API for news.', 'Stale: newest item July 2022'),
  ('WHO — News (global, stale)', 'World Health Organization', 'https://www.who.int/rss-feeds/news-english.xml', 'https://www.who.int', 'Health', 'International', 'World', false, 1440, 3, 5,
   'Valid RSS but out of date and unordered when checked on 1 Dec 2026 (newest item 10 Oct 2026, most from 2020). Use WHO Africa feeds instead.', 'Stale: newest item 10 Oct 2026')
on conflict (feed_url) do nothing;
