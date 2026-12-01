-- "Before They Became Famous": reader suggestions ("Who should we feature next?")
-- Run once in the Supabase SQL editor (safe to run again).
--
-- Readers never touch the table directly: they call public.series_suggest(), which validates
-- the input, drops bot submissions (hidden "website" field, impossibly fast forms) and limits
-- each connection to 5 suggestions an hour. Only admins (public.is_admin()) can read them,
-- in history-admin.html → Reader suggestions. Needs advertising.sql (is_admin, ad_client_ip_hash).

create table if not exists public.series_suggestions (
  id           uuid primary key default gen_random_uuid(),
  series       text not null default 'before-they-became-famous',
  person       text not null check (char_length(person) between 2 and 120),
  field        text check (char_length(field) <= 60),
  reason       text not null check (char_length(reason) between 20 and 1500),
  reader_name  text check (char_length(reader_name) <= 100),
  reader_email text check (char_length(reader_email) <= 254),
  status       text not null default 'new' check (status in ('new', 'shortlisted', 'declined', 'done')),
  ip_hash      text,
  created_at   timestamptz not null default now()
);
create index if not exists series_suggestions_created_idx on public.series_suggestions (created_at desc);
create index if not exists series_suggestions_ip_idx on public.series_suggestions (ip_hash, created_at);

alter table public.series_suggestions enable row level security;
revoke all on public.series_suggestions from anon, authenticated;
grant select, update, delete on public.series_suggestions to authenticated;

drop policy if exists "admins read suggestions" on public.series_suggestions;
create policy "admins read suggestions" on public.series_suggestions for select to authenticated using (public.is_admin());
drop policy if exists "admins update suggestions" on public.series_suggestions;
create policy "admins update suggestions" on public.series_suggestions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete suggestions" on public.series_suggestions;
create policy "admins delete suggestions" on public.series_suggestions for delete to authenticated using (public.is_admin());

create or replace function public.series_suggest(
  p_person text, p_reason text, p_field text default null,
  p_name text default null, p_email text default null, p_website text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  person text := btrim(coalesce(p_person, ''));
  reason text := btrim(coalesce(p_reason, ''));
  email  text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  iph    text := public.ad_client_ip_hash();
begin
  -- Hidden "website" field: real people leave it empty, simple bots fill it in
  if coalesce(p_website, '') <> '' then return json_build_object('status', 'received'); end if;
  if char_length(person) < 2 or char_length(person) > 120 then raise exception 'invalid_person' using errcode = 'P0001'; end if;
  if char_length(reason) < 20 or char_length(reason) > 1500 then raise exception 'invalid_reason' using errcode = 'P0001'; end if;
  if email is not null and (char_length(email) > 254 or email !~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$') then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  if iph is not null and (select count(*) from public.series_suggestions
      where ip_hash = iph and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.series_suggestions (person, field, reason, reader_name, reader_email, ip_hash)
  values (person, left(nullif(btrim(coalesce(p_field, '')), ''), 60), reason,
          left(nullif(btrim(coalesce(p_name, '')), ''), 100), email, iph);
  return json_build_object('status', 'received');
end $$;
revoke all on function public.series_suggest(text, text, text, text, text, text) from public;
grant execute on function public.series_suggest(text, text, text, text, text, text) to anon, authenticated;
