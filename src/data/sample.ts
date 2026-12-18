// Realistic, deterministic sample data for Phase 1.
// Two years of training for an improving amateur runner in Phnom Penh:
// easy runs, tempo, intervals, long runs, races, treadmill runs in the rainy
// season, trail runs, plus some walks and rides (which must NOT count as runs)
// and a few early summary-only imports (no track data -> estimated PRs).
//
// Each activity's full-resolution (1 s) stream is generated, run through the
// same import pipeline real files will use (processing.ts), and then dropped.
// The thinned stream is regenerated on demand from the same seed.

import { addDays, diffDays, isoWeekday, todayKey } from '../lib/dates'
import {
  computeBestEfforts,
  computeLaps,
  elevationGain,
  estimateBestEfforts,
  thinStream,
  type FullStream,
} from '../lib/processing'
import type { Activity, ActivityType, StreamPoint } from '../lib/types'

const SAMPLE_TZ_OFFSET_H = 7 // Phnom Penh, no DST
const DAYS = 730

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashStr(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

type Kind = 'easy' | 'recovery' | 'tempo' | 'interval' | 'long' | 'race' | 'treadmill' | 'trail' | 'walk' | 'ride'

interface Place {
  name: string
  lat: number
  lng: number
  baseEle: number
  hilly: number
}

const PLACES: Record<string, Place> = {
  stadium: { name: 'Phnom Penh', lat: 11.5585, lng: 104.9145, baseEle: 11, hilly: 2 },
  kohpich: { name: 'Phnom Penh', lat: 11.552, lng: 104.938, baseEle: 9, hilly: 1.5 },
  riverside: { name: 'Phnom Penh', lat: 11.5735, lng: 104.9295, baseEle: 10, hilly: 2 },
  kirirom: { name: 'Kirirom', lat: 11.329, lng: 104.054, baseEle: 640, hilly: 70 },
  angkor: { name: 'Siem Reap', lat: 13.4125, lng: 103.867, baseEle: 22, hilly: 2 },
}

interface Segment {
  meters: number
  pace: number // s/km target
}

interface Spec {
  id: string
  seed: number
  dayKey: string
  localHour: number
  kind: Kind
  type: ActivityType
  name: string
  place: Place
  segments: Segment[]
  summaryOnly: boolean
  loop: boolean
  /** Day-to-day HR variation (heat, sleep, fatigue) and aerobic fitness gains over time. */
  hrOffset: number
}

function planSessions(endKey: string): Spec[] {
  const startKey = addDays(endKey, -DAYS)
  const specs: Spec[] = []
  for (let i = 0; i <= DAYS; i++) {
    const key = addDays(startKey, i)
    const rng = mulberry32(hashStr('day' + key))
    const p = i / DAYS // training progress 0..1
    const wd = isoWeekday(key)
    const month = Number(key.slice(5, 7))
    const dom = Number(key.slice(8, 10))
    const weekIdx = Math.floor(diffDays('2020-01-06', key) / 7)
    const downWeek = weekIdx % 4 === 3
    const volume = (22 + 20 * p) * (downWeek ? 0.7 : 1) * (0.92 + rng() * 0.16)
    const rainy = month >= 6 && month <= 10

    const easy = 412 - 52 * p + (rng() - 0.5) * 14 // 6:52 -> 6:00 /km
    const tempo = easy - 72
    const rep = easy - 110

    const push = (s: Omit<Spec, 'id' | 'seed' | 'dayKey' | 'summaryOnly' | 'loop' | 'hrOffset'> & { loop?: boolean }) => {
      const seed = hashStr(key + s.kind + specs.length)
      const summaryOnly = i < 60 && (s.kind === 'easy' || s.kind === 'recovery') && rng() < 0.35
      const hrOffset = (rng() - 0.5) * 12 + (month >= 3 && month <= 5 ? 4 : 0) - 7 * p
      specs.push({ id: `s${key.replace(/-/g, '')}${s.kind[0]}`, seed, dayKey: key, summaryOnly, loop: s.loop ?? true, hrOffset, ...s })
    }
    const pp = rng() < 0.5 ? PLACES.stadium : rng() < 0.5 ? PLACES.kohpich : PLACES.riverside

    // ----- races (Sundays) -----
    if (wd === 7) {
      let race: { m: number; pace: number; name: string; place: Place; hour: number } | null = null
      if (month === 12 && dom <= 7)
        race = { m: 21300, pace: easy - 58, name: 'Angkor Wat Half Marathon', place: PLACES.angkor, hour: 5.5 }
      else if (month === 3 && dom >= 8 && dom <= 14)
        race = { m: 10050, pace: easy - 82, name: 'Phnom Penh 10K', place: PLACES.riverside, hour: 6 }
      else if (month === 6 && dom >= 15 && dom <= 21)
        race = { m: 5030, pace: easy - 98, name: 'Koh Pich 5K Night Run', place: PLACES.kohpich, hour: 19 }
      else if (month === 9 && dom <= 7)
        race = { m: 10100, pace: easy - 84, name: 'Riverside 10K', place: PLACES.riverside, hour: 5.75 }
      else if (month === 10 && dom >= 22 && dom <= 28 && p > 0.6)
        race = { m: 42400, pace: easy - 30, name: 'Phnom Penh Marathon', place: PLACES.stadium, hour: 4.5 }
      if (race) {
        push({
          localHour: race.hour,
          kind: 'race',
          type: 'running',
          name: race.name,
          place: race.place,
          segments: [{ meters: race.m, pace: race.pace }],
          loop: false,
        })
        continue
      }
    }

    // taper/recovery around races: skip Saturday before a race weekend handled by low prob
    switch (wd) {
      case 1: // Monday rest, sometimes recovery
        if (rng() < 0.12)
          push({ localHour: 5.75, kind: 'recovery', type: 'running', name: `${pp.name} Running`, place: pp, segments: [{ meters: 4000 + rng() * 1500, pace: easy + 25 }] })
        break
      case 2: {
        // quality: intervals (odd weeks) or tempo
        if (rng() < 0.85) {
          if (weekIdx % 2 === 0) {
            const reps = 5 + Math.floor(rng() * 4)
            const repM = rng() < 0.5 ? 800 : 1000
            const segs: Segment[] = [{ meters: 2000, pace: easy + 10 }]
            for (let r = 0; r < reps; r++) {
              segs.push({ meters: repM, pace: rep + (rng() - 0.5) * 6 })
              segs.push({ meters: 400, pace: easy + 60 })
            }
            segs.push({ meters: 1500, pace: easy + 15 })
            push({ localHour: 5.5, kind: 'interval', type: rainy && rng() < 0.3 ? 'track_running' : 'running', name: `${pp.name} - Intervals ${reps}x${repM}m`, place: PLACES.stadium, segments: segs })
          } else {
            const tm = Math.round((4000 + volume * 100) / 500) * 500
            push({ localHour: 5.5, kind: 'tempo', type: 'running', name: `Tempo ${(tm / 1000).toFixed(0)} km`, place: pp, segments: [{ meters: 2000, pace: easy + 5 }, { meters: tm, pace: tempo }, { meters: 1500, pace: easy + 15 }] })
          }
        }
        break
      }
      case 3:
        if (rng() < 0.6) {
          const treadmill = rainy && rng() < 0.4
          push({ localHour: treadmill ? 18.5 : 5.75, kind: treadmill ? 'treadmill' : 'easy', type: treadmill ? 'treadmill_running' : 'running', name: treadmill ? 'Treadmill Running' : `${pp.name} Running`, place: pp, segments: [{ meters: volume * 0.17 * 1000, pace: easy }] })
        }
        break
      case 4:
        if (rng() < 0.8)
          push({ localHour: 5.5, kind: 'easy', type: 'running', name: `${pp.name} Running`, place: pp, segments: [{ meters: volume * 0.2 * 1000, pace: easy - 8 }] })
        break
      case 5:
        if (rng() < 0.3)
          push({ localHour: 17.5, kind: 'walk', type: 'walking', name: `${pp.name} Walking`, place: pp, segments: [{ meters: 3000 + rng() * 3000, pace: 640 + rng() * 60 }] })
        break
      case 6: {
        const r = rng()
        if (dom <= 7 && p > 0.15 && r < 0.6) {
          push({ localHour: 6, kind: 'trail', type: 'trail_running', name: 'Kirirom Trail Running', place: PLACES.kirirom, segments: [{ meters: 8000 + rng() * 7000, pace: easy + 70 }] })
        } else if (r < 0.12) {
          push({ localHour: 6, kind: 'ride', type: 'cycling', name: `${pp.name} Cycling`, place: pp, segments: [{ meters: 20000 + rng() * 25000, pace: 150 + rng() * 25 }] })
        } else if (r < 0.75) {
          const treadmill = rainy && rng() < 0.35
          push({ localHour: treadmill ? 17 : 6, kind: treadmill ? 'treadmill' : 'easy', type: treadmill ? 'treadmill_running' : 'running', name: treadmill ? 'Treadmill Running' : `${pp.name} Running`, place: pp, segments: [{ meters: volume * 0.16 * 1000, pace: easy + 5 }] })
        }
        break
      }
      case 7: {
        if (rng() < 0.9) {
          const longM = Math.min(30000, volume * 0.36 * 1000 * (p > 0.55 && month >= 9 && month <= 10 ? 1.35 : 1))
          push({ localHour: 5.25, kind: 'long', type: 'running', name: 'Long Run', place: pp, segments: [{ meters: longM, pace: easy + 12 }] })
        }
        break
      }
    }
  }
  return specs
}

/** Generate the full-resolution 1 Hz stream for a spec. Deterministic. */
function generateFullStream(spec: Spec): FullStream & { hasGps: boolean } {
  const rng = mulberry32(spec.seed)
  const total = spec.segments.reduce((a, s) => a + s.meters, 0)
  const indoor = spec.kind === 'treadmill'
  const isRide = spec.kind === 'ride'
  const isWalk = spec.kind === 'walk'
  const cap = Math.ceil(total / 1.2) + 600
  const t = new Float64Array(cap)
  const d = new Float64Array(cap)
  const lat = new Float64Array(cap)
  const lng = new Float64Array(cap)
  const hr = new Float64Array(cap)
  const ele = new Float64Array(cap)
  const cad = new Float64Array(cap)

  const heat = spec.localHour > 7 && spec.localHour < 17 ? 1.04 : 1
  const threshSpeed = 1000 / 300
  let segIdx = 0
  let segEnd = spec.segments[0].meters
  let noise = 0
  let curHr = 92 + rng() * 8
  let heading = rng() * Math.PI * 2
  let x = 0
  let y = 0
  const cosLat = Math.cos((spec.place.lat * Math.PI) / 180)
  const elePhase = rng() * 10
  let n = 0
  let dist = 0
  while (dist < total && n < cap) {
    while (dist >= segEnd && segIdx < spec.segments.length - 1) {
      segIdx++
      segEnd += spec.segments[segIdx].meters
    }
    const frac = dist / total
    const fatigue = spec.kind === 'long' || spec.kind === 'race' ? 1 + 0.05 * frac * frac : 1
    noise = noise * 0.97 + (rng() - 0.5) * 0.012
    const pace = spec.segments[segIdx].pace * heat * fatigue
    let speed = (1000 / pace) * (1 + noise)
    if (spec.place.hilly > 20) {
      // slow down on climbs
      const slope = Math.cos(dist / 600 + elePhase) * 0.06
      speed *= 1 - slope * 2.5
    }
    if (n === 0) speed *= 0.5
    t[n] = n
    d[n] = dist
    // heart rate follows intensity with a lag, drifting up over time
    const intensity = isRide ? 0.72 : isWalk ? 0.55 : speed / threshSpeed
    const target = Math.min(196, (isRide ? 62 : 60) + spec.hrOffset + 105 * intensity + 10 * frac + (spec.place.hilly > 20 ? 8 : 0))
    curHr += (target - curHr) * 0.035 + (rng() - 0.5) * 0.8
    hr[n] = curHr
    cad[n] = isRide ? 82 + (rng() - 0.5) * 6 : isWalk ? 112 + (rng() - 0.5) * 6 : 150 + 9 * speed + (rng() - 0.5) * 4
    // route
    if (!indoor) {
      const r = Math.hypot(x, y)
      const toStart = Math.atan2(-y, -x)
      if (spec.loop && frac > 0.5) {
        const w = Math.min(1, (frac - 0.5) * 2.4) * 0.08
        let diff = toStart - heading
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        heading += diff * w
      } else if (r > 2500 && spec.loop) {
        let diff = toStart - heading
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        heading += diff * 0.01
      }
      heading += (rng() - 0.5) * 0.06
      x += Math.cos(heading) * speed
      y += Math.sin(heading) * speed
      lat[n] = spec.place.lat + y / 111320 + (rng() - 0.5) * 0.000015
      lng[n] = spec.place.lng + x / (111320 * cosLat) + (rng() - 0.5) * 0.000015
      ele[n] =
        spec.place.baseEle +
        spec.place.hilly * (Math.sin(dist / 600 + elePhase) + 0.4 * Math.sin(dist / 170 + elePhase * 2)) +
        (rng() - 0.5) * 0.4
    }
    dist += speed
    n++
  }
  // final sample exactly at the end
  t[n] = n
  d[n] = total
  hr[n] = curHr
  cad[n] = cad[n - 1]
  lat[n] = lat[n - 1]
  lng[n] = lng[n - 1]
  ele[n] = ele[n - 1]
  n++
  return {
    t: t.subarray(0, n),
    d: d.subarray(0, n),
    lat: indoor ? null : lat.subarray(0, n),
    lng: indoor ? null : lng.subarray(0, n),
    hr: hr.subarray(0, n),
    ele: indoor ? null : ele.subarray(0, n),
    cad: cad.subarray(0, n),
    hasGps: !indoor,
  }
}

function mean(a: ArrayLike<number>) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return a.length ? s / a.length : 0
}
function max(a: ArrayLike<number>) {
  let m = -Infinity
  for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]
  return m
}

