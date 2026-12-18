// All analytics are pure functions over the activity list, so the same code
// works for sample data now and Supabase data later.

import {
  addDays,
  addMonths,
  dayKey,
  inRange,
  monthKey,
  quarterKey,
  weekKey,
  weekKeyStart,
  yearKey,
  type DateRange,
} from './dates'
import { PR_DISTANCES, type Activity, type ActivityType, type BestEffort, type PrDistanceKey } from './types'

export type Period = 'week' | 'month' | 'quarter' | 'year'

export function filterByTypes(acts: Activity[], types: ActivityType[]): Activity[] {
  const set = new Set(types)
  return acts.filter((a) => set.has(a.type) && a.distanceMeters > 0 && a.durationSeconds > 0)
}

export function filterByRange(acts: Activity[], r: DateRange, tz: string): Activity[] {
  if (!r.start && !r.end) return acts
  return acts.filter((a) => inRange(dayKey(a.startTime, tz), r))
}

export interface Summary {
  distance: number // m
  count: number
  time: number // s
  avgPace: number | null // s/km, total time / total distance
  avgDistance: number // m
  elevation: number // m
  longest: number // m
  longestActivity: Activity | null
  avgHr: number | null // duration-weighted over activities with HR
}

export function summarize(acts: Activity[]): Summary {
  let distance = 0
  let time = 0
  let elevation = 0
  let longest = 0
  let longestActivity: Activity | null = null
  let hrSum = 0
  let hrTime = 0
  for (const a of acts) {
    distance += a.distanceMeters
    time += a.durationSeconds
    elevation += a.elevationGain ?? 0
    if (a.distanceMeters > longest) {
      longest = a.distanceMeters
      longestActivity = a
    }
    if (a.avgHeartRate) {
      hrSum += a.avgHeartRate * a.durationSeconds
      hrTime += a.durationSeconds
    }
  }
  return {
    distance,
    count: acts.length,
    time,
    avgPace: distance > 0 ? time / (distance / 1000) : null,
    avgDistance: acts.length ? distance / acts.length : 0,
    elevation,
    longest,
    longestActivity,
    avgHr: hrTime ? hrSum / hrTime : null,
  }
}

export function periodKeyOf(day: string, period: Period): string {
  switch (period) {
    case 'week':
      return weekKey(day)
    case 'month':
      return monthKey(day)
    case 'quarter':
      return quarterKey(day)
    default:
      return yearKey(day)
  }
}

