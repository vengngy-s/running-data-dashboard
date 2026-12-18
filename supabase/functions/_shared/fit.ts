// FIT file → activity. Shared by the Garmin sync Edge Function (Deno) and,
// in Phase 4, by file import in the browser. Bare imports are mapped to npm
// packages by package.json (browser) and by deno.json (Edge Function).

import { Decoder, Stream } from '@garmin/fitsdk'
import { unzipSync } from 'fflate'
import { computeBestEfforts, computeLaps, elevationGain, estimateBestEfforts, thinStream, type FullStream } from './processing.ts'
import { RUNNING_TYPES, type ActivityType, type BestEffort, type Lap, type StreamPoint } from './types.ts'

const SEMICIRCLE_TO_DEG = 180 / 2 ** 31

export interface ParsedFit {
  startTime: string
  type: ActivityType
  sport: string | null
  subSport: string | null
  distanceMeters: number
  durationSeconds: number
  avgHeartRate: number | null
  maxHeartRate: number | null
  avgCadence: number | null // steps per minute for runs/walks, rpm for rides
  elevationGain: number | null
  calories: number | null
  hasGps: boolean
  full: FullStream | null
  deviceLaps: Lap[]
}

/** Garmin's download endpoint returns a ZIP; FIT files start with a header, ZIPs with "PK". */
export function extractFit(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes)
    const name = Object.keys(files).find((n) => n.toLowerCase().endsWith('.fit')) ?? Object.keys(files)[0]
    if (!name) throw new Error('The activity ZIP is empty')
    return files[name]
  }
  return bytes
}

export function mapActivityType(sport?: string | null, subSport?: string | null): ActivityType {
  const s = (sport ?? '').toLowerCase()
  const sub = (subSport ?? '').toLowerCase()
  if (s === 'running') {
    if (sub === 'trail') return 'trail_running'
    if (sub === 'treadmill' || sub === 'indoor_running' || sub === 'virtual_activity') return 'treadmill_running'
    if (sub === 'track') return 'track_running'
    return 'running'
  }
  if (s === 'walking' || s === 'hiking') return 'walking'
  if (s === 'cycling' || s === 'e_biking') return 'cycling'
  if (s === 'swimming') return 'swimming'
  return 'other'
}

type Rec = Record<string, unknown>
const n = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null)

