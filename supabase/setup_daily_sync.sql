-- =====================================================================
-- Running Data Dashboard — automatic daily Garmin sync (run once)
-- Supabase → SQL Editor → New query → paste → Run.
--
-- 1. Turns on the pg_cron and pg_net extensions (built into Supabase).
-- 2. Creates a random secret in Supabase Vault (only if it doesn't exist).
-- 3. Schedules the sync every day at 23:15 UTC = 06:15 in Phnom Penh.
-- The last statement shows the secret: copy it into
-- Edge Functions → Secrets as RDD_CRON_SECRET.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'rdd_cron_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'rdd_cron_secret',
      'Running Data Dashboard: lets the daily job call the Garmin sync function');
  end if;
end $$;

-- Replace any previous schedule with the same name.
select cron.unschedule(jobid) from cron.job where jobname = 'rdd-daily-garmin-sync';

select cron.schedule(
  'rdd-daily-garmin-sync',
  '15 23 * * *',
  $job$
  select net.http_post(
    -- us-east-1: Garmin rejects requests from most other cloud regions.
    url := 'https://cpjgehfkhayqzaqzxyfz.supabase.co/functions/v1/rdd-garmin-sync?forceFunctionRegion=us-east-1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rdd_cron_secret')
    ),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 140000
  );
  $job$
);

select decrypted_secret as copy_this_into_RDD_CRON_SECRET
from vault.decrypted_secrets where name = 'rdd_cron_secret';
