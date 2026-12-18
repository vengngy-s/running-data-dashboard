// Garmin → database sync, one batch per call.
//
// Garmin lists activities newest first. During the first (history) import each
// call continues from the saved offset, imports activities that aren't in the
// database yet and stops before the Edge Function's time/CPU limits. The app
// calls again until `done` is true. After that, syncs start at the newest
// activity, skip known ones and stop at the page that reaches `synced_through`
// (the newest activity stored when the previous sync finished).

import { estimateBestEfforts } from './processing.ts'
import { parseFit, processParsed } from './fit.ts'
import { GarminError, garminGmtToIso, mapGarminTypeKey, type GarminActivitySummary, type GarminApi } from './garmin.ts'
import { dedupeKey, streamToPoints } from './streams.ts'
import { RUNNING_TYPES } from './types.ts'

export interface SyncState {
  backfill_done: boolean
  backfill_offset: number
  total_imported: number
  /** Start time of the newest stored activity when the last sync finished. Everything older is complete. */
  synced_through: string | null
}

export interface ImportPayload {
  user_id: string
  garmin_activity_id: string
  dedupe_key: string
  activity_name: string
  activity_type: string
  start_time: string
  distance_meters: number
  duration_seconds: number
  average_heart_rate: number | null
  max_heart_rate: number | null
  average_cadence: number | null
  elevation_gain: number | null
  calories: number | null
  source: 'garmin'
  has_gps: boolean
  has_stream: boolean
  stream: { sample_interval_s: number; point_count: number; points: unknown } | null
  best_efforts: { distance_key: string; seconds: number; method: string; verified: boolean }[]
  laps: { lap_index: number; distance_meters: number; duration_seconds: number; average_heart_rate: number | null; elevation_gain: number | null }[]
}

export interface SyncRepo {
  getState(userId: string): Promise<SyncState>
  saveState(userId: string, s: SyncState & { last_success_at?: string }): Promise<void>
  knownGarminIds(userId: string, ids: string[]): Promise<Set<string>>
  latestGarminStart(userId: string): Promise<string | null>
  importActivity(p: ImportPayload): Promise<'inserted' | 'duplicate'>
  getCachedToken(userId: string): Promise<{ token: string; expiresAt: number } | null>
  saveToken(userId: string, token: string, expiresAt: number): Promise<void>
}

export interface SyncResult {
  imported: number
  skipped: number
  /** Runs whose FIT file failed; saved from the summary instead (no PR segments). */
  summaryOnly: number
  done: boolean
  backfillDone: boolean
  totalImported: number
  message: string
}

export interface SyncOptions {
  userId: string
  repo: SyncRepo
  garmin: GarminApi
  /** Stop starting new work after this many ms (Free plan wall clock is 150 s). */
  budgetMs?: number
  /** FIT files per call, to stay well under the 2 s CPU limit. */
  maxFiles?: number
  pageSize?: number
  /** Pause between Garmin downloads, to be polite. */
  pauseMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

const round = (v: number | null | undefined, digits = 0) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits)

export function summaryPayload(userId: string, a: GarminActivitySummary): ImportPayload | null {
  const start = garminGmtToIso(a.startTimeGMT)
  if (!start) return null
  const type = mapGarminTypeKey(a.activityType?.typeKey)
  const distance = Math.max(0, a.distance ?? 0)
  const duration = Math.max(0, a.duration ?? a.movingDuration ?? a.elapsedDuration ?? 0)
  const isRun = RUNNING_TYPES.includes(type)
  return {
    user_id: userId,
    garmin_activity_id: String(a.activityId),
    dedupe_key: dedupeKey(start, distance),
    activity_name: (a.activityName ?? '').trim() || 'Activity',
    activity_type: type,
    start_time: start,
    distance_meters: round(distance, 1)!,
    duration_seconds: round(duration, 1)!,
    average_heart_rate: round(a.averageHR),
    max_heart_rate: round(a.maxHR),
    average_cadence: round(a.averageRunningCadenceInStepsPerMinute ?? a.averageBikingCadenceInRevPerMinute),
    elevation_gain: round(a.elevationGain, 1),
    calories: round(a.calories),
    source: 'garmin',
    has_gps: !!a.hasPolyline,
    has_stream: false,
    stream: null,
    best_efforts: isRun && distance > 0 && duration > 0
      ? estimateBestEfforts(distance, duration).map((b) => ({ distance_key: b.key, seconds: round(b.seconds, 2)!, method: b.method, verified: b.verified }))
      : [],
    laps: [],
  }
}

