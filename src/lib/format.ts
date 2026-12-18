// Display helpers. Pace is always minutes per kilometre.

export const km = (meters: number) => meters / 1000

/** Average pace in seconds per km = duration (s) / distance (km). */
export function paceSecPerKm(durationSeconds: number, distanceMeters: number): number | null {
  if (!distanceMeters || distanceMeters <= 0) return null
  return durationSeconds / (distanceMeters / 1000)
}

/** Average speed in km/h = distance (km) / duration (h). */
export function speedKmh(durationSeconds: number, distanceMeters: number): number | null {
  if (!durationSeconds) return null
  return distanceMeters / 1000 / (durationSeconds / 3600)
}

export function fmtPace(secPerKm: number | null | undefined, unit = true): string {
  if (secPerKm == null || !isFinite(secPerKm)) return '–'
  let m = Math.floor(secPerKm / 60)
  let s = Math.round(secPerKm - m * 60)
  if (s === 60) {
    m += 1
    s = 0
  }
  return `${m}:${String(s).padStart(2, '0')}${unit ? ' /km' : ''}`
}

/** h:mm:ss or m:ss */
export function fmtDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || !isFinite(totalSeconds)) return '–'
  const t = Math.round(totalSeconds)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

/** "12h 34m" style for totals. */
export function fmtHours(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.round((totalSeconds % 3600) / 60)
  if (h === 0) return `${m}m`
  return `${h.toLocaleString()}h ${String(m).padStart(2, '0')}m`
}

export function fmtKm(meters: number, digits = 1): string {
  return (meters / 1000).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n == null || !isFinite(n)) return '–'
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null
  return ((current - previous) / previous) * 100
}

export function fmtPct(p: number | null): string {
  if (p == null || !isFinite(p)) return '–'
  const sign = p > 0 ? '+' : ''
  return `${sign}${p.toFixed(1)}%`
}
