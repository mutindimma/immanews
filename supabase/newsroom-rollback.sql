-- IMMA News: remove the autonomous newsroom's database part (undo supabase/newsroom.sql and newsroom-setup.sql).
-- Removes ONLY the newsroom's schedule, settings, queue, audit trail and functions. Articles it created stay
-- (they are ordinary Studio articles), and so do photographs it added to the media library. One transaction.
begin;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') and exists (select 1 from cron.job where jobname = 'newsroom-tick') then
    perform cron.unschedule('newsroom-tick');
  end if;
end $$;
drop function if exists public.newsroom_tick();
drop function if exists public.newsroom_status();
drop function if exists public.newsroom_update_settings(jsonb);
drop function if exists public.newsroom_job_action(uuid, text);
drop function if exists public.newsroom_request_publish(uuid);
drop function if exists public.newsroom_publish_status(uuid);
drop function if exists public.newsroom_set_graphic(text, uuid);
drop function if exists public.newsroom_add_media(jsonb);
drop function if exists public.newsroom_save_article(uuid, jsonb);
drop function if exists public.newsroom_reserve(uuid, text, int);
drop function if exists public.newsroom_advance(uuid, text, jsonb, text, jsonb, int);
drop function if exists public.newsroom_context(uuid);
drop function if exists public.newsroom_claim(uuid);
drop function if exists public.newsroom_key_ok(text);
drop function if exists public.newsroom_select();
drop function if exists public.newsroom_site_category(text);
drop function if exists public.newsroom_today_start();
drop function if exists public.newsroom_log(uuid, text, text, jsonb);
drop table if exists public.newsroom_events;
drop table if exists public.newsroom_jobs;
drop table if exists public.newsroom_settings;
-- stories the newsroom was working on go back to the feed queue
update public.intel_items set status = 'new' where status = 'researching';
commit;
select 'newsroom removed; published Studio articles: ' || (select count(*) from public.cms_articles where status = 'published' and deleted_at is null) as result;
