-- IMMA News Videos: other organisations' YouTube videos, added automatically from their
-- official channels' public feeds (https://www.youtube.com/feeds/videos.xml?channel_id=…).
-- Needs news-intel.sql and around-the-web.sql. Safe to run again.
--
-- Videos are never downloaded or re-uploaded: the page shows YouTube's own thumbnail and,
-- only when a reader presses play, YouTube's official embedded player (privacy-enhanced
-- youtube-nocookie.com). Each video stays hosted by, and credited to, its channel.
-- Readers get: video id, title, channel, time and category. The same editorial filters as
-- Around the Web apply (no war/conflict/violence; editors can remove any video by rejecting it).

alter table public.intel_sources add column if not exists kind text not null default 'news';
do $$ begin
  alter table public.intel_sources add constraint intel_sources_kind_check check (kind in ('news', 'video'));
exception when duplicate_object then null; end $$;

-- Around the Web lists news only (re-created with the extra "kind" condition)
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
     where s.enabled and s.public_headlines and s.kind = 'news'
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

create or replace function public.imma_videos(p_limit int default 24, p_category text default null)
returns table (video_id text, title text, channel text, channel_url text, published_at timestamptz, category text)
language plpgsql stable security definer set search_path = public as $$
declare pat text;
begin
  select value ->> 'public_exclude_pattern' into pat from intel_settings where key = 'policy';
  return query
  select v.vid, v.title, v.channel, v.site_url, v.published_at, v.category from (
    select coalesce(substring(i.url from '[?&]v=([A-Za-z0-9_-]{11})'), substring(i.url from '/shorts/([A-Za-z0-9_-]{11})')) as vid,
           i.title, coalesce(nullif(btrim(split_part(s.name, ' — ', 1)), ''), s.publisher) as channel, s.site_url, i.published_at, i.category
      from intel_items i join intel_sources s on s.id = i.source_id
     where s.kind = 'video' and s.enabled and s.public_headlines
       and not i.conflict_flag
       and (coalesce(pat, '') = '' or i.title !~* pat)
       and i.status in ('new', 'saved', 'researching', 'drafted')
       and i.published_at > now() - interval '30 days'
       and (p_category is null or i.category = p_category)) v
  where v.vid is not null
  order by v.published_at desc
  limit least(greatest(coalesce(p_limit, 24), 1), 60);
end $$;
revoke all on function public.imma_videos(int, text) from public;
grant execute on function public.imma_videos(int, text) to anon, authenticated;

-- Starting channels: each official channel id was resolved from its YouTube handle and its
-- feed fetched successfully (with videos from the last 2 days) on 1 December 2026.
insert into public.intel_sources (name, publisher, feed_url, site_url, kind, category, country, region, enabled, refresh_minutes, priority, reliability, verified_at,
                                  licence_terms, permitted_uses, store_summary, summary_max, notes) values
  ('BBC News Africa — YouTube', 'BBC', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCvhPRRiwI1_p4OBsY0yz6mg', 'https://www.youtube.com/@BBCAfrica', 'video', 'Africa', 'Africa', 'Africa', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, null),
  ('DW Africa — YouTube', 'Deutsche Welle', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCRtIFvovmIXu9vQ69Tmcbow', 'https://www.youtube.com/@DWAfrica', 'video', 'Africa', 'Africa', 'Africa', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, null),
  ('United Nations — YouTube', 'United Nations', 'https://www.youtube.com/feeds/videos.xml?channel_id=UC5O114-PQNYkurlTg6hekZw', 'https://www.youtube.com/@UnitedNations', 'video', 'World', 'International', 'World', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, 'The separate "UN News" YouTube channel had no videos when checked, so the main UN channel is used.'),
  ('WHO — YouTube', 'World Health Organization', 'https://www.youtube.com/feeds/videos.xml?channel_id=UC07-dOwgza1IguKA86jqxNA', 'https://www.youtube.com/@WHO', 'video', 'Health', 'International', 'World', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, null),
  ('World Athletics — YouTube', 'World Athletics', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCQk7fWv15ChjMJLCRVmtApw', 'https://www.youtube.com/@WorldAthletics', 'video', 'Sports', 'International', 'World', true, 60, 4, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, null),
  ('FIFA — YouTube', 'FIFA', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCpcTrCXblq78GZrTUTLWeBw', 'https://www.youtube.com/@FIFA', 'video', 'Sports', 'International', 'World', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, 'Some match highlights are not embeddable or are region-restricted; the player then offers "Watch on YouTube".'),
  ('Olympic Games — YouTube', 'International Olympic Committee', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCTl3QQTvqHFjurroKxexy2Q', 'https://www.youtube.com/@olympics', 'video', 'Sports', 'International', 'World', true, 60, 3, 5, now(),
   'YouTube Terms of Service: videos may be shown with YouTube''s official embedded player when the channel allows embedding. Not reviewed further.', 'Embed with YouTube''s player and credit the channel. No downloading, re-uploading or editing.', false, 0, null)
on conflict (feed_url) do nothing;
