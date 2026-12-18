import { useMemo, useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useAppData } from '../data/store'
import { Card, Empty, PageHeader } from '../components/ui'
import GoalBar from '../components/GoalBar'
import { goalProgress } from '../lib/goals'
import { periodLabel, todayKey } from '../lib/dates'
import { groupByPeriod, type Period } from '../lib/stats'
import { GOAL_LABEL, type Goal, type GoalType } from '../lib/types'

const TYPES = Object.keys(GOAL_LABEL) as GoalType[]

function GoalForm({ initial, onSave, onCancel }: { initial?: Goal; onSave: (g: { type: GoalType; target: number; id?: string }) => Promise<void>; onCancel: () => void }) {
  const [type, setType] = useState<GoalType>(initial?.type ?? 'weekly_distance')
  const [target, setTarget] = useState(String(initial?.target ?? 40))
  const unit = type.endsWith('runs') ? 'runs' : 'km'
  const [busy, setBusy] = useState(false)
  const valid = Number(target) > 0
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-line bg-panel-2/60 p-3 sm:flex-row sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid) return
        setBusy(true)
        await onSave({ id: initial?.id, type, target: Number(target) })
        setBusy(false)
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-ink-2">
        Goal
        <select className="input" value={type} onChange={(e) => setType(e.target.value as GoalType)}>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {GOAL_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-2">
        Target ({unit})
        <input className="input w-32" type="number" min={1} step={unit === 'km' ? 0.5 : 1} value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={!valid || busy}>
          <Check size={15} /> Save
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          <X size={15} /> Cancel
        </button>
      </div>
    </form>
  )
}

export default function Goals() {
  const { goals, runs, settings, saveGoal, deleteGoal } = useAppData()
  const tz = settings.timezone
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const onSave = async (g: { id?: string; type: GoalType; target: number }) => {
    const err = await saveGoal(g)
    if (err) setError(`Could not save goal: ${err}`)
    else {
      setError(null)
      setEditing(null)
    }
  }
  const onDelete = async (id: string) => {
    const err = await deleteGoal(id)
    setError(err ? `Could not delete goal: ${err}` : null)
  }
  const progress = goals.map((g) => goalProgress(g, runs, tz))
  const achieved = progress.filter((p) => p.pct >= 100)

  return (
    <div>
      <PageHeader title="Goals" subtitle="Progress for the current week (ISO), month and year.">
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={15} /> Add goal
        </button>
      </PageHeader>

      {error && (
        <p className="mb-4 rounded-lg border border-[#5a2020] bg-[#2a1212] px-3 py-2 text-xs text-[#fca5a5]" role="alert">
          {error}
        </p>
      )}
      {achieved.length > 0 && (
        <div className="mb-4 rounded-2xl border border-[#164d28] bg-gradient-to-r from-[#0d2a17] to-panel p-4">
          <div className="text-sm font-semibold text-[#4ade80]">
            {achieved.length === 1 ? 'Goal achieved!' : `${achieved.length} goals achieved!`}
          </div>
          <div className="mt-1 text-sm text-ink-2">{achieved.map((p) => GOAL_LABEL[p.goal.type]).join(', ')}: done for {achieved[0].periodLabel.toLowerCase()}. Keep it up.</div>
        </div>
      )}

      {editing === 'new' && (
        <div className="mb-4">
          <GoalForm onCancel={() => setEditing(null)} onSave={onSave} />
        </div>
      )}

      {progress.length === 0 ? (
        <Empty>No goals yet. Add one to start tracking.</Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {progress.map((p) => (
            <Card
              key={p.goal.id}
              action={
                <div className="flex gap-1">
                  <button className="btn px-2 py-1" onClick={() => setEditing(p.goal.id)} aria-label="Edit goal">
                    <Pencil size={14} />
                  </button>
                  <button className="btn px-2 py-1" onClick={() => onDelete(p.goal.id)} aria-label="Delete goal">
                    <Trash2 size={14} />
                  </button>
                </div>
              }
              title={<span className="text-xs font-medium uppercase tracking-wide text-ink-3">{p.periodLabel}</span>}
            >
              {editing === p.goal.id ? (
                <GoalForm initial={p.goal} onCancel={() => setEditing(null)} onSave={onSave} />
              ) : (
                <>
                  <GoalBar p={p} />
                  <GoalHistory goal={p.goal} />
                </>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

/** Hit/miss for the previous completed periods. */
function GoalHistory({ goal }: { goal: Goal }) {
  const { runs, settings } = useAppData()
  const tz = settings.timezone
  const period: Period = goal.type.startsWith('weekly') ? 'week' : goal.type.startsWith('monthly') ? 'month' : 'year'
  const rows = useMemo(() => groupByPeriod(runs, period, tz, { fillTo: todayKey(tz) }).slice(0, -1).slice(period === 'year' ? -3 : -10), [runs, period, tz])
  if (!rows.length) return null
  const isRuns = goal.type.endsWith('runs')
  const hits = rows.filter((r) => (isRuns ? r.count : r.distance / 1000) >= goal.target).length
  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="mb-2 flex justify-between text-xs text-ink-3">
        <span>Previous {period}s</span>
        <span>
          Hit {hits} of {rows.length}
        </span>
      </div>
      <div className="flex gap-1">
        {rows.map((r) => {
          const v = isRuns ? r.count : r.distance / 1000
          const hit = v >= goal.target
          return (
            <div key={r.key} className="flex-1" title={`${periodLabel(r.key)}: ${isRuns ? v : v.toFixed(1)} ${isRuns ? 'runs' : 'km'}`}>
              <div className={`flex h-7 items-center justify-center rounded-md text-[10px] tabular ${hit ? 'bg-[#0d2a17] text-[#4ade80]' : 'bg-panel-2 text-ink-3'}`}>{isRuns ? v : Math.round(v)}</div>
              <div className="mt-1 truncate text-center text-[10px] text-ink-3">{periodLabel(r.key).split(' ')[0]}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
