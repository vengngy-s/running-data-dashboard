import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { PRESET_LABEL, presetRange, todayKey, type DateRange, type RangePreset } from '../lib/dates'
import { useAppData } from '../data/store'
import { palette, type Palette } from '../lib/theme'

/** Chart colours for the current theme (pages re-render when the theme changes). */
export const COLORS = new Proxy({} as Palette, { get: (_t, k: string) => palette()[k as keyof Palette] })

// ---------- Shared date range (persists while navigating) ----------

interface RangeCtx {
  preset: RangePreset
  setPreset: (p: RangePreset) => void
  custom: { start: string; end: string }
  setCustom: (c: { start: string; end: string }) => void
  range: DateRange
}
const RangeContext = createContext<RangeCtx | null>(null)

export function RangeProvider({ children }: { children: ReactNode }) {
  const { settings } = useAppData()
  const tz = settings.timezone
  const [preset, setPreset] = useState<RangePreset>('year')
  const today = todayKey(tz)
  const [custom, setCustom] = useState({ start: `${today.slice(0, 4)}-01-01`, end: today })
  const range = useMemo(() => presetRange(preset, tz, custom), [preset, tz, custom])
  return <RangeContext.Provider value={{ preset, setPreset, custom, setCustom, range }}>{children}</RangeContext.Provider>
}

export function useRange() {
  const c = useContext(RangeContext)
  if (!c) throw new Error('useRange outside provider')
  return c
}

export function RangeFilter() {
  const { preset, setPreset, custom, setCustom } = useRange()
  const presets: RangePreset[] = ['today', 'week', 'month', 'quarter', 'year', 'all', 'custom']
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="seg" role="group" aria-label="Date range">
        {presets.map((p) => (
          <button key={p} aria-pressed={preset === p} onClick={() => setPreset(p)}>
            {PRESET_LABEL[p]}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="flex items-center gap-2 text-sm">
          <input type="date" className="input" value={custom.start} max={custom.end} onChange={(e) => e.target.value && setCustom({ ...custom, start: e.target.value })} aria-label="Start date" />
          <span className="text-ink-3">to</span>
          <input type="date" className="input" value={custom.end} min={custom.start} onChange={(e) => e.target.value && setCustom({ ...custom, end: e.target.value })} aria-label="End date" />
        </div>
      )}
    </div>
  )
}

// ---------- Layout bits ----------

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

export function Card({ title, subtitle, action, children, className = '' }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Delta({ pct, invert = false, suffix = '' }: { pct: number | null; invert?: boolean; suffix?: string }) {
  if (pct == null || !isFinite(pct)) return <span className="text-xs text-ink-3">no comparison</span>
  const flat = Math.abs(pct) < 0.5
  const good = invert ? pct < 0 : pct > 0
  const Icon = flat ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight
  const cls = flat ? 'text-ink-3' : good ? 'text-up' : 'text-bad'
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular ${cls}`}>
      <Icon size={13} aria-hidden />
      {Math.abs(pct).toFixed(1)}%{suffix}
    </span>
  )
}

export function StatCard({ label, value, unit, icon, delta, foot }: { label: string; value: string; unit?: string; icon?: ReactNode; delta?: ReactNode; foot?: ReactNode }) {
  return (
    <div className="card flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between text-ink-2">
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
        <span className="text-ink-3">{icon}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-semibold tabular tracking-tight">{value}</span>
        {unit && <span className="text-sm text-ink-2">{unit}</span>}
      </div>
      <div className="flex min-h-4 items-center justify-between gap-2 text-xs text-ink-3">
        {delta}
        {foot && <span className="truncate">{foot}</span>}
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-line text-sm text-ink-3">{children}</div>
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'accent'; children: ReactNode }) {
  const cls =
    tone === 'good'
      ? 'bg-ok-bg text-ok-ink border-ok-line'
      : tone === 'warn'
        ? 'bg-warn-bg text-warn-ink border-warn-line'
        : tone === 'accent'
          ? 'bg-accent-soft text-accent-ink border-accent-line'
          : 'bg-panel-2 text-ink-2 border-line'
  return <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Dark tooltip shell for Recharts. */
export function TipBox({ title, rows }: { title: ReactNode; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-tip px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 font-medium text-ink">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-ink-2">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="tabular text-ink">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

export function Loading() {
  return (
    <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-ink-2">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
      <span className="text-sm">Loading your running data…</span>
    </div>
  )
}
