-- =====================================================================
-- Running Data Dashboard — view-only share links for single activities
--
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run.
--
-- How it works:
--   * Each shared activity has one row here with a long random token.
--   * Anyone with the link calls rdd_shared_activity(token). The function
--     returns only that one activity (stats, laps, best efforts, track) and
--     the owner's display name and time zone. Nothing else is readable.
--   * Deleting the row ("Stop sharing") makes the link stop working at once.
-- =====================================================================

create table if not exists public.rdd_activity_shares (
  activity_id uuid primary key references public.rdd_activities (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 122 random bits, URL-safe (about 22 characters)
  token text not null unique default
    rtrim(translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/', '-_'), '='),
  created_at timestamptz not null default now()
);

alter table public.rdd_activity_shares enable row level security;

drop policy if exists rdd_activity_shares_own on public.rdd_activity_shares;
create policy rdd_activity_shares_own on public.rdd_activity_shares
  for all to authenticated
  using (user_id = auth.uid() and public.rdd_is_owner())
  with check (
    user_id = auth.uid() and public.rdd_is_owner()
    and exists (select 1 from public.rdd_activities a where a.id = activity_id and a.user_id = auth.uid())
  );

revoke all on public.rdd_activity_shares from anon;

-- ---------- The only door for viewers ----------
create or replace function public.rdd_shared_activity(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'athlete', p.display_name,
    'timezone', coalesce(p.timezone, 'Asia/Phnom_Penh'),
    'activity', jsonb_build_object(
      'id', a.id,
      'garmin_activity_id', null,
      'activity_name', a.activity_name,
      'activity_type', a.activity_type,
      'start_time', a.start_time,
      'distance_meters', a.distance_meters,
      'duration_seconds', a.duration_seconds,
      'average_heart_rate', a.average_heart_rate,
      'max_heart_rate', a.max_heart_rate,
      'average_cadence', a.average_cadence,
      'elevation_gain', a.elevation_gain,
      'calories', a.calories,
      'source', a.source,
      'has_gps', a.has_gps,
      'has_stream', a.has_stream,
      'rdd_best_efforts', coalesce((
        select jsonb_agg(jsonb_build_object('distance_key', b.distance_key, 'seconds', b.seconds, 'method', b.method, 'verified', b.verified))
        from public.rdd_best_efforts b where b.activity_id = a.id), '[]'::jsonb),
      'rdd_laps', coalesce((
        select jsonb_agg(jsonb_build_object('lap_index', l.lap_index, 'distance_meters', l.distance_meters,
          'duration_seconds', l.duration_seconds, 'average_heart_rate', l.average_heart_rate, 'elevation_gain', l.elevation_gain)
          order by l.lap_index)
        from public.rdd_laps l where l.activity_id = a.id), '[]'::jsonb)
    ),
    'points', (select s.points from public.rdd_activity_streams s where s.activity_id = a.id),
    -- Personal records this run set when it happened (verified only), with the best before it.
    'prs_set', coalesce((
      select jsonb_agg(jsonb_build_object('distance_key', b.distance_key, 'seconds', b.seconds, 'previous', prev.best,
        'current', not exists (
          select 1 from public.rdd_best_efforts o
          where o.user_id = a.user_id and o.distance_key = b.distance_key and o.verified and o.seconds < b.seconds)))
      from public.rdd_best_efforts b
      cross join lateral (
        select min(o.seconds) as best
        from public.rdd_best_efforts o join public.rdd_activities oa on oa.id = o.activity_id
        where o.user_id = a.user_id and o.distance_key = b.distance_key and o.verified and oa.start_time < a.start_time
      ) prev
      where b.activity_id = a.id and b.verified and (prev.best is null or b.seconds < prev.best)
    ), '[]'::jsonb)
  )
  from public.rdd_activity_shares sh
  join public.rdd_activities a on a.id = sh.activity_id and a.user_id = sh.user_id
  left join public.rdd_profiles p on p.id = a.user_id
  where p_token is not null and length(p_token) >= 16 and sh.token = p_token;
$$;

revoke all on function public.rdd_shared_activity(text) from public;
grant execute on function public.rdd_shared_activity(text) to anon, authenticated;
