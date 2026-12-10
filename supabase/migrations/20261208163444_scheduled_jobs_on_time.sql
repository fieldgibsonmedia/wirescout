-- The database starts the scanner, the daily digest and the admin emails at their times (docs/mvp-plan.md,
-- "Scheduled jobs on time"). Since 2026-11-28 GitHub starts few of their scheduled runs; a "run now" call starts
-- within seconds. The workflows keep their own schedule as a backup: each runs one at a time, and a second run
-- sends nothing twice.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Asks GitHub to run one of the three workflows now, with the token saved in Vault as github_actions_token (Ken
-- saves it in the cloud project only). No token, as in the local database: it does nothing. GitHub answers 204 when
-- the run starts; the answer shows in net._http_response.
create function public.start_workflow(workflow text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
begin
  if workflow not in ('scanner.yml', 'digest.yml', 'admin.yml') then
    raise exception 'Unknown workflow: %', workflow;
  end if;

  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_actions_token';
  if token is null then
    return;
  end if;

  perform net.http_post(
    url := 'https://api.github.com/repos/fieldgibsonmedia/wirescout/actions/workflows/' || workflow || '/dispatches',
    body := '{"ref": "main"}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'wirescout',
      'Content-Type', 'application/json'
    )
  );
end;
$$;

revoke execute on function public.start_workflow(text) from public, anon, authenticated, service_role;

-- The same times as the workflows' own schedules.
select cron.schedule('start-scanner', '17 * * * *', $$select public.start_workflow('scanner.yml')$$);
select cron.schedule('start-digest', '5,20,35,50 * * * *', $$select public.start_workflow('digest.yml')$$);
select cron.schedule('start-admin', '40 * * * *', $$select public.start_workflow('admin.yml')$$);
