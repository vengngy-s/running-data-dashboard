import { describe, expect, it } from 'vitest'
import { dayKey, isoWeek, previousRange, quarterKey, weekKey } from './dates'
import { fmtPace, paceSecPerKm, speedKmh } from './format'
import { computeLaps, elevationGain, fastestSegment } from './processing'
import { groupByPeriod, streaks, summarize } from './stats'
import type { Activity } from './types'

const act = (id: string, start: string, km: number, sec: number): Activity => ({
  id, garminActivityId: null, name: id, type: 'running', startTime: start,
  distanceMeters: km * 1000, durationSeconds: sec, avgHeartRate: 150, maxHeartRate: 170,
  avgCadence: 170, elevationGain: 10, calories: 300, source: 'sample', hasGps: true, hasStream: false,
  bestEfforts: [], laps: [],
})

describe('dates', () => {
  it('ISO weeks across year boundaries', () => {
    expect(isoWeek('2026-01-01')).toEqual({ year: 2026, week: 1 }) // Thursday
    expect(isoWeek('2024-12-30')).toEqual({ year: 2025, week: 1 }) // Monday
    expect(isoWeek('2027-01-01')).toEqual({ year: 2026, week: 53 }) // Friday
    expect(weekKey('2026-12-18')).toBe('2026-W51')
  })
  it('quarters', () => {
    expect(quarterKey('2026-03-31')).toBe('2026-Q1')
    expect(quarterKey('2026-04-01')).toBe('2026-Q2')
    expect(quarterKey('2026-12-18')).toBe('2026-Q4')
  })
  it('uses local timezone for the calendar day', () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Phnom Penh (UTC+7)
    expect(dayKey('2025-12-31T23:30:00Z', 'Asia/Phnom_Penh')).toBe('2026-01-01')
    expect(dayKey('2025-12-31T23:30:00Z', 'UTC')).toBe('2025-12-31')
  })
  it('today compares with yesterday', () => {
    expect(previousRange({ preset: 'today', start: '2026-12-19', end: '2026-12-19' })).toEqual({ preset: 'custom', start: '2026-12-18', end: '2026-12-18' })
  })
  it('previous range keeps the same elapsed days', () => {
    expect(previousRange({ preset: 'month', start: '2026-12-01', end: '2026-12-18' })).toEqual({ preset: 'custom', start: '2026-11-01', end: '2026-11-18' })
  })
})

describe('formulas', () => {
  it('pace and speed', () => {
    expect(paceSecPerKm(1800, 5000)).toBe(360)
    expect(fmtPace(360)).toBe('6:00 /km')
    expect(fmtPace(299.6)).toBe('5:00 /km')
    expect(speedKmh(3600, 10000)).toBe(10)
  })
  it('summary average pace is total time / total distance', () => {
    const s = summarize([act('a', '2026-01-01T00:00:00Z', 5, 1500), act('b', '2026-01-02T00:00:00Z', 10, 3600)])
    expect(s.distance).toBe(15000)
    expect(s.avgPace).toBeCloseTo(340, 6)
    expect(s.longest).toBe(10000)
  })
})

describe('best efforts', () => {
  it('finds the fastest exact segment, not the average', () => {
    // 3 km: 1st km 6:00, 2nd km 4:00, 3rd km 6:00, sampled every second
    const t: number[] = []
    const d: number[] = []
    let dist = 0
    for (let s = 0; s <= 960; s++) {
      t.push(s)
      d.push(dist)
      const v = s < 360 ? 1000 / 360 : s < 600 ? 1000 / 240 : 1000 / 360
      dist += v
    }
    const best1k = fastestSegment(t, d, 1000)!
    expect(best1k).toBeGreaterThan(239)
    expect(best1k).toBeLessThan(241.5)
    expect(fastestSegment(t, d, 5000)).toBeNull()
  })
  it('breaks segments across long pauses', () => {
    const t = [0, 100, 200, 1000, 1100]
    const d = [0, 400, 800, 1200, 1600]
    expect(fastestSegment(t, d, 1000)).toBeNull()
  })
  it('elevation gain ignores small noise', () => {
    expect(elevationGain([10, 10.5, 10, 10.6, 10.2, 15, 14, 20])).toBe(10)
  })
  it('auto laps per km', () => {
    const t = Array.from({ length: 1501 }, (_, i) => i)
    const d = t.map((s) => s * 2) // 2 m/s, 3 km
    const laps = computeLaps({ t, d })
    expect(laps.length).toBe(3)
    expect(laps[0].durationSeconds).toBeCloseTo(500, 5)
  })
})

describe('grouping', () => {
  it('weekly totals with gap filling and change %', () => {
    const tz = 'Asia/Phnom_Penh'
    const rows = groupByPeriod(
      [act('a', '2026-12-01T00:00:00Z', 10, 3600), act('b', '2026-12-03T00:00:00Z', 5, 1800), act('c', '2026-12-15T00:00:00Z', 30, 10800)],
      'week', tz,
    )
    expect(rows.map((r) => r.key)).toEqual(['2026-W49', '2026-W50', '2026-W51'])
    expect(rows[0].distance).toBe(15000)
    expect(rows[1].distance).toBe(0)
    expect(rows[2].changePct).toBeNull()
  })
  it('streaks', () => {
    const tz = 'UTC'
    const s = streaks([act('a', '2026-12-10T06:00:00Z', 5, 1800), act('b', '2026-12-11T06:00:00Z', 5, 1800), act('c', '2026-12-12T06:00:00Z', 5, 1800), act('d', '2026-12-17T06:00:00Z', 5, 1800)], tz, '2026-12-18')
    expect(s.longest).toBe(3)
    expect(s.current).toBe(1)
  })
})
