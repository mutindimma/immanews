-- =====================================================================
-- IMMA News — News Intelligence Centre (private editorial newsroom tools)
-- Run in the Supabase SQL editor (safe to run again). Needs advertising.sql
-- (public.is_admin). Uses three Supabase extensions:
--   pg_net   — server-side HTTP requests (feeds are fetched by the database, never the browser)
--   pg_cron  — the schedule (every 5 minutes; each source has its own interval, minimum 15)
--   pg_trgm  — groups headlines about the same event
--
-- What is stored: headline, link, publisher, dates and (only where the source's licence
-- settings allow) a short plain-text summary. Nothing is republished automatically. Every
-- table is private: only administrators (profiles.role = 'admin') can read or change it.
-- =====================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists public.intel_sources (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 2 and 120),
  publisher            text not null default '',
  feed_url             text not null unique check (char_length(feed_url) <= 1000),
  site_url             text,
  feed_title           text,
  category             text not null default 'Kenya',
  country              text not null default 'Kenya',
  region               text not null default 'Africa',
  enabled              boolean not null default false,
  refresh_minutes      int not null default 15 check (refresh_minutes between 15 and 1440),
  priority             int not null default 3 check (priority between 1 and 5),
  reliability          int not null default 3 check (reliability between 1 and 5),
  -- licensing register
  licence_terms        text not null default 'Not yet reviewed. Internal editorial monitoring only; no republication.',
  permitted_uses       text not null default 'Headline, link, date and publisher summary for internal research. Link to the original.',
  terms_url            text,
  terms_reviewed       boolean not null default false,
  store_summary        boolean not null default true,
  summary_max          int not null default 300 check (summary_max between 0 and 1000),
  republish_allowed    boolean not null default false,
  notes                text,
  -- health
  etag                 text,
  last_modified        text,
  last_fetch_at        timestamptz,
  last_success_at      timestamptz,
  next_fetch_at        timestamptz not null default now(),
  last_status          int,
  last_error           text,
  consecutive_failures int not null default 0,
  total_fetches        int not null default 0,
  total_failures       int not null default 0,
  items_total          int not null default 0,
  verified_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.intel_fetch_log (
  id           bigserial primary key,
  source_id    uuid not null references public.intel_sources(id) on delete cascade,
  request_id   bigint,
  manual       boolean not null default false,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  http_status  int,
  ok           boolean,
  not_modified boolean not null default false,
  new_items    int not null default 0,
  dup_items    int not null default 0,
  bytes        int,
  error        text
);
create index if not exists intel_fetch_log_pending_idx on public.intel_fetch_log (requested_at) where completed_at is null;
create index if not exists intel_fetch_log_source_idx on public.intel_fetch_log (source_id, requested_at desc);

create table if not exists public.intel_items (
  id             uuid primary key default gen_random_uuid(),
  source_id      uuid not null references public.intel_sources(id) on delete cascade,
  url            text not null,
  url_norm       text not null,
  url_hash       text not null unique,
  guid           text,
  title          text not null,
  title_norm     text not null,
  summary        text,
  author         text,
  published_at   timestamptz not null,
  retrieved_at   timestamptz not null default now(),
  category       text,
  country        text,
  cluster_id     uuid,
  related_count  int not null default 0,
  kenya_score    int not null default 0,
  conflict_flag  boolean not null default false,
  priority_score int not null default 0,
  is_breaking    boolean not null default false,
  status         text not null default 'new' check (status in ('new','saved','researching','drafted','duplicate','rejected','archived')),
  duplicate_of   uuid references public.intel_items(id) on delete set null,
  notes          text,
  reviewed_by    uuid,
  reviewed_at    timestamptz
);
create index if not exists intel_items_pub_idx on public.intel_items (published_at desc);
create index if not exists intel_items_status_idx on public.intel_items (status, published_at desc);
create index if not exists intel_items_cluster_idx on public.intel_items (cluster_id);
create index if not exists intel_items_source_idx on public.intel_items (source_id, retrieved_at desc);
create index if not exists intel_items_title_trgm on public.intel_items using gin (title_norm extensions.gin_trgm_ops);

