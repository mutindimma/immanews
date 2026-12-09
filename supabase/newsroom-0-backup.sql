-- IMMA News autonomous newsroom, Phase B step 1: BACKUP before installing anything
-- Copies the Editorial Studio, AI Writer and feed settings, plus their database definitions, into a
-- separate private schema (cms_backup_20261209). It only reads the existing tables: nothing in them is
-- changed or deleted. If the backup already exists it stops without doing anything (safe to run again).
-- Reverse: drop schema cms_backup_20261209 cascade;   (removes only this backup)

begin;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'cms_backup_20261209') then
    raise exception 'STOP: the backup cms_backup_20261209 already exists. Nothing was changed. Do not run this script again.';
  end if;
end $$;

create schema cms_backup_20261209;
revoke all on schema cms_backup_20261209 from public, anon, authenticated;

-- 1. the data
create table cms_backup_20261209.cms_articles     as select * from public.cms_articles;
create table cms_backup_20261209.cms_media        as select * from public.cms_media;
create table cms_backup_20261209.cms_revisions    as select * from public.cms_revisions;
create table cms_backup_20261209.cms_publish_jobs as select * from public.cms_publish_jobs;
create table cms_backup_20261209.cms_activity     as select * from public.cms_activity;
create table cms_backup_20261209.cms_secrets      as select * from public.cms_secrets;
create table cms_backup_20261209.ai_settings      as select * from public.ai_settings;
create table cms_backup_20261209.ai_runs          as select * from public.ai_runs;
create table cms_backup_20261209.intel_sources    as select * from public.intel_sources;
create table cms_backup_20261209.intel_settings   as select * from public.intel_settings;
create table cms_backup_20261209.storage_objects  as select * from storage.objects where bucket_id = 'cms-media';
create table cms_backup_20261209.cron_jobs        as select jobid, jobname, schedule, command, active from cron.job;

-- 2. the definitions: functions, policies, triggers, columns, constraints, permissions
create table cms_backup_20261209.functions as
  select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f' and (p.proname like 'cms\_%' or p.proname like 'ai\_%' or p.proname like 'intel\_%' or p.proname = 'is_admin');
create table cms_backup_20261209.policies as
  select schemaname, tablename, policyname, permissive, roles::text as roles, cmd, qual, with_check from pg_policies
  where (schemaname = 'public' and (tablename like 'cms\_%' or tablename like 'ai\_%' or tablename like 'intel\_%')) or (schemaname = 'storage' and tablename = 'objects');
create table cms_backup_20261209.triggers as
  select c.relname as table_name, t.tgname as trigger_name, pg_get_triggerdef(t.oid) as definition
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and (c.relname like 'cms\_%' or c.relname like 'ai\_%' or c.relname like 'intel\_%') and not t.tgisinternal;
create table cms_backup_20261209.columns as
  select table_name, ordinal_position, column_name, data_type, is_nullable, column_default from information_schema.columns
  where table_schema = 'public' and (table_name like 'cms\_%' or table_name like 'ai\_%' or table_name like 'intel\_%');
create table cms_backup_20261209.table_grants as
  select grantee, table_name, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and (table_name like 'cms\_%' or table_name like 'ai\_%' or table_name like 'intel\_%');

-- lock every backup table (row security on, no policies: no access through the website's API)
do $$
declare t text;
begin
  for t in select table_name from information_schema.tables where table_schema = 'cms_backup_20261209' loop
    execute format('alter table cms_backup_20261209.%I enable row level security', t);
    execute format('revoke all on cms_backup_20261209.%I from public, anon, authenticated', t);
  end loop;
end $$;

commit;

-- Check: each line compares the live table with its backup copy (the two numbers must match)
select 'articles (all, incl. drafts and Trash)' as item, (select count(*) from public.cms_articles) as live, (select count(*) from cms_backup_20261209.cms_articles) as backup
union all select 'published Studio articles', (select count(*) from public.cms_articles where status = 'published' and deleted_at is null), (select count(*) from cms_backup_20261209.cms_articles where status = 'published' and deleted_at is null)
union all select 'media library', (select count(*) from public.cms_media), (select count(*) from cms_backup_20261209.cms_media)
union all select 'revisions', (select count(*) from public.cms_revisions), (select count(*) from cms_backup_20261209.cms_revisions)
union all select 'publish jobs', (select count(*) from public.cms_publish_jobs), (select count(*) from cms_backup_20261209.cms_publish_jobs)
union all select 'activity log', (select count(*) from public.cms_activity), (select count(*) from cms_backup_20261209.cms_activity)
union all select 'AI requests', (select count(*) from public.ai_runs), (select count(*) from cms_backup_20261209.ai_runs)
union all select 'feeds', (select count(*) from public.intel_sources), (select count(*) from cms_backup_20261209.intel_sources)
union all select 'stored images', (select count(*) from storage.objects where bucket_id = 'cms-media'), (select count(*) from cms_backup_20261209.storage_objects)
union all select 'scheduled jobs', (select count(*) from cron.job), (select count(*) from cms_backup_20261209.cron_jobs)
union all select 'functions saved', null, (select count(*) from cms_backup_20261209.functions)
union all select 'policies saved', null, (select count(*) from cms_backup_20261209.policies);
