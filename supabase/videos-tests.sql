-- Tests for videos.sql (rolled back). Expect: "video tests passed".
begin;
do $$
declare v uuid; n uuid; c int; t text; p jsonb;
begin
  -- A real YouTube channel feed is Atom: the parser must find the watch link
  p := public.intel_parse_feed($x$<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=UCxxxxxxxxxxxxxxxxxxxxxx"/><title>Test channel</title>
<entry><id>yt:video:AbCdEfGhIj0</id><yt:videoId>AbCdEfGhIj0</yt:videoId><title>Marathon highlights</title>
<link rel="alternate" href="https://www.youtube.com/watch?v=AbCdEfGhIj0"/><published>2026-12-01T10:00:00+00:00</published>
<media:group><media:title>Marathon highlights</media:title><media:description>Long description that is not stored</media:description></media:group></entry></feed>$x$);
  if p #>> '{items,0,link}' <> 'https://www.youtube.com/watch?v=AbCdEfGhIj0' then raise exception 'FAIL youtube link: %', p; end if;
  if coalesce(p #>> '{items,0,summary}', '') <> '' then raise exception 'FAIL video description captured'; end if;

  insert into public.intel_sources (name, publisher, feed_url, kind, category, enabled, store_summary, summary_max)
    values ('Test Channel — YouTube', 'Test', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCtesttesttesttesttest01', 'video', 'VIDTEST', true, false, 0) returning id into v;
  insert into public.intel_sources (name, publisher, feed_url, kind, category, enabled)
    values ('Test News — RSS', 'Test', 'https://vidtest-news.example/rss', 'news', 'VIDTEST', true) returning id into n;
  perform public.intel_ingest(v, jsonb_build_array(
    jsonb_build_object('title', 'VIDTEST Marathon highlights', 'link', 'https://www.youtube.com/watch?v=AbCdEfGhIj0', 'date', to_char(now() - interval '2 hours', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'VIDTEST Short clip', 'link', 'https://www.youtube.com/shorts/ZyXwVuTsRq9', 'date', to_char(now() - interval '3 hours', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'VIDTEST Troops advance in war footage', 'link', 'https://www.youtube.com/watch?v=WarWarWar01', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'VIDTEST Old video', 'link', 'https://www.youtube.com/watch?v=OldOldOld01', 'date', to_char(now() - interval '60 days', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  perform public.intel_ingest(n, jsonb_build_array(
    jsonb_build_object('title', 'VIDTEST A news headline', 'link', 'https://vidtest-news.example/a', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  perform public.intel_rescore(72);

  set local role anon;
  select count(*), string_agg(video_id || ':' || channel, ',' order by published_at desc) into c, t from public.imma_videos(60, 'VIDTEST');
  if c <> 2 or t <> 'AbCdEfGhIj0:Test Channel,ZyXwVuTsRq9:Test Channel' then raise exception 'FAIL videos: % %', c, t; end if;
  if exists (select 1 from public.around_the_web(60, 'VIDTEST') where title like 'VIDTEST Marathon%') then raise exception 'FAIL video in Around the Web'; end if;
  if not exists (select 1 from public.around_the_web(60, 'VIDTEST') where title = 'VIDTEST A news headline') then raise exception 'FAIL news missing from Around the Web'; end if;
  reset role;
  begin
    insert into public.intel_sources (name, feed_url, kind) values ('Bad kind', 'https://bad-kind.example/rss', 'podcast');
    raise exception 'FAIL bad kind accepted';
  exception when check_violation then null;
  end;
end $$;
select 'video tests passed' as result;
rollback;
