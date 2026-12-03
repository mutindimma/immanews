-- IMMA News Editorial Studio — publish checks for the articles migrated from news.js (step 1 of the migration).
-- Replaces public.cms_request_publish with the version in supabase/cms.sql. Studio articles are checked exactly as before;
-- only migrated articles (doc.migrated = true) get the image-licence rule. Safe to run more than once.
-- Rollback: run the same function from supabase/cms.sql at tag backup/pre-migration-2026-12 (or the previous main).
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
    if a.featured_media is null and coalesce(a.doc ->> 'migrated', '') = 'true' then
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
