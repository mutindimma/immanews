-- IMMA News newsroom, step 3: featured photographs that match each article (December 2026)
-- * cms_media.newsroom_job records which newsroom job a photograph was chosen for
-- * newsroom_advance refuses a stale step and a photograph chosen for another job
-- * newsroom_save_article refuses a featured photograph that does not belong to the job
-- * newsroom_add_media records the job
-- Existing articles and media are not changed (the new column starts empty).
-- Run in the Supabase SQL editor AFTER a backup; undo with newsroom-3-photos-rollback.sql.
begin;
do $$ begin
  if to_regclass('public.newsroom_jobs') is null or to_regclass('public.cms_media') is null then raise exception 'Precondition failed: newsroom or Studio tables missing.'; end if;
  if to_regprocedure('public.newsroom_advance(uuid, text, jsonb, text, jsonb, integer)') is null then raise exception 'Precondition failed: newsroom_advance not found.'; end if;
end $$;
alter table public.cms_media add column if not exists newsroom_job uuid references public.newsroom_jobs(id) on delete set null;
create index if not exists cms_media_newsroom_job on public.cms_media (newsroom_job) where newsroom_job is not null;
create or replace function public.newsroom_advance(p_job uuid, p_stage text, p_patch jsonb, p_outcome text, p_detail jsonb default '{}', p_delay_min int default 0)
returns public.newsroom_jobs language plpgsql security definer set search_path = public as $$
declare j public.newsroom_jobs; p jsonb := coalesce(p_patch, '{}'); cur text;
begin
  -- a worker reports the stage it started from; if another worker has moved the job on since, its result is stale
  select stage into cur from public.newsroom_jobs where id = p_job for update;
  if not found then raise exception 'Unknown newsroom job.' using errcode = 'P0002'; end if;
  if coalesce(p_detail, '{}') ? 'from' and cur is distinct from p_detail ->> 'from' then
    raise exception 'STALE: the job is now at stage %', cur using errcode = '40001';
  end if;
  if p ? 'image' and jsonb_typeof(p -> 'image') = 'object' and (p -> 'image') ? 'media_id' then
    if (p -> 'image' ->> 'job') is distinct from p_job::text
       or not exists (select 1 from public.cms_media where id = (p -> 'image' ->> 'media_id')::uuid and newsroom_job = p_job and deleted_at is null) then
      raise exception 'That photograph was not chosen for this story.' using errcode = '42501';
    end if;
  end if;
  update public.newsroom_jobs set
    stage = coalesce(p_stage, stage),
    evidence = coalesce(p -> 'evidence', evidence), draft = case when p ? 'draft' then p -> 'draft' else draft end,
    image = case when p ? 'image' then p -> 'image' else image end, checks = case when p ? 'checks' then p -> 'checks' else checks end,
    verdict = case when p ? 'verdict' then p ->> 'verdict' else verdict end, hold_reason = case when p ? 'hold_reason' then p ->> 'hold_reason' else hold_reason end,
    attempts = coalesce((p ->> 'attempts')::int, attempts), step_failures = coalesce((p ->> 'step_failures')::int, case when p_stage is distinct from stage then 0 else step_failures end),
    article_id = coalesce((p ->> 'article_id')::uuid, article_id), publish_job = coalesce((p ->> 'publish_job')::uuid, publish_job),
    category = coalesce(nullif(p ->> 'category', ''), category), cost_usd = cost_usd + coalesce((p ->> 'add_cost_usd')::numeric, 0),
    error = case when p ? 'error' then p ->> 'error' else error end,
    published_at = case when p_stage = 'published' then now() else published_at end,
    lease_until = null, next_run_at = now() + make_interval(mins => greatest(p_delay_min, 0)), updated_at = now()
  where id = p_job returning * into j;
  if not found then raise exception 'Unknown newsroom job.' using errcode = 'P0002'; end if;
  perform public.newsroom_log(p_job, coalesce(p_stage, j.stage), p_outcome, p_detail);
  if p_stage in ('held', 'failed', 'skipped') then
    update public.intel_items set status = 'saved' where cluster_id = j.cluster_id and status = 'researching';
  elsif p_stage in ('ready', 'published') then
    update public.intel_items set status = 'drafted' where cluster_id = j.cluster_id and status in ('new', 'researching', 'saved');
  end if;
  return j;
end $$;
revoke execute on function public.newsroom_advance(uuid, text, jsonb, text, jsonb, int) from public, anon, authenticated;

