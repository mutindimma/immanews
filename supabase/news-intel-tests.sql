-- Tests for news-intel.sql. Runs in a transaction that is rolled back: nothing is kept.
-- Expect one row: "news intelligence tests passed".
begin;
do $$
declare p jsonb; r jsonb; ok boolean; s1 uuid; s2 uuid; a record; n int; c1 uuid; c2 uuid;
begin
  -- ---------- parser: RSS 2.0 with CDATA, entities, namespaces
  p := public.intel_parse_feed($x$<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Test &amp; Feed</title>
<item><title><![CDATA[Kenya's budget <b>passes</b>]]></title><link>https://example.com/news/budget?utm_source=rss</link>
<guid isPermaLink="false">abc-1</guid><pubDate>Tue, 01 Dec 2026 10:00:00 +0300</pubDate><dc:creator>Jane Doe</dc:creator>
<description>&lt;p&gt;MPs approved the &amp;amp; plan&lt;/p&gt;</description></item>
<item><title>Second</title><link>https://example.com/news/second</link><pubDate>Mon, 30 Nov 2026 08:00:00 GMT</pubDate></item>
</channel></rss>$x$);
  if p ->> 'kind' <> 'rss' or (p ->> 'count')::int <> 2 then raise exception 'FAIL rss parse: %', p; end if;
  if p #>> '{items,0,author}' <> 'Jane Doe' or p #>> '{items,0,guid}' <> 'abc-1' then raise exception 'FAIL rss fields: %', p -> 'items' -> 0; end if;
  if public.intel_clean(p #>> '{items,0,title}') <> 'Kenya''s budget passes' then raise exception 'FAIL CDATA/clean: %', public.intel_clean(p #>> '{items,0,title}'); end if;
  if public.intel_clean(p #>> '{items,0,summary}') <> 'MPs approved the & plan' then raise exception 'FAIL entity decode: %', public.intel_clean(p #>> '{items,0,summary}'); end if;
  if p ->> 'title' <> 'Test & Feed' then raise exception 'FAIL feed title: %', p ->> 'title'; end if;

  -- ---------- parser: Atom (link in href attribute) and RSS 1.0 (RDF)
  p := public.intel_parse_feed($x$<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom test</title>
<entry><title type="html">Atom &amp;lt;i&amp;gt;story&amp;lt;/i&amp;gt;</title><link rel="alternate" href="https://example.org/a1"/><id>tag:example.org,2026:1</id>
<updated>2026-12-01T06:00:00Z</updated><summary>Short summary</summary><author><name>Desk</name></author></entry></feed>$x$);
  if p ->> 'kind' <> 'atom' or p #>> '{items,0,link}' <> 'https://example.org/a1' or public.intel_clean(p #>> '{items,0,title}') <> 'Atom story' then raise exception 'FAIL atom: %', p; end if;
  p := public.intel_parse_feed($x$<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel rdf:about="https://example.net/"><title>RDF test</title></channel>
<item rdf:about="https://example.net/r1"><title>RDF one</title><link>https://example.net/r1</link><dc:date>2026-12-01T09:00:00+03:00</dc:date></item></rdf:RDF>$x$);
  if p ->> 'kind' <> 'rdf' or (p ->> 'count')::int <> 1 or p #>> '{items,0,date}' <> '2026-12-01T09:00:00+03:00' then raise exception 'FAIL rdf: %', p; end if;

  -- ---------- malformed and malicious XML is refused
  ok := false; begin perform public.intel_parse_feed('<rss><channel><item><title>broken</channel></rss>'); exception when others then ok := sqlerrm = 'malformed_xml'; end;
  if not ok then raise exception 'FAIL malformed XML accepted'; end if;
  ok := false; begin perform public.intel_parse_feed('<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><rss><channel><item><title>&lol2;</title></item></channel></rss>'); exception when others then ok := sqlerrm = 'doctype_not_allowed'; end;
  if not ok then raise exception 'FAIL entity expansion not refused'; end if;
  ok := false; begin perform public.intel_parse_feed('<!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&xxe;</title></item></channel></rss>'); exception when others then ok := sqlerrm = 'doctype_not_allowed'; end;
  if not ok then raise exception 'FAIL external entity not refused'; end if;
  ok := false; begin perform public.intel_parse_feed('<html><body><p>Not a feed</p></body></html>'); exception when others then ok := sqlerrm = 'not_a_feed'; end;
  if not ok then raise exception 'FAIL HTML page accepted as a feed'; end if;
  ok := false; begin perform public.intel_parse_feed(''); exception when others then ok := sqlerrm = 'empty_response'; end;
  if not ok then raise exception 'FAIL empty body'; end if;

  -- ---------- URL normalisation and SSRF protection
  if public.intel_normalize_url('https://Example.COM/a/b/?utm_source=x&id=5&fbclid=zz#frag') <> 'https://example.com/a/b/?id=5' then
    raise exception 'FAIL normalise: %', public.intel_normalize_url('https://Example.COM/a/b/?utm_source=x&id=5&fbclid=zz#frag'); end if;
  if public.intel_normalize_url('https://example.com/story/?utm_medium=rss') <> 'https://example.com/story' then
    raise exception 'FAIL normalise 2: %', public.intel_normalize_url('https://example.com/story/?utm_medium=rss'); end if;
  if not public.intel_url_allowed('https://feeds.bbci.co.uk/news/world/africa/rss.xml') then raise exception 'FAIL public feed blocked'; end if;
  if public.intel_url_allowed('http://localhost/feed') or public.intel_url_allowed('http://127.0.0.1/feed') or public.intel_url_allowed('http://169.254.169.254/latest/meta-data/')
     or public.intel_url_allowed('https://user:pw@example.com/feed') or public.intel_url_allowed('http://example.com:8080/feed') or public.intel_url_allowed('ftp://example.com/feed')
     or public.intel_url_allowed('https://abcd.supabase.co/rest/v1/') or public.intel_url_allowed('http://[::1]/feed') or public.intel_url_allowed('http://db.internal/feed')
     or public.intel_url_allowed('http://intranet/feed') or public.intel_url_allowed('javascript:alert(1)') then
    raise exception 'FAIL unsafe address allowed'; end if;

  -- ---------- dates
  if public.intel_ts('Tue, 01 Dec 2026 10:00:00 +0300') <> '2026-12-01 07:00:00+00' then raise exception 'FAIL rfc822 date'; end if;
  if public.intel_ts('Sat, 10 Oct 2026 07:49:45 Z') <> '2026-10-10 07:49:45+00' then raise exception 'FAIL Z date'; end if;
  if public.intel_ts('2026-12-01T19:10:12+0300') <> '2026-12-01 16:10:12+00' then raise exception 'FAIL iso date without colon'; end if;
  if public.intel_ts('not a date') is not null then raise exception 'FAIL bad date'; end if;

  -- ---------- licensing register enforcement and duplicate detection
  ok := false; begin insert into public.intel_sources (name, feed_url) values ('Bad', 'http://127.0.0.1/rss'); exception when others then ok := sqlerrm = 'url_not_allowed'; end;
  if not ok then raise exception 'FAIL unsafe source saved'; end if;
  insert into public.intel_sources (name, publisher, feed_url, category, country, store_summary, summary_max, priority, reliability)
    values ('Test source', 'Test', 'https://test-one.example/rss', 'Kenya', 'Kenya', true, 60, 4, 4) returning id into s1;
  insert into public.intel_sources (name, publisher, feed_url, category, country, store_summary, summary_max)
    values ('Test source two', 'Test 2', 'https://test-two.example/rss', 'World', 'International', false, 0) returning id into s2;
  r := public.intel_ingest(s1, jsonb_build_array(
    jsonb_build_object('title', 'Thousands displaced as heavy rain floods Nairobi estates', 'link', 'https://test-one.example/a', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'Same link with tracking', 'link', 'https://test-one.example/a?utm_source=rss'),
    jsonb_build_object('title', 'No link at all'),
    jsonb_build_object('title', 'Treasury publishes the new tax plan', 'link', 'https://test-one.example/d',
      'summary', '<p>Kenya <script>alert(1)</script>tax plan &amp; <img src=x onerror=alert(2)>a very long summary that must be cut down to size by the licence cap</p>'),
    jsonb_build_object('title', 'Troops advance as the war escalates', 'link', 'https://test-one.example/e', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  if (r ->> 'new')::int <> 3 or (r ->> 'duplicates')::int <> 1 or (r ->> 'skipped')::int <> 1 then raise exception 'FAIL ingest counts: %', r; end if;
  select summary into a from public.intel_items where url = 'https://test-one.example/d';
  if a.summary ~ '[<>]' or a.summary ilike '%alert%' or char_length(a.summary) > 60 then raise exception 'FAIL summary not sanitised/capped: %', a.summary; end if;
  r := public.intel_ingest(s2, jsonb_build_array(
    jsonb_build_object('title', 'Heavy rain floods Nairobi estates, thousands displaced', 'link', 'https://test-two.example/x', 'summary', 'Should not be stored',
                       'date', to_char(now() - interval '30 minutes', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  if (r ->> 'new')::int <> 1 then raise exception 'FAIL second source ingest: %', r; end if;
  if (select summary from public.intel_items where url = 'https://test-two.example/x') is not null then raise exception 'FAIL summary stored although licence forbids it'; end if;
  r := public.intel_ingest(s1, jsonb_build_array(jsonb_build_object('title', 'Thousands displaced as heavy rain floods Nairobi estates', 'link', 'https://test-one.example/a-renamed')));
  if (r ->> 'duplicates')::int <> 1 then raise exception 'FAIL same headline from same source not treated as duplicate: %', r; end if;

  -- ---------- grouping, Kenyan priority, editorial-policy flag
  perform public.intel_rescore(72);
  select cluster_id into c1 from public.intel_items where url = 'https://test-one.example/a';
  select cluster_id into c2 from public.intel_items where url = 'https://test-two.example/x';
  if c1 is null or c1 <> c2 then raise exception 'FAIL related coverage not grouped'; end if;
  select * into a from public.intel_items where url = 'https://test-one.example/a';
  if a.kenya_score < 1 or a.related_count <> 1 or not a.is_breaking then raise exception 'FAIL scoring: kenya %, related %, breaking %', a.kenya_score, a.related_count, a.is_breaking; end if;
  select * into a from public.intel_items where url = 'https://test-one.example/e';
  if not a.conflict_flag or a.is_breaking then raise exception 'FAIL conflict flag'; end if;

  -- ---------- permissions
  set local role anon;
  ok := false; begin perform count(*) from public.intel_items; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL anon can read stories'; end if;
  ok := false; begin perform public.intel_stats(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL anon can call admin functions'; end if;
  ok := false; begin perform public.intel_run(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL anon can run the pipeline'; end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  select count(*) into n from public.intel_items;
  if n <> 0 then raise exception 'FAIL non-admin can read stories'; end if;
  ok := false; begin perform public.intel_stats(); exception when others then ok := sqlerrm = 'not_authorised'; end;
  if not ok then raise exception 'FAIL non-admin can read dashboard'; end if;
  ok := false; begin perform public.intel_test_feed('https://example.com/rss'); exception when others then ok := sqlerrm = 'not_authorised'; end;
  if not ok then raise exception 'FAIL non-admin can send requests'; end if;
  ok := false; begin perform public.intel_run(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL signed-in reader can run the pipeline'; end if;
  reset role;

  -- ---------- drafts cannot be created already approved
  insert into public.intel_drafts (headline, status) values ('x', 'approved') returning status into a;
  if a.status <> 'draft' then raise exception 'FAIL draft inserted as approved'; end if;

  -- ---------- schedule exists
  if not exists (select 1 from cron.job where jobname = 'intel-ingest' and schedule = '*/5 * * * *' and active) then raise exception 'FAIL schedule missing'; end if;
end $$;
select 'news intelligence tests passed' as result;
rollback;
