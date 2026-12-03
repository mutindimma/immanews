-- =============================================================
-- IMMA News Editorial Studio: AI Writer (Phase 2, manual drafts only)
--
-- * Settings (model, prices, exchange rate, limits) and a log of every AI request with its token use
--   and estimated cost. Editors can read them; nothing can write to them directly.
-- * Every request is checked here before Gemini is called: an administrator with a verified
--   authenticator code, the daily limit, the monthly budget (the estimated cost is reserved first),
--   and duplicate requests. Only the server (the ai-writer Edge Function) can record the result.
-- * AI output only ever becomes a DRAFT, through the normal cms_save_article. Nothing is published
--   automatically: publication still needs the editorial checklist and an editor's approval.
-- * Costs are ESTIMATES (tokens x the prices set here). Google's bill is the authority. Also set a spend
--   cap in Google Cloud (Billing → Budgets & caps, one project + the Gemini API); its enforcement can lag.
-- Requires supabase/cms.sql. Safe to run more than once.
-- =============================================================

create table if not exists public.ai_settings (
  id                 int primary key default 1 check (id = 1),
  enabled            boolean not null default true,
  automation_enabled boolean not null default false check (automation_enabled = false),   -- Phase 2: manual only
  model              text not null default 'gemini-3.5-flash-lite' check (model ~ '^[a-z0-9][a-z0-9.-]{2,60}$'),
  price_in_usd       numeric(10,4) not null default 0.30 check (price_in_usd >= 0),    -- per 1 million input tokens
  price_out_usd      numeric(10,4) not null default 2.50 check (price_out_usd >= 0),   -- per 1 million output tokens (thinking included)
  usd_to_ksh         numeric(10,2) not null default 130 check (usd_to_ksh > 0),
  daily_limit        int not null default 5 check (daily_limit between 0 and 50),
  monthly_budget_ksh numeric(10,2) not null default 2000 check (monthly_budget_ksh >= 0),
  max_output_tokens  int not null default 8192 check (max_output_tokens between 1024 and 32768),
  max_retries        int not null default 1 check (max_retries between 0 and 2),
  updated_at         timestamptz not null default now(),
  updated_by_email   text
);
insert into public.ai_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.ai_runs (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  created_by       uuid,
  created_by_email text,
  status           text not null default 'reserved' check (status in ('reserved', 'done', 'failed')),
  mode             text not null,
  topic            text not null default '',
  input            jsonb not null default '{}',
  request_hash     text not null,
  model            text not null,
  price_in_usd     numeric(10,4) not null,
  price_out_usd    numeric(10,4) not null,
  usd_to_ksh       numeric(10,2) not null,
  reserved_usd     numeric(12,6) not null default 0,     -- estimate held back while the request runs
  tokens_in        int, tokens_out int, tokens_thinking int,
  cost_usd         numeric(12,6),                         -- estimate from the tokens Google reported
  attempts         int not null default 0,
  article_id       uuid references public.cms_articles (id) on delete set null,
  flags            jsonb not null default '[]',
  error            text,
  finished_at      timestamptz
);
create index if not exists ai_runs_created on public.ai_runs (created_at desc);
create index if not exists ai_runs_hash on public.ai_runs (request_hash, created_at desc);

alter table public.ai_settings enable row level security;
alter table public.ai_runs enable row level security;
drop policy if exists "Editors read AI settings" on public.ai_settings;
create policy "Editors read AI settings" on public.ai_settings for select to authenticated using (public.cms_is_editor());
drop policy if exists "Editors read AI runs" on public.ai_runs;
create policy "Editors read AI runs" on public.ai_runs for select to authenticated using (public.cms_is_editor());
revoke all on public.ai_settings, public.ai_runs from anon;
revoke insert, update, delete on public.ai_settings, public.ai_runs from authenticated;
grant select on public.ai_settings, public.ai_runs to authenticated;

