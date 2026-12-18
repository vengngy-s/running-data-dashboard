// Supabase data access. Maps between database rows (snake_case, rdd_ tables)
// and the app's domain types. Pages never call Supabase directly.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Activity, ActivityType, BestEffort, Goal, GoalType, Lap, PrDistanceKey, Settings, StreamPoint } from '../lib/types'

export interface ProfileRow {
  id: string
  email: string | null
  display_name: string | null
  timezone: string
  included_types: string[]
}

interface ActivityRow {
  id: string
  garmin_activity_id: string | null
  activity_name: string
  activity_type: ActivityType
  start_time: string
  distance_meters: number | string
  duration_seconds: number | string
  average_heart_rate: number | null
  max_heart_rate: number | null
  average_cadence: number | null
  elevation_gain: number | string | null
  calories: number | null
  source: Activity['source']
  has_gps: boolean
  has_stream: boolean
  rdd_best_efforts?: { distance_key: PrDistanceKey; seconds: number | string; method: BestEffort['method']; verified: boolean }[]
  rdd_laps?: { lap_index: number; distance_meters: number | string; duration_seconds: number | string; average_heart_rate: number | null; elevation_gain: number | string | null }[]
}

const num = (v: number | string | null | undefined) => (v == null ? null : Number(v))

export function rowToActivity(r: ActivityRow): Activity {
  return {
    id: r.id,
    garminActivityId: r.garmin_activity_id,
    name: r.activity_name,
    type: r.activity_type,
    startTime: new Date(r.start_time).toISOString(),
    distanceMeters: Number(r.distance_meters),
    durationSeconds: Number(r.duration_seconds),
    avgHeartRate: r.average_heart_rate,
    maxHeartRate: r.max_heart_rate,
    avgCadence: r.average_cadence,
    elevationGain: num(r.elevation_gain),
    calories: r.calories,
    source: r.source,
    hasGps: r.has_gps,
    hasStream: r.has_stream,
    bestEfforts: (r.rdd_best_efforts ?? []).map((b) => ({ key: b.distance_key, seconds: Number(b.seconds), method: b.method, verified: b.verified })),
    laps: (r.rdd_laps ?? [])
      .map<Lap>((l) => ({
        index: l.lap_index,
        distanceMeters: Number(l.distance_meters),
        durationSeconds: Number(l.duration_seconds),
        avgHeartRate: l.average_heart_rate,
        elevationGain: Number(l.elevation_gain ?? 0),
      }))
      .sort((a, b) => a.index - b.index),
  }
}

/** Duplicate key used when there is no Garmin activity id: start minute + distance to 10 m. */
export function dedupeKey(startTime: string, distanceMeters: number) {
  return `${new Date(startTime).toISOString().slice(0, 16)}|${Math.round(distanceMeters / 10)}`
}

const PAGE = 1000 // Supabase returns at most 1000 rows per request

export async function fetchActivities(sb: SupabaseClient): Promise<Activity[]> {
  const out: Activity[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from('rdd_activities')
      .select(
        'id,garmin_activity_id,activity_name,activity_type,start_time,distance_meters,duration_seconds,average_heart_rate,max_heart_rate,average_cadence,elevation_gain,calories,source,has_gps,has_stream,rdd_best_efforts(distance_key,seconds,method,verified),rdd_laps(lap_index,distance_meters,duration_seconds,average_heart_rate,elevation_gain)',
      )
      .order('start_time', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data as unknown as ActivityRow[]).map(rowToActivity))
    if (!data || data.length < PAGE) break
  }
  return out
}

/** Thinned stream stored column-wise: { t:[], d:[], lat:[], … } */
export interface StoredPoints {
  t: number[]
  d: number[]
  lat?: (number | null)[]
  lng?: (number | null)[]
  hr?: (number | null)[]
  ele?: (number | null)[]
  cad?: (number | null)[]
}

export function pointsToStream(p: StoredPoints): StreamPoint[] {
  return p.t.map((t, i) => ({
    t,
    d: p.d[i],
    lat: p.lat?.[i] ?? null,
    lng: p.lng?.[i] ?? null,
    hr: p.hr?.[i] ?? null,
    ele: p.ele?.[i] ?? null,
    cad: p.cad?.[i] ?? null,
  }))
}

export function streamToPoints(s: StreamPoint[]): StoredPoints {
  const col = <K extends keyof StreamPoint>(k: K) => (s.some((p) => p[k] != null) ? s.map((p) => p[k] as number | null) : undefined)
  return { t: s.map((p) => p.t), d: s.map((p) => p.d), lat: col('lat'), lng: col('lng'), hr: col('hr'), ele: col('ele'), cad: col('cad') }
}

export async function fetchStream(sb: SupabaseClient, activityId: string): Promise<StreamPoint[] | null> {
  const { data, error } = await sb.from('rdd_activity_streams').select('points').eq('activity_id', activityId).maybeSingle()
  if (error) throw error
  return data ? pointsToStream(data.points as StoredPoints) : null
}

// ---------- Profile / settings ----------

export async function fetchProfile(sb: SupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await sb.from('rdd_profiles').select('id,email,display_name,timezone,included_types').eq('id', userId).maybeSingle()
  if (error) throw error
  return data as ProfileRow | null
}

export async function updateProfile(sb: SupabaseClient, userId: string, patch: Partial<Pick<ProfileRow, 'display_name' | 'timezone' | 'included_types'>>) {
  const { error } = await sb.from('rdd_profiles').update(patch).eq('id', userId)
  if (error) throw error
}

export function profileToSettings(p: ProfileRow): Settings {
  return { timezone: p.timezone, includedTypes: p.included_types as ActivityType[] }
}

// ---------- Goals ----------

interface GoalRow {
  id: string
  goal_type: GoalType
  target_value: number | string
  created_at: string
}

export async function fetchGoals(sb: SupabaseClient): Promise<Goal[]> {
  const { data, error } = await sb.from('rdd_goals').select('id,goal_type,target_value,created_at').order('created_at')
  if (error) throw error
  return (data as GoalRow[]).map((g) => ({ id: g.id, type: g.goal_type, target: Number(g.target_value), createdAt: g.created_at }))
}

export async function upsertGoal(sb: SupabaseClient, userId: string, g: { id?: string; type: GoalType; target: number }): Promise<Goal> {
  const row = { user_id: userId, goal_type: g.type, target_value: g.target }
  const q = g.id ? sb.from('rdd_goals').update(row).eq('id', g.id) : sb.from('rdd_goals').insert(row)
  const { data, error } = await q.select('id,goal_type,target_value,created_at').single()
  if (error) throw error
  const r = data as GoalRow
  return { id: r.id, type: r.goal_type, target: Number(r.target_value), createdAt: r.created_at }
}

export async function removeGoal(sb: SupabaseClient, id: string) {
  const { error } = await sb.from('rdd_goals').delete().eq('id', id)
  if (error) throw error
}

// ---------- Sync history ----------

export async function fetchLastSync(sb: SupabaseClient) {
  const { data, error } = await sb.from('rdd_sync_history').select('sync_status,sync_date,imported_count,error_message').order('sync_date', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data as { sync_status: string; sync_date: string; imported_count: number; error_message: string | null } | null
}