/** Next period key, used to fill empty periods so charts have a continuous axis. */
function nextPeriodKey(key: string, period: Period): string {
  switch (period) {
    case 'week':
      return weekKey(addDays(weekKeyStart(key), 7))
    case 'month':
      return addMonths(key + '-01', 1).slice(0, 7)
    case 'quarter': {
      const y = Number(key.slice(0, 4))
      const q = Number(key.slice(6))
      return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`
    }
    default:
      return String(Number(key) + 1)
  }
}

export interface PeriodRow {
  key: string
  distance: number // m
  count: number
  time: number // s
  elevation: number
  avgPace: number | null
  avgHr: number | null
  avgDistance: number
  longest: number
  changePct: number | null // distance change vs previous period
}

export function groupByPeriod(acts: Activity[], period: Period, tz: string, opts: { fillTo?: string } = {}): PeriodRow[] {
  const buckets = new Map<string, Activity[]>()
  for (const a of acts) {
    const k = periodKeyOf(dayKey(a.startTime, tz), period)
    const b = buckets.get(k)
    if (b) b.push(a)
    else buckets.set(k, [a])
  }
  if (!buckets.size) return []
  const keys = [...buckets.keys()].sort()
  const last = opts.fillTo ? periodKeyOf(opts.fillTo, period) : keys[keys.length - 1]
  const rows: PeriodRow[] = []
  let k = keys[0]
  let guard = 0
  while (k <= last && guard++ < 2000) {
    const s = summarize(buckets.get(k) ?? [])
    const prev = rows[rows.length - 1]
    rows.push({
      key: k,
      distance: s.distance,
      count: s.count,
      time: s.time,
      elevation: s.elevation,
      avgPace: s.avgPace,
      avgHr: s.avgHr,
      avgDistance: s.avgDistance,
      longest: s.longest,
      changePct: prev && prev.distance > 0 ? ((s.distance - prev.distance) / prev.distance) * 100 : null,
    })
    k = nextPeriodKey(k, period)
  }
  return rows
}

export function groupByDay(acts: Activity[], tz: string): Map<string, Activity[]> {
  const m = new Map<string, Activity[]>()
  for (const a of acts) {
    const k = dayKey(a.startTime, tz)
    const b = m.get(k)
    if (b) b.push(a)
    else m.set(k, [a])
  }
  return m
}

/** Longest run of consecutive calendar days with at least one activity. */
export function streaks(acts: Activity[], tz: string, today: string): { longest: number; longestEnd: string | null; current: number } {
  const days = [...groupByDay(acts, tz).keys()].sort()
  let longest = 0
  let longestEnd: string | null = null
  let run = 0
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && addDays(days[i - 1], 1) === days[i] ? run + 1 : 1
    if (run > longest) {
      longest = run
      longestEnd = days[i]
    }
  }
  const set = new Set(days)
  let current = 0
  let cursor = set.has(today) ? today : addDays(today, -1)
  while (set.has(cursor)) {
    current++
    cursor = addDays(cursor, -1)
  }
  return { longest, longestEnd, current }
}

// ---------- Personal records ----------

export interface PrEntry {
  seconds: number
  activity: Activity
  verified: boolean
  method: BestEffort['method']
}

export interface PrResult {
  key: PrDistanceKey
  label: string
  meters: number
  current: PrEntry | null
  previous: PrEntry | null
  /** Records in the order they were set (oldest first). */
  history: PrEntry[]
}

/**
 * Verified records (fastest GPS segment) take priority. Estimates are shown only
 * when no verified effort exists for that distance, and are always flagged.
 */
export function computePRs(acts: Activity[]): PrResult[] {
  const chrono = [...acts].sort((a, b) => a.startTime.localeCompare(b.startTime))
  return PR_DISTANCES.map((pr) => {
    const verified: PrEntry[] = []
    const estimated: PrEntry[] = []
    for (const a of chrono) {
      const be = a.bestEfforts.find((b) => b.key === pr.key)
      if (!be) continue
      const entry = { seconds: be.seconds, activity: a, verified: be.verified, method: be.method }
      ;(be.verified ? verified : estimated).push(entry)
    }
    const pool = verified.length ? verified : estimated
    const history: PrEntry[] = []
    for (const e of pool) {
      if (!history.length || e.seconds < history[history.length - 1].seconds) history.push(e)
    }
    return {
      key: pr.key,
      label: pr.label,
      meters: pr.meters,
      current: history[history.length - 1] ?? null,
      previous: history[history.length - 2] ?? null,
      history,
    }
  })
}

export interface OtherRecords {
  longestRun: Activity | null
  fastestPace: { activity: Activity; pace: number } | null
  mostElevation: Activity | null
  bestWeek: { key: string; distance: number } | null
  bestMonth: { key: string; distance: number } | null
  mostRunsMonth: { key: string; count: number } | null
  longestStreak: { days: number; end: string | null }
}

/** Fastest average pace only counts runs of at least 3 km, so a short jog doesn't win. */
const FASTEST_PACE_MIN_M = 3000

export function otherRecords(acts: Activity[], tz: string, today: string): OtherRecords {
  let longestRun: Activity | null = null
  let fastest: { activity: Activity; pace: number } | null = null
  let mostElevation: Activity | null = null
  for (const a of acts) {
    if (!longestRun || a.distanceMeters > longestRun.distanceMeters) longestRun = a
    if (a.distanceMeters >= FASTEST_PACE_MIN_M) {
      const pace = a.durationSeconds / (a.distanceMeters / 1000)
      if (!fastest || pace < fastest.pace) fastest = { activity: a, pace }
    }
    if ((a.elevationGain ?? 0) > (mostElevation?.elevationGain ?? -1)) mostElevation = a
  }
  const weeks = groupByPeriod(acts, 'week', tz)
  const months = groupByPeriod(acts, 'month', tz)
  const bestWeek = weeks.reduce<PeriodRow | null>((b, r) => (!b || r.distance > b.distance ? r : b), null)
  const bestMonth = months.reduce<PeriodRow | null>((b, r) => (!b || r.distance > b.distance ? r : b), null)
  const mostRuns = months.reduce<PeriodRow | null>((b, r) => (!b || r.count > b.count ? r : b), null)
  const st = streaks(acts, tz, today)
  return {
    longestRun,
    fastestPace: fastest,
    mostElevation,
    bestWeek: bestWeek ? { key: bestWeek.key, distance: bestWeek.distance } : null,
    bestMonth: bestMonth ? { key: bestMonth.key, distance: bestMonth.distance } : null,
    mostRunsMonth: mostRuns ? { key: mostRuns.key, count: mostRuns.count } : null,
    longestStreak: { days: st.longest, end: st.longestEnd },
  }
}

// ---------- Distributions ----------

export function histogram(values: number[], binSize: number, min?: number, max?: number) {
  if (!values.length) return []
  const lo = min ?? Math.floor(Math.min(...values) / binSize) * binSize
  const hi = max ?? Math.ceil(Math.max(...values) / binSize) * binSize
  const bins: { from: number; to: number; count: number }[] = []
  for (let b = lo; b < hi; b += binSize) bins.push({ from: b, to: b + binSize, count: 0 })
  for (const v of values) {
    const idx = Math.min(bins.length - 1, Math.max(0, Math.floor((v - lo) / binSize)))
    if (bins[idx]) bins[idx].count++
  }
  return bins
}

export function stdev(values: number[]): number {
  if (values.length < 2) return 0
  const m = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1))
}

/** Least-squares slope per index step; used for "is this trending up or down". */
export function slope(values: number[]): number {
  const n = values.length
  if (n < 2) return 0
  const mx = (n - 1) / 2
  const my = values.reduce((a, b) => a + b, 0) / n
  let num = 0
  let den = 0
  values.forEach((v, i) => {
    num += (i - mx) * (v - my)
    den += (i - mx) ** 2
  })
  return den ? num / den : 0
}
