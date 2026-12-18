import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { useAppData } from '../data/store'
import { Card, COLORS, Delta, PageHeader, Seg, StatCard, TipBox, Empty } from '../components/ui'
import { addDays, dayKey, diffDays, monthName, todayKey, weekKeyStart, periodLabel, daysInMonth, formatDayKey } from '../lib/dates'
import { fmtHours, fmtKm, fmtNum, fmtPace, fmtPct } from '../lib/format'
import { groupByPeriod, periodKeyOf, type Period, type PeriodRow } from '../lib/stats'
import { Footprints, Route, Clock, Gauge } from 'lucide-react'

type Metric = 'km' | 'runs' | 'time'

const PERIOD_OPTS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'quarter', label: 'Quarterly' },
  { value: 'year', label: 'Yearly' },
]
const VISIBLE: Record<Period, number> = { week: 26, month: 24, quarter: 12, year: 10 }
const NOUN: Record<Period, string> = { week: 'week', month: 'month', quarter: 'quarter', year: 'year' }

function metricValue(r: PeriodRow, m: Metric) {
  return m === 'km' ? r.distance / 1000 : m === 'runs' ? r.count : r.time / 3600
}

/** Weeks in a period, for "average weekly distance". The current period counts elapsed days only. */
function weeksIn(key: string, period: Period, today: string): number {
  if (period === 'week') return 1
  let start: string
  let days: number
  if (period === 'month') {
    start = key + '-01'
    days = daysInMonth(start)
  } else if (period === 'quarter') {
    const y = key.slice(0, 4)
    const q = Number(key.slice(6))
    start = `${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`
    const end = q === 4 ? `${Number(y) + 1}-01-01` : `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`
    days = diffDays(start, end)
  } else {
    start = `${key}-01-01`
    days = diffDays(start, `${Number(key) + 1}-01-01`)
  }
  const elapsed = diffDays(start, today) + 1
  return Math.max(1, Math.min(days, elapsed)) / 7
}