/** Full import of a run from its FIT file. Garmin's summary keeps the name, start time and type. */
export function fitPayload(userId: string, a: GarminActivitySummary, fitBytes: Uint8Array): ImportPayload | null {
  const base = summaryPayload(userId, a)
  if (!base) return null
  const parsed = parseFit(fitBytes)
  const processed = processParsed({ ...parsed, type: base.activity_type as typeof parsed.type })
  const points = processed.stream ? streamToPoints(processed.stream) : null
  return {
    ...base,
    distance_meters: round(parsed.distanceMeters || base.distance_meters, 1)!,
    duration_seconds: round(parsed.durationSeconds || base.duration_seconds, 1)!,
    average_heart_rate: round(parsed.avgHeartRate) ?? base.average_heart_rate,
    max_heart_rate: round(parsed.maxHeartRate) ?? base.max_heart_rate,
    average_cadence: round(parsed.avgCadence) ?? base.average_cadence,
    elevation_gain: round(parsed.elevationGain, 1) ?? base.elevation_gain,
    calories: round(parsed.calories) ?? base.calories,
    has_gps: parsed.hasGps,
    has_stream: !!points,
    stream: points ? { sample_interval_s: 5, point_count: points.t.length, points } : null,
    best_efforts: processed.bestEfforts.map((b) => ({ distance_key: b.key, seconds: round(b.seconds, 2)!, method: b.method, verified: b.verified })),
    laps: processed.laps.map((l) => ({
      lap_index: l.index,
      distance_meters: round(l.distanceMeters, 1)!,
      duration_seconds: round(l.durationSeconds, 1)!,
      average_heart_rate: round(l.avgHeartRate),
      elevation_gain: round(l.elevationGain, 1),
    })),
  }
}

export async function syncOnce(o: SyncOptions): Promise<SyncResult> {
  const now = o.now ?? Date.now
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const started = now()
  const budget = o.budgetMs ?? 90_000
  const maxFiles = o.maxFiles ?? 12
  const pageSize = o.pageSize ?? 50
  const pauseMs = o.pauseMs ?? 250

  const state = await o.repo.getState(o.userId)
  let token = await o.repo.getCachedToken(o.userId)
  const ensureToken = async (force = false) => {
    if (!force && token && token.expiresAt - now() > 3600_000) return token.token
    token = await o.garmin.getToken()
    await o.repo.saveToken(o.userId, token.token, token.expiresAt)
    return token.token
  }
  /** Calls Garmin; on 401 gets a fresh token once and retries. */
  const withToken = async <T>(fn: (t: string) => Promise<T>): Promise<T> => {
    try {
      return await fn(await ensureToken())
    } catch (e) {
      if (e instanceof GarminError && e.status === 401) return fn(await ensureToken(true))
      throw e
    }
  }

  let offset = state.backfill_done ? 0 : state.backfill_offset
  let imported = 0
  let skipped = 0
  let summaryOnly = 0
  let files = 0
  let done = false
  let backfillDone = state.backfill_done

  const save = async (extra: Partial<SyncState> & { last_success_at?: string } = {}) =>
    o.repo.saveState(o.userId, {
      backfill_done: backfillDone,
      backfill_offset: backfillDone ? 0 : offset,
      total_imported: state.total_imported + imported,
      synced_through: state.synced_through,
      ...extra,
    })

  outer: while (true) {
    const page = await withToken((t) => o.garmin.search(t, offset, pageSize))
    if (!page.length) {
      backfillDone = true
      done = true
      break
    }
    const ids = page.map((a) => String(a.activityId))
    const known = await o.repo.knownGarminIds(o.userId, ids)
    const fresh = page.filter((a) => !known.has(String(a.activityId)))
    skipped += page.length - fresh.length

    for (const a of fresh) {
      const type = mapGarminTypeKey(a.activityType?.typeKey)
      const needsFile = RUNNING_TYPES.includes(type)
      if (now() - started > budget || (needsFile && files >= maxFiles)) {
        break outer
      }
      let payload: ImportPayload | null = null
      if (needsFile) {
        files++
        try {
          const bytes = await withToken((t) => o.garmin.download(t, String(a.activityId)))
          payload = fitPayload(o.userId, a, bytes)
        } catch (e) {
          if (e instanceof GarminError && (e.status === 401 || e.status === 403 || e.status === 429)) throw e
          payload = summaryPayload(o.userId, a) // keep going; PRs for this run are estimated
          summaryOnly++
        }
        await sleep(pauseMs)
      } else {
        payload = summaryPayload(o.userId, a)
      }
      if (!payload) {
        skipped++
        continue
      }
      const r = await o.repo.importActivity(payload)
      if (r === 'inserted') imported++
      else skipped++
    }

    offset += page.length
    const through = state.synced_through ? Date.parse(state.synced_through) : null
    if (state.backfill_done && through != null && page.some((a) => Date.parse(garminGmtToIso(a.startTimeGMT) ?? '') <= through)) {
      done = true // reached activities that were complete at the last sync
      break
    }
    if (page.length < pageSize) {
      backfillDone = true
      done = true
      break
    }
    if (!backfillDone) await save()
    if (now() - started > budget) break
  }

  // If we stopped early, the saved offset is the start of the current page;
  // the next call re-reads it and skips what was already imported.
  await save(done ? { last_success_at: new Date(now()).toISOString(), synced_through: (await o.repo.latestGarminStart(o.userId)) ?? state.synced_through } : {})
  const total = state.total_imported + imported
  const message = done
    ? imported
      ? `Imported ${imported} new ${imported === 1 ? 'activity' : 'activities'}.`
      : 'Everything is up to date.'
    : `Imported ${total.toLocaleString()} activities so far, continuing…`
  return { imported, skipped, summaryOnly, done, backfillDone, totalImported: total, message }
}
