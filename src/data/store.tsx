// App data context. Pages only use useAppData(), so the source can change
// without touching them.
//   cloud mode (Supabase configured, owner signed in): profile, settings, goals
//     and activities come from the rdd_ tables. If no activities have been
//     imported yet, the sample dataset is shown and clearly labelled.
//   local mode (Supabase not configured, e.g. `npm run dev` without .env.local):
//     sample data, with goals and settings kept in this browser.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { buildSampleDataset, type SampleDataset } from './sample'
import { useAuth } from './auth'
import * as db from './db'
import { supabase } from '../lib/supabase'
import { computePRs, filterByTypes } from '../lib/stats'
import { RUNNING_TYPES, type Activity, type Goal, type GoalType, type Settings, type StreamPoint } from '../lib/types'

export interface SyncInfo {
  lastSyncAt: string | null
  status: 'idle' | 'syncing' | 'success' | 'error'
  message: string | null
  importedCount: number
}

export interface GarminStatus {
  connected: boolean
  historyDone: boolean
  totalImported: number
  lastSuccessAt: string | null
}

/** A personal record set by an activity that the last sync imported. */
export interface NewPr {
  activityId: string
  label: string
  seconds: number
}

export interface Profile {
  email: string | null
  displayName: string | null
}

interface AppData {
  ready: boolean
  mode: 'cloud' | 'local'
  isSample: boolean
  loadError: string | null
  allActivities: Activity[]
  runs: Activity[]
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  profile: Profile
  updateDisplayName: (name: string) => Promise<string | null>
  goals: Goal[]
  saveGoal: (g: { id?: string; type: GoalType; target: number }) => Promise<string | null>
  deleteGoal: (id: string) => Promise<string | null>
  getStream: (id: string) => Promise<StreamPoint[] | null>
  getActivity: (id: string) => Activity | undefined
  sync: SyncInfo
  garmin: GarminStatus | null
  newPrs: NewPr[]
  dismissNewPrs: () => void
  runSync: (opts?: { auto?: boolean }) => Promise<void>
  reload: () => void
}

const Ctx = createContext<AppData | null>(null)

const LS_SETTINGS = 'rdd.settings.v1'
const LS_GOALS = 'rdd.goals.v1'
const LS_SYNC = 'rdd.sync.v1'

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}
function loadArr<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage unavailable: keep in memory */
  }
}

const browserTz = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Phnom_Penh'
  } catch {
    return 'Asia/Phnom_Penh'
  }
})()

const DEFAULT_GOALS: Goal[] = [
  { id: 'g1', type: 'weekly_distance', target: 40, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'g2', type: 'monthly_distance', target: 150, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'g3', type: 'yearly_distance', target: 1500, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'g4', type: 'weekly_runs', target: 4, createdAt: '2026-01-01T00:00:00Z' },
]

