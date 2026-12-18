// Import-time processing of full-resolution activity data.
// This runs once per activity when it is imported (Garmin sync or file upload):
//   1. exact best efforts for each PR distance (fastest continuous segment)
//   2. per-km laps when the device did not record laps
//   3. a thinned copy (~one point per 5 s) that is stored for charts and the map
// The full-resolution data is then discarded, which keeps the free database small.

import { PR_DISTANCES, type BestEffort, type Lap, type StreamPoint } from './types.ts'

/** Full-resolution samples as parallel arrays (seconds, cumulative metres, …). */
export interface FullStream {
  t: ArrayLike<number>
  d: ArrayLike<number>
  lat?: ArrayLike<number> | null
  lng?: ArrayLike<number> | null
  hr?: ArrayLike<number> | null
  ele?: ArrayLike<number> | null
  cad?: ArrayLike<number> | null
}

/** Fastest pace accepted as a real running segment (2:20 /km ≈ faster than world-record 1K pace). */
const MIN_VALID_PACE = 140
/** A gap longer than this between samples breaks a segment (pause / signal loss). */
const MAX_SAMPLE_GAP_S = 30

/**
 * Fastest time to cover `target` metres continuously.
 * Two-pointer sweep, O(n). The segment start is interpolated linearly between
 * samples so the result is for exactly `target` metres, not "at least".
 * Returns null if the activity is shorter than target or no valid segment exists.
 */
export function fastestSegment(t: ArrayLike<number>, d: ArrayLike<number>, target: number): number | null {
  const n = t.length
  if (n < 2 || d[n - 1] - d[0] < target) return null
  let best = Infinity
  let i = 0
  let lastBreak = 0 // index after the most recent large gap
  for (let j = 1; j < n; j++) {
    if (t[j] - t[j - 1] > MAX_SAMPLE_GAP_S) {
      lastBreak = j
      i = j
      continue
    }
    if (i < lastBreak) i = lastBreak
    const startDist = d[j] - target
    if (startDist < d[lastBreak]) continue
    while (i + 1 < j && d[i + 1] <= startDist) i++
    // interpolate the time at which startDist was reached, between i and i+1
    const d0 = d[i]
    const d1 = d[i + 1]
    const frac = d1 > d0 ? (startDist - d0) / (d1 - d0) : 0
    const tStart = t[i] + frac * (t[i + 1] - t[i])
    const elapsed = t[j] - tStart
    if (elapsed > 0 && elapsed < best && elapsed / (target / 1000) >= MIN_VALID_PACE) best = elapsed
  }
  return isFinite(best) ? best : null
}

export function computeBestEfforts(s: FullStream, opts: { outdoorGps: boolean }): BestEffort[] {
  const out: BestEffort[] = []
  for (const pr of PR_DISTANCES) {
    const sec = fastestSegment(s.t, s.d, pr.meters)
    if (sec != null) {
      out.push({
        key: pr.key,
        seconds: sec,
        verified: opts.outdoorGps,
        method: opts.outdoorGps ? 'segment' : 'indoor_segment',
      })
    }
  }
  return out
}

/** For activities with only summary data: an estimate from average pace. */
export function estimateBestEfforts(distanceMeters: number, durationSeconds: number): BestEffort[] {
  return PR_DISTANCES.filter((p) => distanceMeters >= p.meters).map((p) => ({
    key: p.key,
    seconds: durationSeconds * (p.meters / distanceMeters),
    verified: false,
    method: 'average_pace' as const,
  }))
}

/** Elevation gain with a small hysteresis threshold to ignore GPS/baro noise. */
export function elevationGain(ele: ArrayLike<number>, threshold = 2): number {
  if (!ele.length) return 0
  let gain = 0
  let ref = ele[0]
  for (let i = 1; i < ele.length; i++) {
    const diff = ele[i] - ref
    if (diff >= threshold) {
      gain += diff
      ref = ele[i]
    } else if (diff <= -threshold) {
      ref = ele[i]
    }
  }
  return gain
}

/** Auto-laps every `lapMeters` (Garmin default: 1 km). The last partial lap is kept. */
export function computeLaps(s: FullStream, lapMeters = 1000): Lap[] {
  const laps: Lap[] = []
  const n = s.t.length
  if (n < 2) return laps
  let startIdx = 0
  let next = lapMeters
  const push = (endIdx: number, endT: number, endD: number) => {
    const startT = laps.length ? laps.reduce((a, l) => a + l.durationSeconds, 0) + s.t[0] : s.t[0]
    const startD = laps.length ? laps.reduce((a, l) => a + l.distanceMeters, 0) + s.d[0] : s.d[0]
    let hrSum = 0
    let hrN = 0
    const eles: number[] = []
    for (let k = startIdx; k <= endIdx; k++) {
      if (s.hr && s.hr[k] > 0) {
        hrSum += s.hr[k]
        hrN++
      }
      if (s.ele) eles.push(s.ele[k])
    }
    laps.push({
      index: laps.length + 1,
      distanceMeters: endD - startD,
      durationSeconds: endT - startT,
      avgHeartRate: hrN ? Math.round(hrSum / hrN) : null,
      elevationGain: Math.round(elevationGain(eles)),
    })
    startIdx = endIdx
  }
  for (let j = 1; j < n; j++) {
    while (s.d[j] >= next) {
      const d0 = s.d[j - 1]
      const d1 = s.d[j]
      const frac = d1 > d0 ? (next - d0) / (d1 - d0) : 0
      const tCross = s.t[j - 1] + frac * (s.t[j] - s.t[j - 1])
      push(j, tCross, next)
      next += lapMeters
    }
  }
  const lastD = s.d[n - 1]
  const covered = laps.reduce((a, l) => a + l.distanceMeters, 0) + s.d[0]
  if (lastD - covered > 50) push(n - 1, s.t[n - 1], lastD)
  return laps
}

/** Keep roughly one point every `everySeconds`, always including first and last. */
export function thinStream(s: FullStream, everySeconds = 5): StreamPoint[] {
  const out: StreamPoint[] = []
  const n = s.t.length
  let nextT = -Infinity
  for (let i = 0; i < n; i++) {
    if (s.t[i] >= nextT || i === n - 1) {
      out.push({
        t: s.t[i],
        d: Math.round(s.d[i] * 10) / 10,
        lat: s.lat ? Math.round(s.lat[i] * 1e6) / 1e6 : null,
        lng: s.lng ? Math.round(s.lng[i] * 1e6) / 1e6 : null,
        hr: s.hr ? Math.round(s.hr[i]) : null,
        ele: s.ele ? Math.round(s.ele[i] * 10) / 10 : null,
        cad: s.cad ? Math.round(s.cad[i]) : null,
      })
      nextT = s.t[i] + everySeconds
    }
  }
  return out
}
