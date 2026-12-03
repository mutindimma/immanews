-- =============================================================
--  IMMA News Editorial Studio — database (Phase 1)
--  Run once in Supabase: SQL Editor → New query → paste → Run. Safe to run again.
--  Needs setup.sql (profiles, roles) and advertising.sql (is_admin).
--
--  Security model
--   * Every table has row-level security. Only an administrator whose session has passed
--     multi-factor authentication (an authenticator-app code, "aal2") can read or change anything.
--   * Articles, revisions, publish jobs and the activity log cannot be written directly:
--     all changes go through the functions below, which enforce versions, workflow rules,
--     the editorial checklist and image licences, and write the audit log.
--   * The GitHub publisher proves itself with a key whose SHA-256 hash is stored here;
--     it can only claim publish jobs and report on them.
-- =============================================================

-- ---------- Who may use the Studio ----------
create or replace function public.cms_is_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
grant execute on function public.cms_is_editor() to authenticated;

create or replace function public.cms_require_editor()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode = '28000'; end if;
  if not public.is_admin() then raise exception 'This account is not an IMMA News administrator.' using errcode = '42501'; end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'Enter your authenticator code to continue.' using errcode = '42501'; end if;
end $$;

-- ---------- Tables ----------
create table if not exists public.cms_media (
  id              uuid primary key default gen_random_uuid(),
  path            text not null unique,                -- inside the private "cms-media" bucket
  file_name       text,
  mime            text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes      int  not null check (size_bytes > 0 and size_bytes <= 15728640),
  width           int, height int,
  title           text not null default '',
  alt             text not null default '',
  caption         text not null default '',
  photographer    text not null default '',
  copyright_holder text not null default '',
  source_url      text not null default '',
  licence_type    text not null default 'unverified' check (licence_type in
                    ('original', 'public-domain', 'cc0', 'cc-by', 'cc-by-sa', 'commercial', 'permission', 'other-verified', 'unverified')),
  licence_url     text not null default '',
  attribution     text not null default '',
  commercial_use  text not null default 'unknown' check (commercial_use in ('yes', 'no', 'unknown')),
  modification    text not null default '',            -- modification restrictions
  verified_on     date,
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create table if not exists public.cms_articles (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title              text not null default '',
  category           text not null default '',
  subcategory        text not null default '',
  pillar             text not null default '',
  author_id          text not null default '',
  desk               text not null default '',
  tags               text[] not null default '{}',
  doc                jsonb not null default '{}'::jsonb,  -- subtitle, excerpt, body (html + markdown), sources, seo, image, sensitive…
  featured_media     uuid references public.cms_media (id),
  status             text not null default 'draft' check (status in
                       ('draft', 'review', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'archived')),
  version            int  not null default 1,
  approved_version   int, approved_by uuid, approved_by_email text, approved_at timestamptz, checklist jsonb,
  live_version       int, live_path text, live_url text,
  first_published_at timestamptz, published_at timestamptz,
  scheduled_at       timestamptz,
  created_at         timestamptz not null default now(), created_by uuid,
  updated_at         timestamptz not null default now(), updated_by uuid,
  deleted_at         timestamptz
);
create index if not exists cms_articles_status_idx on public.cms_articles (status, updated_at desc);

create table if not exists public.cms_revisions (
  id          bigserial primary key,
  article_id  uuid not null references public.cms_articles (id) on delete cascade,
  version     int  not null,
  reason      text not null default 'save',
  snapshot    jsonb not null,
  created_at  timestamptz not null default now(),
  created_by  uuid, created_by_email text
);
create index if not exists cms_revisions_article_idx on public.cms_revisions (article_id, id desc);

create table if not exists public.cms_publish_jobs (
  id           uuid primary key default gen_random_uuid(),
  article_id   uuid not null references public.cms_articles (id) on delete cascade,
  action       text not null check (action in ('publish', 'unpublish')),
  version      int  not null,
  prev_status  text not null,
  snapshot     jsonb not null,                 -- the article and its images exactly as approved
  assets       jsonb not null default '[]',    -- short-lived signed image links, added by the Edge Function
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  step         text not null default 'Queued',
  steps        jsonb not null default '[]',
  message      text not null default '',
  live_url     text, commit_sha text,
  created_at   timestamptz not null default now(), created_by uuid,
  updated_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists cms_jobs_article_idx on public.cms_publish_jobs (article_id, created_at desc);
create index if not exists cms_jobs_status_idx on public.cms_publish_jobs (status, created_at);

create table if not exists public.cms_activity (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  user_id     uuid, email text,
  action      text not null,
  article_id  uuid, title text,
  detail      jsonb not null default '{}'
);
create index if not exists cms_activity_at_idx on public.cms_activity (at desc);

create table if not exists public.cms_secrets (
  name        text primary key,
  hash        text not null,
  updated_at  timestamptz not null default now()
);

-- ---------- Row-level security ----------
alter table public.cms_media        enable row level security;
alter table public.cms_articles     enable row level security;
alter table public.cms_revisions    enable row level security;
alter table public.cms_publish_jobs enable row level security;
alter table public.cms_activity     enable row level security;
alter table public.cms_secrets      enable row level security;   -- no policies: nobody reads it directly

drop policy if exists "Editors read media" on public.cms_media;
create policy "Editors read media" on public.cms_media for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors add media" on public.cms_media;
create policy "Editors add media" on public.cms_media for insert to authenticated with check (public.cms_is_editor() and deleted_at is null);
drop policy if exists "Editors update media" on public.cms_media;
create policy "Editors update media" on public.cms_media for update to authenticated using (public.cms_is_editor()) with check (public.cms_is_editor());

drop policy if exists "Editors read articles" on public.cms_articles;
create policy "Editors read articles" on public.cms_articles for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read revisions" on public.cms_revisions;
create policy "Editors read revisions" on public.cms_revisions for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read jobs" on public.cms_publish_jobs;
create policy "Editors read jobs" on public.cms_publish_jobs for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read activity" on public.cms_activity;
create policy "Editors read activity" on public.cms_activity for select to authenticated using (public.cms_is_editor());

revoke all on public.cms_articles, public.cms_revisions, public.cms_publish_jobs, public.cms_activity, public.cms_secrets from anon;
revoke insert, update, delete on public.cms_articles, public.cms_revisions, public.cms_publish_jobs, public.cms_activity from authenticated;
revoke all on public.cms_secrets from authenticated;
revoke all on public.cms_media from anon;
grant select on public.cms_articles, public.cms_revisions, public.cms_publish_jobs, public.cms_activity to authenticated;
grant select, insert, update on public.cms_media to authenticated;

-- Media rows: keep the uploader and timestamps honest
create or replace function public.cms_media_stamp()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now(); new.deleted_at := null; end if;
  if tg_op = 'UPDATE' then new.path := old.path; new.mime := old.mime; new.size_bytes := old.size_bytes; new.created_by := old.created_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists cms_media_stamp on public.cms_media;
create trigger cms_media_stamp before insert or update on public.cms_media for each row execute function public.cms_media_stamp();

-- ---------- Private image storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cms-media', 'cms-media', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 15728640, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Studio media read" on storage.objects;
create policy "Studio media read" on storage.objects for select to authenticated using (bucket_id = 'cms-media' and public.cms_is_editor());
drop policy if exists "Studio media upload" on storage.objects;
create policy "Studio media upload" on storage.objects for insert to authenticated with check (bucket_id = 'cms-media' and public.cms_is_editor());
drop policy if exists "Studio media update" on storage.objects;
create policy "Studio media update" on storage.objects for update to authenticated using (bucket_id = 'cms-media' and public.cms_is_editor());

-- ---------- Helpers ----------
create or replace function public.cms_log(p_action text, p_article uuid, p_title text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.cms_activity (user_id, email, action, article_id, title, detail)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_article, p_title, coalesce(p_detail, '{}'));
$$;
revoke execute on function public.cms_log(text, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.cms_snapshot(a public.cms_articles, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare last_at timestamptz;
begin
  -- autosaves keep at most one revision every 10 minutes; every other save keeps one each time
  if p_reason = 'autosave' then
    select created_at into last_at from public.cms_revisions where article_id = a.id order by id desc limit 1;
    if last_at is not null and last_at > now() - interval '10 minutes' then return; end if;
  end if;
  insert into public.cms_revisions (article_id, version, reason, snapshot, created_by, created_by_email)
  values (a.id, a.version, p_reason, to_jsonb(a), auth.uid(), (select email from public.profiles where id = auth.uid()));
end $$;
revoke execute on function public.cms_snapshot(public.cms_articles, text) from public, anon, authenticated;

-- ---------- Save (create or update) with version check ----------
-- p_version: the version the editor started from (null for a new article).
-- A save that does not match the stored version is refused, so nothing is silently overwritten.
create or replace function public.cms_save_article(p_id uuid, p_version int, p_fields jsonb, p_reason text default 'save')
returns public.cms_articles language plpgsql security definer set search_path = public as $$
declare a public.cms_articles; f jsonb := coalesce(p_fields, '{}');
        v_slug text := lower(trim(coalesce(f ->> 'slug', '')));
begin
  perform public.cms_require_editor();
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 80 then
    raise exception 'The web address must be 3–80 lowercase letters, numbers and hyphens.' using errcode = '22023';
  end if;
  if char_length(coalesce(f ->> 'title', '')) > 300 then raise exception 'The headline is too long.' using errcode = '22023'; end if;
  if pg_column_size(f) > 900000 then raise exception 'The article is too large to save (over about 900 KB).' using errcode = '22023'; end if;
  if (f ->> 'featured_media') is not null and not exists (select 1 from public.cms_media where id = (f ->> 'featured_media')::uuid and deleted_at is null) then
    raise exception 'The featured photograph was not found in the media library.' using errcode = '22023';
  end if;

  if p_id is null then
    if exists (select 1 from public.cms_articles where slug = v_slug) then
      raise exception 'Another article already uses the web address "%".', v_slug using errcode = '23505';
    end if;
    insert into public.cms_articles (slug, title, category, subcategory, pillar, author_id, desk, tags, doc, featured_media, scheduled_at, created_by, updated_by)
    values (v_slug, coalesce(f ->> 'title', ''), coalesce(f ->> 'category', ''), coalesce(f ->> 'subcategory', ''), coalesce(f ->> 'pillar', ''),
            coalesce(f ->> 'author_id', ''), coalesce(f ->> 'desk', ''),
            coalesce((select array_agg(distinct left(trim(x), 60)) from jsonb_array_elements_text(coalesce(f -> 'tags', '[]')) x where trim(x) <> ''), '{}'),
            coalesce(f -> 'doc', '{}'), (f ->> 'featured_media')::uuid, (f ->> 'scheduled_at')::timestamptz, auth.uid(), auth.uid())
    returning * into a;
    perform public.cms_snapshot(a, 'created');
    perform public.cms_log('created', a.id, a.title);
    return a;
  end if;

  select * into a from public.cms_articles where id = p_id for update;
  if not found or a.deleted_at is not null then raise exception 'This article no longer exists or is in the Trash.' using errcode = 'P0002'; end if;
  if a.version <> p_version then
    raise exception 'CONFLICT: this article was changed elsewhere (version %, you started from %). Reload to see the latest version.', a.version, p_version using errcode = '40001';
  end if;
  if a.status = 'publishing' then raise exception 'The article is being published. Please wait until publishing finishes.' using errcode = '55006'; end if;
  if a.live_path is not null and v_slug <> a.slug then
    raise exception 'The web address of a published article cannot change (it would break links to it).' using errcode = '22023';
  end if;
  if v_slug <> a.slug and exists (select 1 from public.cms_articles where slug = v_slug and id <> a.id) then
    raise exception 'Another article already uses the web address "%".', v_slug using errcode = '23505';
  end if;

  update public.cms_articles set
    slug = v_slug, title = coalesce(f ->> 'title', ''), category = coalesce(f ->> 'category', ''), subcategory = coalesce(f ->> 'subcategory', ''),
    pillar = coalesce(f ->> 'pillar', ''), author_id = coalesce(f ->> 'author_id', ''), desk = coalesce(f ->> 'desk', ''),
    tags = coalesce((select array_agg(distinct left(trim(x), 60)) from jsonb_array_elements_text(coalesce(f -> 'tags', '[]')) x where trim(x) <> ''), '{}'),
    doc = coalesce(f -> 'doc', '{}'), featured_media = (f ->> 'featured_media')::uuid, scheduled_at = (f ->> 'scheduled_at')::timestamptz,
    version = a.version + 1,
    -- an approval covers one exact version: any change sends an approved article back to draft
    status = case when a.status in ('approved', 'scheduled') then 'draft'
                  when a.status = 'failed' then case when a.live_path is null then 'draft' else 'published' end
                  else a.status end,
    updated_at = now(), updated_by = auth.uid()
  where id = a.id returning * into a;
  perform public.cms_snapshot(a, coalesce(p_reason, 'save'));
  if coalesce(p_reason, 'save') <> 'autosave' then perform public.cms_log('saved', a.id, a.title, jsonb_build_object('version', a.version)); end if;
  return a;
end $$;
grant execute on function public.cms_save_article(uuid, int, jsonb, text) to authenticated;

-- ---------- Workflow: submit, approve, return to draft, archive, restore, trash, untrash, duplicate ----------
create or replace function public.cms_workflow(p_id uuid, p_version int, p_action text, p_payload jsonb default '{}')
returns public.cms_articles language plpgsql security definer set search_path = public as $$
declare a public.cms_articles; b public.cms_articles; ck jsonb := coalesce(p_payload -> 'checklist', '{}'); k text; n int := 1; new_slug text;
        required text[] := array['facts', 'sources', 'names_dates', 'quotes', 'originality', 'copyright', 'grammar', 'headline', 'seo', 'final'];
begin
  perform public.cms_require_editor();
  select * into a from public.cms_articles where id = p_id for update;
  if not found then raise exception 'Article not found.' using errcode = 'P0002'; end if;
  if p_action not in ('untrash', 'duplicate') and a.deleted_at is not null then raise exception 'This article is in the Trash.' using errcode = '55000'; end if;
  if p_action not in ('duplicate') and a.version <> p_version then
    raise exception 'CONFLICT: this article was changed elsewhere. Reload to see the latest version.' using errcode = '40001';
  end if;
  if a.status = 'publishing' and p_action <> 'duplicate' then raise exception 'Please wait until publishing finishes.' using errcode = '55006'; end if;

  if p_action = 'submit' then
    if a.status not in ('draft', 'failed') then raise exception 'Only drafts can be submitted for review.' using errcode = '55000'; end if;
    update public.cms_articles set status = 'review', updated_at = now(), updated_by = auth.uid() where id = a.id returning * into a;

  elsif p_action = 'approve' then
    if a.status not in ('draft', 'review', 'failed', 'published') then raise exception 'This article cannot be approved in its current state.' using errcode = '55000'; end if;
    foreach k in array required loop
      if coalesce((ck ->> k)::boolean, false) is not true then raise exception 'Every item on the editorial checklist must be confirmed before approval (missing: %).', k using errcode = '22023'; end if;
    end loop;
    if coalesce((a.doc ->> 'sensitive')::boolean, false) and coalesce((ck ->> 'sensitive')::boolean, false) is not true then
      raise exception 'This is marked as a sensitive story: confirm the additional verification before approval.' using errcode = '22023';
    end if;
    update public.cms_articles set
      status = case when a.live_path is not null and a.status = 'published' then 'published' else 'approved' end,
      approved_version = a.version, approved_by = auth.uid(), approved_at = now(),
      approved_by_email = (select email from public.profiles where id = auth.uid()),
      checklist = ck || jsonb_build_object('confirmed_at', now()), updated_at = now()
    where id = a.id returning * into a;

  elsif p_action = 'return' then
    update public.cms_articles set status = case when a.live_path is not null then 'published' else 'draft' end,
      approved_version = null, approved_by = null, approved_at = null, approved_by_email = null, checklist = null, updated_at = now()
    where id = a.id returning * into a;

  elsif p_action = 'archive' then
    if a.live_path is not null then raise exception 'Unpublish the article before archiving it.' using errcode = '55000'; end if;
    update public.cms_articles set status = 'archived', updated_at = now() where id = a.id returning * into a;

  elsif p_action = 'restore' then
    if a.status <> 'archived' then raise exception 'Only archived articles can be restored.' using errcode = '55000'; end if;
    update public.cms_articles set status = 'draft', updated_at = now() where id = a.id returning * into a;

  elsif p_action = 'trash' then
    if a.live_path is not null then raise exception 'Unpublish the article before moving it to the Trash.' using errcode = '55000'; end if;
    update public.cms_articles set deleted_at = now(), updated_at = now() where id = a.id returning * into a;

  elsif p_action = 'untrash' then
    update public.cms_articles set deleted_at = null, status = 'draft', updated_at = now() where id = a.id returning * into a;

  elsif p_action = 'duplicate' then
    loop
      new_slug := left(a.slug, 70) || '-copy' || case when n > 1 then '-' || n else '' end;
      exit when not exists (select 1 from public.cms_articles where slug = new_slug);
      n := n + 1;
    end loop;
    insert into public.cms_articles (slug, title, category, subcategory, pillar, author_id, desk, tags, doc, featured_media, created_by, updated_by)
    values (new_slug, 'Copy of ' || a.title, a.category, a.subcategory, a.pillar, a.author_id, a.desk, a.tags, a.doc, a.featured_media, auth.uid(), auth.uid())
    returning * into b;
    perform public.cms_snapshot(b, 'duplicated');
    perform public.cms_log('duplicated', b.id, b.title, jsonb_build_object('from', a.id));
    return b;
  else
    raise exception 'Unknown action %', p_action using errcode = '22023';
  end if;

  perform public.cms_log(p_action, a.id, a.title, jsonb_build_object('version', a.version));
  return a;
end $$;
grant execute on function public.cms_workflow(uuid, int, text, jsonb) to authenticated;

-- ---------- Restore a previous version (creates a new version; never deletes history) ----------
create or replace function public.cms_restore_revision(p_id uuid, p_version int, p_revision bigint)
returns public.cms_articles language plpgsql security definer set search_path = public as $$
declare a public.cms_articles; r public.cms_revisions; s jsonb;
begin
  perform public.cms_require_editor();
  select * into r from public.cms_revisions where id = p_revision and article_id = p_id;
  if not found then raise exception 'That version was not found.' using errcode = 'P0002'; end if;
  s := r.snapshot;
  select * into a from public.cms_articles where id = p_id;
  return public.cms_save_article(p_id, p_version, jsonb_build_object(
    'slug', case when a.live_path is not null then a.slug else s ->> 'slug' end,
    'title', s ->> 'title', 'category', s ->> 'category', 'subcategory', s ->> 'subcategory', 'pillar', s ->> 'pillar',
    'author_id', s ->> 'author_id', 'desk', s ->> 'desk', 'tags', coalesce(s -> 'tags', '[]'), 'doc', s -> 'doc',
    'featured_media', case when exists (select 1 from public.cms_media where id = (s ->> 'featured_media')::uuid and deleted_at is null) then s ->> 'featured_media' end,
    'scheduled_at', null), 'restored from version ' || r.version);
end $$;
grant execute on function public.cms_restore_revision(uuid, int, bigint) to authenticated;

-- ---------- Request publication (checked here, carried out by GitHub Actions) ----------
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

-- Called by the Edge Function (service role) when GitHub could not be reached, so the article is not stuck
create or replace function public.cms_fail_job(p_job uuid, p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare jb public.cms_publish_jobs;
begin
  update public.cms_publish_jobs set status = 'failed', step = 'Failed', message = left(p_message, 2000), finished_at = now(), updated_at = now(),
    steps = steps || jsonb_build_array(jsonb_build_object('at', now(), 'step', 'Failed', 'message', left(p_message, 500)))
  where id = p_job and status in ('queued', 'running') returning * into jb;
  if found then
    update public.cms_articles set status = case when jb.prev_status = 'published' or live_path is not null then 'published' else 'failed' end where id = jb.article_id;
  end if;
end $$;
revoke execute on function public.cms_fail_job(uuid, text) from public, anon, authenticated;

-- The cms-publish Edge Function uses the server-only key (service_role). Newer Supabase projects do not
-- grant it rights on new tables automatically, so grant exactly what the function needs:
-- read a queued job, attach the image links, and record a failure.
grant usage on schema public to service_role;
grant select, update on public.cms_publish_jobs to service_role;
grant execute on function public.cms_fail_job(uuid, text) to service_role;

-- ---------- The publisher's key (shown once in the Studio, stored here only as a hash) ----------
create or replace function public.cms_set_publish_key(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.cms_require_editor();
  if char_length(coalesce(p_key, '')) < 40 then raise exception 'Key too short.' using errcode = '22023'; end if;
  insert into public.cms_secrets (name, hash) values ('publisher', encode(sha256(convert_to(p_key, 'UTF8')), 'hex'))
  on conflict (name) do update set hash = excluded.hash, updated_at = now();
  perform public.cms_log('publisher key replaced', null, null);
end $$;
grant execute on function public.cms_set_publish_key(text) to authenticated;

create or replace function public.cms_publisher_ok(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cms_secrets where name = 'publisher' and hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex'));
$$;
revoke execute on function public.cms_publisher_ok(text) from public, anon, authenticated;

-- The publisher claims queued jobs (each job is handed out once)
create or replace function public.cms_publisher_claim(p_key text, p_job uuid default null)
returns setof public.cms_publish_jobs language plpgsql security definer set search_path = public as $$
begin
  if not public.cms_publisher_ok(p_key) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  return query
  with claimed as (
  update public.cms_publish_jobs set status = 'running', step = 'Starting', updated_at = now(),
    steps = steps || jsonb_build_array(jsonb_build_object('at', now(), 'step', 'Starting', 'message', 'The publisher has started'))
  where id in (select id from public.cms_publish_jobs where status = 'queued' and (p_job is null or id = p_job)
               order by created_at limit 5 for update skip locked)
  returning *)
  select * from claimed;
end $$;
grant execute on function public.cms_publisher_claim(text, uuid) to anon, authenticated;

-- The publisher reports progress; the final report sets the article's status
create or replace function public.cms_publisher_report(p_key text, p_job uuid, p_step text, p_message text default '', p_final text default null,
                                                        p_live_url text default null, p_live_path text default null, p_commit text default null)
returns void language plpgsql security definer set search_path = public as $$
declare jb public.cms_publish_jobs;
begin
  if not public.cms_publisher_ok(p_key) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_final is not null and p_final not in ('done', 'failed') then raise exception 'Bad status.' using errcode = '22023'; end if;
  update public.cms_publish_jobs set step = left(p_step, 80), message = left(coalesce(p_message, ''), 2000), updated_at = now(),
    status = coalesce(p_final, status), live_url = coalesce(p_live_url, live_url), commit_sha = coalesce(p_commit, commit_sha),
    finished_at = case when p_final is not null then now() end,
    steps = steps || jsonb_build_array(jsonb_build_object('at', now(), 'step', left(p_step, 80), 'message', left(coalesce(p_message, ''), 500)))
  where id = p_job and status = 'running' returning * into jb;
  if not found then raise exception 'Job not running.' using errcode = 'P0002'; end if;

  if p_final = 'done' and jb.action = 'publish' then
    update public.cms_articles set status = 'published', live_version = jb.version, live_url = p_live_url, live_path = p_live_path,
      first_published_at = coalesce(first_published_at, (jb.snapshot ->> 'requested_at')::timestamptz), published_at = now(), updated_at = now()
    where id = jb.article_id;
    insert into public.cms_activity (action, article_id, title, detail, email)
    values ('published', jb.article_id, jb.snapshot -> 'article' ->> 'title', jsonb_build_object('url', p_live_url, 'commit', p_commit, 'version', jb.version), 'publisher');
  elsif p_final = 'done' and jb.action = 'unpublish' then
    update public.cms_articles set status = 'draft', live_version = null, live_url = null, live_path = null,
      approved_version = null, approved_by = null, approved_at = null, approved_by_email = null, checklist = null, updated_at = now()
    where id = jb.article_id;
    insert into public.cms_activity (action, article_id, title, detail, email)
    values ('unpublished', jb.article_id, jb.snapshot -> 'article' ->> 'title', jsonb_build_object('commit', p_commit), 'publisher');
  elsif p_final = 'failed' then
    update public.cms_articles set status = case when live_path is not null then 'published' else 'failed' end, updated_at = now() where id = jb.article_id;
    insert into public.cms_activity (action, article_id, title, detail, email)
    values ('publication failed', jb.article_id, jb.snapshot -> 'article' ->> 'title', jsonb_build_object('message', left(p_message, 500)), 'publisher');
  end if;
end $$;
grant execute on function public.cms_publisher_report(text, uuid, text, text, text, text, text, text) to anon, authenticated;

-- A job left "running" for over 30 minutes (for example GitHub cancelled the run) is marked failed so it can be retried
create or replace function public.cms_expire_stuck_jobs()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  perform public.cms_require_editor();
  for r in select id from public.cms_publish_jobs where status in ('queued', 'running') and updated_at < now() - interval '30 minutes' loop
    perform public.cms_fail_job(r.id, 'The publisher did not finish within 30 minutes. Check GitHub Actions, then press Retry.');
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.cms_expire_stuck_jobs() to authenticated;

-- ---------- Media: soft delete, refused while an article still uses the image ----------
create or replace function public.cms_delete_media(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare used text;
begin
  perform public.cms_require_editor();
  select string_agg(title, '; ') into used from public.cms_articles
   where deleted_at is null and (featured_media = p_id or coalesce(doc -> 'media_ids', '[]') ? p_id::text);
  if used is not null then raise exception 'This image is used in: %. Choose a replacement there first.', used using errcode = '55000'; end if;
  update public.cms_media set deleted_at = now() where id = p_id;
  perform public.cms_log('media deleted', null, null, jsonb_build_object('media', p_id));
end $$;
grant execute on function public.cms_delete_media(uuid) to authenticated;

-- ---------- Dashboard figures (real counts only) ----------
create or replace function public.cms_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Africa/Nairobi')::date; r jsonb;
begin
  perform public.cms_require_editor();
  select jsonb_build_object(
    'published', (select count(*) from cms_articles where deleted_at is null and live_path is not null),
    'published_today', (select count(*) from cms_articles where deleted_at is null and live_path is not null and (first_published_at at time zone 'Africa/Nairobi')::date = today),
    'published_week', (select count(*) from cms_articles where deleted_at is null and live_path is not null and first_published_at > now() - interval '7 days'),
    'drafts', (select count(*) from cms_articles where deleted_at is null and status in ('draft', 'failed')),
    'review', (select count(*) from cms_articles where deleted_at is null and status = 'review'),
    'approved', (select count(*) from cms_articles where deleted_at is null and status = 'approved'),
    'scheduled', (select count(*) from cms_articles where deleted_at is null and status = 'scheduled'),
    'archived', (select count(*) from cms_articles where deleted_at is null and status = 'archived'),
    'trash', (select count(*) from cms_articles where deleted_at is not null),
    'media', (select count(*) from cms_media where deleted_at is null),
    'unverified_media', (select count(*) from cms_media where deleted_at is null and licence_type = 'unverified'),
    'by_pillar', (select coalesce(jsonb_object_agg(pillar, n), '{}') from (select coalesce(nullif(pillar, ''), 'unassigned') pillar, count(*) n from cms_articles where deleted_at is null and live_path is not null group by 1) t),
    'activity', (select coalesce(jsonb_agg(t), '[]') from (select at, email, action, article_id, title, detail from cms_activity order by at desc limit 12) t),
    'jobs', (select coalesce(jsonb_agg(t), '[]') from (select id, article_id, action, status, step, message, live_url, created_at, finished_at, snapshot -> 'article' ->> 'title' as title from cms_publish_jobs order by created_at desc limit 6) t),
    'publisher_key_set', exists (select 1 from cms_secrets where name = 'publisher')
  ) into r;
  return r;
end $$;
grant execute on function public.cms_dashboard() to authenticated;

-- ---------- Export (articles, revisions count, media licence register) ----------
create or replace function public.cms_export()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.cms_require_editor();
  perform public.cms_log('exported', null, null);
  return jsonb_build_object('exported_at', now(), 'format', 'imma-editorial-studio/1',
    'articles', (select coalesce(jsonb_agg(to_jsonb(a) order by created_at), '[]') from cms_articles a),
    'revisions', (select coalesce(jsonb_agg(to_jsonb(r) order by id), '[]') from cms_revisions r),
    'media', (select coalesce(jsonb_agg(to_jsonb(m) order by created_at), '[]') from cms_media m));
end $$;
grant execute on function public.cms_export() to authenticated;
