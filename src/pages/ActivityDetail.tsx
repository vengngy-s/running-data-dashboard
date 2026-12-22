import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, ImageDown, Clock, Flame, Footprints, Gauge, HeartPulse, Mountain, Route, ShieldCheck, Zap } from 'lucide-react'
import { useAppData } from '../data/store'
import { Badge, Card, COLORS, Empty, StatCard, TipBox } from '../components/ui'
import RouteMap from '../components/RouteMap'
import { dayKey, formatDayKey, localParts } from '../lib/dates'
import { fmtDuration, fmtKm, fmtNum, fmtPace, speedKmh } from '../lib/format'
import { ACTIVITY_TYPE_LABEL, PR_DISTANCES, type StreamPoint } from '../lib/types'
import { computePRs } from '../lib/stats'
import ShareImageDialog from '../components/ShareImageDialog'
import type { ShareImageInput } from '../lib/shareImage'

/** Pace over a rolling ~30 s window so GPS jitter doesn't make the line unreadable. */
function chartRows(points: StreamPoint[]) {
  const rows: { km: number; pace: number | null; hr: number | null; ele: number | null }[] = []
  let j = 0
  for (let i = 0; i < points.length; i++) {
    while (j < i && points[i].t - points[j].t > 30) j++
    const dt = points[i].t - points[j].t
    const dd = points[i].d - points[j].d
    const pace = dt >= 10 && dd > 5 ? dt / (dd / 1000) : null
    rows.push({ km: Math.round(points[i].d / 10) / 100, pace: pace && pace < 900 ? Math.round(pace) : null, hr: points[i].hr, ele: points[i].ele })
  }
  return rows
}

