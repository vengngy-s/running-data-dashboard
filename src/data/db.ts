// Supabase data access. Maps between database rows (snake_case, rdd_ tables)
// and the app's domain types. Pages never call Supabase directly.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Activity, ActivityType, BestEffort, Goal, GoalType, Lap, PrDistanceKey, Settings, StreamPoint } from '../lib/types'
import { pointsToStream, type StoredPoints } from '../../supabase/functions/_shared/streams.ts'
export { dedupeKey, pointsToStream, streamToPoints, type StoredPoints } from '../../supabase/functions/_shared/streams.ts'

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

// ---------- Garmin sync ----------

export interface SyncStateRow {
  backfill_done: boolean
  total_imported: number
  last_success_at: string | null
}

export async function fetchSyncState(sb: SupabaseClient): Promise<SyncStateRow | null> {
  const { data, error } = await sb.from('rdd_sync_state').select('backfill_done,total_imported,last_success_at').maybeSingle()
  if (error) return null // table not created yet (Phase 3 SQL not run)
  return data as SyncStateRow | null
}

export interface SyncCallResult {
  imported: number
  skipped: number
  summaryOnly: number
  done: boolean
  backfillDone: boolean
  totalImported: number
  message: string
}

/** One batch of the Garmin sync Edge Function. Throws with a readable message. */
export async function callGarminSync(sb: SupabaseClient): Promise<SyncCallResult> {
  const { data, error } = await sb.functions.invoke('rdd-garmin-sync', { body: { source: 'app' } })
  if (error) {
    let msg = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json()
        if (body?.error) msg = body.error
      } catch {
        /* not JSON */
      }
    }
    if (/failed to send|fetch|not found|404/i.test(msg) && !/Garmin/.test(msg))
      msg = 'The Garmin sync function is not reachable. Has it been deployed? (see README → Garmin sync)'
    throw new Error(msg)
  }
  return data as SyncCallResult
}
