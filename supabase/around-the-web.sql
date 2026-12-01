-- "Around the Web": public, automatic list of other outlets' headlines with links.
-- Needs news-intel.sql. Run in the Supabase SQL editor (safe to run again).
--
-- Readers get ONLY: headline, link, outlet name, time and category. No article text, no
-- summaries, no photos. A headline is shown only when:
--   * its source is enabled and "Show headlines in Around the Web" is on (public_headlines);
--   * it is from the last 48 hours;
--   * it is not flagged as conflict (IMMA editorial policy) and does not match the stricter
--     public exclusion list (violence, terrorism, war-related places and groups);
--   * an editor has not rejected, archived or marked it as a duplicate;
--   * it is the top headline for its event (one link per story, not five).

alter table public.intel_sources add column if not exists public_headlines boolean not null default true;

update public.intel_settings
   set value = value || jsonb_build_object('public_exclude_pattern',
     '\m(war|wars|warfare|airstrikes?|air strikes?|missiles?|shelling|troops|invasion|ceasefire|militants?|militias?|insurgen\w*|rebels?|bomb\w*|drone strikes?|armed|frontline|hostages?|massacre|gunmen|gunfire|shooting|shot dead|terror\w*|al-shabaab|jihadis\w*|clashes|killed|killing|genocide|gaza|hamas|hezbollah|idf|rsf|coup|ukraine|ukrainian|russia|russian|israel|israeli|iran|sudan|sudanese|mercenar\w*|soldiers?|recruited to fight|lebanon|lebanese|middle east|palestin\w*|west bank|settlers?|security council|peace and security|peacekeep\w*|kills?|explosions?|explosives?|attacks?|attacked|tensions|nuclear weapons|dr congo|drc|m23|somalia|yemen|syria|afghanistan|myanmar|haiti|sahel|refugees? flee)\M'),
       updated_at = now()
 where key = 'policy';

create or replace function public.around_the_web(p_limit int default 30, p_category text default null, p_sort text default 'top')
returns table (title text, url text, outlet text, published_at timestamptz, category text, country text, kenya boolean)
language plpgsql stable security definer set search_path = public as $$
declare pat text;
begin
  select value ->> 'public_exclude_pattern' into pat from intel_settings where key = 'policy';
  return query
  select x.title, x.url, x.outlet, x.published_at, x.category, x.country, x.kenya from (
    -- outlet = the brand readers know (e.g. 'Capital FM' from 'Capital FM — News'), not the parent company
    select distinct on (coalesce(i.cluster_id, i.id))
           i.title, i.url, coalesce(nullif(btrim(split_part(s.name, ' — ', 1)), ''), s.publisher) as outlet, i.published_at, i.category, i.country,
           i.kenya_score > 0 as kenya, i.priority_score
      from intel_items i join intel_sources s on s.id = i.source_id
     where s.enabled and s.public_headlines
       and not i.conflict_flag
       and (coalesce(pat, '') = '' or i.title !~* pat)
       and i.status in ('new', 'saved', 'researching', 'drafted')
       and i.published_at > now() - interval '48 hours'
       and i.published_at <= now() + interval '10 minutes'
       and i.url ~* '^https?://[^\s"<>]+$'
       and (p_category is null or i.category = p_category)
     order by coalesce(i.cluster_id, i.id), i.priority_score desc, i.published_at asc) x
  order by case when p_sort = 'latest' then null else x.priority_score end desc nulls last, x.published_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
end $$;

revoke all on function public.around_the_web(int, text, text) from public;
grant execute on function public.around_the_web(int, text, text) to anon, authenticated;
