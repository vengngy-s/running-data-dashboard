// Running insights: short statements computed from real activity data only.
// No medical claims and no training prescriptions.

import { addDays, dayKey, formatDayKey, monthName, startOfIsoWeek, startOfMonth, todayKey, type DateRange } from './dates'
import { fmtKm, fmtPace, fmtDuration } from './format'
import { computePRs, filterByRange, groupByPeriod, summarize } from './stats'
import type { Activity } from './types'

export type InsightTone = 'positive' | 'negative' | 'neutral' | 'record'

export interface Insight {
  id: string
  tone: InsightTone
  title: string
  detail: string
}

const range = (start: string, end: string): DateRange => ({ preset: 'custom', start, end })

export function buildInsights(runs: Activity[], tz: string): Insight[] {
  const out: Insight[] = []
  if (!runs.length) return out
  const today = todayKey(tz)

  // Week over week (same elapsed days)
  const wStart = startOfIsoWeek(today)
  const elapsed = Math.round((Date.parse(today) - Date.parse(wStart)) / 86400000)
  const thisWeek = summarize(filterByRange(runs, range(wStart, today), tz))
  const lastWeekSame = summarize(filterByRange(runs, range(addDays(wStart, -7), addDays(wStart, -7 + elapsed)), tz))
  const lastWeekFull = summarize(filterByRange(runs, range(addDays(wStart, -7), addDays(wStart, -1)), tz))
  if (lastWeekSame.distance > 0 && thisWeek.distance > 0) {
    const pct = ((thisWeek.distance - lastWeekSame.distance) / lastWeekSame.distance) * 100
    if (Math.abs(pct) >= 5)
      out.push({
        id: 'wow',
        tone: pct > 0 ? 'positive' : 'negative',
        title: `Weekly distance ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(0)}%`,
        detail: `${fmtKm(thisWeek.distance)} km so far this week vs ${fmtKm(lastWeekSame.distance)} km by the same day last week.`,
      })
  }
  if (lastWeekFull.count > 0)
    out.push({
      id: 'lastweek',
      tone: 'neutral',
      title: `Last week: ${fmtKm(lastWeekFull.distance)} km in ${lastWeekFull.count} run${lastWeekFull.count > 1 ? 's' : ''}`,
      detail: `Total time ${fmtDuration(lastWeekFull.time)}, average pace ${fmtPace(lastWeekFull.avgPace)}.`,
    })

  // This month
  const mStart = startOfMonth(today)
  const thisMonth = summarize(filterByRange(runs, range(mStart, today), tz))
  if (thisMonth.count)
    out.push({
      id: 'month',
      tone: 'neutral',
      title: `${fmtKm(thisMonth.distance, 0)} km in ${monthName(Number(today.slice(5, 7)))} so far`,
      detail: `${thisMonth.count} runs, ${fmtDuration(thisMonth.time)} on your feet.`,
    })

  // Pace: last 90 days vs the 90 days before (easy-ish comparison on all runs)
  const r90 = summarize(filterByRange(runs, range(addDays(today, -89), today), tz))
  const p90 = summarize(filterByRange(runs, range(addDays(today, -179), addDays(today, -90)), tz))
  if (r90.avgPace && p90.avgPace && r90.count >= 5 && p90.count >= 5) {
    const diff = p90.avgPace - r90.avgPace
    if (Math.abs(diff) >= 3)
      out.push({
        id: 'pace90',
        tone: diff > 0 ? 'positive' : 'negative',
        title: `Average pace ${diff > 0 ? 'improved' : 'slowed'} by ${Math.round(Math.abs(diff))} s/km`,
        detail: `${fmtPace(r90.avgPace)} over the last 90 days vs ${fmtPace(p90.avgPace)} in the 90 days before.`,
      })
  }

  // Frequency trend over the last three full months
  const months = groupByPeriod(runs, 'month', tz, { fillTo: today })
  const full = months.filter((m) => m.key < today.slice(0, 7)).slice(-6)
  if (full.length === 6) {
    const recent = full.slice(3).reduce((a, m) => a + m.count, 0)
    const before = full.slice(0, 3).reduce((a, m) => a + m.count, 0)
    if (before > 0 && Math.abs(recent - before) / before >= 0.1)
      out.push({
        id: 'freq',
        tone: recent > before ? 'positive' : 'negative',
        title: `Running frequency ${recent > before ? 'increased' : 'decreased'} over the past three months`,
        detail: `${recent} runs in the last three full months vs ${before} in the three months before.`,
      })
  }

  // Longest run this year
  const yStart = today.slice(0, 4) + '-01-01'
  const year = summarize(filterByRange(runs, range(yStart, today), tz))
  if (year.longestActivity)
    out.push({
      id: 'longest',
      tone: 'neutral',
      title: `Longest run this year: ${fmtKm(year.longest)} km`,
      detail: `${year.longestActivity.name} on ${formatDayKey(dayKey(year.longestActivity.startTime, tz))}.`,
    })

  // Recent PRs (last 60 days)
  const cutoff = addDays(today, -60)
  for (const pr of computePRs(runs)) {
    if (pr.current && dayKey(pr.current.activity.startTime, tz) >= cutoff) {
      const prev = pr.previous
      out.push({
        id: 'pr-' + pr.key,
        tone: 'record',
        title: `New ${pr.label} personal record: ${fmtDuration(pr.current.seconds)}`,
        detail: prev
          ? `${fmtDuration(prev.seconds - pr.current.seconds)} faster than your previous best (${fmtDuration(prev.seconds)}).`
          : `Set during ${pr.current.activity.name}.`,
      })
    }
  }

  // Year over year distance to date
  const lyStart = `${Number(today.slice(0, 4)) - 1}-01-01`
  const lyEnd = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
  const ly = summarize(filterByRange(runs, range(lyStart, lyEnd), tz))
  if (ly.distance > 0 && year.distance > 0) {
    const pct = ((year.distance - ly.distance) / ly.distance) * 100
    out.push({
      id: 'yoy',
      tone: pct >= 0 ? 'positive' : 'negative',
      title: `${fmtKm(year.distance, 0)} km this year, ${pct >= 0 ? '+' : ''}${pct.toFixed(0)}% vs last year`,
      detail: `Last year by the same date you had ${fmtKm(ly.distance, 0)} km.`,
    })
  }

  return out
}
