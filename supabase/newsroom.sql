-- =============================================================
-- IMMA News: autonomous newsroom (database part)
--
-- A background pipeline that turns stories from the approved feeds (News Intelligence Centre) into
-- articles:  select -> research -> write -> illustrate -> validate -> (draft | publish).
--
-- * The schedule (pg_cron, every 5 minutes) calls newsroom_tick(): it selects stories with fixed
--   rules and hands one step of one story at a time to the "newsroom-worker" Edge Function
--   (through pg_net, with a key kept in the vault).
-- * Modes: manual (off), assisted (articles end as private drafts for the editor), autonomous
--   (articles that PASS every check, in the categories allowed to publish on their own, are
--   published through the normal publisher; everything else is held privately with the reason).
-- * Every step is written to newsroom_events (the audit trail). Costs go to ai_runs with the
--   AI Writer's, under the same monthly budget, plus a daily newsroom budget.
-- * Nothing here can be called by visitors. Editors (administrator + authenticator code) can
--   read the newsroom and change its settings; only the worker (server key) can move stories on.
-- Requires cms.sql, ai-writer.sql and news-intel.sql. Safe to run more than once.
-- =============================================================

create table if not exists public.newsroom_settings (
  id                   int primary key default 1 check (id = 1),
  mode                 text not null default 'manual' check (mode in ('manual', 'assisted', 'autonomous')),
  paused               boolean not null default true,
  daily_target         int not null default 5 check (daily_target between 0 and 60),
  category_limits      jsonb not null default '{}',          -- {"Sports": 2, ...}: most articles a day per category
  autonomous_categories text[] not null default array['Business', 'Sports', 'Technology', 'Health', 'Kenya', 'Nairobi', 'Africa', 'International'],
  official_only_categories text[] not null default array['Health'],  -- publish on their own only with a primary official source (others need two readable outlets)
  held_categories      text[] not null default array['Politics'],   -- always written for review, never published on their own
  min_priority         int not null default 45 check (min_priority between 0 and 100),
  max_story_age_hours  int not null default 24 check (max_story_age_hours between 2 and 96),
  publish_interval_min int not null default 45 check (publish_interval_min between 0 and 1440),
  max_retries          int not null default 2 check (max_retries between 0 and 3),
  max_in_flight        int not null default 2 check (max_in_flight between 1 and 5),
  daily_budget_ksh     numeric(10,2) not null default 100 check (daily_budget_ksh >= 0),
  exclude_conflict     boolean not null default true,
  worker_url           text not null default '',
  graphics             jsonb not null default '{}',          -- category -> media id of the IMMA graphic
  updated_at           timestamptz not null default now(),
  updated_by_email     text
);
insert into public.newsroom_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.newsroom_jobs (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  cluster_id    uuid,
  item_id       uuid,
  title         text not null,
  category      text not null default '',
  stage         text not null default 'selected' check (stage in ('selected', 'researched', 'written', 'illustrated', 'passed',
                  'publishing', 'ready', 'published', 'held', 'failed', 'skipped')),
  attempts      int not null default 0,          -- writing attempts (RETRY count)
  step_failures int not null default 0,          -- technical failures of the current step
  lease_until   timestamptz,
  next_run_at   timestamptz not null default now(),
  primary_source boolean not null default false,
  sources_count int not null default 0,
  evidence      jsonb not null default '[]',
  draft         jsonb,
  image         jsonb,
  checks        jsonb,
  verdict       text check (verdict in ('PASS', 'RETRY', 'HOLD')),
  hold_reason   text,
  article_id    uuid references public.cms_articles (id) on delete set null,
  publish_job   uuid,
  cost_usd      numeric(12,6) not null default 0,
  error         text,
  published_at  timestamptz
);
create unique index if not exists newsroom_jobs_cluster on public.newsroom_jobs (cluster_id) where cluster_id is not null;
create index if not exists newsroom_jobs_due on public.newsroom_jobs (stage, next_run_at);
create index if not exists newsroom_jobs_created on public.newsroom_jobs (created_at desc);
-- Which newsroom job a photograph was chosen for: a job can only ever attach its own photograph
alter table public.cms_media add column if not exists newsroom_job uuid references public.newsroom_jobs(id) on delete set null;
create index if not exists cms_media_newsroom_job on public.cms_media (newsroom_job) where newsroom_job is not null;

