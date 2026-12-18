import { describe, expect, it } from 'vitest'
import { Encoder, Profile } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
import { syncOnce, type ImportPayload, type SyncRepo, type SyncState } from '../../supabase/functions/_shared/sync.ts'
import { GarminError, type GarminActivitySummary, type GarminApi } from '../../supabase/functions/_shared/garmin.ts'

function fitFor(km: number, start: Date) {
  const enc = new Encoder()
  const mesg = (num: number, f: Record<string, unknown>) => enc.onMesg(num, f as never)
  mesg(Profile.MesgNum.FILE_ID, { manufacturer: 'garmin', product: 0, timeCreated: start, type: 'activity', serialNumber: 1 })
  const secs = Math.round(km * 330)
  for (let s = 0; s <= secs; s++)
    mesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + s * 1000), distance: (s / secs) * km * 1000, positionLat: 137916172 + s * 100, positionLong: 1251744357, heartRate: 150 })
  mesg(Profile.MesgNum.SESSION, { timestamp: new Date(start.getTime() + secs * 1000), startTime: start, sport: 'running', subSport: 'generic', totalTimerTime: secs, totalDistance: km * 1000, avgHeartRate: 150, maxHeartRate: 165 })
  return zipSync({ 'a.fit': enc.close() })
}

function makeGarmin(list: GarminActivitySummary[], opts: { brokenFile?: string; expireTokensAfter?: number } = {}) {
  const calls = { token: 0, search: 0, download: 0 }
  let issued = 0
  const api: GarminApi = {
    async getToken() {
      calls.token++
      issued++
      return { token: 'tok' + issued, expiresAt: Date.now() + 24 * 3600_000 }
    },
    async search(token, start, limit) {
      calls.search++
      if (opts.expireTokensAfter && calls.search > opts.expireTokensAfter && token === 'tok1') throw new GarminError('expired', 401)
      return list.slice(start, start + limit)
    },
    async download(_t, id) {
      calls.download++
      if (id === opts.brokenFile) throw new GarminError('server error', 500)
      const a = list.find((x) => String(x.activityId) === id)!
      return fitFor((a.distance ?? 5000) / 1000, new Date(a.startTimeGMT!.replace(' ', 'T') + 'Z'))
    },
  }
  return { api, calls }
}

function makeRepo() {
  const rows = new Map<string, ImportPayload>()
  let state: SyncState = { backfill_done: false, backfill_offset: 0, total_imported: 0, synced_through: null }
  let token: { token: string; expiresAt: number } | null = null
  const repo: SyncRepo = {
    async getState() {
      return { ...state }
    },
    async saveState(_u, s) {
      state = { backfill_done: s.backfill_done, backfill_offset: s.backfill_offset, total_imported: s.total_imported, synced_through: s.synced_through }
    },
    async knownGarminIds(_u, ids) {
      return new Set(ids.filter((i) => rows.has(i)))
    },
    async latestGarminStart() {
      let m: string | null = null
      for (const r of rows.values()) if (!m || r.start_time > m) m = r.start_time
      return m
    },
    async importActivity(p) {
      if (rows.has(p.garmin_activity_id)) return 'duplicate'
      rows.set(p.garmin_activity_id, p)
      return 'inserted'
    },
    async getCachedToken() {
      return token
    },
    async saveToken(_u, t, e) {
      token = { token: t, expiresAt: e }
    },
  }
  return { repo, rows, getState: () => state }
}

/** Newest first, like Garmin. Every third activity is a walk (no FIT download). */
function history(n: number, startId = 1000): GarminActivitySummary[] {
  const out: GarminActivitySummary[] = []
  for (let i = 0; i < n; i++) {
    const day = new Date(Date.UTC(2026, 11, 17) - i * 86400000)
    const walk = i % 3 === 2
    out.push({
      activityId: startId + n - i,
      activityName: walk ? 'Walk' : 'Run',
      startTimeGMT: day.toISOString().slice(0, 10) + ' 22:30:00',
      activityType: { typeKey: walk ? 'walking' : 'running' },
      distance: walk ? 3000 : 5000 + (i % 5) * 1000,
      duration: walk ? 2000 : 1800,
      averageHR: 140,
      maxHR: 160,
      hasPolyline: true,
    })
  }
  return out
}

