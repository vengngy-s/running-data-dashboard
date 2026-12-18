import { describe, expect, it } from 'vitest'
import { dedupeKey, pointsToStream, rowToActivity, streamToPoints } from './db'

describe('db mapping', () => {
  it('maps an activity row with nested efforts and laps', () => {
    const a = rowToActivity({
      id: 'a1', garmin_activity_id: '9', activity_name: 'Run', activity_type: 'running', start_time: '2026-12-16T22:40:00+00:00',
      distance_meters: '10012.4', duration_seconds: '3305.0', average_heart_rate: 151, max_heart_rate: 172, average_cadence: 171,
      elevation_gain: '14.0', calories: 640, source: 'garmin', has_gps: true, has_stream: true,
      rdd_best_efforts: [{ distance_key: '5k', seconds: '1612.0', method: 'segment', verified: true }],
      rdd_laps: [{ lap_index: 2, distance_meters: '1000', duration_seconds: '330', average_heart_rate: 150, elevation_gain: '1' }, { lap_index: 1, distance_meters: '1000', duration_seconds: '335', average_heart_rate: 140, elevation_gain: null }],
    })
    expect(a.distanceMeters).toBe(10012.4)
    expect(a.startTime).toBe('2026-12-16T22:40:00.000Z')
    expect(a.bestEfforts[0]).toEqual({ key: '5k', seconds: 1612, method: 'segment', verified: true })
    expect(a.laps.map((l) => l.index)).toEqual([1, 2])
    expect(a.laps[0].elevationGain).toBe(0)
  })
  it('stream column round trip drops empty columns', () => {
    const s = [{ t: 0, d: 0, lat: null, lng: null, hr: 120, ele: null, cad: 170 }, { t: 5, d: 15, lat: null, lng: null, hr: 125, ele: null, cad: 171 }]
    const p = streamToPoints(s)
    expect(p.lat).toBeUndefined()
    expect(pointsToStream(p)).toEqual(s)
  })
  it('dedupe key ignores seconds and sub-10 m differences', () => {
    expect(dedupeKey('2026-12-16T22:40:12Z', 10012.4)).toBe(dedupeKey('2026-12-16T22:40:55.000Z', 10014))
  })
})
