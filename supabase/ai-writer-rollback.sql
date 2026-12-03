-- IMMA News: remove the AI Writer's database part (undo supabase/ai-writer.sql).
-- Removes ONLY the AI Writer's own settings, request log and functions. Articles, including AI drafts already
-- saved, are not touched (they are ordinary Studio drafts). Runs as one transaction.
begin;
drop function if exists public.ai_update_settings(jsonb);
drop function if exists public.ai_finish(uuid, text, int, int, int, int, uuid, jsonb, text);
drop function if exists public.ai_reserve(text, text, jsonb, text, int);
drop function if exists public.ai_usage();
drop function if exists public.ai_expire_stale();
drop function if exists public.ai_month_spend_usd();
drop table if exists public.ai_runs;
drop table if exists public.ai_settings;
commit;
select 'AI Writer database part removed; published Studio articles: ' || (select count(*) from public.cms_articles where status = 'published' and deleted_at is null) as result;
