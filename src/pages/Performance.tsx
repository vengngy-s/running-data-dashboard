import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { useAppData } from '../data/store'
import { Card, COLORS, Empty, PageHeader, RangeFilter, StatCard, TipBox, useRange } from '../components/ui'
import { addDays, dayKey, diffDays, formatDayKey, periodLabel, todayKey } from '../lib/dates'
import { fmtDuration, fmtKm, fmtNum, fmtPace } from '../lib/format'
import { filterByRange, filterByTypes, groupByPeriod, histogram, periodKeyOf, slope, stdev, summarize } from '../lib/stats'
import { ACTIVITY_TYPE_LABEL, RUNNING_TYPES, type ActivityType } from '../lib/types'
import { Activity as ActIcon, Footprints, Gauge, HeartPulse, Timer } from 'lucide-react'

export default function Performance() {
  const { allActivities, settings } = useAppData()
  const tz = settings.timezone
  const { range } = useRange()
  const presentTypes = useMemo(() => [...new Set(allActivities.map((a) => a.type))].sort((a, b) => Number(!RUNNING_TYPES.includes(a)) - Number(!RUNNING_TYPES.includes(b))), [allActivities])
  const [types, setTypes] = useState<ActivityType[]>(settings.includedTypes)

  const acts = useMemo(() => filterByRange(filterByTypes(allActivities, types), range, tz), [allActivities, types, range, tz])
  const s = summarize(acts)
  const today = todayKey(tz)
  const start = range.start ?? (acts.length ? dayKey(acts[acts.length - 1].startTime, tz) : today)
  const span = diffDays(start, range.end ?? today)
  const period = span > 120 ? 'month' : 'week'
  const rows = useMemo(() => groupByPeriod(acts, period, tz, { fillTo: range.end ?? today }), [acts, period, tz, range.end, today])

  const cadAvg = useMemo(() => {
    const c = acts.filter((a) => a.avgCadence)
    const t = c.reduce((x, a) => x + a.durationSeconds, 0)
    return t ? c.reduce((x, a) => x + a.avgCadence! * a.durationSeconds, 0) / t : null
  }, [acts])

  const paces = acts.map((a) => a.durationSeconds / (a.distanceMeters / 1000))
  const paceCv = paces.length > 2 ? (stdev(paces) / (paces.reduce((x, y) => x + y, 0) / paces.length)) * 100 : null

  const byPeriod = useMemo(() => {
    const m = new Map<string, typeof acts>()
    for (const a of acts) {
      const k = periodKeyOf(dayKey(a.startTime, tz), period)
      const b = m.get(k)
      if (b) b.push(a)
      else m.set(k, [a])
    }
    return m
  }, [acts, period, tz])
  const trend = rows.map((r) => {
    const inP = byPeriod.get(r.key) ?? []
    const cad = inP.filter((a) => a.avgCadence)
    const ps = inP.map((a) => a.durationSeconds / (a.distanceMeters / 1000))
    return {
      key: r.key,
      label: periodLabel(r.key),
      pace: r.avgPace,
      hr: r.avgHr ? Math.round(r.avgHr) : null,
      km: r.distance / 1000,
      runs: r.count,
      elev: r.elevation,
      cad: cad.length ? Math.round(cad.reduce((x, a) => x + a.avgCadence!, 0) / cad.length) : null,
      dur: r.count ? r.time / r.count / 60 : null,
      consistency: ps.length > 2 ? Math.round((stdev(ps) / (ps.reduce((x, y) => x + y, 0) / ps.length)) * 1000) / 10 : null,
    }
  })

  // Weekly distance with 4-week rolling average (always weekly)
  const weekly = useMemo(() => {
    const w = groupByPeriod(acts, 'week', tz, { fillTo: range.end ?? today }).slice(-52)
    return w.map((r, i) => {
      const win = w.slice(Math.max(0, i - 3), i + 1)
      return { label: periodLabel(r.key), km: r.distance / 1000, avg4: win.reduce((x, y) => x + y.distance, 0) / win.length / 1000 }
    })
  }, [acts, tz, range.end, today])

  const cutoff = addDays(today, -90)
  const scatter = acts
    .filter((a) => a.avgHeartRate)
    .map((a) => ({ id: a.id, name: a.name, date: dayKey(a.startTime, tz), pace: a.durationSeconds / (a.distanceMeters / 1000), hr: a.avgHeartRate!, km: a.distanceMeters / 1000 }))
  const recent = scatter.filter((p) => p.date >= cutoff)
  const older = scatter.filter((p) => p.date < cutoff)

  const hrHist = histogram(acts.filter((a) => a.avgHeartRate).map((a) => a.avgHeartRate!), 5).map((b) => ({ label: `${b.from}`, range: `${b.from}–${b.to - 1} bpm`, count: b.count }))
  const paceHist = histogram(paces, 15).map((b) => ({ label: fmtPace(b.from, false), range: `${fmtPace(b.from, false)}–${fmtPace(b.to, false)} /km`, count: b.count }))

  const paceSlope = slope(trend.filter((t) => t.pace).map((t) => t.pace!))
  const toggle = (t: ActivityType) => setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))

  return (
    <div>
      <PageHeader title="Performance" subtitle={`Trends grouped by ${period === 'month' ? 'month' : 'ISO week'}. Higher on pace charts = faster.`}>
        <RangeFilter />
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-3">Activity types:</span>
        {presentTypes.map((t) => (
          <button key={t} onClick={() => toggle(t)} aria-pressed={types.includes(t)} className={`rounded-full border px-3 py-1 text-xs ${types.includes(t) ? 'border-accent bg-accent-soft text-[#ffb07f]' : 'border-line text-ink-3 hover:text-ink'}`}>
            {ACTIVITY_TYPE_LABEL[t]}
          </button>
        ))}
        {types.some((t) => !RUNNING_TYPES.includes(t)) && <span className="text-xs text-[#fbbf24]">Non-running types included</span>}
      </div>

      {acts.length === 0 ? (
        <Empty>No activities match these filters.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label="Average pace" value={fmtPace(s.avgPace, false)} unit="/km" icon={<Gauge size={16} />} foot={trend.length > 2 ? (paceSlope < -0.5 ? 'trending faster' : paceSlope > 0.5 ? 'trending slower' : 'steady') : undefined} />
            <StatCard label="Avg heart rate" value={fmtNum(s.avgHr)} unit="bpm" icon={<HeartPulse size={16} />} />
            <StatCard label="Avg cadence" value={fmtNum(cadAvg)} unit="spm" icon={<Footprints size={16} />} />
            <StatCard label="Avg duration" value={fmtDuration(s.count ? s.time / s.count : null)} icon={<Timer size={16} />} />
            <StatCard label="Pace variability" value={paceCv != null ? paceCv.toFixed(1) : '–'} unit="%" icon={<ActIcon size={16} />} foot="lower = more consistent" />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card title="Average pace trend" subtitle={`Per ${period === 'month' ? 'month' : 'week'}`}>
              <TrendLine data={trend} k="pace" reversed fmt={(v) => fmtPace(v)} tick={(v) => fmtPace(v, false)} />
            </Card>
            <Card title="Average heart rate trend" subtitle="bpm, time-weighted">
              <TrendLine data={trend} k="hr" fmt={(v) => `${v} bpm`} color={COLORS.blue} />
            </Card>
          </div>

          <Card className="mt-4" title="Weekly distance" subtitle="Last 52 ISO weeks in range, with 4-week rolling average">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weekly} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={20} />
                  <YAxis tickLine={false} axisLine={false} width={44} />
                  <Legend verticalAlign="top" align="right" height={24} iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                  <Tooltip content={({ active, payload }) => (active && payload?.length ? <TipBox title={payload[0].payload.label} rows={[{ label: 'Week', value: `${payload[0].payload.km.toFixed(1)} km`, color: COLORS.blue }, { label: '4-week avg', value: `${payload[0].payload.avg4.toFixed(1)} km`, color: COLORS.accent }]} /> : null)} />
                  <Line dataKey="km" name="Weekly km" stroke={COLORS.blue} strokeWidth={2} dot={false} type="monotone" />
                  <Line dataKey="avg4" name="4-week average" stroke={COLORS.accent} strokeWidth={2} dot={false} type="monotone" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <h2 className="mb-3 mt-6 text-sm font-semibold text-ink-2">{period === 'month' ? 'Monthly' : 'Weekly'} trends</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Mini title="Distance" data={trend} k="km" fmt={(v) => `${v.toFixed(1)} km`} bar />
            <Mini title="Running frequency" data={trend} k="runs" fmt={(v) => `${v} runs`} bar />
            <Mini title="Elevation gain" data={trend} k="elev" fmt={(v) => `${fmtNum(v)} m`} bar />
            <Mini title="Average cadence" data={trend} k="cad" fmt={(v) => `${v} spm`} />
            <Mini title="Average duration" data={trend} k="dur" fmt={(v) => fmtDuration(v * 60)} />
            <Mini title="Pace variability" data={trend} k="consistency" fmt={(v) => `${v}%`} />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card title="Pace vs heart rate" subtitle="One dot per run · faster at the top">
              <ScatterBlock recent={recent} older={older} x="hr" xLabel="bpm" xFmt={(v) => `${v} bpm`} />
            </Card>
            <Card title="Distance vs pace" subtitle="One dot per run · faster at the top">
              <ScatterBlock recent={recent} older={older} x="km" xLabel="km" xFmt={(v) => `${v.toFixed(2)} km`} />
            </Card>
            <Card title="Heart rate distribution" subtitle="Average heart rate per run, 5 bpm bins">
              <Hist data={hrHist} />
            </Card>
            <Card title="Pace distribution" subtitle="Average pace per run, 15 s bins">
              <Hist data={paceHist} />
            </Card>
          </div>
          <p className="mt-4 text-xs text-ink-3">
            {fmtNum(acts.length)} activities · {fmtKm(s.distance)} km. Descriptive statistics only, not medical advice.
          </p>
        </>
      )}
    </div>
  )
}


