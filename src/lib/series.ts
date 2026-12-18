import { addDays, dayKey, diffDays, formatDayKey, periodLabel, todayKey, type DateRange } from './dates'
import { groupByDay, groupByPeriod, type Period } from './stats'
import type { Activity } from './types'

export interface SeriesPoint {
  key: string
  label: string
  km: number
  runs: number
  hours: number
}

/** Distance over a date range with automatic granularity (day / ISO week / month). */
export function rangeSeries(runs: Activity[], range: DateRange, tz: string): { points: SeriesPoint[]; granularity: 'day' | Period } {
  const today = todayKey(tz)
  const start = range.start ?? (runs.length ? runs.map((a) => dayKey(a.startTime, tz)).sort()[0] : today)
  const end = range.end ?? today
  const span = diffDays(start, end) + 1
  if (span <= 45) {
    const byDay = groupByDay(runs, tz)
    const points: SeriesPoint[] = []
    for (let k = start; k <= end; k = addDays(k, 1)) {
      const list = byDay.get(k) ?? []
      points.push({
        key: k,
        label: formatDayKey(k, false),
        km: list.reduce((a, x) => a + x.distanceMeters, 0) / 1000,
        runs: list.length,
        hours: list.reduce((a, x) => a + x.durationSeconds, 0) / 3600,
      })
    }
    return { points, granularity: 'day' }
  }
  const period: Period = span <= 400 ? 'week' : 'month'
  const rows = groupByPeriod(runs, period, tz, { fillTo: end })
  return {
    granularity: period,
    points: rows.map((r) => ({ key: r.key, label: periodLabel(r.key), km: r.distance / 1000, runs: r.count, hours: r.time / 3600 })),
  }
}