const fast = { sleep: async () => {}, pauseMs: 0 }

describe('Garmin sync', { timeout: 60000 }, () => {
  it('imports the full history in batches, exactly once', async () => {
    const list = history(130)
    const { api, calls } = makeGarmin(list)
    const { repo, rows, getState } = makeRepo()
    let rounds = 0
    let r
    do {
      r = await syncOnce({ userId: 'u', repo, garmin: api, maxFiles: 12, pageSize: 50, ...fast })
      rounds++
    } while (!r.done && rounds < 50)
    expect(r.done).toBe(true)
    expect(rows.size).toBe(130)
    expect(getState().backfill_done).toBe(true)
    expect(rounds).toBeGreaterThan(5) // ~87 runs / 12 files per call
    expect(calls.download).toBe(list.filter((a) => a.activityType?.typeKey === 'running').length)
    expect(calls.token).toBe(1) // cached between calls
    const run = rows.get(String(list[0].activityId))!
    expect(run.has_stream).toBe(true)
    expect(run.best_efforts.find((b) => b.distance_key === '5k')?.verified).toBe(true)
    expect(rows.get(String(list[2].activityId))!.has_stream).toBe(false) // walk: summary only
  })

  it('later syncs import only new activities and stop at known ones', async () => {
    const old = history(60)
    const { repo, rows } = makeRepo()
    let r
    do r = await syncOnce({ userId: 'u', repo, garmin: makeGarmin(old).api, ...fast })
    while (!r.done)
    const newer = history(3, 5000).map((a, i) => ({ ...a, startTimeGMT: `2026-12-2${3 - i} 22:30:00` }))
    const { api, calls } = makeGarmin([...newer, ...old])
    r = await syncOnce({ userId: 'u', repo, garmin: api, ...fast })
    expect(r.done).toBe(true)
    expect(r.imported).toBe(3)
    expect(rows.size).toBe(63)
    expect(calls.search).toBe(1)
  })

  it('does not skip activities when an incremental sync stops part-way', async () => {
    const old = history(40)
    const { repo, rows } = makeRepo()
    let r
    do r = await syncOnce({ userId: 'u', repo, garmin: makeGarmin(old).api, ...fast })
    while (!r.done)
    const newer = history(70, 9000).map((a, i) => ({ ...a, activityType: { typeKey: 'running' }, distance: 3000, startTimeGMT: new Date(Date.UTC(2027, 3, 1) - i * 86400000).toISOString().slice(0, 10) + ' 06:00:00' }))
    const { api } = makeGarmin([...newer, ...old])
    let rounds = 0
    do {
      r = await syncOnce({ userId: 'u', repo, garmin: api, maxFiles: 12, ...fast })
      rounds++
    } while (!r.done && rounds < 20)
    expect(rows.size).toBe(110)
  })

  it('falls back to the summary when a FIT download fails', async () => {
    const list = history(4)
    const { api } = makeGarmin(list, { brokenFile: String(list[0].activityId) })
    const { repo, rows } = makeRepo()
    const r = await syncOnce({ userId: 'u', repo, garmin: api, ...fast })
    expect(r.summaryOnly).toBe(1)
    const p = rows.get(String(list[0].activityId))!
    expect(p.has_stream).toBe(false)
    expect(p.best_efforts.every((b) => b.method === 'average_pace' && !b.verified)).toBe(true)
  })

  it('gets a new token once when Garmin answers 401', async () => {
    const list = history(120)
    const { api, calls } = makeGarmin(list, { expireTokensAfter: 1 })
    const { repo, rows } = makeRepo()
    let r
    do r = await syncOnce({ userId: 'u', repo, garmin: api, maxFiles: 200, ...fast })
    while (!r.done)
    expect(rows.size).toBe(120)
    expect(calls.token).toBe(2)
  })

  it('respects the time budget', async () => {
    let t = 0
    const { api } = makeGarmin(history(30))
    const { repo, rows } = makeRepo()
    const r = await syncOnce({ userId: 'u', repo, garmin: api, budgetMs: 1000, now: () => (t += 300), ...fast })
    expect(r.done).toBe(false)
    expect(rows.size).toBeLessThan(5)
  })
})
