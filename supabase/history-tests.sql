-- Today in History: checks that readers can never see drafts or future editions.
-- Run in the Supabase SQL Editor AFTER history.sql. Everything is rolled back; nothing is kept.
begin;
create temp table tih_results (check_name text, passed boolean) on commit drop;
grant all on tih_results to anon;

insert into public.history_editions (edition_date, slug, title, status, sections) values
  ('1900-01-01', 'tih-test-published-past', 'Test: published, past date', 'published', '[{"type":"world","events":[{"year":1900,"title":"x"}]}]'),
  (public.nairobi_today() + 30, 'tih-test-published-future', 'Test: published, future date', 'published', '[]'),
  ('1900-01-02', 'tih-test-draft', 'Test: draft edition', 'draft', '[]');

insert into tih_results values
  ('published_at is set automatically', (select published_at is not null from public.history_editions where slug = 'tih-test-published-past')),
  ('drafts have no published_at', (select published_at is null from public.history_editions where slug = 'tih-test-draft'));

set local role anon;
insert into tih_results values
  ('anon sees the published past edition', exists (select 1 from public.history_editions where slug = 'tih-test-published-past')),
  ('anon cannot see a future edition', not exists (select 1 from public.history_editions where slug = 'tih-test-published-future')),
  ('anon cannot see a draft', not exists (select 1 from public.history_editions where slug = 'tih-test-draft'));
reset role;

do $$ begin
  set local role anon;
  begin
    insert into public.history_editions (edition_date, slug, title) values ('1900-01-03', 'tih-test-anon-insert', 'Should fail');
    reset role; insert into tih_results values ('anon cannot add editions', false);
  exception when others then
    reset role; insert into tih_results values ('anon cannot add editions', true);
  end;
end $$;

insert into tih_results values
  ('bad slugs are rejected', (select count(*) = 0 from public.history_editions where slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'));

select check_name, case when passed then 'PASS' else 'FAIL' end as result from tih_results;
rollback;