create table if not exists public.newsroom_events (
  id      bigserial primary key,
  at      timestamptz not null default now(),
  job_id  uuid references public.newsroom_jobs (id) on delete cascade,
  step    text not null,
  outcome text not null,
  detail  jsonb not null default '{}',
  email   text
);
create index if not exists newsroom_events_at on public.newsroom_events (at desc);
create index if not exists newsroom_events_job on public.newsroom_events (job_id, at);

alter table public.newsroom_settings enable row level security;
alter table public.newsroom_jobs enable row level security;
alter table public.newsroom_events enable row level security;
drop policy if exists "Editors read newsroom settings" on public.newsroom_settings;
create policy "Editors read newsroom settings" on public.newsroom_settings for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read newsroom jobs" on public.newsroom_jobs;
create policy "Editors read newsroom jobs" on public.newsroom_jobs for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read newsroom events" on public.newsroom_events;
create policy "Editors read newsroom events" on public.newsroom_events for select to authenticated using (public.cms_is_editor());
revoke all on public.newsroom_settings, public.newsroom_jobs, public.newsroom_events from anon;
revoke insert, update, delete on public.newsroom_settings, public.newsroom_jobs, public.newsroom_events from authenticated;
grant select on public.newsroom_settings, public.newsroom_jobs, public.newsroom_events to authenticated;
grant usage on schema public to service_role;

create or replace function public.newsroom_log(p_job uuid, p_step text, p_outcome text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.newsroom_events (job_id, step, outcome, detail, email)
  values (p_job, p_step, p_outcome, coalesce(p_detail, '{}'), (select email from public.profiles where id = auth.uid()));
$$;
revoke execute on function public.newsroom_log(uuid, text, text, jsonb) from public, anon, authenticated;

-- Nairobi time helpers
create or replace function public.newsroom_today_start()
returns timestamptz language sql stable as $$ select date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi' $$;

-- Feed categories -> site categories
create or replace function public.newsroom_site_category(c text)
returns text language sql immutable as $$
  select case coalesce(c, '') when 'World' then 'International' when '' then 'Kenya' else c end
$$;

-- ---------------------------------------------------------------- story selection (fixed rules)
-- A cluster (several reports of one event) qualifies when it is recent, not a conflict story, has
-- either two independent outlets or one primary official source (reliability 5), reaches the
-- priority threshold, is not already covered on IMMA News or in the queue, and fits the daily
-- target and category limits. Returns how many stories were selected.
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

-- ---------------------------------------------------------------- the worker's side (server key only)
-- Is this the worker key kept in the vault?
create or replace function public.newsroom_key_ok(p_key text)
returns boolean language sql stable security definer set search_path = public, vault as $$
  select coalesce(p_key, '') <> '' and exists (select 1 from vault.decrypted_secrets where name = 'newsroom_worker_key' and decrypted_secret = p_key);
$$;
revoke execute on function public.newsroom_key_ok(text) from public, anon, authenticated;

-- Take one due job for one step (a lease of 4 minutes, so an interrupted step is retried later)
create or replace function public.newsroom_claim(p_job uuid)
returns public.newsroom_jobs language plpgsql security definer set search_path = public as $$
declare j public.newsroom_jobs;
begin
  update public.newsroom_jobs set lease_until = now() + interval '4 minutes', updated_at = now()
   where id = p_job and stage in ('selected', 'researched', 'written', 'illustrated', 'passed', 'publishing')
     and (lease_until is null or lease_until < now()) and next_run_at <= now()
  returning * into j;
  return j;
end $$;
revoke execute on function public.newsroom_claim(uuid) from public, anon, authenticated;

-- Everything the worker needs about a job: settings, the cluster's reports, categories already used today
create or replace function public.newsroom_context(p_job uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'worker_url' from public.newsroom_settings s where id = 1),
    'ai', (select to_jsonb(a) from public.ai_settings a where id = 1),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('url', i.url, 'title', i.title, 'summary', i.summary, 'published_at', i.published_at,
                  'source', src.name, 'publisher', coalesce(nullif(src.publisher, ''), src.name), 'reliability', src.reliability) order by src.reliability desc, i.published_at desc)
                 from public.intel_items i join public.intel_sources src on src.id = i.source_id
                where i.cluster_id = (select cluster_id from public.newsroom_jobs where id = p_job)), '[]'),
    'conflict_pattern', (select value ->> 'conflict_pattern' from public.intel_settings where key = 'policy'));
