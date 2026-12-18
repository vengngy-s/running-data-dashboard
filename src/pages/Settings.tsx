import { useMemo } from 'react'
import { FileUp, Link2, RefreshCw } from 'lucide-react'
import { useAppData } from '../data/store'
import { Badge, Card, PageHeader } from '../components/ui'
import { ACTIVITY_TYPE_LABEL, RUNNING_TYPES, type ActivityType } from '../lib/types'

const ALL_TYPES = Object.keys(ACTIVITY_TYPE_LABEL) as ActivityType[]

export default function SettingsPage() {
  const { settings, updateSettings, sync, runSync, allActivities, mode } = useAppData()
  const zones = useMemo(() => {
    let list: string[] = []
    try {
      list = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
    } catch {
      /* older browsers */
    }
    // Some browsers list only canonical zones; always offer these and the current value.
    return [...new Set([settings.timezone, 'Asia/Phnom_Penh', 'Asia/Bangkok', 'UTC', 'Europe/Brussels', ...list])].sort()
  }, [settings.timezone])
  const toggle = (t: ActivityType) => {
    const cur = settings.includedTypes
    const next = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]
    if (next.length) updateSettings({ includedTypes: next })
  }

  return (
    <div>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Timezone" subtitle={`Used for daily, ISO-week, monthly, quarterly and yearly grouping · ${mode === 'cloud' ? 'saved to your account' : 'saved in this browser'}`}>
          <select className="input w-full" value={settings.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Card>

        <Card title="Activity types in statistics" subtitle="Walking, cycling and swimming are excluded unless you turn them on">
          <div className="flex flex-wrap gap-2">
            {ALL_TYPES.map((t) => (
              <button key={t} onClick={() => toggle(t)} aria-pressed={settings.includedTypes.includes(t)} className={`rounded-full border px-3 py-1 text-xs ${settings.includedTypes.includes(t) ? 'border-accent bg-accent-soft text-[#ffb07f]' : 'border-line text-ink-3 hover:text-ink'}`}>
                {ACTIVITY_TYPE_LABEL[t]}
                <span className="ml-1 text-ink-3">{allActivities.filter((a) => a.type === t).length}</span>
              </button>
            ))}
          </div>
          <button className="mt-3 text-xs text-accent hover:underline" onClick={() => updateSettings({ includedTypes: RUNNING_TYPES })}>
            Reset to running only
          </button>
        </Card>

        <Card
          title="Garmin Connect"
          subtitle="Garmin Connect Personal API (your own data, read-only)"
          action={<Badge tone="warn">Not connected</Badge>}
        >
          <p className="text-sm text-ink-2">
            Coming in Phase 3. You'll create a Personal API key in Garmin Connect on the web (Settings → Personal API Key). The key is stored only in Supabase Edge Function secrets, never in this app's code or the GitHub repo.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn" disabled>
              <Link2 size={15} /> Connect Garmin
            </button>
            <button className="btn" onClick={runSync} disabled={sync.status === 'syncing'}>
              <RefreshCw size={15} className={sync.status === 'syncing' ? 'animate-spin' : ''} /> Sync now
            </button>
            <span className="text-xs text-ink-3">Last sync: {sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString() : 'never'}</span>
          </div>
        </Card>

        <Card title="Import files" subtitle=".FIT, .GPX, .TCX and Garmin CSV exports">
          <p className="text-sm text-ink-2">Coming in Phase 4. Imported files go through the same pipeline: exact-distance PRs from full-detail data, then a thinned copy is stored. Duplicate activities are detected and skipped.</p>
          <button className="btn mt-4" disabled>
            <FileUp size={15} /> Choose files
          </button>
        </Card>
      </div>
    </div>
  )
}
