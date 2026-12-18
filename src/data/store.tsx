// App data context.
// Phase 1: activities come from the sample dataset; goals and settings are kept
// in localStorage. Phase 2 swaps this provider's internals for Supabase without
// changing any page, because pages only use the hooks below.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { buildSampleDataset, type SampleDataset } from './sample'
import { filterByTypes } from '../lib/stats'
import { RUNNING_TYPES, type Activity, type Goal, type Settings, type StreamPoint } from '../lib/types'

export interface SyncInfo {
  lastSyncAt: string | null
  status: 'idle' | 'syncing' | 'success' | 'error'
  message: string | null
  importedCount: number
}

interface AppData {
  ready: boolean
  isSample: boolean
  allActivities: Activity[]
  /** Activities of the included types (running only by default). */
  runs: Activity[]
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  goals: Goal[]
  saveGoal: (g: Omit<Goal, 'id' | 'createdAt'> & { id?: string }) => void
  deleteGoal: (id: string) => void
  getStream: (id: string) => Promise<StreamPoint[] | null>
  getActivity: (id: string) => Activity | undefined
  sync: SyncInfo
  runSync: () => Promise<void>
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

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [dataset, setDataset] = useState<SampleDataset | null>(null)
  const [settings, setSettings] = useState<Settings>(() =>
    load<Settings>(LS_SETTINGS, { timezone: browserTz, includedTypes: RUNNING_TYPES }),
  )
  const [goals, setGoals] = useState<Goal[]>(() => loadArr(LS_GOALS, DEFAULT_GOALS))
  const [sync, setSync] = useState<SyncInfo>(() =>
    load<SyncInfo>(LS_SYNC, { lastSyncAt: null, status: 'idle', message: null, importedCount: 0 }),
  )

  useEffect(() => {
    // Defer so the shell paints first; generation takes a few hundred ms.
    const id = setTimeout(() => setDataset(buildSampleDataset()), 30)
    return () => clearTimeout(id)
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch }
      save(LS_SETTINGS, next)
      return next
    })
  }, [])

  const saveGoal = useCallback((g: Omit<Goal, 'id' | 'createdAt'> & { id?: string }) => {
    setGoals((list) => {
      const exists = g.id && list.some((x) => x.id === g.id)
      const next = exists
        ? list.map((x) => (x.id === g.id ? { ...x, type: g.type, target: g.target } : x))
        : [...list, { id: crypto.randomUUID?.() ?? String(Date.now()), type: g.type, target: g.target, createdAt: new Date().toISOString() }]
      save(LS_GOALS, next)
      return next
    })
  }, [])

  const deleteGoal = useCallback((id: string) => {
    setGoals((list) => {
      const next = list.filter((g) => g.id !== id)
      save(LS_GOALS, next)
      return next
    })
  }, [])

  const runSync = useCallback(async () => {
    setSync((s) => ({ ...s, status: 'syncing', message: null }))
    await new Promise((r) => setTimeout(r, 900))
    // Phase 3 replaces this with a call to the Supabase Edge Function that
    // talks to the Garmin Personal API. In sample mode nothing new is imported.
    const next: SyncInfo = {
      lastSyncAt: new Date().toISOString(),
      status: 'success',
      message: 'Sample mode: Garmin sync is not connected yet, so no new activities were imported.',
      importedCount: 0,
    }
    save(LS_SYNC, next)
    setSync(next)
  }, [])

  const allActivities = dataset?.activities ?? []
  const runs = useMemo(() => filterByTypes(allActivities, settings.includedTypes), [allActivities, settings.includedTypes])
  const byId = useMemo(() => new Map(allActivities.map((a) => [a.id, a])), [allActivities])

  const value: AppData = {
    ready: !!dataset,
    isSample: true,
    allActivities,
    runs,
    settings,
    updateSettings,
    goals,
    saveGoal,
    deleteGoal,
    getStream: async (id) => dataset?.stream(id) ?? null,
    getActivity: (id) => byId.get(id),
    sync,
    runSync,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppData() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAppData outside provider')
  return c
}
