-- =====================================================================
-- Running Data Dashboard — database setup (Phase 2)
-- Shares the RunLedger Supabase project. Every object is prefixed rdd_
-- so nothing collides with RunLedger's tables.
--
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run: it only creates what is missing.
-- After it succeeds, run supabase/setup_owner.sql with your email.
-- =====================================================================

-- ---------- Owner lock ----------
-- The auth system is shared with RunLedger, so any RunLedger account could
-- sign in here. Only the user listed in rdd_owner can read or write data.
create table if not exists public.rdd_owner (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.rdd_is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.rdd_owner where user_id = auth.uid());
$$;

-- ---------- Profile & settings ----------
create table if not exists public.rdd_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  timezone text not null default 'Asia/Phnom_Penh',
  included_types text[] not null default array['running','trail_running','treadmill_running','track_running'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Activities (summary) ----------
create table if not exists public.rdd_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  garmin_activity_id text,
  -- Fallback duplicate key for file imports: start minute + distance to 10 m.
  dedupe_key text not null,
  activity_name text not null,
  activity_type text not null check (activity_type in
    ('running','trail_running','treadmill_running','track_running','walking','cycling','swimming','other')),
  start_time timestamptz not null,
  distance_meters numeric(10,1) not null check (distance_meters >= 0),
  duration_seconds numeric(10,1) not null check (duration_seconds >= 0),
  -- min/km stored as seconds per km; derived so it can never disagree with distance/duration
  average_pace numeric(8,2) generated always as
    (case when distance_meters > 0 then duration_seconds / (distance_meters / 1000.0) end) stored,
  average_heart_rate smallint,
  max_heart_rate smallint,
  average_cadence smallint,
  elevation_gain numeric(8,1),
  calories integer,
  source text not null check (source in ('garmin','fit','gpx','tcx','csv','manual')),
  has_gps boolean not null default false,
  has_stream boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, garmin_activity_id),
  unique (user_id, dedupe_key)
);
create index if not exists rdd_activities_user_start_idx on public.rdd_activities (user_id, start_time desc);
create index if not exists rdd_activities_user_type_idx on public.rdd_activities (user_id, activity_type);

-- ---------- Thinned track (one row per activity, ~1 point / 5 s) ----------
-- points = {"t":[...],"d":[...],"lat":[...],"lng":[...],"hr":[...],"ele":[...],"cad":[...]}
create table if not exists public.rdd_activity_streams (
  activity_id uuid primary key references public.rdd_activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sample_interval_s smallint not null default 5,
  point_count integer not null,
  points jsonb not null
);

-- ---------- Best efforts (computed at import from full-detail data) ----------
create table if not exists public.rdd_best_efforts (
  activity_id uuid not null references public.rdd_activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  distance_key text not null check (distance_key in ('1k','5k','10k','15k','half','marathon')),
  seconds numeric(9,2) not null check (seconds > 0),
  method text not null check (method in ('segment','indoor_segment','average_pace')),
  verified boolean not null,
  primary key (activity_id, distance_key)
);
create index if not exists rdd_best_efforts_user_key_idx on public.rdd_best_efforts (user_id, distance_key, seconds);

-- ---------- Laps ----------
create table if not exists public.rdd_laps (
  activity_id uuid not null references public.rdd_activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  lap_index smallint not null,
  distance_meters numeric(9,1) not null,
  duration_seconds numeric(9,1) not null,
  average_heart_rate smallint,
  elevation_gain numeric(7,1),
  primary key (activity_id, lap_index)
);

-- ---------- Goals ----------
create table if not exists public.rdd_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_type text not null check (goal_type in
    ('weekly_distance','monthly_distance','yearly_distance','weekly_runs','yearly_runs')),
  target_value numeric(8,1) not null check (target_value > 0),
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);
create index if not exists rdd_goals_user_idx on public.rdd_goals (user_id);

-- ---------- Sync history ----------
create table if not exists public.rdd_sync_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  sync_status text not null check (sync_status in ('success','partial','error')),
  sync_date timestamptz not null default now(),
  imported_count integer not null default 0,
  skipped_count integer not null default 0,
  error_message text
);
create index if not exists rdd_sync_history_user_date_idx on public.rdd_sync_history (user_id, sync_date desc);

-- ---------- Personal records (view over best efforts) ----------
create or replace view public.rdd_personal_records
with (security_invoker = true) as
select distinct on (be.user_id, be.distance_key)
  be.user_id,
  be.distance_key,
  be.seconds as record_time,
  a.start_time as record_date,
  be.activity_id,
  case when be.verified then 'verified' else 'estimated' end as verification_status
from public.rdd_best_efforts be
join public.rdd_activities a on a.id = be.activity_id
where be.verified
   or not exists (select 1 from public.rdd_best_efforts v
                  where v.user_id = be.user_id and v.distance_key = be.distance_key and v.verified)
order by be.user_id, be.distance_key, be.seconds asc;

-- ---------- updated_at ----------
create or replace function public.rdd_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists rdd_profiles_touch on public.rdd_profiles;
create trigger rdd_profiles_touch before update on public.rdd_profiles
  for each row execute function public.rdd_touch_updated_at();

-- ---------- Row Level Security ----------
alter table public.rdd_owner            enable row level security;
alter table public.rdd_profiles         enable row level security;
alter table public.rdd_activities       enable row level security;
alter table public.rdd_activity_streams enable row level security;
alter table public.rdd_best_efforts     enable row level security;
alter table public.rdd_laps             enable row level security;
alter table public.rdd_goals            enable row level security;
alter table public.rdd_sync_history     enable row level security;

-- Owner table: the owner can see their own row (used to check access). No writes from the app.
drop policy if exists rdd_owner_select on public.rdd_owner;
create policy rdd_owner_select on public.rdd_owner
  for select to authenticated using (user_id = auth.uid());

drop policy if exists rdd_profiles_own on public.rdd_profiles;
create policy rdd_profiles_own on public.rdd_profiles
  for all to authenticated
  using (id = auth.uid() and public.rdd_is_owner())
  with check (id = auth.uid() and public.rdd_is_owner());

do $$
declare t text;
begin
  foreach t in array array['rdd_activities','rdd_activity_streams','rdd_best_efforts','rdd_laps','rdd_goals','rdd_sync_history']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = auth.uid() and public.rdd_is_owner())
         with check (user_id = auth.uid() and public.rdd_is_owner())',
      t || '_own', t);
  end loop;
end $$;

-- Anonymous visitors get nothing.
revoke all on public.rdd_owner, public.rdd_profiles, public.rdd_activities, public.rdd_activity_streams,
  public.rdd_best_efforts, public.rdd_laps, public.rdd_goals, public.rdd_sync_history,
  public.rdd_personal_records from anon;
revoke execute on function public.rdd_is_owner() from anon;
