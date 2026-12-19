import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Footprints } from 'lucide-react'
import { useAppData } from '../data/store'
import { Card, PageHeader } from '../components/ui'
import { addDays, addMonths, daysInMonth, formatDayKey, isoWeekday, monthName, startOfIsoWeek, todayKey } from '../lib/dates'
import { fmtDuration, fmtKm, fmtPace } from '../lib/format'
import { groupByDay, summarize } from '../lib/stats'
import { ACTIVITY_TYPE_LABEL } from '../lib/types'

// Sequential orange ramp for the dark surface: empty -> long run.
const RAMP = [0, 1, 2, 3, 4, 5].map((i) => `var(--color-heat-${i})`)
const STOPS = [0, 5, 10, 15, 21] // km thresholds
function level(km: number) {
  if (km <= 0) return 0
  let l = 1
  for (let i = 1; i < STOPS.length; i++) if (km >= STOPS[i]) l = i + 1
  return Math.min(l, RAMP.length - 1)
}
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function CalendarPage() {
  const { runs, settings } = useAppData()
  const tz = settings.timezone
  const today = todayKey(tz)
  const [month, setMonth] = useState(today.slice(0, 8) + '01')
  const [selected, setSelected] = useState<string>(today)
  const byDay = useMemo(() => groupByDay(runs, tz), [runs, tz])

  const firstCell = startOfIsoWeek(month)
  const dim = daysInMonth(month)
  const lastDay = month.slice(0, 8) + String(dim).padStart(2, '0')
  const cells: string[] = []
  for (let k = firstCell; k <= addDays(lastDay, 7 - isoWeekday(lastDay)); k = addDays(k, 1)) cells.push(k)

  const monthActs = cells.filter((k) => k.startsWith(month.slice(0, 7))).flatMap((k) => byDay.get(k) ?? [])
  const ms = summarize(monthActs)
  const activeDays = cells.filter((k) => k.startsWith(month.slice(0, 7)) && byDay.has(k)).length
  const dayActs = byDay.get(selected) ?? []

  // Year heatmap: last 53 ISO weeks ending this week
  const heatStart = addDays(startOfIsoWeek(today), -52 * 7)
  const weeks: string[][] = []
  for (let w = 0; w < 53; w++) weeks.push(Array.from({ length: 7 }, (_, d) => addDays(heatStart, w * 7 + d)))

  const kmOf = (k: string) => (byDay.get(k) ?? []).reduce((a, x) => a + x.distanceMeters, 0) / 1000

  return (
    <div>
      <PageHeader title="Running Calendar" subtitle="Colour intensity shows daily distance." />

      <Card title="Last 12 months" subtitle="Each square is a day">
        <div className="overflow-x-auto">
          <div className="inline-flex gap-[3px]">
            {weeks.map((w, i) => (
              <div key={i} className="flex flex-col gap-[3px]">
                {w.map((k) => {
                  const v = kmOf(k)
                  const future = k > today
                  return (
                    <button
                      key={k}
                      title={`${formatDayKey(k)}: ${v ? v.toFixed(1) + ' km' : 'rest'}`}
                      aria-label={`${formatDayKey(k)}: ${v ? v.toFixed(1) + ' km' : 'no run'}`}
                      disabled={future}
                      onClick={() => {
                        setSelected(k)
                        setMonth(k.slice(0, 8) + '01')
                      }}
                      className={`h-3 w-3 rounded-[3px] ${selected === k ? 'ring-1 ring-ink' : ''}`}
                      style={{ background: future ? 'transparent' : RAMP[level(v)] }}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <Legend />
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button className="btn px-2" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <h2 className="min-w-36 text-center text-base font-semibold">
                {monthName(Number(month.slice(5, 7)))} {month.slice(0, 4)}
              </h2>
              <button className="btn px-2" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
              <button className="btn ml-1" onClick={() => { setMonth(today.slice(0, 8) + '01'); setSelected(today) }}>
                Today
              </button>
            </div>
            <div className="flex gap-5 text-sm tabular">
              <span>
                <span className="font-semibold">{fmtKm(ms.distance)}</span> <span className="text-ink-3">km</span>
              </span>
              <span>
                <span className="font-semibold">{ms.count}</span> <span className="text-ink-3">runs</span>
              </span>
              <span>
                <span className="font-semibold">{activeDays}</span> <span className="text-ink-3">active days</span>
              </span>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase text-ink-3">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((k) => {
              const inMonth = k.startsWith(month.slice(0, 7))
              const list = byDay.get(k) ?? []
              const v = list.reduce((a, x) => a + x.distanceMeters, 0) / 1000
              const lv = level(v)
              return (
                <button
                  key={k}
                  onClick={() => setSelected(k)}
                  className={`flex aspect-square flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-colors sm:aspect-[1.25] sm:p-2 ${selected === k ? 'border-accent' : 'border-transparent hover:border-line'} ${inMonth ? '' : 'opacity-35'}`}
                  style={{ background: lv ? RAMP[lv] : 'var(--color-heat-empty)' }}
                  aria-label={`${formatDayKey(k)}: ${list.length ? `${v.toFixed(1)} km, ${list.length} run${list.length > 1 ? 's' : ''}` : 'no run'}`}
                >
                  <span className={`text-[11px] tabular sm:text-xs ${k === today ? 'rounded bg-ink px-1 font-semibold text-bg' : lv >= 3 ? 'text-white' : 'text-ink-2'}`}>{Number(k.slice(8))}</span>
                  {list.length > 0 && (
                    <span className="w-full">
                      <span className={`block text-[11px] font-semibold leading-tight tabular sm:text-sm ${lv >= 3 ? 'text-white' : 'text-ink'}`}>{v.toFixed(1)}</span>
                      <span className={`hidden text-[10px] sm:block ${lv >= 3 ? 'text-white/75' : 'text-ink-2'}`}>
                        {list.length > 1 ? `${list.length} runs` : 'km'}
                      </span>
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <Legend />
        </Card>

        <Card title={formatDayKey(selected)} subtitle={dayActs.length ? `${dayActs.length} run${dayActs.length > 1 ? 's' : ''} · ${fmtKm(dayActs.reduce((a, x) => a + x.distanceMeters, 0), 2)} km` : 'Rest day'}>
          {dayActs.length === 0 ? (
            <p className="text-sm text-ink-3">No runs recorded on this day.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {dayActs.map((a) => (
                <li key={a.id}>
                  <Link to={`/activities/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-panel-2/60 p-3 hover:border-line-strong">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Footprints size={17} aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{a.name}</div>
                      <div className="text-xs text-ink-3">{ACTIVITY_TYPE_LABEL[a.type]}</div>
                    </div>
                    <div className="text-right text-xs tabular text-ink-2">
                      <div className="text-sm font-semibold text-ink">{fmtKm(a.distanceMeters, 2)} km</div>
                      {fmtDuration(a.durationSeconds)} · {fmtPace(a.durationSeconds / (a.distanceMeters / 1000))}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

function Legend() {
  const labels = ['Rest', '< 5', '5–10', '10–15', '15–21', '21+ km']
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-3">
      {RAMP.map((c, i) => (
        <span key={c} className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: c }} />
          {labels[i]}
        </span>
      ))}
    </div>
  )
}
