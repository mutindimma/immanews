-- Test only: a minimal copy of the News Intelligence Centre tables (supabase/news-intel.sql needs pg_net and
-- pg_cron, which the local test database does not have), with sample headlines for the AI Writer's feed panel.
create table if not exists public.intel_sources (id uuid primary key default gen_random_uuid(), name text not null, publisher text not null default '', feed_url text not null unique, enabled boolean not null default true);
create table if not exists public.intel_items (
  id uuid primary key default gen_random_uuid(), source_id uuid not null references public.intel_sources(id) on delete cascade,
  url text not null, title text not null, summary text, published_at timestamptz not null, category text, cluster_id uuid,
  conflict_flag boolean not null default false, priority_score int not null default 0, is_breaking boolean not null default false,
  status text not null default 'new', duplicate_of uuid, reviewed_by uuid, reviewed_at timestamptz);
alter table public.intel_sources enable row level security;
alter table public.intel_items enable row level security;
drop policy if exists "intel admins" on public.intel_sources;
create policy "intel admins" on public.intel_sources for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "intel admins" on public.intel_items;
create policy "intel admins" on public.intel_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.intel_sources, public.intel_items to authenticated;
-- (the real function takes uuid[]; the local stand-in sends lists as JSON, which real Supabase converts itself)
create or replace function public.intel_set_status(p_ids jsonb, p_status text, p_duplicate_of uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'not authorised' using errcode = '42501'; end if;
  update intel_items set status = p_status, reviewed_by = auth.uid(), reviewed_at = now()
   where id = any(array(select jsonb_array_elements_text(p_ids)::uuid));
  get diagnostics n = row_count; return n;
end $$;
grant execute on function public.intel_set_status(jsonb, text, uuid) to authenticated;

insert into public.intel_sources (id, name, publisher, feed_url) values
  ('a0000000-0000-4000-8000-000000000001', 'Kenya News Agency', 'Government of Kenya', 'https://www.kenyanews.go.ke/feed/'),
  ('a0000000-0000-4000-8000-000000000002', 'Daily Nation — Kenya', 'Nation Media Group', 'https://nation.africa/kenya/rss.xml'),
  ('a0000000-0000-4000-8000-000000000003', 'KBC Digital', 'Kenya Broadcasting Corporation', 'https://www.kbc.co.ke/feed/')
on conflict do nothing;
insert into public.intel_items (id, source_id, url, title, published_at, category, cluster_id, conflict_flag, status) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'https://www.treasury.go.ke/press/budget-update', 'Treasury sets 15 December for release of county allocations', now() - interval '2 hours', 'Kenya', 'c0000000-0000-4000-8000-000000000001', false, 'new'),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/news/county-funds-date', 'Counties to get funds by mid-December, Treasury says', now() - interval '3 hours', 'Kenya', 'c0000000-0000-4000-8000-000000000001', false, 'new'),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/county-allocations-december', 'Treasury: county allocations out by 15 December', now() - interval '4 hours', 'Kenya', 'c0000000-0000-4000-8000-000000000001', false, 'new'),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/border-fighting', 'Fighting escalates in border war', now() - interval '1 hour', 'Africa', null, true, 'new'),
  ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/old-story', 'An old story from last week', now() - interval '6 days', 'Kenya', null, false, 'new'),
  ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/rejected-story', 'A story the editor rejected', now() - interval '5 hours', 'Kenya', null, false, 'rejected'),
  ('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'https://www.health.go.ke/notice', 'Ministry of Health announces free screening week in Nairobi', now() - interval '6 hours', 'Health', null, false, 'new')
on conflict do nothing;
