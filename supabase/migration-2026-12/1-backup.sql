-- IMMA News: migration of the earlier articles, STAGE 1 of 4: BACKUP
-- Copies the Editorial Studio's data and its database definitions into a separate, private schema
-- (cms_backup_20261203). It only reads the existing tables: nothing in them is changed or deleted.
-- If the backup already exists, it stops without doing anything (safe to run again).
-- Reverse: drop schema cms_backup_20261203 cascade;   (removes only this backup)

begin;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'cms_backup_20261203') then
    raise exception 'STOP: the backup cms_backup_20261203 already exists. Nothing was changed. Do not run this script again.';
  end if;
end $$;

create schema cms_backup_20261203;
-- private: the website's sign-in roles cannot see it
revoke all on schema cms_backup_20261203 from public, anon, authenticated;

-- 1. the data
create table cms_backup_20261203.cms_articles     as select * from public.cms_articles;
create table cms_backup_20261203.cms_media        as select * from public.cms_media;
create table cms_backup_20261203.cms_revisions    as select * from public.cms_revisions;
create table cms_backup_20261203.cms_publish_jobs as select * from public.cms_publish_jobs;
create table cms_backup_20261203.cms_activity     as select * from public.cms_activity;
create table cms_backup_20261203.cms_secrets      as select * from public.cms_secrets;
create table cms_backup_20261203.storage_objects  as
  select * from storage.objects where bucket_id = 'cms-media';

-- 2. the definitions: functions, policies, triggers, columns, constraints, permissions
create table cms_backup_20261203.functions as
  select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f' and (p.proname like 'cms\_%' or p.proname = 'is_admin');
create table cms_backup_20261203.policies as
  select schemaname, tablename, policyname, permissive, roles::text as roles, cmd, qual, with_check from pg_policies
  where (schemaname = 'public' and tablename like 'cms\_%') or (schemaname = 'storage' and tablename = 'objects');
create table cms_backup_20261203.triggers as
  select c.relname as table_name, t.tgname as trigger_name, pg_get_triggerdef(t.oid) as definition
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'cms\_%' and not t.tgisinternal;
create table cms_backup_20261203.columns as
  select table_name, ordinal_position, column_name, data_type, is_nullable, column_default from information_schema.columns
  where table_schema = 'public' and table_name like 'cms\_%';
create table cms_backup_20261203.constraints as
  select c.relname as table_name, k.conname as name, pg_get_constraintdef(k.oid) as definition
  from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'cms\_%';
create table cms_backup_20261203.table_grants as
  select grantee, table_name, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and table_name like 'cms\_%';
create table cms_backup_20261203.function_grants as
  select grantee, routine_name, privilege_type from information_schema.routine_privileges
  where routine_schema = 'public' and (routine_name like 'cms\_%' or routine_name = 'is_admin');

-- lock every backup table (row security on, no policies: no access through the website's API)
do $$
declare t text;
begin
  for t in select table_name from information_schema.tables where table_schema = 'cms_backup_20261203' loop
    execute format('alter table cms_backup_20261203.%I enable row level security', t);
    execute format('revoke all on cms_backup_20261203.%I from public, anon, authenticated', t);
  end loop;
end $$;

commit;

-- Check: each line compares the live table with its backup copy (the two numbers must match)
select 'articles (all, incl. drafts and Trash)' as item, (select count(*) from public.cms_articles) as live, (select count(*) from cms_backup_20261203.cms_articles) as backup
union all select 'published Studio articles', (select count(*) from public.cms_articles where status = 'published' and deleted_at is null), (select count(*) from cms_backup_20261203.cms_articles where status = 'published' and deleted_at is null)
union all select 'media library', (select count(*) from public.cms_media), (select count(*) from cms_backup_20261203.cms_media)
union all select 'revisions', (select count(*) from public.cms_revisions), (select count(*) from cms_backup_20261203.cms_revisions)
union all select 'publish jobs', (select count(*) from public.cms_publish_jobs), (select count(*) from cms_backup_20261203.cms_publish_jobs)
union all select 'activity log', (select count(*) from public.cms_activity), (select count(*) from cms_backup_20261203.cms_activity)
union all select 'stored images', (select count(*) from storage.objects where bucket_id = 'cms-media'), (select count(*) from cms_backup_20261203.storage_objects)
union all select 'functions', null, (select count(*) from cms_backup_20261203.functions)
union all select 'policies', null, (select count(*) from cms_backup_20261203.policies)
union all select 'triggers', null, (select count(*) from cms_backup_20261203.triggers);
