-- Test only: stand-ins for the parts of Supabase the newsroom uses that the local test database lacks
-- (vault, pg_cron's job table, pg_net) and a minimal News Intelligence Centre with sample stories.
create schema if not exists vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
insert into vault.secrets (name, secret) values ('newsroom_worker_key', 'test-worker-key-0123456789');
create schema if not exists cron;
create table cron.job (jobid serial primary key, jobname text, schedule text, command text, active boolean default true);
insert into cron.job (jobname, schedule, command) values ('newsroom-tick', '*/5 * * * *', 'select public.newsroom_tick()');
create schema if not exists net;
create table net.calls (id bigserial primary key, url text, body jsonb, headers jsonb, at timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.calls (url, body, headers) values (url, body, headers) returning id $$;

create table public.intel_sources (id uuid primary key default gen_random_uuid(), name text not null, publisher text not null default '', feed_url text not null unique,
  category text not null default 'Kenya', enabled boolean not null default true, priority int not null default 3, reliability int not null default 3,
  last_success_at timestamptz default now(), consecutive_failures int not null default 0);
create table public.intel_items (id uuid primary key default gen_random_uuid(), source_id uuid not null references public.intel_sources(id), url text not null, title text not null,
  summary text, published_at timestamptz not null, category text, cluster_id uuid, conflict_flag boolean not null default false, priority_score int not null default 0,
  status text not null default 'new');
create table public.intel_settings (key text primary key, value jsonb not null);
insert into public.intel_settings values ('policy', jsonb_build_object('conflict_pattern', '\m(war|wars|airstrikes?|shelling|troops|invasion|ceasefire|militants?|rebels?)\M'));

insert into public.intel_sources (id, name, publisher, feed_url, reliability, priority) values
  ('a0000000-0000-4000-8000-000000000001', 'Kenya News Agency', 'Government of Kenya', 'https://www.kenyanews.go.ke/feed/', 5, 5),
  ('a0000000-0000-4000-8000-000000000002', 'Daily Nation', 'Nation Media Group', 'https://nation.africa/kenya/rss.xml', 4, 5),
  ('a0000000-0000-4000-8000-000000000003', 'KBC Digital', 'Kenya Broadcasting Corporation', 'https://www.kbc.co.ke/feed/', 4, 4),
  ('a0000000-0000-4000-8000-000000000004', 'Gossip Blog', 'Gossip Blog', 'https://gossip.example.co.ke/feed', 2, 1),
  ('a0000000-0000-4000-8000-000000000005', 'Capital FM', 'Capital Group', 'https://capitalfm.africa/news/feed/', 4, 4);
-- c1: Treasury story, three outlets including an official one  -> selected
-- c2: one low-reliability outlet only                            -> not selected
-- c3: conflict story                                             -> not selected
-- c4: same event as an article already on IMMA News             -> not selected
-- c5: election story, two outlets                                -> selected, later held
-- c6: two days old                                               -> not selected
-- c7: Sports story, two outlets, no official source             -> selected
-- c8: pages that cannot be read                                  -> selected, then held (sources)
insert into public.intel_items (source_id, url, title, published_at, category, cluster_id, conflict_flag, priority_score) values
  ('a0000000-0000-4000-8000-000000000001', 'https://www.kenyanews.go.ke/treasury-county-funds', 'Treasury to release Sh385 billion to counties by December 15', now() - interval '2 hours', 'Business', 'c1000000-0000-4000-8000-000000000001', false, 80),
  ('a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/news/counties-cash', 'Counties to get Sh385bn by mid-December, says Treasury', now() - interval '3 hours', 'Business', 'c1000000-0000-4000-8000-000000000001', false, 75),
  ('a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/county-allocations', 'Treasury sets December 15 date for county allocations', now() - interval '4 hours', 'Business', 'c1000000-0000-4000-8000-000000000001', false, 70),
  ('a0000000-0000-4000-8000-000000000004', 'https://gossip.example.co.ke/celebrity', 'Celebrity seen at Nairobi restaurant', now() - interval '1 hour', 'Kenya', 'c2000000-0000-4000-8000-000000000002', false, 60),
  ('a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/border-war', 'Troops advance as border war escalates', now() - interval '1 hour', 'Africa', 'c3000000-0000-4000-8000-000000000003', true, 90),
  ('a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/old-dup', 'Kenya Begins Commercial Crude Oil Production in Turkana', now() - interval '2 hours', 'Kenya', 'c4000000-0000-4000-8000-000000000004', false, 85),
  ('a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/old-dup', 'Kenya begins commercial crude oil production in Turkana county', now() - interval '2 hours', 'Kenya', 'c4000000-0000-4000-8000-000000000004', false, 85),
  ('a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/iebc-registration', 'IEBC opens voter registration ahead of 2027 election', now() - interval '5 hours', 'Politics', 'c5000000-0000-4000-8000-000000000005', false, 78),
  ('a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/iebc-registration', 'IEBC begins voter registration drive', now() - interval '5 hours', 'Politics', 'c5000000-0000-4000-8000-000000000005', false, 74),
  ('a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/old-story', 'An older story from the weekend', now() - interval '48 hours', 'Kenya', 'c6000000-0000-4000-8000-000000000006', false, 90),
  ('a0000000-0000-4000-8000-000000000003', 'https://www.kbc.co.ke/harambee-stars', 'Harambee Stars name squad for regional tournament', now() - interval '6 hours', 'Sports', 'c7000000-0000-4000-8000-000000000007', false, 66),
  ('a0000000-0000-4000-8000-000000000005', 'https://capitalfm.africa/sports/harambee-squad', 'Harambee Stars coach unveils squad for regional cup', now() - interval '6 hours', 'Sports', 'c7000000-0000-4000-8000-000000000007', false, 64),
  ('a0000000-0000-4000-8000-000000000002', 'https://nation.africa/kenya/paywalled', 'Paywalled report on tea exports', now() - interval '7 hours', 'Business', 'c8000000-0000-4000-8000-000000000008', false, 62),
  ('a0000000-0000-4000-8000-000000000005', 'https://capitalfm.africa/business/tea-blocked', 'Tea exports rise in October', now() - interval '7 hours', 'Business', 'c8000000-0000-4000-8000-000000000008', false, 61);
