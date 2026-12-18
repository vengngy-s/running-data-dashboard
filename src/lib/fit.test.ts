import { describe, expect, it } from 'vitest'
import { Encoder, Profile } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
import { mapActivityType, parseFit, processParsed } from '../../supabase/functions/_shared/fit.ts'
import { fastestSegment } from './processing'

const DEG_TO_SEMI = 2 ** 31 / 180

/** Builds a FIT file like a watch would: 1 Hz records, laps, session. */
function makeFit(opts: { subSport?: string; gps?: boolean; pauseAt?: number } = {}) {
  const enc = new Encoder()
  const mesg = (num: number, fields: Record<string, unknown>) => enc.onMesg(num, fields as never)
  const t0 = new Date('2026-12-17T22:30:00Z')
  mesg(Profile.MesgNum.FILE_ID, { manufacturer: 'garmin', product: 0, timeCreated: t0, type: 'activity', serialNumber: 1 })
  // 5 km: km 1 at 6:00, km 2 at 4:30, rest at 6:00
  let d = 0
  let s = 0
  let lat = 11.56
  const t: number[] = []
  const dist: number[] = []
  while (d < 5000) {
    const pace = d >= 1000 && d < 2000 ? 270 : 360
    const v = 1000 / pace
    if (opts.pauseAt && s === opts.pauseAt) s += 120 // stop the watch for 2 minutes
    t.push(s)
    dist.push(d)
    mesg(Profile.MesgNum.RECORD, {
      timestamp: new Date(t0.getTime() + s * 1000),
      distance: d,
      ...(opts.gps === false ? {} : { positionLat: Math.round(lat * DEG_TO_SEMI), positionLong: Math.round(104.92 * DEG_TO_SEMI) }),
      heartRate: pace < 300 ? 168 : 148,
      enhancedAltitude: 10 + Math.sin(d / 300) * 3,
      cadence: 84,
      fractionalCadence: 0.5,
    })
    d += v
    s += 1
    lat += v / 111320
  }
  mesg(Profile.MesgNum.RECORD, { timestamp: new Date(t0.getTime() + s * 1000), distance: 5000, heartRate: 150, cadence: 84 })
  t.push(s)
  dist.push(5000)
  for (let k = 0; k < 5; k++)
    mesg(Profile.MesgNum.LAP, { timestamp: new Date(t0.getTime() + s * 1000), startTime: t0, totalDistance: 1000, totalTimerTime: k === 1 ? 270 : 360, avgHeartRate: k === 1 ? 168 : 148, totalAscent: 3, messageIndex: k })
  mesg(Profile.MesgNum.SESSION, {
    timestamp: new Date(t0.getTime() + s * 1000),
    startTime: t0,
    sport: 'running',
    subSport: opts.subSport ?? 'generic',
    totalTimerTime: s - (opts.pauseAt ? 120 : 0),
    totalElapsedTime: s,
    totalDistance: 5000,
    totalAscent: 15,
    avgHeartRate: 152,
    maxHeartRate: 170,
    avgCadence: 84,
    avgFractionalCadence: 0.5,
    totalCalories: 330,
  })
  return { bytes: enc.close(), t, dist }
}

describe('FIT import', () => {
  it('parses a GPS run and finds the exact fastest 1 km', () => {
    const { bytes, t, dist } = makeFit()
    const p = parseFit(bytes)
    expect(p.type).toBe('running')
    expect(p.startTime).toBe('2026-12-17T22:30:00.000Z')
    expect(p.distanceMeters).toBe(5000)
    expect(p.hasGps).toBe(true)
    expect(p.avgCadence).toBe(169) // 84.5 strides/min × 2
    expect(p.calories).toBe(330)
    const out = processParsed(p)
    const oneK = out.bestEfforts.find((b) => b.key === '1k')!
    expect(oneK.verified).toBe(true)
    expect(oneK.seconds).toBeCloseTo(fastestSegment(t, dist, 1000)!, 0)
    expect(oneK.seconds).toBeLessThan(272)
    const fiveK = out.bestEfforts.find((b) => b.key === '5k')!
    expect(fiveK.seconds).toBeCloseTo(360 * 4 + 270, -1)
    expect(out.bestEfforts.some((b) => b.key === '10k')).toBe(false)
    expect(out.laps).toHaveLength(5)
    expect(out.laps[1].durationSeconds).toBe(270)
    // thinned to ~5 s
    expect(out.stream!.length).toBeLessThan(p.full!.t.length / 4)
    expect(out.stream![0].lat).toBeCloseTo(11.56, 4)
  })

  it('unzips Garmin downloads', () => {
    const { bytes } = makeFit()
    const zip = zipSync({ '123456_ACTIVITY.fit': bytes })
    expect(parseFit(zip).distanceMeters).toBe(5000)
  })

  it('marks treadmill efforts as estimated (indoor)', () => {
    const p = parseFit(makeFit({ subSport: 'treadmill', gps: false }).bytes)
    expect(p.type).toBe('treadmill_running')
    expect(p.hasGps).toBe(false)
    const be = processParsed(p).bestEfforts
    expect(be.every((b) => !b.verified && b.method === 'indoor_segment')).toBe(true)
  })

  it('does not bridge a long pause when searching for best efforts', () => {
    const p = parseFit(makeFit({ pauseAt: 600 }).bytes)
    const be = processParsed(p).bestEfforts
    expect(be.find((b) => b.key === '5k')).toBeUndefined()
    expect(be.find((b) => b.key === '1k')).toBeDefined()
  })

  it('maps Garmin sport types', () => {
    expect(mapActivityType('running', 'trail')).toBe('trail_running')
    expect(mapActivityType('running', 'indoor_running')).toBe('treadmill_running')
    expect(mapActivityType('cycling', 'road')).toBe('cycling')
    expect(mapActivityType('hiking', null)).toBe('walking')
    expect(mapActivityType('yoga', null)).toBe('other')
  })
})
