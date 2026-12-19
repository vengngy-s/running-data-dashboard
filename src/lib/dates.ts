// Timezone-aware calendar helpers.
// Every grouping (day, ISO week, month, quarter, year) is done on the *local*
// calendar date of the activity start in the configured timezone, expressed as a
// "YYYY-MM-DD" day key. Day keys compare correctly as strings.

const fmtCache = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string) {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    fmtCache.set(tz, f)
  }
  return f
}

export interface LocalParts {
  y: number
  m: number // 1-12
  d: number
  hh: number
  mm: number
}

export function localParts(iso: string | Date, tz: string): LocalParts {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  const parts = formatter(tz).formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return { y: get('year'), m: get('month'), d: get('day'), hh: get('hour') % 24, mm: get('minute') }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

export function dayKey(iso: string | Date, tz: string): string {
  const p = localParts(iso, tz)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

export function todayKey(tz: string): string {
  return dayKey(new Date(), tz)
}

/** Parse a day key into a UTC-midnight Date used only for calendar arithmetic. */
export function keyToUTC(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function utcToKey(dt: Date): string {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function addDays(key: string, n: number): string {
  const dt = keyToUTC(key)
  dt.setUTCDate(dt.getUTCDate() + n)
  return utcToKey(dt)
}

export function diffDays(a: string, b: string): number {
  return Math.round((keyToUTC(b).getTime() - keyToUTC(a).getTime()) / 86400000)
}

/** ISO weekday: Monday = 1 … Sunday = 7 */
export function isoWeekday(key: string): number {
  const wd = keyToUTC(key).getUTCDay()
  return wd === 0 ? 7 : wd
}

/** ISO 8601 week-numbering year and week. */
export function isoWeek(key: string): { year: number; week: number } {
  const dt = keyToUTC(key)
  // Thursday of the current week decides the ISO year.
  dt.setUTCDate(dt.getUTCDate() + 4 - isoWeekday(key))
  const year = dt.getUTCFullYear()
  const jan1 = Date.UTC(year, 0, 1)
  const week = Math.ceil(((dt.getTime() - jan1) / 86400000 + 1) / 7)
  return { year, week }
}

export function weekKey(key: string): string {
  const { year, week } = isoWeek(key)
  return `${year}-W${pad(week)}`
}
export function monthKey(key: string): string {
  return key.slice(0, 7)
}
export function quarterKey(key: string): string {
  const m = Number(key.slice(5, 7))
  return `${key.slice(0, 4)}-Q${Math.floor((m - 1) / 3) + 1}`
}
export function yearKey(key: string): string {
  return key.slice(0, 4)
}

export function startOfIsoWeek(key: string): string {
  return addDays(key, 1 - isoWeekday(key))
}
export function startOfMonth(key: string): string {
  return key.slice(0, 8) + '01'
}
export function startOfQuarter(key: string): string {
  const m = Number(key.slice(5, 7))
  const qm = Math.floor((m - 1) / 3) * 3 + 1
  return `${key.slice(0, 4)}-${pad(qm)}-01`
}
export function startOfYear(key: string): string {
  return `${key.slice(0, 4)}-01-01`
}
export function addMonths(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`
}
export function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

// ---------- Ranges ----------

export type RangePreset = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all' | 'custom'

export interface DateRange {
  preset: RangePreset
  start: string | null // inclusive day key, null = open
  end: string | null // inclusive day key, null = open
}

export const PRESET_LABEL: Record<RangePreset, string> = {
  today: 'Today',
  week: 'This Week',
  month: 'This Month',
  quarter: 'This Quarter',
  year: 'This Year',
  all: 'All Time',
  custom: 'Custom',
}

export function presetRange(preset: RangePreset, tz: string, custom?: { start: string; end: string }): DateRange {
  const today = todayKey(tz)
  switch (preset) {
    case 'today':
      return { preset, start: today, end: today }
    case 'week':
      return { preset, start: startOfIsoWeek(today), end: today }
    case 'month':
      return { preset, start: startOfMonth(today), end: today }
    case 'quarter':
      return { preset, start: startOfQuarter(today), end: today }
    case 'year':
      return { preset, start: startOfYear(today), end: today }
    case 'custom':
      return { preset, start: custom?.start ?? startOfMonth(today), end: custom?.end ?? today }
    default:
      return { preset: 'all', start: null, end: null }
  }
}

/**
 * The comparison window: the previous period, cut to the same number of elapsed
 * days, so "this month so far" is compared with "last month over the same days".
 */
export function previousRange(r: DateRange): DateRange | null {
  if (!r.start || !r.end) return null
  const elapsed = diffDays(r.start, r.end)
  let start: string
  switch (r.preset) {
    case 'today':
      start = addDays(r.start, -1) // yesterday
      break
    case 'week':
      start = addDays(r.start, -7)
      break
    case 'month':
      start = addMonths(r.start, -1)
      break
    case 'quarter':
      start = addMonths(r.start, -3)
      break
    case 'year':
      start = `${Number(r.start.slice(0, 4)) - 1}-01-01`
      break
    default:
      start = addDays(r.start, -(elapsed + 1))
  }
  return { preset: 'custom', start, end: addDays(start, elapsed) }
}

export function inRange(key: string, r: DateRange): boolean {
  return (!r.start || key >= r.start) && (!r.end || key <= r.end)
}

// ---------- Labels ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthName = (m: number) => MONTHS[m - 1]

export function formatDayKey(key: string, withYear = true): string {
  const [y, m, d] = key.split('-').map(Number)
  return withYear ? `${d} ${monthName(m)} ${y}` : `${d} ${monthName(m)}`
}

export function periodLabel(key: string): string {
  if (/^\d{4}-W\d{2}$/.test(key)) return `W${key.slice(6)} ${key.slice(2, 4)}`
  if (/^\d{4}-Q\d$/.test(key)) return `${key.slice(5)} ${key.slice(0, 4)}`
  if (/^\d{4}-\d{2}$/.test(key)) return `${monthName(Number(key.slice(5)))} ${key.slice(2, 4)}`
  return key
}

/** First day of an ISO week key "YYYY-Www". */
export function weekKeyStart(wk: string): string {
  const year = Number(wk.slice(0, 4))
  const week = Number(wk.slice(6))
  const jan4 = `${year}-01-04`
  return addDays(startOfIsoWeek(jan4), (week - 1) * 7)
}