export function parseFit(input: Uint8Array): ParsedFit {
  const bytes = extractFit(input)
  const decoder = new Decoder(Stream.fromByteArray(bytes))
  if (!decoder.isFIT()) throw new Error('Not a FIT file')
  const { messages, errors } = decoder.read({ convertDateTimesToDates: true, expandComponents: true, mergeHeartRates: true })
  if (errors?.length && !(messages.recordMesgs?.length || messages.sessionMesgs?.length)) {
    throw new Error(`FIT decode failed: ${String(errors[0])}`)
  }
  const session = (messages.sessionMesgs?.[0] ?? {}) as Rec
  const records = ((messages.recordMesgs ?? []) as Rec[]).filter((r) => r.timestamp instanceof Date)
  const type = mapActivityType(session.sport as string, session.subSport as string)
  const isStrideSport = RUNNING_TYPES.includes(type) || type === 'walking'

  // ---- full-resolution stream ----
  let full: FullStream | null = null
  let hasGps = false
  const withDist = records.filter((r) => n(r.distance) != null)
  if (withDist.length >= 2) {
    const t0 = (withDist[0].timestamp as Date).getTime()
    const len = withDist.length
    const t = new Float64Array(len)
    const d = new Float64Array(len)
    const lat = new Float64Array(len)
    const lng = new Float64Array(len)
    const hr = new Float64Array(len)
    const ele = new Float64Array(len)
    const cad = new Float64Array(len)
    let anyHr = false
    let anyEle = false
    let anyCad = false
    let lastLat = NaN
    let lastLng = NaN
    let lastEle = NaN
    let maxD = 0
    for (let i = 0; i < len; i++) {
      const r = withDist[i]
      t[i] = ((r.timestamp as Date).getTime() - t0) / 1000
      maxD = Math.max(maxD, n(r.distance)!) // distance never goes backwards
      d[i] = maxD
      const la = n(r.positionLat)
      const lo = n(r.positionLong)
      if (la != null && lo != null) {
        lastLat = la * SEMICIRCLE_TO_DEG
        lastLng = lo * SEMICIRCLE_TO_DEG
        hasGps = true
      }
      lat[i] = lastLat
      lng[i] = lastLng
      const h = n(r.heartRate)
      hr[i] = h ?? (i ? hr[i - 1] : 0)
      if (h != null) anyHr = true
      const e = n(r.enhancedAltitude) ?? n(r.altitude)
      if (e != null) {
        lastEle = e
        anyEle = true
      }
      ele[i] = lastEle
      const c = n(r.cadence)
      if (c != null) {
        anyCad = true
        cad[i] = isStrideSport ? (c + (n(r.fractionalCadence) ?? 0)) * 2 : c
      } else cad[i] = i ? cad[i - 1] : 0
    }
    // back-fill leading gaps (before the first GPS fix / altitude reading)
    const firstLat = lat.findIndex((v) => !isNaN(v))
    if (firstLat > 0) for (let i = 0; i < firstLat; i++) (lat[i] = lat[firstLat]), (lng[i] = lng[firstLat])
    const firstEle = ele.findIndex((v) => !isNaN(v))
    if (firstEle > 0) for (let i = 0; i < firstEle; i++) ele[i] = ele[firstEle]
    full = {
      t,
      d,
      lat: hasGps ? lat : null,
      lng: hasGps ? lng : null,
      hr: anyHr ? hr : null,
      ele: anyEle ? ele : null,
      cad: anyCad ? cad : null,
    }
  }

  // ---- summary (session first, stream as fallback) ----
  const lastT = full ? full.t[full.t.length - 1] : 0
  const lastD = full ? full.d[full.d.length - 1] : 0
  const avgCad = n(session.avgRunningCadence) ?? n(session.avgCadence)
  const startDate = (session.startTime as Date) ?? (records[0]?.timestamp as Date) ?? null
  if (!startDate) throw new Error('FIT file has no start time')

  const deviceLaps: Lap[] = ((messages.lapMesgs ?? []) as Rec[])
    .filter((l) => n(l.totalDistance) != null && n(l.totalTimerTime) != null)
    .map((l, i) => ({
      index: i + 1,
      distanceMeters: n(l.totalDistance)!,
      durationSeconds: n(l.totalTimerTime)!,
      avgHeartRate: n(l.avgHeartRate),
      elevationGain: Math.round(n(l.totalAscent) ?? 0),
    }))

  return {
    startTime: startDate.toISOString(),
    type,
    sport: (session.sport as string) ?? null,
    subSport: (session.subSport as string) ?? null,
    distanceMeters: n(session.totalDistance) ?? lastD,
    durationSeconds: n(session.totalTimerTime) ?? lastT,
    avgHeartRate: n(session.avgHeartRate),
    maxHeartRate: n(session.maxHeartRate),
    avgCadence: avgCad != null ? Math.round(isStrideSport ? (avgCad + (n(session.avgFractionalCadence) ?? 0)) * 2 : avgCad) : null,
    elevationGain: n(session.totalAscent) ?? (full?.ele ? Math.round(elevationGain(full.ele)) : null),
    calories: n(session.totalCalories),
    hasGps,
    full,
    deviceLaps,
  }
}

export interface ProcessedActivity {
  bestEfforts: BestEffort[]
  laps: Lap[]
  stream: StreamPoint[] | null
}

/** The import pipeline: exact PRs + laps from full detail, then a thinned copy to store. */
export function processParsed(p: ParsedFit): ProcessedActivity {
  const isRun = RUNNING_TYPES.includes(p.type)
  const outdoorGps = p.hasGps && p.type !== 'treadmill_running'
  const bestEfforts = !isRun
    ? []
    : p.full
      ? computeBestEfforts(p.full, { outdoorGps })
      : estimateBestEfforts(p.distanceMeters, p.durationSeconds)
  const laps = p.deviceLaps.length ? p.deviceLaps : p.full ? computeLaps(p.full, p.type === 'cycling' ? 5000 : 1000) : []
  return { bestEfforts, laps, stream: p.full ? thinStream(p.full, 5) : null }
}