type Row = Record<string, number | string | null>

function TrendLine({ data, k, fmt, reversed = false, tick, color = COLORS.accent }: { data: Row[]; k: string; fmt: (v: number) => string; reversed?: boolean; tick?: (v: number) => string; color?: string }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} width={48} reversed={reversed} domain={['auto', 'auto']} tickFormatter={tick} />
          <Tooltip content={({ active, payload }) => (active && payload?.length && payload[0].value != null ? <TipBox title={String(payload[0].payload.label)} rows={[{ label: 'Value', value: fmt(Number(payload[0].value)), color }]} /> : null)} />
          <Line type="monotone" dataKey={k} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 5 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

function Mini({ title, data, k, fmt, bar = false }: { title: string; data: Row[]; k: string; fmt: (v: number) => string; bar?: boolean }) {
  const tip = ({ active, payload }: { active?: boolean; payload?: readonly { value?: unknown; payload?: Row }[] }) =>
    active && payload?.length && payload[0].value != null ? <TipBox title={String(payload[0].payload?.label)} rows={[{ label: title, value: fmt(Number(payload[0].value)), color: COLORS.accent }]} /> : null
  const vals = data.map((d) => d[k]).filter((v): v is number => typeof v === 'number')
  const last = [...data].reverse().find((d) => typeof d[k] === 'number')
  const lo = vals.length ? Math.min(...vals) : 0
  const hi = vals.length ? Math.max(...vals) : 0
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-ink-2">{title}</span>
        {last && (
          <span className="text-sm font-semibold tabular">
            {fmt(last[k] as number)} <span className="text-[11px] font-normal text-ink-3">{String(last.label)}</span>
          </span>
        )}
      </div>
      <div className="h-24">
        <ResponsiveContainer width="100%" height="100%">
          {bar ? (
            <BarChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
              <XAxis dataKey="label" hide />
              <YAxis hide domain={[0, 'auto']} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={tip} />
              <Bar dataKey={k} fill={COLORS.accent} radius={[3, 3, 0, 0]} maxBarSize={14} />
            </BarChart>
          ) : (
            <LineChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
              <XAxis dataKey="label" hide />
              <YAxis hide domain={['auto', 'auto']} />
              <Tooltip content={tip} />
              <Line type="monotone" dataKey={k} stroke={COLORS.accent} strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      {vals.length > 1 && (
        <div className="mt-1 flex justify-between text-[11px] text-ink-3 tabular">
          <span>low {fmt(lo)}</span>
          <span>high {fmt(hi)}</span>
        </div>
      )}
    </div>
  )
}

interface Pt {
  id: string
  name: string
  date: string
  pace: number
  hr: number
  km: number
}

function ScatterBlock({ recent, older, x, xLabel, xFmt }: { recent: Pt[]; older: Pt[]; x: 'hr' | 'km'; xLabel: string; xFmt: (v: number) => string }) {
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 4, right: 8, left: -4, bottom: 4 }}>
          <CartesianGrid />
          <XAxis type="number" dataKey={x} name={xLabel} tickLine={false} axisLine={false} domain={['auto', 'auto']} unit={x === 'km' ? '' : ''} />
          <YAxis type="number" dataKey="pace" reversed tickLine={false} axisLine={false} domain={['auto', 'auto']} tickFormatter={(v) => fmtPace(v, false)} width={48} />
          <ZAxis range={[36, 36]} />
          <Legend verticalAlign="top" align="right" height={24} wrapperStyle={{ fontSize: 12 }} />
          <Tooltip
            cursor={{ strokeDasharray: '3 3', stroke: '#3a4866' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as Pt
              return <TipBox title={`${p.name}`} rows={[{ label: 'Date', value: formatDayKey(p.date) }, { label: 'Pace', value: fmtPace(p.pace) }, { label: x === 'hr' ? 'Avg HR' : 'Distance', value: xFmt(p[x]) }]} />
            }}
          />
          <Scatter name="Earlier" data={older} fill={COLORS.blue} fillOpacity={0.55} stroke={COLORS.panel} strokeWidth={1} />
          <Scatter name="Last 90 days" data={recent} fill={COLORS.accent} stroke={COLORS.panel} strokeWidth={1} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  )
}

function Hist({ data }: { data: { label: string; range: string; count: number }[] }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={8} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={40} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={({ active, payload }) => (active && payload?.length ? <TipBox title={payload[0].payload.range} rows={[{ label: 'Runs', value: String(payload[0].payload.count), color: COLORS.accent }]} /> : null)} />
          <Bar dataKey="count" fill={COLORS.accent} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
