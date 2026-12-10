-- Checks that the database starts the three workflows at their times, only with a saved token, and only on its own.
-- Run: npx supabase test db
begin;
select plan(12);

select is(
  (select schedule from cron.job where jobname = 'start-scanner' and command = $$select public.start_workflow('scanner.yml')$$),
  '17 * * * *',
  'The database starts the scanner at :17'
);
select is(
  (select schedule from cron.job where jobname = 'start-digest' and command = $$select public.start_workflow('digest.yml')$$),
  '5,20,35,50 * * * *',
  'The database starts the digest at :05, :20, :35 and :50'
);
select is(
  (select schedule from cron.job where jobname = 'start-admin' and command = $$select public.start_workflow('admin.yml')$$),
  '40 * * * *',
  'The database starts the admin emails at :40'
);

-- Without a token (the local database): no call to GitHub
create temp table queued_before as select count(*) as n from net.http_request_queue;
select public.start_workflow('scanner.yml');
select is(
  (select count(*) from net.http_request_queue),
  (select n from queued_before),
  'Without a token, nothing is sent to GitHub'
);

-- With a token: one call to GitHub's "run now". Rolled back at the end, so it's never sent.
select vault.create_secret('made-up-token', 'github_actions_token');
select public.start_workflow('digest.yml');
select is(
  (select count(*) from net.http_request_queue),
  (select n from queued_before) + 1,
  'With a token, one call is queued'
);
select is(
  (select url from net.http_request_queue order by id desc limit 1),
  'https://api.github.com/repos/fieldgibsonmedia/wirescout/actions/workflows/digest.yml/dispatches',
  'The call asks GitHub to run that workflow'
);
select is(
  (select headers->>'Authorization' from net.http_request_queue order by id desc limit 1),
  'Bearer made-up-token',
  'The call sends the saved token'
);
select is(
  (select convert_from(body, 'UTF8')::jsonb from net.http_request_queue order by id desc limit 1),
  '{"ref": "main"}'::jsonb,
  'The call runs the workflow from main'
);

-- Only the three workflows
select throws_ok($$select public.start_workflow('deploy-app.yml')$$, 'P0001', 'Unknown workflow: deploy-app.yml', 'Any other workflow is refused');

-- The scanner's key can't start it either: only the cron jobs (run as postgres) do
set local role service_role;
select throws_ok($$select public.start_workflow('scanner.yml')$$, '42501', null, 'The scanner''s key cannot start a workflow');
reset role;

-- Visitors and signed-in users can't start it
set local role anon;
select throws_ok($$select public.start_workflow('scanner.yml')$$, '42501', null, 'A visitor cannot start a workflow');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a8", "role": "authenticated"}', true);
select throws_ok($$select public.start_workflow('scanner.yml')$$, '42501', null, 'A signed-in user cannot start a workflow');

select * from finish();
rollback;
