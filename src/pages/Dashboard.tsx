import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Clock, Footprints, Gauge, HeartPulse, MapPin, Mountain, Route, Ruler, Trophy } from 'lucide-react'
import { useAppData } from '../data/store'
import { Card, COLORS, Delta, PageHeader, RangeFilter, StatCard, TipBox, Empty, useRange } from '../components/ui'
import GoalBar from '../components/GoalBar'
import { addDays, dayKey, formatDayKey, previousRange, PRESET_LABEL } from '../lib/dates'
import { fmtDuration, fmtHours, fmtKm, fmtNum, fmtPace, pctChange } from '../lib/format'
import { goalProgress } from '../lib/goals'
import { buildInsights } from '../lib/insights'
import { rangeSeries } from '../lib/series'
import { computePRs, filterByRange, summarize } from '../lib/stats'
import { ACTIVITY_TYPE_LABEL } from '../lib/types'
import { InsightRow } from './Insights'

export default function Dashboard() {
  const { runs, settings, goals } = useAppData()
  const { range, preset } = useRange()
  const tz = settings.timezone

  const inRange = useMemo(() => filterByRange(runs, range, tz), [runs, range, tz])
  const s = useMemo(() => summarize(inRange), [inRange])
  const prev = useMemo(() => {
    const pr = previousRange(range)
    return pr ? summarize(filterByRange(runs, pr, tz)) : null
  }, [runs, range, tz])
  // "Today" alone would be a single bar, so the chart shows the last 7 days instead.
  const chartRange = useMemo(() => (preset === 'today' && range.end ? { preset: 'custom' as const, start: addDays(range.end, -6), end: range.end } : range), [preset, range])
  const chartRuns = useMemo(() => (chartRange === range ? inRange : filterByRange(runs, chartRange, tz)), [chartRange, range, inRange, runs, tz])
  const series = useMemo(() => rangeSeries(chartRuns, chartRange, tz), [chartRuns, chartRange, tz])
  const insights = useMemo(() => buildInsights(runs, tz).slice(0, 4), [runs, tz])
  const prs = useMemo(() => computePRs(runs), [runs])
  const recent = inRange.slice(0, 6)
  const progress = goals.map((g) => goalProgress(g, runs, tz))

  const cmp = (cur: number, p: number | undefined) => (prev ? <Delta pct={pctChange(cur, p ?? 0)} /> : undefined)
  const cmpLabel = prev ? (preset === 'today' ? 'vs yesterday' : `vs previous ${preset === 'custom' ? 'period' : preset}`) : undefined

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`${PRESET_LABEL[preset]}${range.start ? ` · ${range.start === range.end ? formatDayKey(range.start) : `${formatDayKey(range.start)} – ${formatDayKey(range.end!)}`}` : ''}`}>
        <RangeFilter />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total distance" value={fmtKm(s.distance)} unit="km" icon={<Route size={16} />} delta={cmp(s.distance, prev?.distance)} foot={cmpLabel} />
        <StatCard label="Runs" value={fmtNum(s.count)} icon={<Footprints size={16} />} delta={cmp(s.count, prev?.count)} />
        <StatCard label="Running time" value={fmtHours(s.time)} icon={<Clock size={16} />} delta={cmp(s.time, prev?.time)} />
        <StatCard
          label="Average pace"
          value={fmtPace(s.avgPace, false)}
          unit="/km"
          icon={<Gauge size={16} />}
          delta={prev?.avgPace && s.avgPace ? <Delta pct={pctChange(s.avgPace, prev.avgPace)} invert /> : undefined}
        />
        <StatCard label="Avg distance / run" value={fmtKm(s.avgDistance, 2)} unit="km" icon={<Ruler size={16} />} delta={cmp(s.avgDistance, prev?.avgDistance)} />
        <StatCard label="Elevation gain" value={fmtNum(s.elevation)} unit="m" icon={<Mountain size={16} />} delta={cmp(s.elevation, prev?.elevation)} />
        <StatCard label="Longest run" value={fmtKm(s.longest, 2)} unit="km" icon={<MapPin size={16} />} foot={s.longestActivity ? formatDayKey(dayKey(s.longestActivity.startTime, tz)) : undefined} />
        <StatCard label="Avg heart rate" value={fmtNum(s.avgHr)} unit="bpm" icon={<HeartPulse size={16} />} foot="time-weighted" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="Distance"
          subtitle={preset === 'today' ? 'Kilometres per day · last 7 days' : `Kilometres per ${series.granularity === 'day' ? 'day' : series.granularity === 'week' ? 'ISO week' : 'month'}`}
          action={
            <Link to="/distance" className="text-xs text-accent hover:underline">
              Distance analytics →
            </Link>
          }
        >
          {chartRuns.length === 0 ? (
            <Empty>No runs in this period.</Empty>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series.points} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} width={44} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <TipBox
                          title={payload[0].payload.label}
                          rows={[
                            { label: 'Distance', value: `${payload[0].payload.km.toFixed(1)} km`, color: COLORS.accent },
                            { label: 'Runs', value: String(payload[0].payload.runs) },
                            { label: 'Time', value: fmtHours(payload[0].payload.hours * 3600) },
                          ]}
                        />
                      ) : null
                    }
                  />
                  <Bar dataKey="km" fill={COLORS.accent} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card
          title="Goals"
          action={
            <Link to="/goals" className="text-xs text-accent hover:underline">
              Manage →
            </Link>
          }
        >
          <div className="flex flex-col gap-5">
            {progress.length ? progress.map((p) => <GoalBar key={p.goal.id} p={p} compact />) : <Empty>No goals yet.</Empty>}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="Recent runs"
          action={
            <Link to="/activities" className="text-xs text-accent hover:underline">
              All activities →
            </Link>
          }
        >
          {recent.length === 0 ? (
            <Empty>No runs in this period.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((a) => (
                <li key={a.id}>
                  <Link to={`/activities/${a.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-panel-2">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Footprints size={17} aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{a.name}</div>
                      <div className="text-xs text-ink-3">
                        {formatDayKey(dayKey(a.startTime, tz))} · {ACTIVITY_TYPE_LABEL[a.type]}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-right text-sm tabular sm:gap-8">
                      <span>
                        {fmtKm(a.distanceMeters, 2)}
                        <span className="text-xs text-ink-3"> km</span>
                      </span>
                      <span className="hidden sm:block">{fmtDuration(a.durationSeconds)}</span>
                      <span className="col-span-2 sm:col-span-1">{fmtPace(a.durationSeconds / (a.distanceMeters / 1000))}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Personal records"
          action={
            <Link to="/records" className="text-xs text-accent hover:underline">
              All records →
            </Link>
          }
        >
          <ul className="flex flex-col gap-2.5">
            {prs.map((p) => (
              <li key={p.key} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-ink-2">
                  <Trophy size={14} className={p.current?.verified ? 'text-accent' : 'text-ink-3'} aria-hidden />
                  {p.label}
                </span>
                <span className="tabular font-medium">
                  {p.current ? fmtDuration(p.current.seconds) : '–'}
                  {p.current && !p.current.verified && <span className="ml-1 text-[11px] font-normal text-[#fbbf24]">est.</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        className="mt-4"
        title="Insights"
        action={
          <Link to="/insights" className="text-xs text-accent hover:underline">
            All insights →
          </Link>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          {insights.map((i) => (
            <InsightRow key={i.id} i={i} />
          ))}
        </div>
      </Card>
    </div>
  )
}
