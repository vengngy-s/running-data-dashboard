// Share images: 1080 × 1920 PNG "stories" with a transparent background, to place
// over your own photo (Instagram / Facebook / Telegram stories). Drawn on a
// canvas from the run's GPS track, laps and stats, so no extra libraries.
// Text is white with a soft shadow so it stays readable on any photo.

import { fmtDuration, fmtPace } from './format'
import type { Activity, StreamPoint } from './types'

export type ShareTemplate = 'classic' | 'bottom' | 'splits' | 'stacked' | 'pr'

export const TEMPLATES: { id: ShareTemplate; label: string }[] = [
  { id: 'classic', label: 'Classic' },
  { id: 'bottom', label: 'Bottom Bar' },
  { id: 'splits', label: 'Splits' },
  { id: 'stacked', label: 'Stacked' },
  { id: 'pr', label: 'Personal Record' },
]

export interface SharePr {
  label: string // "Half Marathon"
  seconds: number
  improvement: number | null // seconds faster than the previous record
}

export interface ShareImageInput {
  activity: Activity
  points: StreamPoint[] | null
  /** e.g. "Sun, 20 Dec 2026 · 05:15" in the user's timezone */
  dateLine: string
  /** Set when this run set a new personal record (the longest distance it set). */
  pr: SharePr | null
}

export const SHARE_W = 1080
export const SHARE_H = 1920
const ORANGE = '#f26a1b'
const FONT = "'Inter', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
const L = 90 // side margin
const W = SHARE_W - 2 * L

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string }
interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Which templates make sense for this run. */
export function availableTemplates(input: ShareImageInput): ShareTemplate[] {
  return TEMPLATES.map((t) => t.id).filter((id) => {
    if (id === 'pr') return !!input.pr
    if (id === 'splits') return splitPaces(input.activity).length >= 2
    return true
  })
}

// ---------- drawing helpers ----------

function shadow(ctx: Ctx, on: boolean) {
  ctx.shadowColor = on ? 'rgba(0,0,0,0.65)' : 'transparent'
  ctx.shadowBlur = on ? 18 : 0
  ctx.shadowOffsetY = on ? 2 : 0
}