create or replace function public.newsroom_save_article(p_job uuid, p_fields jsonb)
returns public.cms_articles language plpgsql security definer set search_path = public, extensions as $$
declare j public.newsroom_jobs; a public.cms_articles; f jsonb := p_fields; v_slug text := lower(trim(p_fields ->> 'slug')); k int := 1; base text;
begin
  select * into j from public.newsroom_jobs where id = p_job for update;
  if not found then raise exception 'Unknown newsroom job.' using errcode = 'P0002'; end if;
  if (f ->> 'featured_media') is not null and (
       (f ->> 'featured_media') is distinct from (j.image ->> 'media_id')
       or exists (select 1 from public.cms_media where id = (f ->> 'featured_media')::uuid and newsroom_job is distinct from p_job and newsroom_job is not null)
       or not exists (select 1 from public.cms_media where id = (f ->> 'featured_media')::uuid and deleted_at is null)) then
    raise exception 'The featured photograph does not belong to this story.' using errcode = '42501';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 80 then raise exception 'Bad web address.' using errcode = '22023'; end if;
  if j.article_id is not null then
    select * into a from public.cms_articles where id = j.article_id for update;
    if a.live_path is not null then raise exception 'The article is already live; corrections go through the editor.' using errcode = '55000'; end if;
    update public.cms_articles set title = f ->> 'title', category = f ->> 'category', subcategory = coalesce(f ->> 'subcategory', ''), pillar = f ->> 'pillar',
      tags = coalesce((select array_agg(distinct left(trim(x), 60)) from jsonb_array_elements_text(coalesce(f -> 'tags', '[]')) x where trim(x) <> ''), '{}'),
      doc = f -> 'doc', featured_media = (f ->> 'featured_media')::uuid, version = version + 1, status = 'draft',
      approved_version = null, approved_by = null, approved_at = null, approved_by_email = null, checklist = null, updated_at = now()
    where id = a.id returning * into a;
    perform public.cms_snapshot(a, 'save');
    return a;
  end if;
  base := left(v_slug, 72);
  while exists (select 1 from public.cms_articles where slug = v_slug) loop
    k := k + 1; v_slug := base || '-' || k;
    if k > 9 then raise exception 'No free web address.' using errcode = '23505'; end if;
  end loop;
  insert into public.cms_articles (slug, title, category, subcategory, pillar, author_id, desk, tags, doc, featured_media)
  values (v_slug, f ->> 'title', f ->> 'category', coalesce(f ->> 'subcategory', ''), f ->> 'pillar', 'desk', 'desk',
          coalesce((select array_agg(distinct left(trim(x), 60)) from jsonb_array_elements_text(coalesce(f -> 'tags', '[]')) x where trim(x) <> ''), '{}'),
          f -> 'doc', (f ->> 'featured_media')::uuid)
  returning * into a;
  perform public.cms_snapshot(a, 'created');
  insert into public.cms_activity (action, article_id, title, detail, email)
  values ('AI newsroom draft', a.id, a.title, jsonb_build_object('job', p_job), 'AI newsroom');
  update public.newsroom_jobs set article_id = a.id where id = p_job;
  return a;
end $$;
revoke execute on function public.newsroom_save_article(uuid, jsonb) from public, anon, authenticated;

create or replace function public.newsroom_add_media(p_row jsonb)
returns public.cms_media language plpgsql security definer set search_path = public as $$
declare m public.cms_media;
begin
  insert into public.cms_media (path, file_name, mime, size_bytes, width, height, title, alt, caption, photographer, copyright_holder, source_url,
                                licence_type, licence_url, attribution, commercial_use, modification, verified_on, notes, newsroom_job)
  values (p_row ->> 'path', p_row ->> 'file_name', p_row ->> 'mime', (p_row ->> 'size_bytes')::int, (p_row ->> 'width')::int, (p_row ->> 'height')::int,
          coalesce(p_row ->> 'title', ''), coalesce(p_row ->> 'alt', ''), coalesce(p_row ->> 'caption', ''), coalesce(p_row ->> 'photographer', ''),
          coalesce(p_row ->> 'copyright_holder', ''), coalesce(p_row ->> 'source_url', ''), p_row ->> 'licence_type', coalesce(p_row ->> 'licence_url', ''),
          coalesce(p_row ->> 'attribution', ''), coalesce(p_row ->> 'commercial_use', 'unknown'), coalesce(p_row ->> 'modification', ''),
          (p_row ->> 'verified_on')::date, coalesce(p_row ->> 'notes', ''), (p_row ->> 'newsroom_job')::uuid)
  returning * into m;
  return m;
end $$;
revoke execute on function public.newsroom_add_media(jsonb) from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cms_media' and column_name = 'newsroom_job') then raise exception 'Check failed: column missing.'; end if;
  if position('STALE' in pg_get_functiondef('public.newsroom_advance(uuid, text, jsonb, text, jsonb, integer)'::regprocedure)) = 0 then raise exception 'Check failed: newsroom_advance not updated.'; end if;
end $$;
commit;
select 'newsroom step 3 (photographs) applied' as result;