-- Spending this month (Nairobi time): finished requests at their estimated cost, running ones at their reservation
create or replace function public.ai_month_spend_usd()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when status = 'reserved' then reserved_usd else coalesce(cost_usd, 0) end), 0)
  from public.ai_runs
  where created_at >= date_trunc('month', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
$$;
revoke execute on function public.ai_month_spend_usd() from public, anon, authenticated;

-- A request that never reported back (closed tab, server timeout) releases its reservation after 10 minutes
create or replace function public.ai_expire_stale()
returns void language sql security definer set search_path = public as $$
  update public.ai_runs set status = 'failed', error = coalesce(error, 'Interrupted: no result was recorded.'), finished_at = now(),
         cost_usd = coalesce(cost_usd, 0)
  where status = 'reserved' and created_at < now() - interval '10 minutes';
$$;
revoke execute on function public.ai_expire_stale() from public, anon, authenticated;

-- What the AI Writer page shows: today's count, the month's estimated spend, budget left, projection, warnings
create or replace function public.ai_usage()
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.ai_settings; spent numeric; today int; d int; days int; pct numeric;
begin
  perform public.cms_require_editor();
  perform public.ai_expire_stale();
  select * into s from public.ai_settings where id = 1;
  spent := public.ai_month_spend_usd() * s.usd_to_ksh;
  select count(*) into today from public.ai_runs
    where status <> 'failed' and created_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  d := extract(day from now() at time zone 'Africa/Nairobi');
  days := extract(day from (date_trunc('month', now() at time zone 'Africa/Nairobi') + interval '1 month - 1 day'));
  pct := case when s.monthly_budget_ksh > 0 then spent / s.monthly_budget_ksh * 100 else 100 end;
  return jsonb_build_object(
    'enabled', s.enabled, 'automation_enabled', s.automation_enabled, 'model', s.model,
    'price_in_usd', s.price_in_usd, 'price_out_usd', s.price_out_usd, 'usd_to_ksh', s.usd_to_ksh,
    'daily_limit', s.daily_limit, 'today', today, 'max_output_tokens', s.max_output_tokens, 'max_retries', s.max_retries,
    'budget_ksh', s.monthly_budget_ksh, 'spent_ksh', round(spent, 2), 'remaining_ksh', round(greatest(s.monthly_budget_ksh - spent, 0), 2),
    'projected_ksh', round(spent / greatest(d, 1) * days, 2), 'percent', round(pct, 1),
    'warning', case when pct >= 100 then 'suspended' when pct >= 90 then '90' when pct >= 75 then '75' when pct >= 50 then '50' else null end,
    'updated_at', s.updated_at, 'updated_by_email', s.updated_by_email);
end $$;
grant execute on function public.ai_usage() to authenticated;

-- Check and reserve, before Gemini is called. p_est_in_tokens: the size of the prompt the server will send.
create or replace function public.ai_reserve(p_mode text, p_topic text, p_input jsonb, p_request_hash text, p_est_in_tokens int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.ai_settings; today int; est numeric; spent numeric; r public.ai_runs;
begin
  perform public.cms_require_editor();
  if p_mode not in ('topic_sources', 'press_release', 'multi_url', 'explainer', 'lifestyle', 'guide', 'update_story', 'rewrite_draft') then
    raise exception 'Unknown kind of article.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_topic, '')) not between 3 and 300 then raise exception 'Describe the topic in 3 to 300 characters.' using errcode = '22023'; end if;
  if p_request_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad request.' using errcode = '22023'; end if;
  if coalesce(p_est_in_tokens, 0) not between 1 and 200000 then raise exception 'The request is too large.' using errcode = '22023'; end if;
  if pg_column_size(p_input) > 20000 then raise exception 'The request is too large.' using errcode = '22023'; end if;
  -- one reservation at a time across the whole Studio (concurrent requests wait here, so limits cannot be overrun)
  select * into s from public.ai_settings where id = 1 for update;
  perform public.ai_expire_stale();
  if not s.enabled then raise exception 'The AI Writer is switched off in its settings.' using errcode = '55000'; end if;
  if exists (select 1 from public.ai_runs where request_hash = p_request_hash and status in ('reserved', 'done') and created_at > now() - interval '30 minutes') then
    raise exception 'DUPLICATE: the same request was made in the last 30 minutes. Open the draft it created instead (AI Writer → Recent requests).' using errcode = '23505';
  end if;
  select count(*) into today from public.ai_runs
    where status <> 'failed' and created_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  if today >= s.daily_limit then
    raise exception 'DAILY LIMIT: % AI drafts have been requested today (the limit is %). Try again tomorrow, or change the limit in the AI Writer settings.', today, s.daily_limit using errcode = '54000';
  end if;
  -- the worst case: the whole prompt plus the maximum allowed output
  est := (p_est_in_tokens * s.price_in_usd + s.max_output_tokens * s.price_out_usd) / 1000000.0;
  spent := public.ai_month_spend_usd();
  if (spent + est) * s.usd_to_ksh > s.monthly_budget_ksh then
    raise exception 'BUDGET: this request could take the estimated spending this month (KSh %) past the monthly AI budget of KSh %. The AI Writer is paused until next month, or until the budget is raised in its settings.',
      round(spent * s.usd_to_ksh, 2), s.monthly_budget_ksh using errcode = '54000';
  end if;
  insert into public.ai_runs (created_by, created_by_email, mode, topic, input, request_hash, model, price_in_usd, price_out_usd, usd_to_ksh, reserved_usd)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_mode, left(p_topic, 300), coalesce(p_input, '{}'), p_request_hash,
          s.model, s.price_in_usd, s.price_out_usd, s.usd_to_ksh, est)
  returning * into r;
  perform public.cms_log('AI draft requested', null, left(p_topic, 200), jsonb_build_object('run', r.id, 'mode', p_mode, 'model', s.model));
  return jsonb_build_object('run_id', r.id, 'model', s.model, 'max_output_tokens', s.max_output_tokens, 'max_retries', s.max_retries, 'reserved_usd', est);
end $$;
grant execute on function public.ai_reserve(text, text, jsonb, text, int) to authenticated;

-- The server records the result (only the Edge Function's server key may call this)
create or replace function public.ai_finish(p_run uuid, p_status text, p_tokens_in int, p_tokens_out int, p_tokens_thinking int,
                                            p_attempts int, p_article uuid, p_flags jsonb, p_error text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ai_runs;
begin
  if p_status not in ('done', 'failed') then raise exception 'Bad status.' using errcode = '22023'; end if;
  update public.ai_runs set status = p_status,
    tokens_in = coalesce(p_tokens_in, 0), tokens_out = coalesce(p_tokens_out, 0), tokens_thinking = coalesce(p_tokens_thinking, 0),
    cost_usd = (coalesce(p_tokens_in, 0) * price_in_usd + coalesce(p_tokens_out, 0) * price_out_usd) / 1000000.0,
    attempts = coalesce(p_attempts, 0), article_id = p_article, flags = coalesce(p_flags, '[]'), error = left(p_error, 1000), finished_at = now()
  where id = p_run and status = 'reserved' returning * into r;
  if not found then raise exception 'This AI request is not running.' using errcode = 'P0002'; end if;
  insert into public.cms_activity (action, article_id, title, detail, email)
  values (case when p_status = 'done' then 'AI draft created' else 'AI request failed' end, p_article, r.topic,
          jsonb_build_object('run', r.id, 'model', r.model, 'tokens_in', r.tokens_in, 'tokens_out', r.tokens_out, 'cost_usd', round(r.cost_usd, 6), 'error', left(p_error, 300)),
          r.created_by_email);
  return jsonb_build_object('cost_usd', r.cost_usd, 'cost_ksh', round(r.cost_usd * r.usd_to_ksh, 2));
end $$;
revoke execute on function public.ai_finish(uuid, text, int, int, int, int, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.ai_finish(uuid, text, int, int, int, int, uuid, jsonb, text) to service_role;
grant usage on schema public to service_role;

-- Settings (editors only; every change is logged)
create or replace function public.ai_update_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.cms_require_editor();
  if coalesce((p ->> 'automation_enabled')::boolean, false) then
    raise exception 'Automatic generation stays off until it is approved separately.' using errcode = '22023';
  end if;
  update public.ai_settings set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    model = coalesce(nullif(trim(p ->> 'model'), ''), model),
    price_in_usd = coalesce((p ->> 'price_in_usd')::numeric, price_in_usd),
    price_out_usd = coalesce((p ->> 'price_out_usd')::numeric, price_out_usd),
    usd_to_ksh = coalesce((p ->> 'usd_to_ksh')::numeric, usd_to_ksh),
    daily_limit = coalesce((p ->> 'daily_limit')::int, daily_limit),
    monthly_budget_ksh = coalesce((p ->> 'monthly_budget_ksh')::numeric, monthly_budget_ksh),
    max_output_tokens = coalesce((p ->> 'max_output_tokens')::int, max_output_tokens),
    max_retries = coalesce((p ->> 'max_retries')::int, max_retries),
    updated_at = now(), updated_by_email = (select email from public.profiles where id = auth.uid())
  where id = 1;
  perform public.cms_log('AI settings changed', null, null, p);
  return public.ai_usage();
end $$;
grant execute on function public.ai_update_settings(jsonb) to authenticated;
