import { useMemo } from 'react'
import { Info, Medal, TrendingDown, TrendingUp } from 'lucide-react'
import { useAppData } from '../data/store'
import { Card, Empty, PageHeader } from '../components/ui'
import { buildInsights, type Insight } from '../lib/insights'

export function InsightRow({ i }: { i: Insight }) {
  const Icon = i.tone === 'record' ? Medal : i.tone === 'positive' ? TrendingUp : i.tone === 'negative' ? TrendingDown : Info
  const color = i.tone === 'record' ? 'text-accent bg-accent-soft' : i.tone === 'positive' ? 'text-[#4ade80] bg-[#0d2a17]' : i.tone === 'negative' ? 'text-bad bg-[#2a1515]' : 'text-series-2 bg-[#10223a]'
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-panel-2/50 p-3">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${color}`}>
        <Icon size={17} aria-hidden />
      </div>
      <div>
        <div className="text-sm font-medium">{i.title}</div>
        <div className="mt-0.5 text-xs text-ink-2">{i.detail}</div>
      </div>
    </div>
  )
}

export default function Insights() {
  const { runs, settings } = useAppData()
  const insights = useMemo(() => buildInsights(runs, settings.timezone), [runs, settings.timezone])
  return (
    <div>
      <PageHeader title="Running Insights" subtitle="Calculated from your activities. Descriptive only, not medical or coaching advice." />
      <Card>
        {insights.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {insights.map((i) => (
              <InsightRow key={i.id} i={i} />
            ))}
          </div>
        ) : (
          <Empty>Not enough data for insights yet.</Empty>
        )}
      </Card>
    </div>
  )
}
