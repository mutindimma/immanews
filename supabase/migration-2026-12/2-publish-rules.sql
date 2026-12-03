-- IMMA News: migration of the earlier articles, STAGE 2 of 4: PUBLISH CHECK FOR EARLIER ARTICLES
-- Replaces ONE function, public.cms_request_publish (the check the Studio runs before anything is published).
-- Studio articles are checked exactly as before. Only articles carrying the migration mark AND their original
-- record (none exist yet: they arrive in Stage 3) get the image-licence rule.
-- No table, row, policy or trigger is changed. Runs as one transaction. Safe to run again.
-- Reverse: supabase/migration-2026-12/2-rollback.sql (restores the exact definition saved by Stage 1).

begin;

-- Preconditions: Stage 1 backup exists, and the live function is still the one it saved (or already this new version)
do $$
declare live text := pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure);
        saved text;
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'cms_backup_20261203') then
    raise exception 'STOP: the Stage 1 backup (cms_backup_20261203) was not found. Nothing was changed.';
  end if;
  select definition into saved from cms_backup_20261203.functions where name = 'cms_request_publish';
  if saved is null then
    raise exception 'STOP: the Stage 1 backup has no copy of cms_request_publish. Nothing was changed.';
  end if;
  if live <> saved and position('IMAGE LICENCE: the original photograph' in live) = 0 then
    raise exception 'STOP: cms_request_publish has changed since the Stage 1 backup. Nothing was changed.';
  end if;
end $$;