export default function Distance() {
  const { runs, settings } = useAppData()
  const tz = settings.timezone
  const today = todayKey(tz)
  const [period, setPeriod] = useState<Period>('week')
  const [metric, setMetric] = useState<Metric>('km')

  const rows = useMemo(() => groupByPeriod(runs, period, tz, { fillTo: today }), [runs, period, tz, today])
  const visible = rows.slice(-VISIBLE[period])
  const cur = rows[rows.length - 1]
  const prev = rows[rows.length - 2]

  const chartData = visible.map((r) => ({ ...r, label: periodLabel(r.key), value: metricValue(r, metric), avgKm: r.count ? r.avgDistance / 1000 : null, pace: r.avgPace }))

  // Cumulative distance by day of year, this year vs last year (YoY progress).
  const cumulative = useMemo(() => {
    const y = Number(today.slice(0, 4))
    const perDay = new Map<string, number>()
    for (const a of runs) {
      const k = dayKey(a.startTime, tz)
      if (k.startsWith(String(y)) || k.startsWith(String(y - 1))) perDay.set(k, (perDay.get(k) ?? 0) + a.distanceMeters / 1000)
    }
    const out: { doy: number; label: string; thisYear: number | null; lastYear: number }[] = []
    let c1 = 0
    let c0 = 0
    for (let i = 0; i < 366; i++) {
      const k0 = addDays(`${y - 1}-01-01`, i)
      const k1 = addDays(`${y}-01-01`, i)
      if (!k0.startsWith(String(y - 1)) && !k1.startsWith(String(y))) break
      if (k0.startsWith(String(y - 1))) c0 += perDay.get(k0) ?? 0
      if (k1.startsWith(String(y)) && k1 <= today) c1 += perDay.get(k1) ?? 0
      out.push({ doy: i + 1, label: `${Number(k1.slice(8))} ${monthName(Number(k1.slice(5, 7)))}`, thisYear: k1 <= today && k1.startsWith(String(y)) ? Math.round(c1 * 10) / 10 : null, lastYear: Math.round(c0 * 10) / 10 })
    }
    return { data: out, y }
  }, [runs, tz, today])

  const table = [...rows].reverse().slice(0, period === 'week' ? 20 : 36)

  return (
    <div>
      <PageHeader title="Distance Analytics" subtitle="ISO weeks (Mon–Sun), calendar months, Q1 Jan–Mar … Q4 Oct–Dec, in your timezone.">
        <div className="flex flex-wrap gap-2">
          <Seg label="Period" value={period} options={PERIOD_OPTS} onChange={setPeriod} />
          <Seg
            label="Metric"
            value={metric}
            options={[
              { value: 'km', label: 'Kilometres' },
              { value: 'runs', label: 'Sessions' },
              { value: 'time', label: 'Time' },
            ]}
            onChange={setMetric}
          />
        </div>
      </PageHeader>

      {!cur ? (
        <Empty>No runs yet.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={`This ${NOUN[period]}`} value={fmtKm(cur.distance)} unit="km" icon={<Route size={16} />} delta={<Delta pct={cur.changePct} />} foot={`vs last ${NOUN[period]} (full)`} />
            <StatCard label="Sessions" value={fmtNum(cur.count)} icon={<Footprints size={16} />} foot={prev ? `${prev.count} last ${NOUN[period]}` : undefined} />
            {period === 'week' ? (
              <StatCard label="Avg per session" value={cur.count ? fmtKm(cur.avgDistance, 2) : '–'} unit="km" icon={<Gauge size={16} />} foot={prev?.count ? `${fmtKm(prev.avgDistance, 2)} km last week` : undefined} />
            ) : (
              <StatCard label="Avg weekly distance" value={(cur.distance / 1000 / weeksIn(cur.key, period, today)).toFixed(1)} unit="km" icon={<Gauge size={16} />} foot={prev ? `${(prev.distance / 1000 / weeksIn(prev.key, period, today)).toFixed(1)} km last ${NOUN[period]}` : undefined} />
            )}
            {period === 'quarter' || period === 'year' ? (
              <StatCard label="Average pace" value={fmtPace(cur.avgPace, false)} unit="/km" icon={<Clock size={16} />} foot={prev?.avgPace ? `${fmtPace(prev.avgPace)} last ${NOUN[period]}` : undefined} />
            ) : (
              <StatCard label="Running time" value={fmtHours(cur.time)} icon={<Clock size={16} />} foot={prev ? `${fmtHours(prev.time)} last ${NOUN[period]}` : undefined} />
            )}
          </div>

          <Card className="mt-4" title={`${metric === 'km' ? 'Distance' : metric === 'runs' ? 'Sessions' : 'Running time'} per ${NOUN[period]}`} subtitle={`Last ${visible.length} ${NOUN[period]}s. The current ${NOUN[period]} is still in progress.`}>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={12} />
                  <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={metric !== 'runs'} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload as PeriodRow & { label: string }
                      return (
                        <TipBox
                          title={period === 'week' ? `${r.label} · from ${formatDayKey(weekKeyStart(r.key))}` : r.label}
                          rows={[
                            { label: 'Distance', value: `${(r.distance / 1000).toFixed(1)} km`, color: metric === 'km' ? COLORS.accent : undefined },
                            { label: 'Sessions', value: String(r.count), color: metric === 'runs' ? COLORS.accent : undefined },
                            { label: 'Time', value: fmtHours(r.time), color: metric === 'time' ? COLORS.accent : undefined },
                            { label: 'Avg pace', value: fmtPace(r.avgPace) },
                            { label: 'Change', value: fmtPct(r.changePct) },
                          ]}
                        />
                      )
                    }}
                  />
                  <Bar dataKey="value" fill={COLORS.accent} radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            {period === 'week' && (
              <Card title="Average distance per session" subtitle="Kilometres per run, by ISO week">
                <SimpleLine data={chartData} dataKey="avgKm" fmt={(v) => `${v.toFixed(2)} km`} />
              </Card>
            )}
            {(period === 'quarter' || period === 'year') && (
              <Card title="Average pace" subtitle={`Per ${NOUN[period]} · higher on the chart = faster`}>
                <SimpleLine data={chartData} dataKey="pace" fmt={(v) => fmtPace(v)} reversed tick={(v) => fmtPace(v, false)} />
              </Card>
            )}
            {(period === 'month' || period === 'year' || period === 'week' || period === 'quarter') && (
              <Card title="Year-to-date progress" subtitle={`Cumulative kilometres, ${cumulative.y} vs ${cumulative.y - 1}`} className={period === 'month' ? 'xl:col-span-2' : ''}>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={cumulative.data} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} interval={30} />
                      <YAxis tickLine={false} axisLine={false} width={48} />
                      <Legend verticalAlign="top" align="right" height={24} iconType="plainline" wrapperStyle={{ fontSize: 12, color: COLORS.ink2 }} />
                      <Tooltip
                        content={({ active, payload }) =>
                          active && payload?.length ? (
                            <TipBox
                              title={payload[0].payload.label}
                              rows={[
                                ...(payload[0].payload.thisYear != null ? [{ label: String(cumulative.y), value: `${payload[0].payload.thisYear.toFixed(1)} km`, color: COLORS.accent }] : []),
                                { label: String(cumulative.y - 1), value: `${payload[0].payload.lastYear.toFixed(1)} km`, color: COLORS.blue },
                              ]}
                            />
                          ) : null
                        }
                      />
                      <Line type="monotone" dataKey="lastYear" name={String(cumulative.y - 1)} stroke={COLORS.blue} strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="thisYear" name={String(cumulative.y)} stroke={COLORS.accent} strokeWidth={2} dot={false} connectNulls={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}
          </div>

          <Card className="mt-4" title={`${PERIOD_OPTS.find((p) => p.value === period)!.label} breakdown`} subtitle="Most recent first">
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                    <th className="px-4 py-2 font-medium sm:px-2">Period</th>
                    <th className="px-2 py-2 text-right font-medium">Distance</th>
                    <th className="px-2 py-2 text-right font-medium">Sessions</th>
                    <th className="px-2 py-2 text-right font-medium">{period === 'week' ? 'Avg / run' : 'Avg / week'}</th>
                    <th className="px-2 py-2 text-right font-medium">Time</th>
                    <th className="px-2 py-2 text-right font-medium">Avg pace</th>
                    <th className="px-4 py-2 text-right font-medium sm:px-2">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((r) => (
                    <tr key={r.key} className="border-b border-line/60 tabular last:border-0">
                      <td className="px-4 py-2 text-ink sm:px-2">
                        {periodLabel(r.key)}
                        {r.key === periodKeyOf(today, period) && <span className="ml-2 text-[11px] text-ink-3">in progress</span>}
                      </td>
                      <td className="px-2 py-2 text-right">{fmtKm(r.distance)} km</td>
                      <td className="px-2 py-2 text-right">{r.count}</td>
                      <td className="px-2 py-2 text-right">{period === 'week' ? (r.count ? `${fmtKm(r.avgDistance, 2)} km` : '–') : `${(r.distance / 1000 / weeksIn(r.key, period, today)).toFixed(1)} km`}</td>
                      <td className="px-2 py-2 text-right">{fmtHours(r.time)}</td>
                      <td className="px-2 py-2 text-right">{fmtPace(r.avgPace)}</td>
                      <td className="px-4 py-2 text-right sm:px-2">
                        <Delta pct={r.changePct} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

function SimpleLine({ data, dataKey, fmt, reversed = false, tick }: { data: object[]; dataKey: string; fmt: (v: number) => string; reversed?: boolean; tick?: (v: number) => string }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis tickLine={false} axisLine={false} width={48} reversed={reversed} domain={['auto', 'auto']} tickFormatter={tick} />
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.length && payload[0].value != null ? <TipBox title={(payload[0].payload as { label: string }).label} rows={[{ label: 'Value', value: fmt(Number(payload[0].value)), color: COLORS.accent }]} /> : null
            }
          />
          <Line type="monotone" dataKey={dataKey} stroke={COLORS.accent} strokeWidth={2} dot={{ r: 3, fill: COLORS.accent, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