function font(ctx: Ctx, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${FONT}`
}

/** Largest font size (≤ max) at which `text` fits in `width`. */
function fitFont(ctx: Ctx, text: string, weight: number, max: number, width: number) {
  let size = max
  for (; size > 24; size -= 2) {
    font(ctx, weight, size)
    if (ctx.measureText(text).width <= width) break
  }
  return size
}

function text(ctx: Ctx, s: string, x: number, y: number, o: { weight?: number; size: number; color?: string; align?: CanvasTextAlign; spacing?: number; fit?: number }) {
  const weight = o.weight ?? 600
  const size = o.fit ? fitFont(ctx, s, weight, o.size, o.fit) : o.size
  font(ctx, weight, size)
  ctx.fillStyle = o.color ?? '#ffffff'
  ctx.textAlign = o.align ?? 'left'
  ctx.letterSpacing = `${o.spacing ?? 0}px`
  ctx.fillText(s, x, y)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'
  return size
}

/** Big value with a smaller unit right after it. */
function valueUnit(ctx: Ctx, value: string, unit: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left') {
  font(ctx, 800, size)
  const vw = ctx.measureText(value).width
  font(ctx, 600, size * 0.44)
  const uw = unit ? ctx.measureText(unit).width + size * 0.12 : 0
  const start = align === 'center' ? x - (vw + uw) / 2 : x
  text(ctx, value, start, y, { weight: 800, size })
  if (unit) text(ctx, unit, start + vw + size * 0.12, y, { weight: 600, size: size * 0.44 })
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawLogo(ctx: Ctx, x: number, y: number, s: number) {
  const k = s / 64
  roundRect(ctx, x, y, s, s, 14 * k)
  ctx.fillStyle = '#182235'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x + 14 * k, y + 44 * k)
  ctx.lineTo(x + 26 * k, y + 28 * k)
  ctx.lineTo(x + 34 * k, y + 36 * k)
  ctx.lineTo(x + 50 * k, y + 18 * k)
  ctx.strokeStyle = ORANGE
  ctx.lineWidth = 6 * k
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x + 50 * k, y + 18 * k, 4 * k, 0, Math.PI * 2)
  ctx.fillStyle = '#f8fafc'
  ctx.fill()
}

/** Logo + "Vengngy Running Data". `x` is the left edge, or the centre when centred. */
function brand(ctx: Ctx, x: number, y: number, size: number, centred = false) {
  const logo = size * 1.6
  font(ctx, 700, size)
  const w1 = ctx.measureText('Vengngy ').width
  font(ctx, 500, size)
  const w2 = ctx.measureText('Running Data').width
  const total = logo + size * 0.45 + w1 + w2
  const left = centred ? x - total / 2 : x
  shadow(ctx, true)
  drawLogo(ctx, left, y - logo * 0.78, logo)
  text(ctx, 'Vengngy', left + logo + size * 0.45, y, { weight: 700, size })
  text(ctx, 'Running Data', left + logo + size * 0.45 + w1, y, { weight: 500, size, color: 'rgba(255,255,255,0.85)' })
}

function drawRoute(ctx: Ctx, pts: StreamPoint[] | null, box: Box, width = 12) {
  const gps = (pts ?? []).filter((p) => p.lat != null && p.lng != null && !Number.isNaN(p.lat) && !Number.isNaN(p.lng))
  if (gps.length < 2) return false
  const lat0 = gps.reduce((a, p) => a + p.lat!, 0) / gps.length
  const c = Math.cos((lat0 * Math.PI) / 180)
  const xs = gps.map((p) => p.lng! * c)
  const ys = gps.map((p) => -p.lat!)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const pad = width * 2
  const s = Math.min((box.w - 2 * pad) / Math.max(maxX - minX, 1e-9), (box.h - 2 * pad) / Math.max(maxY - minY, 1e-9))
  const ox = box.x + (box.w - (maxX - minX) * s) / 2
  const oy = box.y + (box.h - (maxY - minY) * s) / 2
  const P = xs.map((x, i) => [ox + (x - minX) * s, oy + (ys[i] - minY) * s] as const)
  const path = () => {
    ctx.beginPath()
    P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  }
  shadow(ctx, false)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  path()
  ctx.strokeStyle = 'rgba(0,0,0,0.35)' // outline so the line shows on bright photos
  ctx.lineWidth = width * 1.8
  ctx.stroke()
  path()
  ctx.strokeStyle = ORANGE
  ctx.lineWidth = width
  ctx.stroke()
  const dot = (x: number, y: number, r: number, fill: string) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = Math.max(3, width / 3)
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
  }
  dot(P[P.length - 1][0], P[P.length - 1][1], width * 1.4, '#eb6263')
  dot(P[0][0], P[0][1], width * 0.8, '#0aac23')
  return true
}

// ---------- shared numbers ----------

function numbers(a: Activity) {
  const km = a.distanceMeters / 1000
  return {
    km: km.toFixed(2),
    pace: fmtPace(a.durationSeconds / km, false),
    time: fmtDuration(a.durationSeconds),
    elev: a.elevationGain != null ? String(Math.round(a.elevationGain)) : '–',
  }
}

/** "1h 31m 13s" / "48m 25s" */
function longTime(sec: number) {
  const t = Math.round(sec)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return h ? `${h}h ${m}m ${s}s` : `${m}m ${String(s).padStart(2, '0')}s`
}

function splitPaces(a: Activity) {
  return splitRows(a).map((r) => r.pace)
}

/** Pace and average heart rate for each lap (laps shorter than 500 m are left out). */
function splitRows(a: Activity) {
  return a.laps
    .filter((l) => l.distanceMeters >= 500 && l.durationSeconds > 0)
    .map((l) => ({ pace: l.durationSeconds / (l.distanceMeters / 1000), hr: l.avgHeartRate }))
}

function header(ctx: Ctx, input: ShareImageInput, sub?: string) {
  brand(ctx, L, 136, 34)
  shadow(ctx, true)
  text(ctx, input.activity.name, L, 270, { weight: 800, size: 84, fit: W })
  text(ctx, sub ? `${input.dateLine} · ${sub}` : input.dateLine, L, 330, { weight: 500, size: 34, color: 'rgba(255,255,255,0.9)' })
}

function prBadge(ctx: Ctx, pr: SharePr, x: number, y: number) {
  const label = `🏆 New ${pr.label} best: ${fmtDuration(pr.seconds)}`
  font(ctx, 600, 28)
  const tw = ctx.measureText(label).width
  shadow(ctx, false)
  roundRect(ctx, x, y, tw + 48, 56, 28)
  ctx.fillStyle = 'rgba(242,106,27,0.9)'
  ctx.fill()
  text(ctx, label, x + 24, y + 38, { weight: 600, size: 28 })
}

// ---------- templates ----------

function classic(ctx: Ctx, input: ShareImageInput) {
  const a = input.activity
  header(ctx, input)
  let routeTop = 400
  if (input.pr) {
    prBadge(ctx, input.pr, L, 370)
    routeTop = 460
  }
  const hasRoute = drawRoute(ctx, input.points, { x: L, y: routeTop, w: W, h: 1240 - routeTop })
  const top = hasRoute ? 1330 : 560
  const n = numbers(a)
  const stats: [string, string, string][] = [
    ['DISTANCE', n.km, 'km'],
    ['PACE', n.pace, '/km'],
    ['TIME', n.time, ''],
    ['ELEV GAIN', n.elev, 'm'],
  ]
  shadow(ctx, true)
  stats.forEach(([label, value, unit], i) => {
    const x = L + (i % 2) * (W / 2)
    const y = top + Math.floor(i / 2) * 200
    text(ctx, label, x, y, { size: 26, color: 'rgba(255,255,255,0.85)', spacing: 3 })
    valueUnit(ctx, value, unit, x, y + 100, 92)
  })
  const extras = [a.avgHeartRate ? `♥ Avg HR ${a.avgHeartRate} bpm` : null, a.avgCadence ? `Cadence ${a.avgCadence} spm` : null].filter(Boolean).join('     ')
  if (extras) text(ctx, extras, L, top + 460, { weight: 600, size: 32 })
}

function bottomBar(ctx: Ctx, input: ShareImageInput) {
  const a = input.activity
  const n = numbers(a)
  // Everything sits in the bottom part so the photo stays clear.
  const hasRoute = drawRoute(ctx, input.points, { x: SHARE_W - L - 250, y: 1230, w: 250, h: 220 }, 8)
  shadow(ctx, true)
  text(ctx, a.name, L, 1410, { weight: 800, size: 64, fit: hasRoute ? W - 280 : W })
  text(ctx, input.dateLine, L, 1462, { weight: 500, size: 30, color: 'rgba(255,255,255,0.9)' })
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillRect(L, 1500, W, 3)
  const cols: [string, string, string][] = [
    ['DISTANCE', n.km, 'km'],
    ['PACE', n.pace, '/km'],
    ['TIME', n.time, ''],
  ]
  cols.forEach(([label, value, unit], i) => {
    const x = L + i * (W / 3)
    text(ctx, label, x, 1572, { size: 22, color: 'rgba(255,255,255,0.85)', spacing: 3 })
    valueUnit(ctx, value, unit, x, 1652, 72)
  })
  brand(ctx, L, 1760, 26)
}

function splits(ctx: Ctx, input: ShareImageInput) {
  const a = input.activity
  const n = numbers(a)
  header(ctx, input, 'km splits')
  const rows = splitRows(a)
  const paces = rows.map((r) => r.pace)
  const withHr = rows.some((r) => r.hr != null)
  const fast = Math.min(...paces)
  const slow = Math.max(...paces)
  const top = 450
  const bottom = 1580
  const row = Math.min(76, (bottom - top) / rows.length)
  const barH = Math.max(8, Math.min(34, row * 0.55))
  const fontSize = Math.max(16, Math.min(30, row * 0.5))
  const startY = top + (bottom - top - row * rows.length) / 2
  // columns: km | bar | pace | heart rate
  const hrW = withHr ? 150 : 0
  const barX = L + 70
  const barW = W - 70 - 120 - hrW
  const paceX = barX + barW + 20
  const hrX = SHARE_W - L
  shadow(ctx, true)
  const headY = startY - Math.max(18, row * 0.35)
  text(ctx, 'KM', L + 50, headY, { size: 20, align: 'right', color: 'rgba(255,255,255,0.85)', spacing: 2 })
  text(ctx, 'PACE', paceX, headY, { size: 20, color: 'rgba(255,255,255,0.85)', spacing: 2 })
  if (withHr) text(ctx, 'HR', hrX, headY, { size: 20, align: 'right', color: 'rgba(255,255,255,0.85)', spacing: 2 })
  rows.forEach((r, i) => {
    const cy = startY + i * row + row / 2
    const base = cy + fontSize * 0.36
    shadow(ctx, true)
    text(ctx, String(i + 1), L + 50, base, { size: fontSize, align: 'right' })
    text(ctx, fmtPace(r.pace, false), paceX, base, { size: fontSize })
    if (withHr) text(ctx, r.hr != null ? `♥ ${Math.round(r.hr)}` : '–', hrX, base, { size: fontSize, align: 'right' })
    shadow(ctx, false)
    roundRect(ctx, barX, cy - barH / 2, barW, barH, barH / 2)
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.fill()
    const share = slow > fast ? 0.45 + 0.55 * ((slow - r.pace) / (slow - fast)) : 1
    shadow(ctx, true)
    roundRect(ctx, barX, cy - barH / 2, barW * share, barH, barH / 2)
    ctx.fillStyle = r.pace === fast ? ORANGE : 'rgba(255,255,255,0.92)'
    ctx.fill()
  })
  const hasHr = withHr && a.avgHeartRate != null
  const cols: [string, string, string][] = [
    ['DISTANCE', n.km, 'km'],
    ['AVG PACE', n.pace, '/km'],
    ['TIME', n.time, ''],
    ...(hasHr ? [['AVG HR', String(a.avgHeartRate), 'bpm'] as [string, string, string]] : []),
  ]
  const colW = W / cols.length
  const valueSize = cols.length === 4 ? 50 : 68
  shadow(ctx, true)
  cols.forEach(([label, value, unit], i) => {
    const x = L + i * colW
    text(ctx, label, x, 1720, { size: 22, color: 'rgba(255,255,255,0.85)', spacing: 3 })
    valueUnit(ctx, value, unit, x, 1800, valueSize)
  })
}

function stacked(ctx: Ctx, input: ShareImageInput) {
  const a = input.activity
  const n = numbers(a)
  // Route drawn large behind the stats.
  drawRoute(ctx, input.points, { x: 60, y: 380, w: SHARE_W - 120, h: 1160 }, 16)
  const items: [string, string][] = [
    ['Distance', `${n.km} km`],
    ['Pace', `${n.pace} /km`],
    ['Time', longTime(a.durationSeconds)],
    ['Elev Gain', `${n.elev} m`],
  ]
  if (a.calories) items.push(['Calories', `${a.calories} kcal`])
  if (a.avgHeartRate) items.push(['Avg HR', `${a.avgHeartRate} bpm`])
  const step = 172
  const total = 90 + items.length * step
  let y = (SHARE_H - total) / 2 + 40
  brand(ctx, SHARE_W / 2, y, 30, true)
  y += 90
  shadow(ctx, true)
  for (const [label, value] of items) {
    text(ctx, label, SHARE_W / 2, y, { weight: 500, size: 36, align: 'center' })
    text(ctx, value, SHARE_W / 2, y + 88, { weight: 800, size: 80, align: 'center' })
    y += step
  }
}

function personalRecord(ctx: Ctx, input: ShareImageInput) {
  const a = input.activity
  const pr = input.pr!
  brand(ctx, L, 136, 34)
  const cx = SHARE_W / 2
  shadow(ctx, true)
  text(ctx, '🏆', cx, 640, { size: 150, align: 'center' })
  text(ctx, 'NEW PERSONAL RECORD', cx, 740, { weight: 700, size: 36, color: '#ffd2b3', align: 'center', spacing: 10 })
  text(ctx, pr.label, cx, 860, { weight: 900, size: 96, align: 'center', fit: W })
  text(ctx, fmtDuration(pr.seconds), cx, 1080, { weight: 900, size: 220, align: 'center', fit: W })
  const meters = { '1 KM': 1000, '5 KM': 5000, '10 KM': 10000, '15 KM': 15000, 'Half Marathon': 21097.5, Marathon: 42195 }[pr.label] ?? a.distanceMeters
  const line = [`${fmtPace(pr.seconds / (meters / 1000), false)} /km`, pr.improvement ? `${fmtDuration(pr.improvement)} faster than before` : 'first record'].join('  ·  ')
  text(ctx, line, cx, 1170, { weight: 600, size: 40, align: 'center' })
  drawRoute(ctx, input.points, { x: cx - 280, y: 1240, w: 560, h: 330 }, 9)
  shadow(ctx, true)
  text(ctx, `${a.name} · ${input.dateLine.split(' · ')[0]}`, cx, 1660, { weight: 500, size: 34, align: 'center', color: 'rgba(255,255,255,0.9)', fit: W })
}

const RENDER: Record<ShareTemplate, (ctx: Ctx, input: ShareImageInput) => void> = {
  classic,
  bottom: bottomBar,
  splits,
  stacked,
  pr: personalRecord,
}

export async function renderShareImage(input: ShareImageInput, template: ShareTemplate = 'classic'): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_W
  canvas.height = SHARE_H
  const ctx = canvas.getContext('2d') as Ctx
  ctx.clearRect(0, 0, SHARE_W, SHARE_H) // transparent background
  ctx.textBaseline = 'alphabetic'
  const ok = availableTemplates(input).includes(template) ? template : 'classic'
  RENDER[ok](ctx, input)
  shadow(ctx, false)
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'))
}

/** Phone: opens the share sheet (Instagram, Telegram, Photos…). Otherwise downloads the PNG. */
export async function shareOrDownload(blob: Blob, fileName: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  downloadBlob(blob, fileName)
  return 'downloaded'
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
