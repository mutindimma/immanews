-- IMMA News autonomous newsroom: one-time connection of the schedule to the worker.
-- Run AFTER supabase/newsroom.sql and AFTER deploying the "newsroom-worker" Edge Function (Verify JWT off).
-- * creates a random worker key in the vault (encrypted; never shown, never in the repository),
-- * records the worker's address,
-- * schedules newsroom_tick() every 5 minutes.
-- The newsroom stays in MANUAL mode and PAUSED: nothing happens until it is switched on in the Studio
-- (AI Newsroom → AI-Assisted for the dry run). Safe to run again.
-- Reverse: select cron.unschedule('newsroom-tick');  and set the mode to Manual in the Studio.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'newsroom_worker_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'newsroom_worker_key', 'Key the database schedule uses to call the newsroom-worker Edge Function');
  end if;
end $$;
update public.newsroom_settings set worker_url = 'https://gbajbqczpwdxghgpgsoo.supabase.co/functions/v1/newsroom-worker' where id = 1;
select cron.schedule('newsroom-tick', '*/5 * * * *', 'select public.newsroom_tick()');
select concat_ws(' | ',
  'worker key in vault: ' || exists (select 1 from vault.secrets where name = 'newsroom_worker_key'),
  'worker address set: ' || ((select worker_url from public.newsroom_settings) <> ''),
  'scheduled: ' || exists (select 1 from cron.job where jobname = 'newsroom-tick' and active),
  'mode: ' || (select mode || case when paused then ' (paused)' else '' end from public.newsroom_settings)) as result;
