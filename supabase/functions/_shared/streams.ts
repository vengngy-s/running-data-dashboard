// Column-wise storage of thinned streams: { t:[], d:[], lat:[], … } is about
// half the size of an array of objects. Shared by the app and the Edge Function.
import type { StreamPoint } from './types.ts'

export interface StoredPoints {
  t: number[]
  d: number[]
  lat?: (number | null)[]
  lng?: (number | null)[]
  hr?: (number | null)[]
  ele?: (number | null)[]
  cad?: (number | null)[]
}

export function pointsToStream(p: StoredPoints): StreamPoint[] {
  return p.t.map((t, i) => ({
    t,
    d: p.d[i],
    lat: p.lat?.[i] ?? null,
    lng: p.lng?.[i] ?? null,
    hr: p.hr?.[i] ?? null,
    ele: p.ele?.[i] ?? null,
    cad: p.cad?.[i] ?? null,
  }))
}

export function streamToPoints(s: StreamPoint[]): StoredPoints {
  const col = <K extends keyof StreamPoint>(k: K) =>
    s.some((p) => p[k] != null && !Number.isNaN(p[k])) ? s.map((p) => (p[k] == null || Number.isNaN(p[k]) ? null : (p[k] as number))) : undefined
  return { t: s.map((p) => p.t), d: s.map((p) => p.d), lat: col('lat'), lng: col('lng'), hr: col('hr'), ele: col('ele'), cad: col('cad') }
}

/** Duplicate key used when there is no Garmin activity id: start minute + distance to 10 m. */
export function dedupeKey(startTime: string, distanceMeters: number) {
  return `${new Date(startTime).toISOString().slice(0, 16)}|${Math.round(distanceMeters / 10)}`
}