export default function ActivityDetail() {
  const { id } = useParams()
  const { getActivity, getStream, settings, runs } = useAppData()
  const a = id ? getActivity(id) : undefined
  const [points, setPoints] = useState<StreamPoint[] | null | undefined>(undefined)
  const tz = settings.timezone

  useEffect(() => {
    let live = true
    setPoints(undefined)
    if (id) getStream(id).then((p) => live && setPoints(p))
    return () => {
      live = false
    }
  }, [id, getStream])

  const rows = useMemo(() => (points ? chartRows(points) : []), [points])
  const [search, setSearch] = useSearchParams()
  const [sharing, setSharing] = useState<false | 'default' | 'pr'>(search.get('share') === 'pr' ? 'pr' : false)
  const prs = useMemo(() => computePRs(runs), [runs])

  const shareInput = useMemo<ShareImageInput | null>(() => {
    if (!a) return null
    const lp = localParts(a.startTime, tz)
    const day = new Date(Date.UTC(lp.y, lp.m - 1, lp.d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    // Did this run set a new personal record when it happened? Use the longest one.
    const set = prs
      .map((p) => {
        const i = p.history.findIndex((h) => h.activity.id === a.id && h.verified)
        return i < 0 ? null : { label: p.label, seconds: p.history[i].seconds, improvement: i > 0 ? p.history[i - 1].seconds - p.history[i].seconds : null }
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
    return {
      activity: a,
      points: points ?? null,
      dateLine: `${day} · ${String(lp.hh).padStart(2, '0')}:${String(lp.mm).padStart(2, '0')}`,
      pr: set.length ? set[set.length - 1] : null,
    }
  }, [a, points, prs, tz])

  if (!a) return <Empty>Activity not found.</Empty>
  const p = localParts(a.startTime, tz)
  const pace = a.durationSeconds / (a.distanceMeters / 1000)
  const hasHr = rows.some((r) => r.hr)
  const hasEle = rows.some((r) => r.ele != null)
  const lapPaces = a.laps.filter((l) => l.distanceMeters > 100).map((l) => l.durationSeconds / (l.distanceMeters / 1000))
  const fastLap = Math.min(...lapPaces)
  const slowLap = Math.max(...lapPaces)

  return (
    <div>
      <Link to="/activities" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> Activities
      </Link>
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{a.name}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {formatDayKey(dayKey(a.startTime, tz))} at {String(p.hh).padStart(2, '0')}:{String(p.mm).padStart(2, '0')} · {ACTIVITY_TYPE_LABEL[a.type]}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => setSharing('default')} disabled={points === undefined}>
            <ImageDown size={15} aria-hidden /> Share image
          </button>
          <Badge>Source: {a.source === 'sample' ? 'Sample' : a.source.toUpperCase()}</Badge>
          {!a.hasStream && <Badge tone="warn">Summary only</Badge>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Distance" value={fmtKm(a.distanceMeters, 2)} unit="km" icon={<Route size={16} />} />
        <StatCard label="Duration" value={fmtDuration(a.durationSeconds)} icon={<Clock size={16} />} />
        <StatCard label="Avg pace" value={fmtPace(pace, false)} unit="/km" icon={<Gauge size={16} />} foot={`${speedKmh(a.durationSeconds, a.distanceMeters)?.toFixed(1)} km/h`} />
        <StatCard label="Avg / max HR" value={a.avgHeartRate ? `${a.avgHeartRate}` : '–'} unit={a.maxHeartRate ? `/ ${a.maxHeartRate} bpm` : undefined} icon={<HeartPulse size={16} />} />
        <StatCard label="Cadence" value={fmtNum(a.avgCadence)} unit="spm" icon={<Footprints size={16} />} />
        <StatCard label="Elevation gain" value={fmtNum(a.elevationGain)} unit="m" icon={<Mountain size={16} />} />
        <StatCard label="Calories" value={fmtNum(a.calories)} unit="kcal" icon={<Flame size={16} />} />
        <StatCard label="Best 1 km" value={(() => { const b = a.bestEfforts.find((x) => x.key === '1k'); return b ? fmtDuration(b.seconds) : '–' })()} icon={<Zap size={16} />} foot={a.bestEfforts.find((x) => x.key === '1k')?.verified ? 'GPS segment' : a.bestEfforts.length ? 'estimated' : undefined} />
      </div>

      {points === undefined ? (
        <div className="mt-4 h-40 animate-pulse rounded-2xl bg-panel" />
      ) : (
        <>
          {a.hasGps && points && (
            <Card className="mt-4" title="Route">
              <RouteMap points={points} />
            </Card>
          )}
          {!points ? (
            <Card className="mt-4">
              <Empty>No track data for this activity. Only summary values were imported.</Empty>
            </Card>
          ) : (
            <div className="mt-4 grid gap-4 xl:grid-cols-2">
              <Card title="Pace" subtitle="30-second rolling pace by distance · higher = faster" className="xl:col-span-2">
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rows} margin={{ top: 4, right: 8, left: -4, bottom: 0 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="km" type="number" domain={[0, 'dataMax']} tickLine={false} axisLine={false} tickFormatter={(v) => `${v} km`} />
                      <YAxis reversed domain={['dataMin - 15', 'dataMax + 15']} tickLine={false} axisLine={false} tickFormatter={(v) => fmtPace(v, false)} width={48} />
                      <Tooltip content={({ active, payload }) => (active && payload?.length && payload[0].payload.pace ? <TipBox title={`${payload[0].payload.km.toFixed(2)} km`} rows={[{ label: 'Pace', value: fmtPace(payload[0].payload.pace), color: COLORS.accent }]} /> : null)} />
                      <Line dataKey="pace" stroke={COLORS.accent} strokeWidth={1.75} dot={false} connectNulls isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              {hasHr && (
                <Card title="Heart rate" subtitle="bpm by distance">
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis dataKey="km" type="number" domain={[0, 'dataMax']} tickLine={false} axisLine={false} tickFormatter={(v) => `${v} km`} />
                        <YAxis domain={['dataMin - 5', 'dataMax + 5']} tickLine={false} axisLine={false} width={44} />
                        <Tooltip content={({ active, payload }) => (active && payload?.length ? <TipBox title={`${payload[0].payload.km.toFixed(2)} km`} rows={[{ label: 'Heart rate', value: `${payload[0].payload.hr} bpm`, color: COLORS.bad }]} /> : null)} />
                        <Line dataKey="hr" stroke={COLORS.bad} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              )}
              {hasEle && (
                <Card title="Elevation" subtitle="metres by distance">
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis dataKey="km" type="number" domain={[0, 'dataMax']} tickLine={false} axisLine={false} tickFormatter={(v) => `${v} km`} />
                        <YAxis domain={['dataMin - 5', 'dataMax + 5']} tickLine={false} axisLine={false} width={44} tickFormatter={(v) => String(Math.round(v))} />
                        <Tooltip content={({ active, payload }) => (active && payload?.length ? <TipBox title={`${payload[0].payload.km.toFixed(2)} km`} rows={[{ label: 'Elevation', value: `${payload[0].payload.ele} m`, color: COLORS.aqua }]} /> : null)} />
                        <Area dataKey="ele" stroke={COLORS.aqua} fill={COLORS.aqua} fillOpacity={0.18} strokeWidth={1.75} isAnimationActive={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {sharing && shareInput && points !== undefined && (
        <ShareImageDialog
          initialTemplate={sharing === 'pr' ? 'pr' : undefined}
          input={shareInput}
          fileName={`${a.name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'run'}-${dayKey(a.startTime, tz)}.png`}
          onClose={() => {
            setSharing(false)
            if (search.get('share')) setSearch({}, { replace: true })
          }}
        />
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Laps" subtitle="Auto-laps every 1 km">
          {a.laps.length === 0 ? (
            <Empty>No lap data.</Empty>
          ) : (
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                    <th className="px-4 py-2 font-medium sm:px-2">Lap</th>
                    <th className="px-2 py-2 text-right font-medium">Distance</th>
                    <th className="px-2 py-2 text-right font-medium">Time</th>
                    <th className="px-2 py-2 font-medium">Pace</th>
                    <th className="px-2 py-2 text-right font-medium">Avg HR</th>
                    <th className="px-4 py-2 text-right font-medium sm:px-2">Elev.</th>
                  </tr>
                </thead>
                <tbody>
                  {a.laps.map((l) => {
                    const lp = l.durationSeconds / (l.distanceMeters / 1000)
                    // Bar length: faster lap = longer bar
                    const w = slowLap > fastLap ? 35 + 65 * ((slowLap - lp) / (slowLap - fastLap)) : 100
                    return (
                      <tr key={l.index} className="border-b border-line/60 tabular last:border-0">
                        <td className="px-4 py-1.5 text-ink-2 sm:px-2">{l.index}</td>
                        <td className="px-2 py-1.5 text-right">{fmtKm(l.distanceMeters, 2)} km</td>
                        <td className="px-2 py-1.5 text-right">{fmtDuration(l.durationSeconds)}</td>
                        <td className="w-1/3 px-2 py-1.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-panel-2">
                              <div className="h-full rounded-full" style={{ width: `${Math.max(8, Math.min(100, w))}%`, background: lp === fastLap ? COLORS.accent : COLORS.lapOther }} />
                            </div>
                            <span className="w-12 text-right">{fmtPace(lp, false)}</span>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right">{fmtNum(l.avgHeartRate)}</td>
                        <td className="px-4 py-1.5 text-right sm:px-2">{l.elevationGain} m</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Best efforts in this run" subtitle="Fastest continuous segment for each distance">
          {a.bestEfforts.length === 0 ? (
            <Empty>Shorter than 1 km or no data.</Empty>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {a.bestEfforts.map((b) => {
                const meta = PR_DISTANCES.find((d) => d.key === b.key)!
                const isPr = prs.find((x) => x.key === b.key)?.current?.activity.id === a.id
                return (
                  <li key={b.key} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-ink-2">
                      {meta.label}
                      {isPr && <Badge tone="accent">PR</Badge>}
                    </span>
                    <span className="flex items-center gap-2 tabular">
                      <span className="font-medium">{fmtDuration(b.seconds)}</span>
                      <span className="text-xs text-ink-3">{fmtPace(b.seconds / (meta.meters / 1000), false)}/km</span>
                      {b.verified ? <ShieldCheck size={14} className="text-ok-ink" aria-label="Verified" /> : <span className="text-[11px] text-warn-ink">est.</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