function startIso(spec: Spec, rng: () => number) {
  const [y, m, d] = spec.dayKey.split('-').map(Number)
  const localMinutes = Math.round(spec.localHour * 60 + (rng() - 0.3) * 20)
  return new Date(Date.UTC(y, m - 1, d, 0, localMinutes - SAMPLE_TZ_OFFSET_H * 60)).toISOString()
}

/** Import pipeline applied to one generated activity. */
function importSpec(spec: Spec): Activity {
  const full = generateFullStream(spec)
  const rng = mulberry32(spec.seed ^ 0x9e3779b9)
  const n = full.t.length
  const distanceMeters = Math.round(full.d[n - 1])
  const durationSeconds = Math.round(full.t[n - 1])
  const avgHr = Math.round(mean(full.hr!))
  const isRun = spec.type !== 'walking' && spec.type !== 'cycling'
  const base: Activity = {
    id: spec.id,
    garminActivityId: String(17000000000 + (spec.seed % 999999999)),
    name: spec.name,
    type: spec.type,
    startTime: startIso(spec, rng),
    distanceMeters,
    durationSeconds,
    avgHeartRate: avgHr,
    maxHeartRate: Math.round(max(full.hr!)),
    avgCadence: Math.round(mean(full.cad!)),
    elevationGain: full.ele ? Math.round(elevationGain(full.ele)) : 0,
    calories: Math.round((distanceMeters / 1000) * (spec.type === 'cycling' ? 24 : 62) * (avgHr / 145)),
    source: 'sample',
    hasGps: full.hasGps,
    hasStream: true,
    bestEfforts: [],
    laps: [],
  }
  if (spec.summaryOnly) {
    // Old CSV-style import: summary numbers only, no track data.
    return { ...base, source: 'csv', garminActivityId: null, hasGps: false, hasStream: false, avgCadence: null, bestEfforts: isRun ? estimateBestEfforts(distanceMeters, durationSeconds) : [] }
  }
  return {
    ...base,
    bestEfforts: isRun ? computeBestEfforts(full, { outdoorGps: full.hasGps }) : [],
    laps: computeLaps(full, spec.type === 'cycling' ? 5000 : 1000),
  }
}

export interface SampleDataset {
  activities: Activity[]
  stream: (id: string) => StreamPoint[] | null
}

export function buildSampleDataset(tz = 'Asia/Phnom_Penh'): SampleDataset {
  const end = addDays(todayKey(tz), -1)
  const specs = planSessions(end)
  const byId = new Map(specs.map((s) => [s.id, s]))
  const activities = specs.map(importSpec).sort((a, b) => b.startTime.localeCompare(a.startTime))
  return {
    activities,
    stream: (id) => {
      const spec = byId.get(id)
      if (!spec || spec.summaryOnly) return null
      return thinStream(generateFullStream(spec), 5)
    },
  }
}