create or replace function public.cms_request_publish(p_id uuid, p_version int, p_action text)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.cms_articles; j uuid; media jsonb; bad text; ids uuid[];
begin
  perform public.cms_require_editor();
  if p_action not in ('publish', 'unpublish') then raise exception 'Unknown action.' using errcode = '22023'; end if;
  select * into a from public.cms_articles where id = p_id for update;
  if not found or a.deleted_at is not null then raise exception 'Article not found.' using errcode = 'P0002'; end if;
  if a.version <> p_version then raise exception 'CONFLICT: save your latest changes first (or reload).' using errcode = '40001'; end if;
  -- one job at a time per article: a second click does nothing new
  select id into j from public.cms_publish_jobs where article_id = a.id and status in ('queued', 'running') limit 1;
  if j is not null then return j; end if;
  if (select count(*) from public.cms_publish_jobs where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many publishing requests in the last hour. Please wait a few minutes.' using errcode = '54000';
  end if;

  if p_action = 'publish' then
    if a.approved_version is distinct from a.version then raise exception 'This version has not been approved. Complete the editorial checklist and approve it first.' using errcode = '22023'; end if;
    if trim(a.title) = '' then raise exception 'A headline is required.' using errcode = '22023'; end if;
    if a.category = '' then raise exception 'Choose a category.' using errcode = '22023'; end if;
    if a.author_id = '' then raise exception 'Choose an author or desk.' using errcode = '22023'; end if;
    if coalesce(trim(a.doc ->> 'excerpt'), '') = '' and coalesce(trim(a.doc ->> 'subtitle'), '') = '' then raise exception 'Add a subtitle or a short excerpt.' using errcode = '22023'; end if;
    if char_length(coalesce(a.doc ->> 'body_md', '')) < 200 then raise exception 'The article body is too short to publish.' using errcode = '22023'; end if;
    if a.featured_media is null and coalesce(a.doc ->> 'migrated', '') = 'true' and a.doc -> 'legacy' -> 'cms' ->> 'legacy' = 'true' then
      -- An article published before the Studio: its original photograph may only go back on the site
      -- with a recorded licence and credit. Otherwise replace it (Media Library) or remove it.
      if coalesce(a.doc ->> 'image_removed', '') = 'true' or coalesce(a.doc -> 'legacy_image' ->> 'status', 'none') = 'none' then
        null;
      elsif a.doc -> 'legacy_image' ->> 'status' = 'recorded' then
        -- a graphic made by IMMA News itself (credit "IMMA News…", label "Graphic") needs no outside licence
        if coalesce(trim(a.doc -> 'legacy_image' -> 'credit' ->> 'credit'), '') = ''
           or (coalesce(trim(a.doc -> 'legacy_image' -> 'credit' ->> 'licence'), '') = ''
               and not (a.doc -> 'legacy_image' -> 'credit' ->> 'creditLabel' = 'Graphic' and a.doc -> 'legacy_image' -> 'credit' ->> 'credit' ~ '^IMMA News\M')) then
          raise exception 'The original photograph''s licence record is incomplete: it needs the photographer or copyright holder and the licence.' using errcode = '22023';
        end if;
      else
        raise exception 'IMAGE LICENCE: the original photograph of this earlier article has no verified licence, so it cannot be republished. In the Photo tab: record its licence and credit, replace it with a licensed photograph, or remove it.' using errcode = '22023';
      end if;
    elsif a.featured_media is null then raise exception 'Add a featured photograph.' using errcode = '22023'; end if;
    ids := array(select distinct x from (select a.featured_media as x union all
            select (e)::uuid from jsonb_array_elements_text(coalesce(a.doc -> 'media_ids', '[]')) e) t where x is not null);
    select string_agg(coalesce(nullif(m.title, ''), m.file_name, m.id::text), ', ') into bad from public.cms_media m
      where m.id = any (ids) and (m.deleted_at is not null or m.licence_type = 'unverified' or trim(m.alt) = ''
                                  or (trim(m.photographer) = '' and trim(m.copyright_holder) = ''));
    if bad is not null then raise exception 'Image licence or details incomplete for: %. Every photograph needs alternative text, a photographer or copyright holder, and a verified licence.', bad using errcode = '22023'; end if;
    if (select count(*) from public.cms_media where id = any (ids)) <> coalesce(array_length(ids, 1), 0) then
      raise exception 'A photograph used in this article is missing from the media library.' using errcode = '22023';
    end if;
  else
    if a.live_path is null then raise exception 'This article is not published.' using errcode = '55000'; end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(m)), '[]') into media from public.cms_media m where m.id = any (coalesce(ids, '{}'));
  insert into public.cms_publish_jobs (article_id, action, version, prev_status, snapshot, created_by, steps)
  values (a.id, p_action, a.version, a.status,
          jsonb_build_object('article', to_jsonb(a), 'media', media, 'requested_at', now()), auth.uid(),
          jsonb_build_array(jsonb_build_object('at', now(), 'step', 'Queued', 'message', 'Checks passed; waiting for the publisher')))
  returning id into j;
  update public.cms_articles set status = 'publishing', updated_at = now() where id = a.id;
  perform public.cms_log(case when p_action = 'publish' then 'publish requested' else 'unpublish requested' end, a.id, a.title, jsonb_build_object('job', j, 'version', a.version));
  return j;
end $$;
grant execute on function public.cms_request_publish(uuid, int, text) to authenticated;

-- Postcondition: the new rule is in place
do $$
begin
  if position('IMAGE LICENCE: the original photograph' in pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure)) = 0 then
    raise exception 'STOP: the new check was not installed. Everything has been undone.';
  end if;
end $$;

commit;

-- Result
select concat_ws(' | ',
  'new image-licence check installed: ' || (position('IMAGE LICENCE: the original photograph' in pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure)) > 0),
  'same as Stage 1 backup: ' || (pg_get_functiondef('public.cms_request_publish(uuid, integer, text)'::regprocedure) = (select definition from cms_backup_20261203.functions where name = 'cms_request_publish')),
  'signed-in editors may call it: ' || has_function_privilege('authenticated', 'public.cms_request_publish(uuid, integer, text)'::regprocedure, 'execute'),
  'published Studio articles: ' || (select count(*) from public.cms_articles where status = 'published' and deleted_at is null),
  'migrated articles so far: ' || (select count(*) from public.cms_articles where doc ->> 'migrated' = 'true')
) as result;
