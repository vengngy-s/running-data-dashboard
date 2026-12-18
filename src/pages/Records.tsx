import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarDays, Flame, Gauge, Mountain, Route, ShieldCheck, TrendingUp, Trophy, Repeat } from 'lucide-react'
import { useAppData } from '../data/store'
import { Badge, Card, COLORS, Empty, PageHeader, TipBox } from '../components/ui'
import { dayKey, formatDayKey, periodLabel, todayKey } from '../lib/dates'
import { fmtDuration, fmtKm, fmtNum, fmtPace } from '../lib/format'
import { computePRs, otherRecords, type PrEntry } from '../lib/stats'
import type { PrDistanceKey } from '../lib/types'

function Status({ e }: { e: PrEntry }) {
  if (e.verified)
    return (
      <Badge tone="good">
        <ShieldCheck size={12} aria-hidden /> Verified segment
      </Badge>
    )
  return <Badge tone="warn">{e.method === 'indoor_segment' ? 'Estimated · indoor' : 'Estimated · avg pace'}</Badge>
}

export default function Records() {
  const { runs, settings } = useAppData()
  const tz = settings.timezone
  const prs = useMemo(() => computePRs(runs), [runs])
  const other = useMemo(() => otherRecords(runs, tz, todayKey(tz)), [runs, tz])
  const [sel, setSel] = useState<PrDistanceKey>('5k')
  const selected = prs.find((p) => p.key === sel)!
  const history = selected.history.map((h) => {
    const date = dayKey(h.activity.startTime, tz)
    return { date, ts: Date.parse(date), seconds: h.seconds, name: h.activity.name }
  })

  const date = (iso: string) => formatDayKey(dayKey(iso, tz))

  return (
    <div>
      <PageHeader title="Personal Records" subtitle="Distance records use the fastest continuous segment found in each run's full GPS track, not a run's average pace." />

      <Card title="Distance records" subtitle="Click a row to see how the record progressed">
        {/* Mobile list */}
        <ul className="flex flex-col divide-y divide-line md:hidden">
          {prs.map((p) => (
            <li key={p.key} onClick={() => setSel(p.key)} className={`-mx-2 cursor-pointer rounded-lg px-2 py-3 ${sel === p.key ? 'bg-accent-soft/50' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Trophy size={15} className={p.current?.verified ? 'text-accent' : 'text-ink-3'} aria-hidden />
                  {p.label}
                </span>
                <span className="text-lg font-semibold tabular">{p.current ? fmtDuration(p.current.seconds) : '–'}</span>
              </div>
              {p.current && (
                <>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-3">
                    <span className="truncate">
                      {p.current.activity.name} · {date(p.current.activity.startTime)}
                    </span>
                    <span className="shrink-0 tabular">{fmtPace(p.current.seconds / (p.meters / 1000))}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                    <Status e={p.current} />
                    {p.previous ? (
                      <span className="tabular text-ink-2">
                        prev {fmtDuration(p.previous.seconds)} · <span className="text-[#4ade80]">−{fmtDuration(p.previous.seconds - p.current.seconds)}</span>
                      </span>
                    ) : (
                      <span className="text-ink-3">first record</span>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="-mx-4 hidden overflow-x-auto sm:mx-0 md:block">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                <th className="px-4 py-2 font-medium sm:px-2">Distance</th>
                <th className="px-2 py-2 font-medium">Record</th>
                <th className="px-2 py-2 font-medium">Pace</th>
                <th className="px-2 py-2 font-medium">Date</th>
                <th className="px-2 py-2 font-medium">Activity</th>
                <th className="px-2 py-2 font-medium">Previous</th>
                <th className="px-2 py-2 font-medium">Improvement</th>
                <th className="px-4 py-2 font-medium sm:px-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {prs.map((p) => (
                <tr key={p.key} onClick={() => setSel(p.key)} className={`cursor-pointer border-b border-line/60 tabular last:border-0 ${sel === p.key ? 'bg-accent-soft/50' : 'hover:bg-panel-2'}`}>
                  <td className="px-4 py-3 font-medium sm:px-2">
                    <span className="flex items-center gap-2">
                      <Trophy size={15} className={p.current?.verified ? 'text-accent' : 'text-ink-3'} aria-hidden />
                      {p.label}
                    </span>
                  </td>
                  {p.current ? (
                    <>
                      <td className="px-2 py-3 text-base font-semibold">{fmtDuration(p.current.seconds)}</td>
                      <td className="px-2 py-3 text-ink-2">{fmtPace(p.current.seconds / (p.meters / 1000))}</td>
                      <td className="px-2 py-3 text-ink-2">{date(p.current.activity.startTime)}</td>
                      <td className="max-w-[200px] truncate px-2 py-3">
                        <Link to={`/activities/${p.current.activity.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">
                          {p.current.activity.name}
                        </Link>
                      </td>
                      <td className="px-2 py-3 text-ink-2">{p.previous ? `${fmtDuration(p.previous.seconds)} · ${date(p.previous.activity.startTime)}` : '–'}</td>
                      <td className="px-2 py-3">{p.previous ? <span className="text-[#4ade80]">−{fmtDuration(p.previous.seconds - p.current.seconds)}</span> : <span className="text-ink-3">first record</span>}</td>
                      <td className="px-4 py-3 sm:px-2">
                        <Status e={p.current} />
                      </td>
                    </>
                  ) : (
                    <td colSpan={7} className="px-2 py-3 text-ink-3">
                      No run of this distance yet
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4" title={`${selected.label} progression`} subtitle="Each point is a new record · higher = faster">
        {history.length < 2 ? (
          <Empty>{history.length ? 'Only one record so far.' : 'No record yet.'}</Empty>
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="ts" type="number" scale="time" domain={["dataMin", "dataMax"]} tickLine={false} axisLine={false} tickFormatter={(v) => formatDayKey(new Date(v).toISOString().slice(0, 10))} minTickGap={40} padding={{ left: 12, right: 12 }} />
                <YAxis tickLine={false} axisLine={false} reversed domain={['auto', 'auto']} tickFormatter={(v) => fmtDuration(v)} width={64} />
                <Tooltip content={({ active, payload }) => (active && payload?.length ? <TipBox title={formatDayKey(payload[0].payload.date)} rows={[{ label: 'Time', value: fmtDuration(payload[0].payload.seconds), color: COLORS.accent }, { label: 'Activity', value: payload[0].payload.name }]} /> : null)} />
                <Line type="stepAfter" dataKey="seconds" stroke={COLORS.accent} strokeWidth={2} dot={{ r: 4, fill: COLORS.accent, stroke: COLORS.panel, strokeWidth: 2 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <h2 className="mb-3 mt-6 text-sm font-semibold text-ink-2">Other records</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <RecordTile icon={<Route size={16} />} label="Longest single run" value={other.longestRun ? `${fmtKm(other.longestRun.distanceMeters, 2)} km` : '–'} sub={other.longestRun ? `${other.longestRun.name} · ${date(other.longestRun.startTime)}` : undefined} to={other.longestRun ? `/activities/${other.longestRun.id}` : undefined} />
        <RecordTile icon={<Gauge size={16} />} label="Fastest average pace" value={other.fastestPace ? fmtPace(other.fastestPace.pace) : '–'} sub={other.fastestPace ? `${other.fastestPace.activity.name} · ${fmtKm(other.fastestPace.activity.distanceMeters, 2)} km (runs ≥ 3 km)` : undefined} to={other.fastestPace ? `/activities/${other.fastestPace.activity.id}` : undefined} />
        <RecordTile icon={<Mountain size={16} />} label="Most elevation in one run" value={other.mostElevation ? `${fmtNum(other.mostElevation.elevationGain)} m` : '–'} sub={other.mostElevation ? `${other.mostElevation.name} · ${date(other.mostElevation.startTime)}` : undefined} to={other.mostElevation ? `/activities/${other.mostElevation.id}` : undefined} />
        <RecordTile icon={<Flame size={16} />} label="Longest running streak" value={`${other.longestStreak.days} day${other.longestStreak.days === 1 ? '' : 's'}`} sub={other.longestStreak.end ? `Ended ${formatDayKey(other.longestStreak.end)}` : undefined} />
        <RecordTile icon={<TrendingUp size={16} />} label="Most km in a week" value={other.bestWeek ? `${fmtKm(other.bestWeek.distance)} km` : '–'} sub={other.bestWeek ? `ISO ${periodLabel(other.bestWeek.key)}` : undefined} />
        <RecordTile icon={<CalendarDays size={16} />} label="Most km in a month" value={other.bestMonth ? `${fmtKm(other.bestMonth.distance)} km` : '–'} sub={other.bestMonth ? periodLabel(other.bestMonth.key) : undefined} />
        <RecordTile icon={<Repeat size={16} />} label="Most runs in a month" value={other.mostRunsMonth ? `${other.mostRunsMonth.count} runs` : '–'} sub={other.mostRunsMonth ? periodLabel(other.mostRunsMonth.key) : undefined} />
      </div>

      <p className="mt-6 text-xs text-ink-3">
        <strong className="text-ink-2">Verified</strong>: fastest continuous stretch of exactly that distance in an outdoor GPS track, measured at import from the full-detail data.{' '}
        <strong className="text-ink-2">Estimated</strong>: shown only when no verified effort exists, from a treadmill's indoor distance or from the average pace of a summary-only import.
      </p>
    </div>
  )
}

function RecordTile({ icon, label, value, sub, to }: { icon: React.ReactNode; label: string; value: string; sub?: string; to?: string }) {
  const body = (
    <div className="card h-full p-4 transition-colors hover:border-[#3a4866]">
      <div className="flex items-center justify-between text-ink-2">
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
        <span className="text-accent">{icon}</span>
      </div>
      <div className="mt-2 text-xl font-semibold tabular">{value}</div>
      {sub && <div className="mt-1 truncate text-xs text-ink-3">{sub}</div>}
    </div>
  )
  return to ? <Link to={to}>{body}</Link> : body
}
