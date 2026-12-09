-- IMMA News newsroom: full autonomy (approved 9 Dec 2026).
-- 1. The daily target counts stories published (or on their way) today, not held ones; at most max(4 x target, 20) picks a day.
-- 2. Kenya, Nairobi, Africa and International may publish with two readable independent outlets; Health still needs an official source.
-- Legal holds (Politics, elections, crime/courts/accusations, sensitive personal details, war) are unchanged.
-- Undo: supabase/newsroom-2-autonomy-rollback.sql
-- One transaction; stops without changing anything if the newsroom is not installed.
begin;
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'newsroom_select') or not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'newsroom_settings')
  then raise exception 'STOP: the newsroom is not installed. Nothing was changed.'; end if;
end $$;
create or replace function public.newsroom_select()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare s public.newsroom_settings; room int; n int := 0; c record; cat text; per jsonb := '{}'; lim int; picks int;
begin
  select * into s from public.newsroom_settings where id = 1;
  -- the daily target counts stories published today or still on their way; held, failed and skipped ones do not use it up.
  -- A cap on all picks a day (4 x target, at least 20) keeps the AI spend bounded; the daily budget applies as well.
  room := s.daily_target - (select count(*) from public.newsroom_jobs
                             where stage in ('selected', 'researched', 'written', 'illustrated', 'passed', 'ready', 'publishing')
                                or (stage = 'published' and updated_at >= public.newsroom_today_start()));
  picks := (select count(*) from public.newsroom_jobs where created_at >= public.newsroom_today_start() and stage <> 'skipped');
  room := least(room, greatest(s.daily_target * 4, 20) - picks);
  if room <= 0 then return 0; end if;
  select coalesce(jsonb_object_agg(category, k), '{}') into per from
    (select category, count(*) k from public.newsroom_jobs where created_at >= public.newsroom_today_start() and stage not in ('skipped', 'held', 'failed') group by category) x;
  for c in
    with recent as (
      select i.*, src.reliability, src.publisher, src.name as source_name
        from public.intel_items i join public.intel_sources src on src.id = i.source_id
       where i.published_at > now() - make_interval(hours => s.max_story_age_hours)
         and i.status not in ('duplicate', 'rejected', 'archived')
         and i.cluster_id is not null and i.url ~ '^https://'),
    cl as (
      select cluster_id, count(distinct coalesce(nullif(publisher, ''), source_name)) as outlets,
             bool_or(reliability >= 5) as primary_src, bool_or(conflict_flag) as conflict, max(priority_score) as prio
        from recent group by cluster_id),
    best as (
      select distinct on (r.cluster_id) r.cluster_id, r.id, r.title, r.category, r.published_at
        from recent r order by r.cluster_id, r.priority_score desc, r.reliability desc, r.published_at desc)
    select b.*, cl.outlets, cl.primary_src, cl.prio from best b join cl using (cluster_id)
     where (not s.exclude_conflict or not cl.conflict)
       and (cl.outlets >= 2 or cl.primary_src)
       and cl.prio >= s.min_priority
       and not exists (select 1 from public.newsroom_jobs j where j.cluster_id = b.cluster_id)
       and not exists (select 1 from public.cms_articles a where a.deleted_at is null and a.created_at > now() - interval '7 days'
                         and similarity(lower(a.title), lower(b.title)) >= 0.45)
       and not exists (select 1 from public.newsroom_jobs j where j.created_at > now() - interval '3 days'
                         and similarity(lower(j.title), lower(b.title)) >= 0.45)
     order by cl.prio desc, b.published_at desc
     limit 50
  loop
    exit when room <= 0;
    cat := public.newsroom_site_category(c.category);
    lim := (s.category_limits ->> cat)::int;
    if lim is not null and coalesce((per ->> cat)::int, 0) >= lim then continue; end if;
    insert into public.newsroom_jobs (cluster_id, item_id, title, category, primary_source, sources_count)
    values (c.cluster_id, c.id, c.title, cat, c.primary_src, c.outlets) on conflict do nothing;
    if found then
      update public.intel_items set status = 'researching' where cluster_id = c.cluster_id and status = 'new';
      perform public.newsroom_log((select id from public.newsroom_jobs where cluster_id = c.cluster_id), 'select', 'selected',
        jsonb_build_object('title', c.title, 'category', cat, 'outlets', c.outlets, 'primary_source', c.primary_src, 'priority', c.prio));
      per := per || jsonb_build_object(cat, coalesce((per ->> cat)::int, 0) + 1);
      room := room - 1; n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.newsroom_select() from public, anon, authenticated;
update public.newsroom_settings set official_only_categories = array['Health']::text[], updated_at = now() where id = 1;
insert into public.newsroom_events (step, outcome, detail, email) values ('settings', 'changed', jsonb_build_object('official_only_categories', array['Health']::text[], 'note', 'two readable outlets suffice outside Health'), 'mutindimma@gmail.com');
commit;
select concat_ws(' | ', 'official-only: ' || (select array_to_string(official_only_categories, ',') from public.newsroom_settings), 'can pick now: ' || greatest(0, (select daily_target from public.newsroom_settings) - (select count(*) from public.newsroom_jobs where stage in ('selected','researched','written','illustrated','passed','ready','publishing') or (stage = 'published' and updated_at >= public.newsroom_today_start()))), 'mode: ' || (select mode || case when paused then ' (paused)' else '' end from public.newsroom_settings), 'published: ' || (select count(*) from public.cms_articles where status = 'published' and deleted_at is null)) as result;
