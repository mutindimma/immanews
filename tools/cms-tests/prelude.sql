-- Minimal stand-ins for Supabase's auth and storage schemas (test only)
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; create schema storage;
grant usage on schema auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid(), created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
-- from setup.sql / advertising.sql (only what the Studio needs)
create table public.profiles (id uuid primary key references auth.users (id), email text, role text not null default 'reader');
alter table public.profiles enable row level security;
create policy "own" on public.profiles for select using (auth.uid() = id);
grant select on public.profiles to authenticated;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'); $$;
grant execute on function public.is_admin() to anon, authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'editor@example.test'), ('22222222-2222-2222-2222-222222222222', 'reader@example.test');
insert into public.profiles values ('11111111-1111-1111-1111-111111111111', 'editor@example.test', 'admin'), ('22222222-2222-2222-2222-222222222222', 'reader@example.test', 'reader');
