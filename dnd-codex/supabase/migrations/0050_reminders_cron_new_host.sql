-- T-151 phase 2: point the reminders cron job at the new app address.
--
-- Migration 0033 scheduled the job against https://dndcodex.pages.dev. That
-- address is about to redirect to https://app.squonkstable.com. The redirect
-- skips /api/*, so the old job would keep working, but this moves it to the
-- permanent address.
--
-- Additive and safe to re-run. It changes only the URL: the schedule, the
-- header name and the Vault secret ('reminders_cron_secret') stay as they are,
-- and the REMINDERS_CRON_SECRET Pages variable needs no change. 0033 is not edited.
--
-- RUN THIS in the Supabase SQL Editor before the PR merges. Dev and live share
-- one database, and app.squonkstable.com is already live, so the new URL works
-- immediately.

select cron.unschedule('reminders-tick')
where exists (select 1 from cron.job where jobname = 'reminders-tick');

select cron.schedule(
  'reminders-tick',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://app.squonkstable.com/api/reminders-tick',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-reminders-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Check: select jobname, schedule, command from cron.job where jobname = 'reminders-tick';
