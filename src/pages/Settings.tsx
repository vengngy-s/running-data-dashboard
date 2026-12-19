import { useMemo } from 'react'
import { FileUp, RefreshCw } from 'lucide-react'
import { useAppData } from '../data/store'
import { Badge, Card, PageHeader } from '../components/ui'
import { ACTIVITY_TYPE_LABEL, RUNNING_TYPES, type ActivityType } from '../lib/types'
import { useTheme } from '../lib/theme'
import { THEME_OPTIONS } from '../components/ThemeMenu'

const ALL_TYPES = Object.keys(ACTIVITY_TYPE_LABEL) as ActivityType[]

export default function SettingsPage() {
  const { settings, updateSettings, sync, runSync, allActivities, mode, garmin } = useAppData()
  const { pref, setPref } = useTheme()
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
        <Card title="Appearance" subtitle="System follows your phone or computer setting. Saved on this device.">
          <div className="seg" role="group" aria-label="Theme">
            {THEME_OPTIONS.map((o) => (
              <button key={o.value} aria-pressed={pref === o.value} onClick={() => setPref(o.value)} className="inline-flex items-center gap-1.5">
                <o.icon size={14} aria-hidden /> {o.label}
              </button>
            ))}
          </div>
        </Card>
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
              <button key={t} onClick={() => toggle(t)} aria-pressed={settings.includedTypes.includes(t)} className={`rounded-full border px-3 py-1 text-xs ${settings.includedTypes.includes(t) ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line text-ink-3 hover:text-ink'}`}>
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
          action={<Badge tone={garmin?.connected ? 'good' : 'warn'}>{mode !== 'cloud' ? 'Needs sign-in' : garmin?.connected ? 'Connected' : 'Not synced yet'}</Badge>}
        >
          {mode !== 'cloud' ? (
            <p className="text-sm text-ink-2">Garmin sync works when the app is connected to Supabase and you're signed in.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-ink-3">Last successful sync</dt>
                <dd>{garmin?.lastSuccessAt ? new Date(garmin.lastSuccessAt).toLocaleString() : 'never'}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">History import</dt>
                <dd>{garmin?.historyDone ? 'Complete' : garmin?.connected ? 'In progress: press Sync to continue' : 'Not started'}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Activities imported</dt>
                <dd className="tabular">{(garmin?.totalImported ?? 0).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Automatic sync</dt>
                <dd>When you open the app, hourly while it's open, and daily at 06:15</dd>
              </div>
            </dl>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" onClick={() => runSync()} disabled={sync.status === 'syncing'}>
              <RefreshCw size={15} className={sync.status === 'syncing' ? 'animate-spin' : ''} /> {sync.status === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
          </div>
          <p className="mt-3 text-xs text-ink-3">The Garmin key is stored only in Supabase Edge Function secrets, never in this app or the GitHub repo.</p>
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
