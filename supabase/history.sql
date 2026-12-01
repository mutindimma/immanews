-- ============================================================
--  IMMA News — TODAY IN HISTORY (daily History & Heritage editions)
--  Run once in the Supabase SQL Editor. Safe to run again.
--  Needs public.is_admin() from advertising.sql.
--
--  One row per edition. Readers (and the site builder, which uses the public anon key)
--  can read only editions that are PUBLISHED and whose date has arrived in Nairobi time,
--  so administrators can prepare future editions without exposing them.
--  Nothing else in the database is changed.
-- ============================================================

create table if not exists public.history_editions (
  id            uuid primary key default gen_random_uuid(),
  edition_date  date not null unique,                 -- the calendar day the edition is for
  edition_no    integer check (edition_no > 0),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null check (length(title) between 5 and 200),
  dek           text,                                 -- standfirst under the headline
  seo_title     text check (seo_title is null or length(seo_title) <= 70),
  description   text check (description is null or length(description) <= 170),
  tags          text[] not null default '{}',
  author        text not null default 'desk',          -- key in tools/authors.json
  -- Sections, in any order (the page shows them in the standard order and hides empty ones):
  -- [{ "type": "lead"|"kenya"|"africa"|"world"|"born"|"remembering"|"didyouknow",
  --    "heading": "…",
  --    "events": [{ "year": 1960, "title": "…", "body": "Markdown…", "country": "Mauritania",
  --                 "topic": "Independence", "image": { "src", "alt", "caption", "credit",
  --                 "source", "licence", "licenceUrl" } }] }]
  sections      jsonb not null default '[]'::jsonb check (jsonb_typeof(sections) = 'array'),
  closing       text,                                 -- closing words (Markdown)
  -- [{ "name", "url", "publisher", "date", "note" }]
  sources       jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null
);
alter table public.history_editions add column if not exists cover jsonb;   -- { "date": "29 November 1929", "line": "…" }: typographic cover
create index if not exists history_editions_date_idx on public.history_editions (edition_date desc);

-- Keep updated_at / updated_by / published_at current
create or replace function public.history_editions_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
drop trigger if exists history_editions_touch on public.history_editions;
create trigger history_editions_touch before insert or update on public.history_editions
  for each row execute function public.history_editions_touch();

-- The date "today" in Nairobi (editions become visible from midnight East Africa Time)
create or replace function public.nairobi_today()
returns date language sql stable as $$ select (now() at time zone 'Africa/Nairobi')::date $$;
grant execute on function public.nairobi_today() to anon, authenticated;

alter table public.history_editions enable row level security;

drop policy if exists "Readers see published editions" on public.history_editions;
create policy "Readers see published editions" on public.history_editions
  for select to anon, authenticated
  using (status = 'published' and edition_date <= public.nairobi_today());

drop policy if exists "Admins manage editions" on public.history_editions;
create policy "Admins manage editions" on public.history_editions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.history_editions from anon, authenticated;
grant select on public.history_editions to anon;
grant select, insert, update, delete on public.history_editions to authenticated;   -- rows still limited by the policies above