$$;
revoke execute on function public.newsroom_context(uuid) from public, anon, authenticated;

-- Move a job on (or back): stage, merged fields, an audit event, and release of the lease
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

-- Reserve the cost of one AI call under the monthly AI budget and the daily newsroom budget
create or replace function public.newsroom_reserve(p_job uuid, p_topic text, p_est_in_tokens int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.ai_settings; s public.newsroom_settings; est numeric; month_usd numeric; day_usd numeric; r public.ai_runs;
begin
  select * into a from public.ai_settings where id = 1 for update;
  select * into s from public.newsroom_settings where id = 1;
  perform public.ai_expire_stale();
  est := (greatest(p_est_in_tokens, 1) * a.price_in_usd + a.max_output_tokens * a.price_out_usd) / 1000000.0;
  month_usd := public.ai_month_spend_usd();
  select coalesce(sum(case when status = 'reserved' then reserved_usd else coalesce(cost_usd, 0) end), 0) into day_usd
    from public.ai_runs where mode = 'newsroom' and created_at >= public.newsroom_today_start();
  if (month_usd + est) * a.usd_to_ksh > a.monthly_budget_ksh then
    perform public.newsroom_log(p_job, 'budget', 'stopped', jsonb_build_object('reason', 'monthly AI budget reached'));
    return jsonb_build_object('ok', false, 'reason', 'The monthly AI budget has been reached.');
  end if;
  if (day_usd + est) * a.usd_to_ksh > s.daily_budget_ksh then
    perform public.newsroom_log(p_job, 'budget', 'stopped', jsonb_build_object('reason', 'daily newsroom budget reached'));
    return jsonb_build_object('ok', false, 'reason', 'The daily newsroom budget has been reached.');
  end if;
  insert into public.ai_runs (mode, topic, input, request_hash, model, price_in_usd, price_out_usd, usd_to_ksh, reserved_usd, created_by_email)
  values ('newsroom', left(p_topic, 300), jsonb_build_object('job', p_job), encode(sha256(convert_to(p_job::text || clock_timestamp()::text, 'UTF8')), 'hex'),
          a.model, a.price_in_usd, a.price_out_usd, a.usd_to_ksh, est, 'AI newsroom')
  returning * into r;
  return jsonb_build_object('ok', true, 'run_id', r.id, 'model', a.model, 'max_output_tokens', a.max_output_tokens, 'max_retries', a.max_retries);
end $$;
revoke execute on function public.newsroom_reserve(uuid, text, int) from public, anon, authenticated;

-- Save the article as a Studio draft (author: the newsroom desk), or update the job's existing draft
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

-- Register a photograph the worker uploaded (licence filled from its source record)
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

create or replace function public.newsroom_set_graphic(p_category text, p_media uuid)
returns void language sql security definer set search_path = public as $$
  update public.newsroom_settings set graphics = graphics || jsonb_build_object(p_category, p_media) where id = 1;
$$;
revoke execute on function public.newsroom_set_graphic(text, uuid) from public, anon, authenticated;

-- Autonomous publication of a job whose validation PASSED: an automated approval recorded with the
-- checks, then the same publish request (and the same publication checks) as the Studio uses.
create or replace function public.newsroom_request_publish(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare j public.newsroom_jobs; s public.newsroom_settings; a public.cms_articles; jid uuid; media jsonb; ids uuid[]; bad text; last_pub timestamptz;
begin
  select * into s from public.newsroom_settings where id = 1;
  select * into j from public.newsroom_jobs where id = p_job for update;
  if s.mode <> 'autonomous' or s.paused then raise exception 'Autonomous publishing is not switched on.' using errcode = '55000'; end if;
  if j.verdict is distinct from 'PASS' or j.article_id is null then raise exception 'Only an article that passed every check can be published automatically.' using errcode = '55000'; end if;
  if j.category = any (s.held_categories) or not (j.category = any (s.autonomous_categories))
     or (j.category = any (s.official_only_categories) and not coalesce((j.checks ->> 'primary_source_read')::boolean, false)) then
    raise exception 'This category may not be published automatically.' using errcode = '55000';
  end if;
  select max(published_at) into last_pub from public.newsroom_jobs where stage = 'published';
  if last_pub is not null and last_pub > now() - make_interval(mins => s.publish_interval_min) then
    raise exception 'WAIT: the publishing interval has not passed yet.' using errcode = '55000';
  end if;
  if exists (select 1 from public.cms_publish_jobs where status in ('queued', 'running') and created_at > now() - interval '30 minutes') then
    raise exception 'WAIT: another article is being published.' using errcode = '55000';
  end if;
  select * into a from public.cms_articles where id = j.article_id for update;
  if a.live_path is not null or a.deleted_at is not null then raise exception 'This article is already live or deleted.' using errcode = '55000'; end if;
  -- the same publication checks as cms_request_publish
  if trim(a.title) = '' or a.category = '' or a.author_id = '' then raise exception 'Headline, category or author missing.' using errcode = '22023'; end if;
  if coalesce(trim(a.doc ->> 'subtitle'), '') = '' and coalesce(trim(a.doc ->> 'excerpt'), '') = '' then raise exception 'Subtitle missing.' using errcode = '22023'; end if;
  if char_length(coalesce(a.doc ->> 'body_md', '')) < 200 then raise exception 'The article body is too short.' using errcode = '22023'; end if;
  if a.featured_media is null then raise exception 'No featured photograph.' using errcode = '22023'; end if;
  ids := array(select distinct x from (select a.featured_media as x union all select (e)::uuid from jsonb_array_elements_text(coalesce(a.doc -> 'media_ids', '[]')) e) t where x is not null);
  select string_agg(coalesce(nullif(m.title, ''), m.id::text), ', ') into bad from public.cms_media m
   where m.id = any (ids) and (m.deleted_at is not null or m.licence_type = 'unverified' or trim(m.alt) = '' or (trim(m.photographer) = '' and trim(m.copyright_holder) = ''));
  if bad is not null then raise exception 'Image licence incomplete: %', bad using errcode = '22023'; end if;
  update public.cms_articles set approved_version = version, approved_by = null, approved_at = now(), approved_by_email = 'AI newsroom (automated checks)',
    checklist = jsonb_build_object('automated', true, 'job', j.id, 'checks', j.checks), status = 'approved', updated_at = now()
  where id = a.id returning * into a;
  select coalesce(jsonb_agg(to_jsonb(m)), '[]') into media from public.cms_media m where m.id = any (ids);
  insert into public.cms_publish_jobs (article_id, action, version, prev_status, snapshot, created_by, steps)
  values (a.id, 'publish', a.version, a.status, jsonb_build_object('article', to_jsonb(a), 'media', media, 'requested_at', now()), null,
          jsonb_build_array(jsonb_build_object('at', now(), 'step', 'Queued', 'message', 'Automated checks passed (AI newsroom); waiting for the publisher')))
  returning id into jid;
  update public.cms_articles set status = 'publishing', updated_at = now() where id = a.id;
  insert into public.cms_activity (action, article_id, title, detail, email)
  values ('publish requested', a.id, a.title, jsonb_build_object('job', jid, 'version', a.version, 'automated', true, 'newsroom_job', j.id), 'AI newsroom');
  return jid;
end $$;
revoke execute on function public.newsroom_request_publish(uuid) from public, anon, authenticated;

-- What happened to a publish job (for the worker to follow it)
create or replace function public.newsroom_publish_status(p_publish_job uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('status', status, 'step', step, 'message', message, 'live_url', live_url) from public.cms_publish_jobs where id = p_publish_job;
$$;
revoke execute on function public.newsroom_publish_status(uuid) from public, anon, authenticated;

grant execute on function public.newsroom_key_ok(text), public.newsroom_claim(uuid), public.newsroom_context(uuid),
  public.newsroom_advance(uuid, text, jsonb, text, jsonb, int), public.newsroom_reserve(uuid, text, int), public.newsroom_save_article(uuid, jsonb),
  public.newsroom_add_media(jsonb), public.newsroom_set_graphic(text, uuid), public.newsroom_request_publish(uuid), public.newsroom_publish_status(uuid),
  public.newsroom_select(), public.ai_finish(uuid, text, int, int, int, int, uuid, jsonb, text) to service_role;
grant select, insert, update on public.cms_media to service_role;
grant select on public.cms_publish_jobs to service_role;

-- ---------------------------------------------------------------- the schedule
-- Every 5 minutes: select stories (once an hour is enough), recover interrupted steps, and hand due
-- steps to the worker. Needs pg_net, the vault key and settings.worker_url.
create or replace function public.newsroom_tick()
returns int language plpgsql security definer set search_path = public, extensions, vault as $$
declare s public.newsroom_settings; k text; j record; n int := 0; busy int;
begin
  select * into s from public.newsroom_settings where id = 1;
  if s.mode = 'manual' or s.paused or s.worker_url = '' then return 0; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'newsroom_worker_key';
  if k is null then return 0; end if;
  if not exists (select 1 from public.newsroom_events where step = 'select' and outcome = 'ran' and at > now() - interval '55 minutes') then
    perform public.newsroom_log(null, 'select', 'ran', jsonb_build_object('selected', public.newsroom_select()));
  end if;
  -- a step that failed technically three times in a row is given up (failed), with the error kept
  update public.newsroom_jobs set stage = 'failed', updated_at = now() where step_failures >= 3 and stage in ('selected', 'researched', 'written', 'illustrated', 'passed', 'publishing');
  select count(*) into busy from public.newsroom_jobs where lease_until > now();
  for j in select id from public.newsroom_jobs
            where stage in ('selected', 'researched', 'written', 'illustrated', 'passed', 'publishing')
              and (lease_until is null or lease_until < now()) and next_run_at <= now()
            order by case stage when 'publishing' then 0 when 'passed' then 1 else 2 end, created_at
            limit greatest(s.max_in_flight - busy, 0)
  loop
    perform net.http_post(url := s.worker_url, body := jsonb_build_object('job', j.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-newsroom-key', k), timeout_milliseconds := 150000);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.newsroom_tick() from public, anon, authenticated;

-- ---------------------------------------------------------------- the Control Centre (editors)
create or replace function public.newsroom_status()
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.newsroom_settings; a public.ai_settings;
begin
  perform public.cms_require_editor();
  select * into s from public.newsroom_settings where id = 1;
  select * into a from public.ai_settings where id = 1;
  return jsonb_build_object(
    'settings', to_jsonb(s) - 'worker_url' || jsonb_build_object('worker_configured', s.worker_url <> '',
                  'key_configured', exists (select 1 from vault.secrets where name = 'newsroom_worker_key'),
                  'scheduled', exists (select 1 from cron.job where jobname = 'newsroom-tick' and active)),
    'today', (select jsonb_object_agg(stage, n) from (select stage, count(*) n from public.newsroom_jobs where created_at >= public.newsroom_today_start() group by stage) x),
    'pipeline', (select jsonb_object_agg(stage, n) from (select stage, count(*) n from public.newsroom_jobs where stage not in ('published', 'held', 'failed', 'skipped', 'ready') group by stage) x),
    'published_today', (select count(*) from public.newsroom_jobs where stage = 'published' and published_at >= public.newsroom_today_start()),
    'cost_today_ksh', (select round(coalesce(sum(case when status = 'reserved' then reserved_usd else coalesce(cost_usd, 0) end), 0) * a.usd_to_ksh, 2) from public.ai_runs where mode = 'newsroom' and created_at >= public.newsroom_today_start()),
    'cost_month_ksh', (select round(coalesce(sum(case when status = 'reserved' then reserved_usd else coalesce(cost_usd, 0) end), 0) * a.usd_to_ksh, 2) from public.ai_runs where mode = 'newsroom' and created_at >= date_trunc('month', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
    'tokens_month', (select jsonb_build_object('in', coalesce(sum(tokens_in), 0), 'out', coalesce(sum(tokens_out), 0)) from public.ai_runs where mode = 'newsroom' and created_at >= date_trunc('month', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
    'ai_month_ksh', round(public.ai_month_spend_usd() * a.usd_to_ksh, 2), 'ai_budget_ksh', a.monthly_budget_ksh, 'usd_to_ksh', a.usd_to_ksh,
    'feeds', (select jsonb_build_object('enabled', count(*) filter (where enabled), 'failing', count(*) filter (where enabled and consecutive_failures >= 3),
               'stale', count(*) filter (where enabled and coalesce(last_success_at, 'epoch') < now() - interval '1 day'),
               'failing_names', coalesce(jsonb_agg(name) filter (where enabled and consecutive_failures >= 3), '[]')) from public.intel_sources),
    'stories_24h', (select count(*) from public.intel_items where published_at > now() - interval '24 hours'));
end $$;
grant execute on function public.newsroom_status() to authenticated;

create or replace function public.newsroom_update_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare arr text[];
begin
  perform public.cms_require_editor();
  if p ? 'mode' and p ->> 'mode' not in ('manual', 'assisted', 'autonomous') then raise exception 'Unknown mode.' using errcode = '22023'; end if;
  update public.newsroom_settings set
    mode = coalesce(p ->> 'mode', mode), paused = coalesce((p ->> 'paused')::boolean, paused),
    daily_target = coalesce((p ->> 'daily_target')::int, daily_target), category_limits = coalesce(p -> 'category_limits', category_limits),
    autonomous_categories = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'autonomous_categories') x), case when p ? 'autonomous_categories' then '{}'::text[] end, autonomous_categories),
    held_categories = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'held_categories') x), case when p ? 'held_categories' then '{}'::text[] end, held_categories),
    min_priority = coalesce((p ->> 'min_priority')::int, min_priority), max_story_age_hours = coalesce((p ->> 'max_story_age_hours')::int, max_story_age_hours),
    publish_interval_min = coalesce((p ->> 'publish_interval_min')::int, publish_interval_min), max_retries = coalesce((p ->> 'max_retries')::int, max_retries),
    daily_budget_ksh = coalesce((p ->> 'daily_budget_ksh')::numeric, daily_budget_ksh), exclude_conflict = coalesce((p ->> 'exclude_conflict')::boolean, exclude_conflict),
    updated_at = now(), updated_by_email = (select email from public.profiles where id = auth.uid())
  where id = 1;
  perform public.newsroom_log(null, 'settings', 'changed', p);
  perform public.cms_log('AI newsroom settings changed', null, null, p);
  return public.newsroom_status();
end $$;
grant execute on function public.newsroom_update_settings(jsonb) to authenticated;

-- Editor actions on one story: retry from research, hold, skip, or release a held story for review
create or replace function public.newsroom_job_action(p_job uuid, p_action text)
returns public.newsroom_jobs language plpgsql security definer set search_path = public as $$
declare j public.newsroom_jobs;
begin
  perform public.cms_require_editor();
  select * into j from public.newsroom_jobs where id = p_job for update;
  if not found then raise exception 'Unknown story.' using errcode = 'P0002'; end if;
  if p_action = 'retry' then
    if j.stage in ('published', 'publishing') then raise exception 'This story is published or being published.' using errcode = '55000'; end if;
    update public.newsroom_jobs set stage = 'selected', attempts = 0, step_failures = 0, verdict = null, hold_reason = null, error = null,
      lease_until = null, next_run_at = now(), updated_at = now() where id = p_job returning * into j;
  elsif p_action in ('hold', 'skip') then
    if j.stage in ('published', 'publishing') then raise exception 'This story is published or being published.' using errcode = '55000'; end if;
    update public.newsroom_jobs set stage = case when p_action = 'hold' then 'held' else 'skipped' end, lease_until = null,
      hold_reason = case when p_action = 'hold' then coalesce(hold_reason, 'Held by the editor') else hold_reason end, updated_at = now()
    where id = p_job returning * into j;
  else raise exception 'Unknown action.' using errcode = '22023';
  end if;
  insert into public.newsroom_events (job_id, step, outcome, detail, email) values (p_job, 'editor', p_action, '{}', (select email from public.profiles where id = auth.uid()));
  return j;
end $$;
grant execute on function public.newsroom_job_action(uuid, text) to authenticated;
