-- IMMA News: migration, STAGE 2 ROLLBACK
-- Puts back the exact cms_request_publish definition saved by Stage 1. Changes nothing else.
begin;
do $$
declare saved text;
begin
  select definition into saved from cms_backup_20261203.functions where name = 'cms_request_publish';
  if saved is null then raise exception 'STOP: no saved copy in cms_backup_20261203. Nothing was changed.'; end if;
  execute saved;
  if pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure) <> saved then raise exception 'STOP: restore did not match the saved copy. Everything has been undone.'; end if;
end $$;
commit;
select 'restored to the Stage 1 copy: ' || (pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure) = (select definition from cms_backup_20261203.functions where name = 'cms_request_publish')) as result;
