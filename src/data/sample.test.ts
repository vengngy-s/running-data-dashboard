import { describe, expect, it } from 'vitest'
import { buildSampleDataset } from './sample'
import { computePRs, filterByTypes, summarize } from '../lib/stats'
import { RUNNING_TYPES } from '../lib/types'
import { fmtDuration, fmtPace } from '../lib/format'

describe('sample dataset', () => {
  it('is realistic and consistent', () => {
    const t0 = Date.now()
    const ds = buildSampleDataset()
    const ms = Date.now() - t0
    const runs = filterByTypes(ds.activities, RUNNING_TYPES)
    const s = summarize(runs)
    const prs = computePRs(runs)
    console.log(`built in ${ms} ms; ${ds.activities.length} activities, ${runs.length} runs, ${(s.distance / 1000).toFixed(0)} km, avg pace ${fmtPace(s.avgPace)}`)
    for (const p of prs) console.log(p.label, p.current ? `${fmtDuration(p.current.seconds)} ${p.current.verified ? 'verified' : p.current.method} ${p.current.activity.name} ${p.current.activity.startTime.slice(0, 10)} (history ${p.history.length})` : 'none')
    const ids = new Set(ds.activities.map((a) => a.id))
    expect(ids.size).toBe(ds.activities.length)
    expect(runs.length).toBeGreaterThan(250)
    expect(ds.activities.some((a) => a.type === 'walking')).toBe(true)
    const withStream = runs.find((a) => a.hasStream)!
    const st = ds.stream(withStream.id)!
    expect(Math.abs(st[st.length - 1].d - withStream.distanceMeters)).toBeLessThan(2)
    console.log('stream points', st.length, 'for', withStream.durationSeconds, 's')
    expect(ms).toBeLessThan(5000)
  })
})
