// Share image: a 1080 × 1920 PNG "story" with a transparent background, to place
// over your own photo (Instagram / Facebook / Telegram stories). Drawn on a
// canvas from the run's GPS track and stats, so it needs no extra libraries.

import { fmtDuration, fmtPace } from './format'
import type { Activity, StreamPoint } from './types'

export interface ShareImageInput {
  activity: Activity
  points: StreamPoint[] | null
  /** e.g. "Sun, 20 Dec 2026 · 05:15" in the user's timezone */
  dateLine: string
  /** e.g. "New 10K best: 1:02:41" when this run holds a personal record */
  prLine: string | null
}

export const SHARE_W = 1080
export const SHARE_H = 1920
const ORANGE = '#f26a1b'
const FONT = "'Inter', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

function shadow(ctx: CanvasRenderingContext2D, on: boolean) {
  ctx.shadowColor = on ? 'rgba(0,0,0,0.65)' : 'transparent'
  ctx.shadowBlur = on ? 18 : 0
  ctx.shadowOffsetY = on ? 2 : 0
}

/** Largest font size (≤ max) at which `text` fits in `width`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, max: number, width: number) {
  let size = max
  for (; size > 28; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`
    if (ctx.measureText(text).width <= width) break
  }
  return size
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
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

function drawRoute(ctx: CanvasRenderingContext2D, pts: StreamPoint[], box: { x: number; y: number; w: number; h: number }) {
  const gps = pts.filter((p) => p.lat != null && p.lng != null && !Number.isNaN(p.lat) && !Number.isNaN(p.lng))
  if (gps.length < 2) return false
  const lat0 = gps.reduce((a, p) => a + p.lat!, 0) / gps.length
  const c = Math.cos((lat0 * Math.PI) / 180)
  const xs = gps.map((p) => p.lng! * c)
  const ys = gps.map((p) => -p.lat!)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const pad = 40
  const s = Math.min((box.w - 2 * pad) / Math.max(maxX - minX, 1e-9), (box.h - 2 * pad) / Math.max(maxY - minY, 1e-9))
  const ox = box.x + (box.w - (maxX - minX) * s) / 2
  const oy = box.y + (box.h - (maxY - minY) * s) / 2
  const P = xs.map((x, i) => [ox + (x - minX) * s, oy + (ys[i] - minY) * s] as const)
  const path = () => {
    ctx.beginPath()
    P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // dark outline so the line stands out on bright photos, then the orange line
  shadow(ctx, false)
  path()
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'
  ctx.lineWidth = 22
  ctx.stroke()
  path()
  ctx.strokeStyle = ORANGE
  ctx.lineWidth = 12
  ctx.stroke()
  const dot = (x: number, y: number, r: number, fill: string) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
  }
  dot(P[P.length - 1][0], P[P.length - 1][1], 18, '#eb6263')
  dot(P[0][0], P[0][1], 10, '#0aac23')
  return true
}

export async function renderShareImage(input: ShareImageInput): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) await document.fonts.ready
  const { activity: a } = input
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_W
  canvas.height = SHARE_H
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, SHARE_W, SHARE_H) // transparent background
  ctx.textBaseline = 'alphabetic'
  const L = 90
  const W = SHARE_W - 2 * L

  // brand
  shadow(ctx, true)
  drawLogo(ctx, L, 96, 56)
  ctx.font = `700 34px ${FONT}`
  ctx.fillStyle = '#ffffff'
  ctx.fillText('Vengngy', L + 76, 136)
  const bw = ctx.measureText('Vengngy ').width
  ctx.font = `500 34px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText('Running Data', L + 76 + bw, 136)

  // title + date
  const size = fitFont(ctx, a.name, 800, 84, W)
  ctx.font = `800 ${size}px ${FONT}`
  ctx.fillStyle = '#ffffff'
  ctx.fillText(a.name, L, 270)
  ctx.font = `500 34px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillText(input.dateLine, L, 330)

  // PR badge
  let routeTop = 400
  if (input.prLine) {
    const text = `🏆 ${input.prLine}`
    ctx.font = `600 28px ${FONT}`
    const tw = ctx.measureText(text).width
    shadow(ctx, false)
    roundRect(ctx, L, 370, tw + 48, 56, 28)
    ctx.fillStyle = 'rgba(242,106,27,0.9)'
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(text, L + 24, 408)
    routeTop = 460
  }

  // route
  const hasRoute = input.points ? drawRoute(ctx, input.points, { x: L, y: routeTop, w: W, h: 1240 - routeTop }) : false
  const statsTop = hasRoute ? 1330 : 560

  // stats 2 × 2
  const km = a.distanceMeters / 1000
  const stats: [string, string, string][] = [
    ['DISTANCE', km.toFixed(2), 'km'],
    ['PACE', fmtPace(a.durationSeconds / km, false), '/km'],
    ['TIME', fmtDuration(a.durationSeconds), ''],
    ['ELEV GAIN', a.elevationGain != null ? String(Math.round(a.elevationGain)) : '–', 'm'],
  ]
  shadow(ctx, true)
  stats.forEach(([label, value, unit], i) => {
    const x = L + (i % 2) * (W / 2)
    const y = statsTop + Math.floor(i / 2) * 200
    ctx.font = `600 26px ${FONT}`
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
    spaced.letterSpacing = '3px'
    ctx.fillText(label, x, y)
    spaced.letterSpacing = '0px'
    ctx.font = `800 92px ${FONT}`
    ctx.fillStyle = '#ffffff'
    ctx.fillText(value, x, y + 100)
    if (unit) {
      const vw = ctx.measureText(value).width
      ctx.font = `600 40px ${FONT}`
      ctx.fillText(unit, x + vw + 10, y + 100)
    }
  })

  // extra line
  const extras = [a.avgHeartRate ? `♥ Avg HR ${a.avgHeartRate} bpm` : null, a.avgCadence ? `Cadence ${a.avgCadence} spm` : null].filter(Boolean).join('     ')
  if (extras) {
    ctx.font = `600 32px ${FONT}`
    ctx.fillStyle = '#ffffff'
    ctx.fillText(extras, L, statsTop + 460)
  }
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
