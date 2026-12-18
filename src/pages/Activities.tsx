import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react'
import { useAppData } from '../data/store'
import { Badge, Card, Empty, PageHeader } from '../components/ui'
import { dayKey, formatDayKey, localParts } from '../lib/dates'
import { fmtDuration, fmtKm, fmtNum, fmtPace } from '../lib/format'
import { ACTIVITY_TYPE_LABEL, type Activity } from '../lib/types'

type SortKey = 'date' | 'distance' | 'duration' | 'pace'
const PAGE = 20
const pace = (a: Activity) => a.durationSeconds / (a.distanceMeters / 1000)

function toCsv(rows: Activity[], tz: string) {
  const head = ['Date', 'Time', 'Activity Name', 'Type', 'Distance (km)', 'Duration', 'Duration (s)', 'Average Pace (min/km)', 'Average HR', 'Max HR', 'Average Cadence (spm)', 'Elevation Gain (m)', 'Calories', 'Source']
  const esc = (v: string | number | null) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = rows.map((a) => {
    const p = localParts(a.startTime, tz)
    return [dayKey(a.startTime, tz), `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`, a.name, ACTIVITY_TYPE_LABEL[a.type], (a.distanceMeters / 1000).toFixed(3), fmtDuration(a.durationSeconds), a.durationSeconds, fmtPace(pace(a), false), a.avgHeartRate, a.maxHeartRate, a.avgCadence, a.elevationGain, a.calories, a.source].map(esc).join(',')
  })
  return [head.join(','), ...lines].join('\n')
}

export default function Activities() {
  const { runs, settings } = useAppData()
  const tz = settings.timezone
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 })
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = runs.filter((a) => {
      const k = dayKey(a.startTime, tz)
      if (from && k < from) return false
      if (to && k > to) return false
      if (needle && !`${a.name} ${ACTIVITY_TYPE_LABEL[a.type]} ${k}`.toLowerCase().includes(needle)) return false
      return true
    })
    const val = (a: Activity) => (sort.key === 'date' ? Date.parse(a.startTime) : sort.key === 'distance' ? a.distanceMeters : sort.key === 'duration' ? a.durationSeconds : pace(a))
    return list.sort((a, b) => (val(a) - val(b)) * sort.dir)
  }, [runs, q, from, to, sort, tz])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const pageRows = filtered.slice(page * PAGE, page * PAGE + PAGE)
  const setSortKey = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'pace' ? 1 : -1 }))
    setPage(0)
  }

  const exportCsv = () => {
    const blob = new Blob([toCsv(filtered, tz)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `running-activities-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const Th = ({ k, children, right = true }: { k?: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={`px-2 py-2 font-medium ${right ? 'text-right' : 'text-left'}`}>
      {k ? (
        <button onClick={() => setSortKey(k)} className={`inline-flex items-center gap-1 uppercase hover:text-ink ${sort.key === k ? 'text-accent' : ''}`}>
          {children}
          {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </button>
      ) : (
        children
      )}
    </th>
  )

  return (
    <div>
      <PageHeader title="Activity History" subtitle={`${filtered.length.toLocaleString()} of ${runs.length.toLocaleString()} activities`}>
        <button className="btn" onClick={exportCsv} disabled={!filtered.length}>
          <Download size={15} aria-hidden /> Export CSV
        </button>
      </PageHeader>

      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <label className="relative flex-1 sm:max-w-xs">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
            <input className="input w-full pl-8" placeholder="Search name, type or date" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} aria-label="Search activities" />
          </label>
          <div className="flex items-center gap-2 text-sm">
            <input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} aria-label="From date" />
            <span className="text-ink-3">to</span>
            <input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(0) }} aria-label="To date" />
            {(from || to || q) && (
              <button className="text-xs text-accent hover:underline" onClick={() => { setFrom(''); setTo(''); setQ(''); setPage(0) }}>
                Clear
              </button>
            )}
          </div>
          <div className="flex gap-1 sm:hidden">
            {(['date', 'distance', 'pace', 'duration'] as SortKey[]).map((k) => (
              <button key={k} className={`btn px-2 py-1 text-xs capitalize ${sort.key === k ? 'border-accent text-accent' : ''}`} onClick={() => setSortKey(k)}>
                {k}
                {sort.key === k && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
              </button>
            ))}
          </div>
        </div>

        {pageRows.length === 0 ? (
          <Empty>No activities match.</Empty>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-3">
                    <Th k="date" right={false}>Date</Th>
                    <Th right={false}>Activity</Th>
                    <Th k="distance">Distance</Th>
                    <Th k="duration">Duration</Th>
                    <Th k="pace">Avg pace</Th>
                    <Th>Avg HR</Th>
                    <Th>Max HR</Th>
                    <Th>Cadence</Th>
                    <Th>Elev.</Th>
                    <Th>Calories</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((a) => (
                    <tr key={a.id} onClick={() => nav(`/activities/${a.id}`)} className="cursor-pointer border-b border-line/60 tabular last:border-0 hover:bg-panel-2">
                      <td className="whitespace-nowrap px-2 py-2.5 text-ink-2">{formatDayKey(dayKey(a.startTime, tz))}</td>
                      <td className="max-w-[260px] px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <Link to={`/activities/${a.id}`} className="truncate font-medium hover:text-accent" onClick={(e) => e.stopPropagation()}>
                            {a.name}
                          </Link>
                          {a.type !== 'running' && <Badge>{ACTIVITY_TYPE_LABEL[a.type]}</Badge>}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right">{fmtKm(a.distanceMeters, 2)} km</td>
                      <td className="px-2 py-2.5 text-right">{fmtDuration(a.durationSeconds)}</td>
                      <td className="px-2 py-2.5 text-right">{fmtPace(pace(a))}</td>
                      <td className="px-2 py-2.5 text-right">{fmtNum(a.avgHeartRate)}</td>
                      <td className="px-2 py-2.5 text-right">{fmtNum(a.maxHeartRate)}</td>
                      <td className="px-2 py-2.5 text-right">{fmtNum(a.avgCadence)}</td>
                      <td className="px-2 py-2.5 text-right">{a.elevationGain != null ? `${fmtNum(a.elevationGain)} m` : '–'}</td>
                      <td className="px-2 py-2.5 text-right">{fmtNum(a.calories)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <ul className="divide-y divide-line md:hidden">
              {pageRows.map((a) => (
                <li key={a.id}>
                  <Link to={`/activities/${a.id}`} className="block py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium">{a.name}</span>
                      <span className="shrink-0 text-xs text-ink-3">{formatDayKey(dayKey(a.startTime, tz))}</span>
                    </div>
                    <div className="mt-1 grid grid-cols-4 gap-2 text-xs tabular text-ink-2">
                      <span>
                        <b className="text-ink">{fmtKm(a.distanceMeters, 2)}</b> km
                      </span>
                      <span>{fmtDuration(a.durationSeconds)}</span>
                      <span>{fmtPace(pace(a))}</span>
                      <span>{a.avgHeartRate ? `${a.avgHeartRate} bpm` : '–'}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
              <span className="tabular">
                {page * PAGE + 1}–{Math.min(filtered.length, page * PAGE + PAGE)} of {filtered.length}
              </span>
              <div className="flex items-center gap-1">
                <button className="btn px-2" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                  <ChevronLeft size={16} />
                </button>
                <span className="px-2 tabular">
                  {page + 1} / {pages}
                </span>
                <button className="btn px-2" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
