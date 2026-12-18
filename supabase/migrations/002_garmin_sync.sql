-- =====================================================================
-- Running Data Dashboard — Garmin sync (Phase 3)
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to re-run.
-- =====================================================================

-- Progress of the Garmin history import, readable by the owner in the app.
create table if not exists public.rdd_sync_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  backfill_done boolean not null default false,
  backfill_offset integer not null default 0,
  total_imported integer not null default 0,
  synced_through timestamptz,
  last_success_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Cached Garmin access token (valid 24 h). No policies: only the Edge Function
-- (service role) can read it; the app and visitors never can.
create table if not exists public.rdd_garmin_auth (
  user_id uuid primary key references auth.users (id) on delete cascade,
  access_token text not null,
  expires_at timestamptz not null
);

alter table public.rdd_sync_state enable row level security;
alter table public.rdd_garmin_auth enable row level security;

drop policy if exists rdd_sync_state_read on public.rdd_sync_state;
create policy rdd_sync_state_read on public.rdd_sync_state
  for select to authenticated using (user_id = auth.uid() and public.rdd_is_owner());

revoke all on public.rdd_sync_state, public.rdd_garmin_auth from anon;
revoke all on public.rdd_garmin_auth from authenticated;

-- Import one activity with its stream, best efforts and laps in a single
-- transaction. Returns 'inserted' or 'duplicate'. Runs with the caller's rights,
-- so Row Level Security still applies to app users (Phase 4 file import).
create or replace function public.rdd_import_activity(p jsonb)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_user uuid := (p->>'user_id')::uuid;
begin
  insert into rdd_activities (
    user_id, garmin_activity_id, dedupe_key, activity_name, activity_type, start_time,
    distance_meters, duration_seconds, average_heart_rate, max_heart_rate, average_cadence,
    elevation_gain, calories, source, has_gps, has_stream)
  values (
    v_user, p->>'garmin_activity_id', p->>'dedupe_key', p->>'activity_name', p->>'activity_type',
    (p->>'start_time')::timestamptz, (p->>'distance_meters')::numeric, (p->>'duration_seconds')::numeric,
    (p->>'average_heart_rate')::smallint, (p->>'max_heart_rate')::smallint, (p->>'average_cadence')::smallint,
    (p->>'elevation_gain')::numeric, (p->>'calories')::integer, p->>'source',
    coalesce((p->>'has_gps')::boolean, false), coalesce((p->>'has_stream')::boolean, false))
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return 'duplicate';
  end if;

  if p ? 'stream' and jsonb_typeof(p->'stream') = 'object' then
    insert into rdd_activity_streams (activity_id, user_id, sample_interval_s, point_count, points)
    values (v_id, v_user, coalesce((p->'stream'->>'sample_interval_s')::smallint, 5),
            (p->'stream'->>'point_count')::integer, p->'stream'->'points');
  end if;

  insert into rdd_best_efforts (activity_id, user_id, distance_key, seconds, method, verified)
  select v_id, v_user, e->>'distance_key', (e->>'seconds')::numeric, e->>'method', (e->>'verified')::boolean
  from jsonb_array_elements(coalesce(p->'best_efforts', '[]'::jsonb)) e;

  insert into rdd_laps (activity_id, user_id, lap_index, distance_meters, duration_seconds, average_heart_rate, elevation_gain)
  select v_id, v_user, (l->>'lap_index')::smallint, (l->>'distance_meters')::numeric, (l->>'duration_seconds')::numeric,
         (l->>'average_heart_rate')::smallint, (l->>'elevation_gain')::numeric
  from jsonb_array_elements(coalesce(p->'laps', '[]'::jsonb)) l;

  return 'inserted';
end $$;

revoke execute on function public.rdd_import_activity(jsonb) from public, anon;
grant execute on function public.rdd_import_activity(jsonb) to authenticated, service_role;
