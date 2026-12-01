-- Tests for around-the-web.sql (rolled back). Expect: "around the web tests passed".
begin;
do $$
declare s1 uuid; s2 uuid; n int; t text;
begin
  insert into public.intel_sources (name, publisher, feed_url, enabled, store_summary, category) values ('Outlet One — test', 'Outlet One', 'https://atw-one.example/rss', true, true, 'ATWTEST') returning id into s1;
  insert into public.intel_sources (name, publisher, feed_url, enabled, public_headlines, category) values ('Outlet Two — test', 'Outlet Two', 'https://atw-two.example/rss', true, false, 'ATWTEST') returning id into s2;
  perform public.intel_ingest(s1, jsonb_build_array(
    jsonb_build_object('title', 'ATWTEST Nairobi county opens new fresh produce market', 'link', 'https://atw-one.example/a', 'summary', 'secret summary text', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'ATWTEST Gunmen attack village overnight', 'link', 'https://atw-one.example/b', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'ATWTEST Troops advance as war escalates', 'link', 'https://atw-one.example/c', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'ATWTEST Old story from last week', 'link', 'https://atw-one.example/d', 'date', to_char(now() - interval '5 days', 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    jsonb_build_object('title', 'ATWTEST Story an editor rejected', 'link', 'https://atw-one.example/e', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  perform public.intel_ingest(s2, jsonb_build_array(
    jsonb_build_object('title', 'ATWTEST Story from an opted-out source', 'link', 'https://atw-two.example/x', 'date', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF'))));
  update public.intel_items set status = 'rejected' where url = 'https://atw-one.example/e';
  perform public.intel_rescore(72);

  set local role anon;
  select count(*), string_agg(title, ' | ') into n, t from public.around_the_web(60, 'ATWTEST') where title like 'ATWTEST%';
  if n <> 1 or t not like '%fresh produce market%' then raise exception 'FAIL expected only the market headline, got % : %', n, t; end if;
  if exists (select 1 from public.around_the_web(60, 'ATWTEST') a where a.title like 'ATWTEST%' and a.outlet <> 'Outlet One') then raise exception 'FAIL outlet name'; end if;
  if (select count(*) from public.around_the_web(60, 'NoSuchCategory')) <> 0 then raise exception 'FAIL category filter'; end if;
  if (select count(*) from public.around_the_web(5000)) > 60 then raise exception 'FAIL limit cap'; end if;
  -- readers still cannot read the private tables (no summaries leak)
  begin perform count(*) from public.intel_items; raise exception 'FAIL anon read intel_items'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'around the web tests passed' as result;
rollback;