create table if not exists public.intel_drafts (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid references public.intel_items(id) on delete set null,
  cluster_id      uuid,
  working_title   text,
  headline        text not null default '',
  dek             text not null default '',
  body            text not null default '',
  category        text not null default 'Kenya',
  seo_title       text not null default '',
  seo_description text not null default '',
  tags            text not null default '',
  sources         jsonb not null default '[]',   -- [{name, url, primary, note}]
  unverified      text not null default '',      -- claims still to confirm
  fact_checks     jsonb not null default '{}',
  image           jsonb not null default '{}',   -- {src, alt, caption, credit, source_url, licence, licence_url, modified}
  image_checks    jsonb not null default '{}',
  status          text not null default 'draft' check (status in ('draft','in_review','approved','rejected','published')),
  created_by      uuid default auth.uid(),
  approved_by     uuid,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.intel_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.intel_settings (key, value) values
  ('ai', jsonb_build_object('configured', false, 'provider', null, 'monthly_limit_usd', 0, 'spent_this_month_usd', 0,
         'note', 'No AI provider is connected. Research & Draft runs as a manual editorial workflow.')),
  ('policy', jsonb_build_object(
     'kenya_keywords', jsonb_build_array('kenya','kenyan','kenyans','nairobi','mombasa','kisumu','nakuru','eldoret','thika','machakos','nyeri','kakamega','garissa','turkana',
        'ruto','kindiki','raila','odinga','gachagua','kalonzo','uhuru','kenyatta','iebc','kra','knbs','safaricom','m-pesa','mpesa','equity bank','kenya power','jkia','kplc',
        'shilling','east african community','kipchoge','kipyegon','harambee stars','nyayo','kenya airways','sgr','nhif','sha','helb','knec','kcse','kcpe'),
     'conflict_pattern', '\m(war|wars|warfare|airstrikes?|air strikes?|missiles?|shelling|troops|invasion|ceasefire|militants?|insurgents?|insurgency|rebels?|bombings?|drone strikes?|armed conflict|frontline|hostages?|massacre)\M',
     'hide_conflict_by_default', true))
on conflict (key) do nothing;

-- Feed tests from the Source Manager (dry runs: nothing is stored except the request id)
create table if not exists public.intel_tests (
  request_id   bigint primary key,
  url          text not null,
  requested_by uuid default auth.uid(),
  requested_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- security
alter table public.intel_sources   enable row level security;
alter table public.intel_fetch_log enable row level security;
alter table public.intel_items     enable row level security;
alter table public.intel_drafts    enable row level security;
alter table public.intel_settings  enable row level security;
alter table public.intel_tests     enable row level security;
revoke all on public.intel_sources, public.intel_fetch_log, public.intel_items, public.intel_drafts, public.intel_settings, public.intel_tests from anon, authenticated;
grant select, insert, update, delete on public.intel_sources, public.intel_drafts to authenticated;
grant select, update on public.intel_items, public.intel_settings to authenticated;
grant select on public.intel_fetch_log to authenticated;

do $$
declare t text;
begin
  foreach t in array array['intel_sources','intel_fetch_log','intel_items','intel_drafts','intel_settings'] loop
    execute format('drop policy if exists "intel admins" on public.%I', t);
    execute format('create policy "intel admins" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers
-- Plain text only: removes HTML, decodes entities, collapses spaces, optional length cap.
create or replace function public.intel_clean(t text, maxlen int default null)
returns text language plpgsql immutable as $$
declare s text := coalesce(t, ''); m text[]; i int;
begin
  s := regexp_replace(s, '<!\[CDATA\[|\]\]>', '', 'g');
  s := regexp_replace(s, '<script[^>]*?>.*?</script>', ' ', 'gi');
  s := regexp_replace(s, '<style[^>]*?>.*?</style>', ' ', 'gi');
  s := regexp_replace(s, '<[^>]*>', ' ', 'g');
  for i in 1..200 loop
    m := regexp_match(s, '&#([xX]?[0-9a-fA-F]{1,6});');
    exit when m is null;
    begin
      s := replace(s, '&#' || m[1] || ';', chr(case when m[1] ilike 'x%' then ('x' || lpad(substr(m[1], 2), 8, '0'))::bit(32)::int else m[1]::int end));
    exception when others then
      s := replace(s, '&#' || m[1] || ';', ' ');
    end;
  end loop;
  s := replace(replace(replace(replace(replace(replace(s, '&nbsp;', ' '), '&quot;', '"'), '&apos;', ''''), '&lt;', '<'), '&gt;', '>'), '&hellip;', '…');
  s := replace(replace(replace(replace(replace(replace(s, '&rsquo;', '’'), '&lsquo;', '‘'), '&ldquo;', '“'), '&rdquo;', '”'), '&ndash;', '–'), '&mdash;', '—');
  s := replace(s, '&amp;', '&');
  s := regexp_replace(s, '<[^>]*>', ' ', 'g');            -- double-escaped HTML, now decoded
  s := btrim(regexp_replace(s, '\s+', ' ', 'g'));
  if maxlen is not null and maxlen > 0 and char_length(s) > maxlen then s := rtrim(left(s, maxlen - 1)) || '…'; end if;
  if maxlen = 0 then return null; end if;
  return nullif(s, '');
end $$;

-- Same story, different tracking links: lower-case host, no fragment, no tracking parameters, no trailing slash
create or replace function public.intel_normalize_url(u text)
returns text language plpgsql immutable as $$
declare s text := btrim(coalesce(u, '')); host text; rest text;
begin
  host := lower(substring(s from '^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]+'));
  rest := coalesce(substring(s from '^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]+([^#]*)'), '');
  rest := regexp_replace(rest, '([?&])(utm_[a-z_]+|fbclid|gclid|dclid|mc_cid|mc_eid|ocid|cmpid|at_medium|at_campaign|ito|rss|ref)=[^&]*', '\1', 'gi');
  rest := regexp_replace(rest, '\?&+', '?', 'g');
  rest := regexp_replace(rest, '&{2,}', '&', 'g');
  rest := regexp_replace(rest, '[?&]+$', '');
  rest := regexp_replace(rest, '/$', '');
  return coalesce(host, '') || rest;
end $$;

-- Protects against server-side request forgery: public http(s) hosts only.
create or replace function public.intel_url_allowed(u text)
returns boolean language plpgsql immutable as $$
declare auth text; host text;
begin
  if u is null or char_length(u) > 1000 or u !~* '^https?://' or u ~ '\s' then return false; end if;
  auth := substring(u from '^[A-Za-z]+://([^/?#]+)');
  if auth is null or auth like '%@%' then return false; end if;              -- no user:password@
  if auth ~ ':' and auth !~ ':(80|443)$' then return false; end if;           -- no unusual ports (and no IPv6 literals)
  host := lower(regexp_replace(auth, ':\d+$', ''));
  if host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then return false; end if;
  if host ~ '^[0-9.]+$' then return false; end if;                            -- no raw IP addresses
  if host ~ '(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|arpa)$' then return false; end if;
  if host ~ '(^|\.)(supabase\.co|supabase\.in|supabase\.internal|metadata\.google\.internal)$' then return false; end if;
  return true;
end $$;

create or replace function public.intel_ts(t text)
returns timestamptz language plpgsql stable as $$
declare s text := btrim(coalesce(t, '')); r timestamptz;
begin
  if s = '' then return null; end if;
  s := regexp_replace(s, '^[A-Za-z]{3,9},\s*', '');
  s := regexp_replace(s, '\s+(Z|GMT|UT)$', ' UTC');
  s := regexp_replace(s, '([+-]\d\d)(\d\d)$', '\1:\2');
  begin r := s::timestamptz; exception when others then return null; end;
  if r > now() + interval '1 day' or r < '1990-01-01' then return null; end if;
  return r;
end $$;

create or replace function public.intel_title_norm(t text)
returns text language sql immutable as $$
  select btrim(regexp_replace(lower(coalesce(t, '')), '[^[:alnum:]]+', ' ', 'g'))
$$;

-- XPath string value. Postgres returns it XML-escaped (&amp; etc.), so undo that once here.
create or replace function public.intel_xs(x xml, path text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(replace(coalesce((xpath('string(' || path || ')', x))[1]::text, ''),
         '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&apos;', ''''), '&amp;', '&')
$$;

-- ---------------------------------------------------------------- parser
-- RSS 2.0, RSS 1.0 (RDF) and Atom. Refuses DOCTYPE/ENTITY declarations (XXE and "billion
-- laughs" protection), oversize bodies and anything that is not a feed. Max 100 items.
create or replace function public.intel_parse_feed(p_body text)
returns jsonb language plpgsql stable as $$
declare b text := coalesce(p_body, ''); doc xml; root text; n int; i int; base text; link text; items jsonb := '[]';
begin
  if char_length(b) = 0 then raise exception 'empty_response'; end if;
  if char_length(b) > 5000000 then raise exception 'feed_too_large'; end if;
  b := regexp_replace(b, E'^﻿', '');
  if b ~* '<!(DOCTYPE|ENTITY)' then raise exception 'doctype_not_allowed'; end if;
  b := regexp_replace(b, '^\s*<\?xml[^>]*\?>', '');
  if not xml_is_well_formed_document(b) then raise exception 'malformed_xml'; end if;
  doc := xmlparse(document b);
  root := lower((xpath('local-name(/*)', doc))[1]::text);
  if root not in ('rss', 'feed', 'rdf') then raise exception 'not_a_feed'; end if;
  n := least(((xpath('count(//*[local-name()="item" or local-name()="entry"])', doc))[1]::text)::numeric::int, 100);
  for i in 1..n loop
    base := '(//*[local-name()="item" or local-name()="entry"])[' || i || ']';
    link := btrim(public.intel_xs(doc, base || '/*[local-name()="link"][1]'));
    if link = '' then link := btrim(public.intel_xs(doc, base || '/*[local-name()="link"][not(@rel) or @rel="alternate"][1]/@href')); end if;
    if link = '' then link := btrim(public.intel_xs(doc, base || '/@*[local-name()="about"]')); end if;
    items := items || jsonb_build_array(jsonb_build_object(
      'title',   public.intel_xs(doc, base || '/*[local-name()="title"][1]'),
      'link',    link,
      'guid',    btrim(public.intel_xs(doc, base || '/*[local-name()="guid" or local-name()="id"][1]')),
      'date',    btrim(public.intel_xs(doc, base || '/*[local-name()="pubDate" or local-name()="published" or local-name()="updated" or local-name()="date"][1]')),
      'summary', left(public.intel_xs(doc, base || '/*[local-name()="description" or local-name()="summary"][1]'), 20000),
      'author',  btrim(public.intel_xs(doc, base || '/*[local-name()="creator" or local-name()="author"][1]'))));
  end loop;
  return jsonb_build_object('kind', case root when 'feed' then 'atom' when 'rdf' then 'rdf' else 'rss' end,
    'title', public.intel_clean(public.intel_xs(doc, '(//*[local-name()="title"])[1]'), 200),
    'count', n, 'items', items);
end $$;

-- ---------------------------------------------------------------- scoring and grouping
create or replace function public.intel_rescore(p_hours int default 72)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare r record; m uuid; kw jsonb; cp text;
begin
  -- 1. group headlines about the same event (trigram similarity within three days)
  for r in select id, title_norm, published_at from intel_items where cluster_id is null order by published_at loop
    select o.cluster_id into m from intel_items o
     where o.id <> r.id and o.cluster_id is not null
       and o.published_at between r.published_at - interval '72 hours' and r.published_at + interval '72 hours'
       and o.title_norm % r.title_norm and similarity(o.title_norm, r.title_norm) >= 0.5
     order by similarity(o.title_norm, r.title_norm) desc limit 1;
    update intel_items set cluster_id = coalesce(m, r.id) where id = r.id;
  end loop;

  select value -> 'kenya_keywords', value ->> 'conflict_pattern' into kw, cp from intel_settings where key = 'policy';
  -- 2. Kenyan relevance, editorial-policy flag, priority (0–100) and breaking candidates
  with cl as (
    select cluster_id, count(distinct source_id) as srcs from intel_items
     where published_at > now() - make_interval(hours => p_hours * 2) group by cluster_id),
  calc as (
    select i.id, i.published_at, i.title, s.priority, s.reliability, coalesce(cl.srcs, 1) as srcs,
      (select count(*) from jsonb_array_elements_text(coalesce(kw, '[]')) w
        where (i.title || ' ' || coalesce(i.summary, '')) ~* ('\m' || w || '\M'))::int as ks,
      (coalesce(cp, '') <> '' and (i.title || ' ' || coalesce(i.summary, '')) ~* cp) as cf
    from intel_items i join intel_sources s on s.id = i.source_id left join cl on cl.cluster_id = i.cluster_id
    where i.published_at > now() - make_interval(hours => p_hours))
  update intel_items i set
    kenya_score = c.ks, conflict_flag = c.cf, related_count = c.srcs - 1,
    priority_score = greatest(0, least(100, c.priority * 8 + c.reliability * 4 + least(c.ks, 3) * 12 + least((c.srcs - 1) * 5, 15)
      + case when c.published_at > now() - interval '6 hours' then 10 when c.published_at > now() - interval '24 hours' then 5 else 0 end
      - case when c.cf then 30 else 0 end)),
    is_breaking = (not c.cf) and c.published_at > now() - interval '3 hours' and (c.ks > 0 or c.srcs >= 3 or c.title ~* '^\s*breaking')
  from calc c where c.id = i.id;
  update intel_items set is_breaking = false where is_breaking and published_at < now() - interval '3 hours';
end $$;

-- ---------------------------------------------------------------- ingestion
-- Stores new items for one source; skips duplicates (same normalised link anywhere, or the
-- same headline from the same source within a week). Licensing: summary only if allowed.
create or replace function public.intel_ingest(p_source uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s intel_sources%rowtype; it jsonb; u text; un text; t text; nid uuid; n_new int := 0; n_dup int := 0; n_bad int := 0;
begin
  select * into s from intel_sources where id = p_source;
  if not found then raise exception 'unknown_source'; end if;
  for it in select value from jsonb_array_elements(coalesce(p_items, '[]')) limit 100 loop
    t := intel_clean(it ->> 'title', 300);
    u := btrim(coalesce(it ->> 'link', ''));
    if u !~* '^https?://' and coalesce(it ->> 'guid', '') ~* '^https?://' then u := btrim(it ->> 'guid'); end if;
    if t is null or u !~* '^https?://' or char_length(u) > 2000 then n_bad := n_bad + 1; continue; end if;
    un := intel_normalize_url(u);
    if exists (select 1 from intel_items where source_id = p_source and title_norm = intel_title_norm(t) and retrieved_at > now() - interval '7 days') then
      n_dup := n_dup + 1; continue;
    end if;
    nid := null;
    insert into intel_items (source_id, url, url_norm, url_hash, guid, title, title_norm, summary, author, published_at, category, country)
    values (p_source, u, un, md5(un), left(nullif(it ->> 'guid', ''), 500), t, intel_title_norm(t),
            case when s.store_summary and s.summary_max > 0 then intel_clean(it ->> 'summary', s.summary_max) end,
            intel_clean(it ->> 'author', 120), coalesce(intel_ts(it ->> 'date'), now()), s.category, s.country)
    on conflict (url_hash) do nothing
    returning id into nid;
    if nid is null then n_dup := n_dup + 1; else n_new := n_new + 1; end if;
  end loop;
  update intel_sources set items_total = items_total + n_new where id = p_source;
  return jsonb_build_object('new', n_new, 'duplicates', n_dup, 'skipped', n_bad);
end $$;

-- Sends requests for sources that are due (max 25 per run, one per website per run).
create or replace function public.intel_dispatch(p_manual boolean default false)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare s record; rid bigint; hdr jsonb; n int := 0;
begin
  for s in
    select * from (
      select distinct on (lower(substring(feed_url from '^https?://([^/:?#]+)'))) *
        from intel_sources src
       where enabled and next_fetch_at <= now()
         and not exists (select 1 from intel_fetch_log l where l.source_id = src.id and l.completed_at is null and l.requested_at > now() - interval '10 minutes')
       order by lower(substring(feed_url from '^https?://([^/:?#]+)')), priority desc, next_fetch_at) due
    order by priority desc, next_fetch_at limit 25
  loop
    if not intel_url_allowed(s.feed_url) then
      update intel_sources set enabled = false, last_error = 'Blocked: address is not an allowed public web address' where id = s.id;
      continue;
    end if;
    hdr := jsonb_build_object('User-Agent', 'IMMANewsFeedReader/1.0 (+https://immanews.com/rss/)',
                              'Accept', 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8');
    if s.etag is not null then hdr := hdr || jsonb_build_object('If-None-Match', s.etag); end if;
    if s.last_modified is not null then hdr := hdr || jsonb_build_object('If-Modified-Since', s.last_modified); end if;
    rid := net.http_get(url := s.feed_url, headers := hdr, timeout_milliseconds := 20000);
    insert into intel_fetch_log (source_id, request_id, manual) values (s.id, rid, p_manual);
    update intel_sources set last_fetch_at = now(), next_fetch_at = now() + make_interval(mins => refresh_minutes),
           total_fetches = total_fetches + 1 where id = s.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Reads finished responses, parses them and stores new stories. Failures back off exponentially.
create or replace function public.intel_collect()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare l record; st int; ct text; hd jsonb; body text; tout boolean; emsg text; got boolean;
        parsed jsonb; res jsonb; err text; n int := 0; f int;
begin
  for l in select * from intel_fetch_log where completed_at is null order by requested_at limit 60 loop
    got := false; st := null; hd := null; body := null; tout := false; emsg := null;
    select true, r.status_code, r.headers, r.content, r.timed_out, r.error_msg
      into got, st, hd, body, tout, emsg
      from net._http_response r where r.id = l.request_id;
    if not coalesce(got, false) and l.requested_at > now() - interval '10 minutes' then continue; end if;
    err := null; res := null; parsed := null;
    begin
      if not coalesce(got, false) then err := 'No response from the server';
      elsif tout then err := 'Timed out after 20 seconds';
      elsif emsg is not null then err := left(emsg, 300);
      elsif st = 304 then res := jsonb_build_object('new', 0, 'duplicates', 0, 'not_modified', true);
      elsif st between 300 and 399 then
        err := 'Moved (HTTP ' || st || ') to ' || coalesce((select value from jsonb_each_text(hd) where lower(key) = 'location' limit 1), 'an unknown address') || ' — update the feed address after checking it';
      elsif st <> 200 then err := 'HTTP ' || st;
      else
        parsed := intel_parse_feed(body);
        res := intel_ingest(l.source_id, parsed -> 'items');
        update intel_sources set
          etag = (select value from jsonb_each_text(hd) where lower(key) = 'etag' limit 1),
          last_modified = (select value from jsonb_each_text(hd) where lower(key) = 'last-modified' limit 1),
          feed_title = coalesce(parsed ->> 'title', feed_title)
        where id = l.source_id;
      end if;
    exception when others then
      err := case sqlerrm
        when 'malformed_xml' then 'Malformed XML: the response is not a valid feed'
        when 'doctype_not_allowed' then 'Refused: the feed contains a DOCTYPE/ENTITY declaration'
        when 'not_a_feed' then 'Not an RSS or Atom feed'
        when 'feed_too_large' then 'Refused: response larger than 5 MB'
        when 'empty_response' then 'Empty response'
        else left(sqlerrm, 300) end;
    end;
    if err is null then
      update intel_fetch_log set completed_at = now(), http_status = st, ok = true, not_modified = coalesce((res ->> 'not_modified')::boolean, false),
             new_items = coalesce((res ->> 'new')::int, 0), dup_items = coalesce((res ->> 'duplicates')::int, 0), bytes = octet_length(body)
       where id = l.id;
      update intel_sources set last_success_at = now(), last_status = st, last_error = null, consecutive_failures = 0 where id = l.source_id;
    else
      update intel_fetch_log set completed_at = now(), http_status = st, ok = false, error = err, bytes = octet_length(body) where id = l.id;
      update intel_sources set last_status = st, last_error = err, consecutive_failures = consecutive_failures + 1, total_failures = total_failures + 1,
             next_fetch_at = now() + make_interval(mins => least(refresh_minutes * power(2, least(consecutive_failures + 1, 6))::int, 1440))
       where id = l.source_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The scheduled job: collect finished responses, send due requests, rescore, tidy up.
create or replace function public.intel_run()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform intel_collect();
  perform intel_dispatch(false);
  perform intel_rescore(72);
  delete from intel_fetch_log where requested_at < now() - interval '30 days';
  delete from intel_items where status in ('new', 'rejected', 'duplicate') and retrieved_at < now() - interval '60 days';
  delete from intel_tests where requested_at < now() - interval '1 day';
end $$;

-- ---------------------------------------------------------------- admin actions (RPC)
create or replace function public.intel_guard() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'not_authorised' using errcode = '42501'; end if;
end $$;

-- Manual refresh: one source or all enabled sources (not more than once every 2 minutes per source)
create or replace function public.intel_refresh(p_source uuid default null)
returns int language plpgsql security definer set search_path = public as $$
begin
  perform intel_guard();
  update intel_sources set next_fetch_at = now()
   where enabled and (p_source is null or id = p_source)
     and (last_fetch_at is null or last_fetch_at < now() - interval '2 minutes');
  return intel_dispatch(true);
end $$;

create or replace function public.intel_collect_now()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform intel_guard();
  n := intel_collect();
  perform intel_rescore(72);
  return jsonb_build_object('processed', n, 'pending', (select count(*) from intel_fetch_log where completed_at is null));
end $$;

-- Test a feed address before saving or enabling it
create or replace function public.intel_test_feed(p_url text)
returns bigint language plpgsql security definer set search_path = public as $$
declare rid bigint;
begin
  perform intel_guard();
  if not intel_url_allowed(btrim(p_url)) then raise exception 'url_not_allowed' using errcode = 'P0001'; end if;
  rid := net.http_get(url := btrim(p_url), headers := jsonb_build_object('User-Agent', 'IMMANewsFeedReader/1.0 (+https://immanews.com/rss/)',
                      'Accept', 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8'), timeout_milliseconds := 20000);
  insert into intel_tests (request_id, url) values (rid, btrim(p_url));
  return rid;
end $$;

create or replace function public.intel_test_result(p_request bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare got boolean; st int; hd jsonb; body text; tout boolean; emsg text; p jsonb; newest timestamptz;
begin
  perform intel_guard();
  if not exists (select 1 from intel_tests where request_id = p_request) then raise exception 'unknown_test'; end if;
  select true, r.status_code, r.headers, r.content, r.timed_out, r.error_msg into got, st, hd, body, tout, emsg from net._http_response r where r.id = p_request;
  if not coalesce(got, false) then return jsonb_build_object('pending', true); end if;
  if tout then return jsonb_build_object('ok', false, 'error', 'Timed out after 20 seconds'); end if;
  if emsg is not null then return jsonb_build_object('ok', false, 'error', left(emsg, 300)); end if;
  if st between 300 and 399 then
    return jsonb_build_object('ok', false, 'status', st, 'error', 'This address redirects. Test the new address instead.',
      'location', (select value from jsonb_each_text(hd) where lower(key) = 'location' limit 1));
  end if;
  if st <> 200 then return jsonb_build_object('ok', false, 'status', st, 'error', 'HTTP ' || st); end if;
  begin
    p := intel_parse_feed(body);
  exception when others then
    return jsonb_build_object('ok', false, 'status', st, 'error', case sqlerrm when 'malformed_xml' then 'Malformed XML: not a valid feed'
      when 'doctype_not_allowed' then 'Refused: DOCTYPE/ENTITY declarations are not accepted' when 'not_a_feed' then 'This is not an RSS or Atom feed'
      else sqlerrm end);
  end;
  select max(intel_ts(x.value ->> 'date')) into newest from jsonb_array_elements(p -> 'items') x;
  return jsonb_build_object('ok', (p ->> 'count')::int > 0, 'status', st, 'kind', p ->> 'kind', 'title', p ->> 'title', 'count', p -> 'count',
    'newest', newest, 'conditional', jsonb_build_object(
      'etag', exists (select 1 from jsonb_each_text(hd) where lower(key) = 'etag'),
      'last_modified', exists (select 1 from jsonb_each_text(hd) where lower(key) = 'last-modified')),
    'sample', (select coalesce(jsonb_agg(intel_clean(x ->> 'title', 140)), '[]') from (select value x from jsonb_array_elements(p -> 'items') limit 3) s),
    'error', case when (p ->> 'count')::int = 0 then 'The feed is valid but has no stories' end);
end $$;

-- Change the status of one or more stories (save, research, duplicate, reject, archive, back to review)
create or replace function public.intel_set_status(p_ids uuid[], p_status text, p_duplicate_of uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform intel_guard();
  if p_status not in ('new','saved','researching','drafted','duplicate','rejected','archived') then raise exception 'bad_status'; end if;
  update intel_items set status = p_status, duplicate_of = case when p_status = 'duplicate' then p_duplicate_of end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

-- Start an original IMMA News draft from a story: all coverage of the same event becomes the source list
create or replace function public.intel_create_draft(p_item uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare it intel_items%rowtype; did uuid;
begin
  perform intel_guard();
  select * into it from intel_items where id = p_item;
  if not found then raise exception 'unknown_item'; end if;
  select id into did from intel_drafts where item_id = p_item and status in ('draft','in_review') limit 1;
  if did is not null then return did; end if;
  insert into intel_drafts (item_id, cluster_id, working_title, category, sources)
  values (it.id, it.cluster_id, it.title, coalesce(it.category, 'Kenya'),
    (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'url', i.url, 'title', i.title, 'primary', false, 'note', 'Discovered via RSS — read and verify')
              order by i.published_at), '[]')
       from intel_items i join intel_sources s on s.id = i.source_id
      where i.cluster_id = it.cluster_id or i.id = it.id))
  returning id into did;
  update intel_items set status = 'drafted', reviewed_by = auth.uid(), reviewed_at = now() where id = p_item;
  return did;
end $$;

-- Approval: only an administrator, only with a complete fact-check (and image checklist when there is a photo)
create or replace function public.intel_approve_draft(p_draft uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d intel_drafts%rowtype; k text;
  fact text[] := array['event','primary','independent','dates','names','figures','quotes','claims','original','links'];
  img text[] := array['rights','credit','source','licence','modified','alt','not_stock_scrape'];
begin
  perform intel_guard();
  select * into d from intel_drafts where id = p_draft for update;
  if not found then raise exception 'unknown_draft'; end if;
  if btrim(d.headline) = '' or char_length(btrim(d.body)) < 600 then raise exception 'draft_incomplete' using errcode = 'P0001'; end if;
  if jsonb_array_length(d.sources) < 2 then raise exception 'needs_two_sources' using errcode = 'P0001'; end if;
  if btrim(d.unverified) <> '' then raise exception 'unverified_claims_remain' using errcode = 'P0001'; end if;
  foreach k in array fact loop
    if coalesce((d.fact_checks ->> k)::boolean, false) is not true then raise exception 'fact_check_incomplete' using errcode = 'P0001'; end if;
  end loop;
  if coalesce(d.image ->> 'src', '') <> '' then
    foreach k in array img loop
      if coalesce((d.image_checks ->> k)::boolean, false) is not true then raise exception 'image_check_incomplete' using errcode = 'P0001'; end if;
    end loop;
  end if;
  update intel_drafts set status = 'approved', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = p_draft;
end $$;

-- Keep drafts honest: approval fields can only be set by intel_approve_draft
create or replace function public.intel_drafts_guard()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.status not in ('draft','in_review') then new.status := 'draft'; end if;
    new.approved_by := null; new.approved_at := null;
  elsif new.status = 'approved' and old.status <> 'approved' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'use_approve_action' using errcode = 'P0001';
  elsif new.status = 'published' and old.status <> 'approved' and old.status <> 'published' then
    raise exception 'approve_before_publishing' using errcode = 'P0001';
  elsif old.status = 'approved' and new.status in ('draft','in_review') then
    new.approved_by := null; new.approved_at := null;     -- edited after approval: needs approving again
  end if;
  return new;
end $$;
drop trigger if exists intel_drafts_guard on public.intel_drafts;
create trigger intel_drafts_guard before insert or update on public.intel_drafts for each row execute function public.intel_drafts_guard();

create or replace function public.intel_sources_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.feed_url := btrim(new.feed_url);
  if not public.intel_url_allowed(new.feed_url) then raise exception 'url_not_allowed' using errcode = 'P0001'; end if;
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.feed_url <> old.feed_url then
    new.etag := null; new.last_modified := null; new.consecutive_failures := 0; new.last_error := null; new.next_fetch_at := now();
  end if;
  if tg_op = 'UPDATE' and new.enabled and not old.enabled then new.next_fetch_at := now(); new.consecutive_failures := 0; end if;
  return new;
end $$;
drop trigger if exists intel_sources_guard on public.intel_sources;
create trigger intel_sources_guard before insert or update on public.intel_sources for each row execute function public.intel_sources_guard();

-- Dashboard numbers in one call
create or replace function public.intel_stats()
returns jsonb language plpgsql security definer set search_path = public as $$
declare j jsonb;
begin
  perform intel_guard();
  select jsonb_build_object(
    'total', (select count(*) from intel_items),
    'today', (select count(*) from intel_items where retrieved_at > now() - interval '24 hours'),
    'awaiting', (select count(*) from intel_items where status = 'new' and not conflict_flag),
    'breaking', (select count(*) from intel_items where is_breaking and status in ('new','saved','researching')),
    'saved', (select count(*) from intel_items where status in ('saved','researching')),
    'drafts', (select count(*) from intel_drafts where status in ('draft','in_review')),
    'approved', (select count(*) from intel_drafts where status = 'approved'),
    'conflict_flagged', (select count(*) from intel_items where conflict_flag and status = 'new'),
    'sources_enabled', (select count(*) from intel_sources where enabled),
    'sources_total', (select count(*) from intel_sources),
    'sources_failing', (select count(*) from intel_sources where enabled and consecutive_failures > 0),
    'last_fetch', (select max(completed_at) from intel_fetch_log),
    'last_success', (select max(last_success_at) from intel_sources),
    'next_fetch', (select min(next_fetch_at) from intel_sources where enabled),
    'requests_24h', (select count(*) from intel_fetch_log where requested_at > now() - interval '24 hours'),
    'failed_24h', (select count(*) from intel_fetch_log where requested_at > now() - interval '24 hours' and ok = false),
    'not_modified_24h', (select count(*) from intel_fetch_log where requested_at > now() - interval '24 hours' and not_modified),
    'new_24h', (select coalesce(sum(new_items), 0) from intel_fetch_log where requested_at > now() - interval '24 hours'),
    'duplicates_24h', (select coalesce(sum(dup_items), 0) from intel_fetch_log where requested_at > now() - interval '24 hours'),
    'bytes_24h', (select coalesce(sum(bytes), 0) from intel_fetch_log where requested_at > now() - interval '24 hours'),
    'requests_30d', (select count(*) from intel_fetch_log),
    'pending', (select count(*) from intel_fetch_log where completed_at is null),
    'schedule', (select coalesce(jsonb_agg(jsonb_build_object('job', jobname, 'schedule', schedule, 'active', active)), '[]') from cron.job where jobname like 'intel-%'),
    'last_job', (select jsonb_build_object('status', d.status, 'start', d.start_time, 'end', d.end_time, 'message', left(d.return_message, 200))
                   from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname = 'intel-ingest' order by d.start_time desc limit 1),
    'ai', (select value from intel_settings where key = 'ai')
  ) into j;
  return j;
end $$;

create or replace function public.intel_set_ai_limit(p_limit numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform intel_guard();
  if p_limit < 0 or p_limit > 10000 then raise exception 'bad_limit'; end if;
  update intel_settings set value = jsonb_set(value, '{monthly_limit_usd}', to_jsonb(round(p_limit, 2))), updated_at = now() where key = 'ai';
end $$;

-- Function permissions: readers can call none of this; admins call the actions; the
-- scheduler (postgres) runs the pipeline.
do $$
declare f text;
begin
  foreach f in array array['intel_clean(text, integer)','intel_normalize_url(text)','intel_url_allowed(text)','intel_ts(text)','intel_title_norm(text)','intel_xs(xml, text)','intel_parse_feed(text)','intel_ingest(uuid, jsonb)','intel_dispatch(boolean)','intel_collect()','intel_run()','intel_rescore(integer)',
      'intel_guard()','intel_refresh(uuid)','intel_collect_now()','intel_test_feed(text)','intel_test_result(bigint)','intel_set_status(uuid[], text, uuid)',
      'intel_create_draft(uuid)','intel_approve_draft(uuid)','intel_stats()','intel_set_ai_limit(numeric)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['intel_refresh(uuid)','intel_collect_now()','intel_test_feed(text)','intel_test_result(bigint)','intel_set_status(uuid[], text, uuid)',
      'intel_create_draft(uuid)','intel_approve_draft(uuid)','intel_stats()','intel_set_ai_limit(numeric)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- schedule
select cron.unschedule(jobid) from cron.job where jobname = 'intel-ingest';
select cron.schedule('intel-ingest', '*/5 * * * *', 'select public.intel_run()');
