import { CheckCircle2 } from 'lucide-react'
import { goalMessage, type GoalProgress } from '../lib/goals'
import { GOAL_LABEL } from '../lib/types'

export default function GoalBar({ p, compact = false }: { p: GoalProgress; compact?: boolean }) {
  const done = p.pct >= 100
  const fmt = (v: number) => (p.unit === 'km' ? v.toLocaleString(undefined, { maximumFractionDigits: 1 }) : String(Math.round(v)))
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-ink">
          {GOAL_LABEL[p.goal.type]}
          {!compact && <span className="ml-2 text-xs font-normal text-ink-3">{p.periodLabel}</span>}
        </span>
        <span className="tabular text-ink-2">
          <span className="font-semibold text-ink">{fmt(p.current)}</span> / {fmt(p.target)} {p.unit}
        </span>
      </div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-panel-2" role="progressbar" aria-valuenow={Math.round(p.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={GOAL_LABEL[p.goal.type]}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, p.pct)}%`, background: done ? 'var(--color-good)' : 'var(--color-accent)' }} />
        {!done && p.elapsedPct < 100 && <div className="absolute top-0 h-full w-0.5 bg-ink-2/60" style={{ left: `${p.elapsedPct}%` }} title="Where you'd be at an even pace" />}
      </div>
      <div className="mt-1.5 flex items-center justify-between text-xs">
        <span className={`flex items-center gap-1 ${done ? 'text-ok-ink' : 'text-ink-3'}`}>
          {done && <CheckCircle2 size={13} aria-hidden />}
          {goalMessage(p)}
        </span>
        <span className="tabular text-ink-2">{Math.round(p.pct)}%</span>
      </div>
    </div>
  )
}
