-- Tests for series-suggestions.sql. Everything runs inside a transaction that is rolled back,
-- so no test data is left behind. Expect: "series suggestion tests passed".
begin;
do $$
declare n int; ok boolean;
begin
  -- 1. Anonymous readers cannot read the table
  set local role anon;
  begin
    select count(*) into n from public.series_suggestions;
    raise exception 'FAIL: anon could read suggestions';
  exception when insufficient_privilege then null;
  end;

  -- 2. A valid suggestion is accepted through the function
  perform public.series_suggest('Wangari Maathai', 'Her early years in Nyeri and her studies abroad would make a superb edition.', 'Science & Innovation', 'Test Reader', 'Test.Reader@example.com', '');

  -- 3. Bad input is refused
  ok := false; begin perform public.series_suggest('X', 'This reason is long enough to pass the check.'); exception when others then ok := sqlerrm = 'invalid_person'; end;
  if not ok then raise exception 'FAIL: short name accepted'; end if;
  ok := false; begin perform public.series_suggest('Somebody', 'too short'); exception when others then ok := sqlerrm = 'invalid_reason'; end;
  if not ok then raise exception 'FAIL: short reason accepted'; end if;
  ok := false; begin perform public.series_suggest('Somebody', 'This reason is long enough to pass the check.', null, null, 'not-an-email'); exception when others then ok := sqlerrm = 'invalid_email'; end;
  if not ok then raise exception 'FAIL: bad email accepted'; end if;

  -- 4. Honeypot: bot submissions are silently dropped
  perform public.series_suggest('Bot Person', 'This is an automated submission from a bot.', null, null, null, 'http://spam.example');
  reset role;
  select count(*) into n from public.series_suggestions where person = 'Bot Person';
  if n <> 0 then raise exception 'FAIL: honeypot submission stored'; end if;
  select count(*) into n from public.series_suggestions where person = 'Wangari Maathai' and reader_email = 'test.reader@example.com';
  if n <> 1 then raise exception 'FAIL: valid suggestion not stored (or email not lower-cased)'; end if;

  -- 5. Signed-in non-admins see nothing
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  select count(*) into n from public.series_suggestions;
  if n <> 0 then raise exception 'FAIL: non-admin could read suggestions'; end if;
  reset role;

  raise notice 'series suggestion tests passed';
end $$;
select 'series suggestion tests passed' as result;
rollback;
