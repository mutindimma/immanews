-- Test only: sample newsroom stories for the Control Centre browser test (after newsroom-prelude.sql and newsroom.sql)
update public.newsroom_settings set worker_url = 'https://example.supabase.co/functions/v1/newsroom-worker' where id = 1;
insert into public.newsroom_jobs (title, category, stage, verdict, hold_reason, sources_count, primary_source, cost_usd, attempts, image, published_at) values
  ('IEBC opens voter registration ahead of 2027 election', 'Politics', 'held', 'HOLD', 'Mentions elections and campaigns ("IEBC"): held for a person to check.', 2, false, 0.0042, 1, '{"from": "IMMA News graphic"}', null),
  ('Treasury to release KSh 385 billion to counties', 'Business', 'published', 'PASS', null, 3, true, 0.0081, 2, '{"from": "Wikimedia Commons", "licence": "CC BY-SA 4.0"}', now() - interval '2 hours'),
  ('Harambee Stars name squad for regional tournament', 'Sports', 'written', null, null, 2, false, 0.0039, 1, null, null),
  ('Tea exports rise in October', 'Business', 'failed', null, null, 2, false, 0, 0, null, null);
update public.newsroom_jobs set error = 'Gemini could not be reached.' where stage = 'failed';
insert into public.newsroom_events (job_id, step, outcome) select id, 'select', 'selected' from public.newsroom_jobs;
insert into public.newsroom_events (job_id, step, outcome) select id, 'held', 'HOLD: risk' from public.newsroom_jobs where stage = 'held';