const errMsg = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e))

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const cloud = status === 'ready' && !!supabase && !!user
  const mode: 'cloud' | 'local' = cloud ? 'cloud' : 'local'

  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [sample, setSample] = useState<SampleDataset | null>(null)
  const [settings, setSettings] = useState<Settings>(() =>
    cloud ? { timezone: browserTz, includedTypes: RUNNING_TYPES } : load<Settings>(LS_SETTINGS, { timezone: browserTz, includedTypes: RUNNING_TYPES }),
  )
  const [profile, setProfile] = useState<Profile>({ email: user?.email ?? null, displayName: null })
  const [goals, setGoals] = useState<Goal[]>(() => (cloud ? [] : loadArr(LS_GOALS, DEFAULT_GOALS)))
  const [sync, setSync] = useState<SyncInfo>(() =>
    cloud ? { lastSyncAt: null, status: 'idle', message: null, importedCount: 0 } : load<SyncInfo>(LS_SYNC, { lastSyncAt: null, status: 'idle', message: null, importedCount: 0 }),
  )
  const [nonce, setNonce] = useState(0)
  const [garmin, setGarmin] = useState<GarminStatus | null>(null)
  const [newPrs, setNewPrs] = useState<NewPr[]>([])
  // Activity ids that existed before a sync imported something; used to spot new PRs.
  const idsBeforeSync = useRef<Set<string> | null>(null)
  const activitiesRef = useRef<Activity[]>([])
  activitiesRef.current = activities

  useEffect(() => {
    let live = true
    setLoaded(false)
    setLoadError(null)
    ;(async () => {
      try {
        if (cloud) {
          const sb = supabase!
          const [p, g, acts, last, st] = await Promise.all([db.fetchProfile(sb, user!.id), db.fetchGoals(sb), db.fetchActivities(sb), db.fetchLastSync(sb), db.fetchSyncState(sb)])
          if (!live) return
          if (p) {
            setSettings(db.profileToSettings(p))
            setProfile({ email: p.email ?? user!.email ?? null, displayName: p.display_name })
          }
          setGoals(g)
          setActivities(acts)
          if (last)
            setSync((cur) => (cur.status !== 'idle' ? cur : { lastSyncAt: last.sync_date, status: 'idle', message: last.sync_status === 'error' ? `Last sync failed: ${last.error_message ?? 'unknown error'}` : null, importedCount: last.imported_count }))
          setGarmin(st ? { connected: true, historyDone: st.backfill_done, totalImported: st.total_imported, lastSuccessAt: st.last_success_at } : { connected: false, historyDone: false, totalImported: 0, lastSuccessAt: null })
          // Nothing imported yet: show the sample dataset (labelled) until Garmin sync is connected.
          setSample(acts.length ? null : buildSampleDataset())
        } else {
          await new Promise((r) => setTimeout(r, 30)) // let the shell paint first
          if (!live) return
          setSample(buildSampleDataset())
        }
      } catch (e) {
        if (live) setLoadError(errMsg(e))
      } finally {
        if (live) setLoaded(true)
      }
    })()
    return () => {
      live = false
    }
  }, [cloud, user, nonce])

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((s) => {
        const next = { ...s, ...patch }
        if (cloud) {
          db.updateProfile(supabase!, user!.id, { timezone: next.timezone, included_types: next.includedTypes }).catch((e) => setLoadError(`Could not save settings: ${errMsg(e)}`))
        } else save(LS_SETTINGS, next)
        return next
      })
    },
    [cloud, user],
  )

  const updateDisplayName = useCallback(
    async (name: string) => {
      try {
        if (cloud) await db.updateProfile(supabase!, user!.id, { display_name: name.trim() || null })
        setProfile((p) => ({ ...p, displayName: name.trim() || null }))
        return null
      } catch (e) {
        return errMsg(e)
      }
    },
    [cloud, user],
  )

  const saveGoal = useCallback(
    async (g: { id?: string; type: GoalType; target: number }) => {
      try {
        if (cloud) {
          const saved = await db.upsertGoal(supabase!, user!.id, g)
          setGoals((list) => (g.id ? list.map((x) => (x.id === g.id ? saved : x)) : [...list, saved]))
        } else {
          setGoals((list) => {
            const next = g.id
              ? list.map((x) => (x.id === g.id ? { ...x, type: g.type, target: g.target } : x))
              : [...list, { id: crypto.randomUUID?.() ?? String(Date.now()), type: g.type, target: g.target, createdAt: new Date().toISOString() }]
            save(LS_GOALS, next)
            return next
          })
        }
        return null
      } catch (e) {
        return errMsg(e)
      }
    },
    [cloud, user],
  )

  const deleteGoal = useCallback(
    async (id: string) => {
      try {
        if (cloud) await db.removeGoal(supabase!, id)
        setGoals((list) => {
          const next = list.filter((g) => g.id !== id)
          if (!cloud) save(LS_GOALS, next)
          return next
        })
        return null
      } catch (e) {
        return errMsg(e)
      }
    },
    [cloud],
  )

  const runSync = useCallback(async (opts: { auto?: boolean } = {}) => {
    if (!cloud) {
      setSync((s) => ({ ...s, status: 'syncing', message: null }))
      await new Promise((r) => setTimeout(r, 600))
      const next: SyncInfo = {
        lastSyncAt: new Date().toISOString(),
        status: 'success',
        message: 'Local demo mode: sign-in and Garmin sync need Supabase to be configured.',
        importedCount: 0,
      }
      save(LS_SYNC, next)
      setSync(next)
      return
    }
    // Cloud: call the Edge Function batch by batch until the import is complete.
    // An automatic sync (on opening the site) stays quiet unless it finds something.
    setSync((s) => ({ ...s, status: 'syncing', message: opts.auto ? null : 'Connecting to Garmin…' }))
    const before = new Set(activitiesRef.current.map((a) => a.id))
    let imported = 0
    let skippedFiles = 0
    try {
      for (let round = 0; round < 500; round++) {
        const r = await db.callGarminSync(supabase!)
        imported += r.imported
        skippedFiles += r.summaryOnly
        if (r.done) break
        setSync((s) => ({ ...s, status: 'syncing', message: `Importing from Garmin… ${r.totalImported.toLocaleString()} activities so far. You can keep using the app.` }))
      }
      setSync({
        lastSyncAt: new Date().toISOString(),
        status: 'success',
        message: imported
          ? `Imported ${imported.toLocaleString()} new ${imported === 1 ? 'activity' : 'activities'} from Garmin.${skippedFiles ? ` ${skippedFiles} run file(s) couldn't be read, so their PRs are estimated.` : ''}`
          : opts.auto
            ? null
            : 'Everything is up to date.',
        importedCount: imported,
      })
      if (imported) {
        idsBeforeSync.current = before
        setNonce((n) => n + 1) // reload activities
      }
      else db.fetchSyncState(supabase!).then((st) => st && setGarmin({ connected: true, historyDone: st.backfill_done, totalImported: st.total_imported, lastSuccessAt: st.last_success_at }))
    } catch (e) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      setSync((s) => ({
        ...s,
        status: offline && opts.auto ? 'idle' : 'error',
        message: offline
          ? opts.auto
            ? null
            : "You're offline. Showing your saved data; sync again when you're back online."
          : `Sync failed: ${errMsg(e)}${imported ? ` (${imported} activities were imported before the error; sync again to continue.)` : ''}`,
      }))
      if (imported) setNonce((n) => n + 1)
    }
  }, [cloud])

  // Automatic Garmin check (signed in):
  //  - every time the site / installed app is opened,
  //  - every hour while it stays open,
  //  - when you come back to it after more than an hour away.
  // Each check only adds activities that aren't in the dashboard yet.
  const AUTO_SYNC_EVERY_MS = 60 * 60 * 1000
  const lastAutoCheck = useRef(0)
  const syncing = sync.status === 'syncing'
  const syncingRef = useRef(false)
  syncingRef.current = syncing
  useEffect(() => {
    if (!cloud || !loaded || loadError) return
    const check = (force = false) => {
      if (syncingRef.current || document.visibilityState !== 'visible') return
      if (!force && Date.now() - lastAutoCheck.current < AUTO_SYNC_EVERY_MS) return
      lastAutoCheck.current = Date.now()
      runSync({ auto: true })
    }
    if (lastAutoCheck.current === 0) check(true)
    const timer = setInterval(() => check(), AUTO_SYNC_EVERY_MS)
    const onVisible = () => check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [cloud, loaded, loadError, runSync, AUTO_SYNC_EVERY_MS])

  // After a sync that imported activities: did any of them set a new personal record?
  useEffect(() => {
    const before = idsBeforeSync.current
    if (!loaded || !before || !cloud) return
    idsBeforeSync.current = null
    const fresh = new Set(activities.filter((a) => !before.has(a.id)).map((a) => a.id))
    if (!fresh.size) return
    const found: NewPr[] = []
    for (const pr of computePRs(filterByTypes(activities, settings.includedTypes))) {
      for (const h of pr.history) if (h.verified && fresh.has(h.activity.id)) found.push({ activityId: h.activity.id, label: pr.label, seconds: h.seconds })
    }
    if (found.length) setNewPrs(found)
  }, [loaded, cloud, activities, settings.includedTypes])

  const isSample = !!sample
  const allActivities = sample ? sample.activities : activities
  const runs = useMemo(() => filterByTypes(allActivities, settings.includedTypes), [allActivities, settings.includedTypes])
  const byId = useMemo(() => new Map(allActivities.map((a) => [a.id, a])), [allActivities])

  const getStream = useCallback(
    async (id: string) => {
      if (sample) return sample.stream(id)
      if (!cloud) return null
      const a = byId.get(id)
      if (a && !a.hasStream) return null
      return db.fetchStream(supabase!, id)
    },
    [sample, cloud, byId],
  )

  const value: AppData = {
    ready: loaded && (!!sample || cloud),
    mode,
    isSample,
    loadError,
    allActivities,
    runs,
    settings,
    updateSettings,
    profile,
    updateDisplayName,
    goals,
    saveGoal,
    deleteGoal,
    getStream,
    getActivity: (id) => byId.get(id),
    sync,
    garmin,
    newPrs,
    dismissNewPrs: () => setNewPrs([]),
    runSync,
    reload: () => setNonce((n) => n + 1),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppData() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAppData outside provider')
  return c
}
