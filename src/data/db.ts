// Supabase data access. Maps between database rows (snake_case, rdd_ tables)
// and the app's domain types. Pages never call Supabase directly.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Activity, ActivityType, BestEffort, Goal, GoalType, Lap, PrDistanceKey, Settings, StreamPoint } from '../lib/types'
import { supabaseUrl } from '../lib/supabase'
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

/**
 * Garmin's Cloudflare protection rejects requests from most cloud regions (it
 * answers 500). In testing only us-east-1 got through, so the function is run
 * there, with other regions as a fallback if that ever changes.
 */
export const SYNC_REGIONS = ['us-east-1', 'us-east-2', 'us-west-2', 'ca-central-1', 'eu-west-1', 'ap-southeast-1']
let workingRegion: string | null = null

async function invokeSync(sb: SupabaseClient, region: string): Promise<SyncCallResult> {
  const { data: sess } = await sb.auth.getSession()
  const token = sess.session?.access_token
  if (!token) throw new Error('Please sign in again.')
  const base = supabaseUrl
  if (!base) throw new Error('Supabase is not configured.')
  let res: Response
  try {
    res = await fetch(`${base}/functions/v1/rdd-garmin-sync?forceFunctionRegion=${region}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'app' }),
    })
  } catch {
    throw new Error('The Garmin sync function is not reachable. Check your connection, or whether it has been deployed (see README → Garmin sync).')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 404) throw new Error('The Garmin sync function is not deployed yet (see README → Garmin sync).')
    throw new Error(body?.error ?? `The sync function returned ${res.status}.`)
  }
  return body as SyncCallResult
}

/** One batch of the Garmin sync Edge Function. Throws with a readable message. */
export async function callGarminSync(sb: SupabaseClient): Promise<SyncCallResult> {
  const order = workingRegion ? [workingRegion, ...SYNC_REGIONS.filter((r) => r !== workingRegion)] : SYNC_REGIONS
  let last: Error | null = null
  for (const region of order) {
    try {
      const r = await invokeSync(sb, region)
      workingRegion = region
      return r
    } catch (e) {
      last = e as Error
      // Only a Garmin server error means "this region is blocked"; anything else is a real error.
      if (!/Garmin had a server error/.test(last.message)) throw last
    }
  }
  throw new Error(`${last?.message ?? 'Sync failed.'} (tried regions: ${order.join(', ')})`)
}

// ---------- View-only share links (one per activity) ----------

const SHARE_SETUP_HINT = 'Sharing is not set up yet: run supabase/migrations/003_activity_share_links.sql in Supabase → SQL Editor.'

function shareError(e: { code?: string; message?: string }) {
  // 42P01 = table missing, PGRST202/PGRST205 = function/table not in the API schema cache
  if (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205' || /rdd_activity_shares|rdd_shared_activity/.test(e.message ?? '')) return new Error(SHARE_SETUP_HINT)
  return new Error(e.message ?? 'Something went wrong.')
}

export async function fetchShareToken(sb: SupabaseClient, activityId: string): Promise<string | null> {
  const { data, error } = await sb.from('rdd_activity_shares').select('token').eq('activity_id', activityId).maybeSingle()
  if (error) throw shareError(error)
  return (data as { token: string } | null)?.token ?? null
}

export async function createShare(sb: SupabaseClient, activityId: string): Promise<string> {
  const { data, error } = await sb.from('rdd_activity_shares').insert({ activity_id: activityId }).select('token').single()
  if (error) {
    if (error.code === '23505') {
      const existing = await fetchShareToken(sb, activityId) // already shared, e.g. from another device
      if (existing) return existing
    }
    throw shareError(error)
  }
  return (data as { token: string }).token
}

export async function deleteShare(sb: SupabaseClient, activityId: string) {
  const { error } = await sb.from('rdd_activity_shares').delete().eq('activity_id', activityId)
  if (error) throw shareError(error)
}

export interface SharedActivity {
  activity: Activity
  points: StreamPoint[] | null
  athlete: string | null
  timezone: string
  prsSet: { key: PrDistanceKey; seconds: number; previous: number | null; current: boolean }[]
}

/** What a viewer with the link gets. null = the link is wrong or sharing was turned off. */
export async function fetchSharedActivity(sb: SupabaseClient, token: string): Promise<SharedActivity | null> {
  const { data, error } = await sb.rpc('rdd_shared_activity', { p_token: token })
  if (error) throw shareError(error)
  if (!data) return null
  const d = data as {
    activity: ActivityRow
    points: StoredPoints | null
    athlete: string | null
    timezone: string
    prs_set: { distance_key: PrDistanceKey; seconds: number | string; previous: number | string | null; current: boolean }[]
  }
  return {
    activity: rowToActivity(d.activity),
    points: d.points ? pointsToStream(d.points) : null,
    athlete: d.athlete,
    timezone: d.timezone,
    prsSet: (d.prs_set ?? []).map((p) => ({ key: p.distance_key, seconds: Number(p.seconds), previous: num(p.previous), current: p.current })),
  }
}
