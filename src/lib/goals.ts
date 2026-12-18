import { addDays, addMonths, diffDays, startOfIsoWeek, startOfMonth, startOfYear, todayKey } from './dates'
import { filterByRange, summarize } from './stats'
import type { Activity, Goal } from './types'

export interface GoalProgress {
  goal: Goal
  current: number // km or runs
  target: number
  pct: number
  periodLabel: string
  start: string
  end: string
  daysLeft: number
  /** Share of the period already elapsed, to show whether the goal is on pace. */
  elapsedPct: number
  unit: 'km' | 'runs'
}

export function goalProgress(goal: Goal, runs: Activity[], tz: string): GoalProgress {
  const today = todayKey(tz)
  let start: string
  let end: string
  let periodLabel: string
  if (goal.type.startsWith('weekly')) {
    start = startOfIsoWeek(today)
    end = addDays(start, 6)
    periodLabel = 'This week'
  } else if (goal.type.startsWith('monthly')) {
    start = startOfMonth(today)
    end = addDays(addMonths(start, 1), -1)
    periodLabel = 'This month'
  } else {
    start = startOfYear(today)
    end = `${today.slice(0, 4)}-12-31`
    periodLabel = 'This year'
  }
  const s = summarize(filterByRange(runs, { preset: 'custom', start, end: today }, tz))
  const isRuns = goal.type.endsWith('runs')
  const current = isRuns ? s.count : s.distance / 1000
  const total = diffDays(start, end) + 1
  const elapsed = diffDays(start, today) + 1
  return {
    goal,
    current,
    target: goal.target,
    pct: goal.target > 0 ? (current / goal.target) * 100 : 0,
    periodLabel,
    start,
    end,
    daysLeft: diffDays(today, end),
    elapsedPct: (elapsed / total) * 100,
    unit: isRuns ? 'runs' : 'km',
  }
}

export function goalMessage(p: GoalProgress): string {
  if (p.pct >= 100) return p.pct >= 120 ? 'Goal smashed. Outstanding consistency!' : 'Goal achieved. Great work!'
  const remaining = p.target - p.current
  const rem = p.unit === 'km' ? `${remaining.toFixed(1)} km` : `${Math.ceil(remaining)} run${Math.ceil(remaining) === 1 ? '' : 's'}`
  if (p.pct >= p.elapsedPct) return `On pace. ${rem} to go with ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left.`
  return `${rem} to go with ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left.`
}
