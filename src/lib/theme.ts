// Light / Dark / System theme. The choice is saved on this device. "System"
// follows the phone or computer setting and switches live when it changes.
import { useEffect, useState } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
export type Theme = 'light' | 'dark'

const KEY = 'rdd.theme'
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null

/** Chart and map colours (SVG/canvas need real colour values, not CSS classes). */
const PALETTES = {
  dark: { accent: '#f26a1b', blue: '#338ced', aqua: '#00a888', grid: '#1e2940', ink2: '#a3b0c5', ink3: '#6b7890', panel: '#121a2b', good: '#0aac23', bad: '#eb6263', lapOther: '#7a3a15' },
  light: { accent: '#e0570b', blue: '#2a78d6', aqua: '#0b8a6f', grid: '#e6ebf2', ink2: '#475569', ink3: '#6b7686', panel: '#ffffff', good: '#16a34a', bad: '#dc2626', lapOther: '#fbbd94' },
}
export type Palette = typeof PALETTES.dark

export function getPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function resolve(pref: ThemePref): Theme {
  if (pref === 'system') return media?.matches ? 'light' : 'dark'
  return pref
}

let current: Theme = 'dark'
const listeners = new Set<() => void>()

export function palette(): Palette {
  return PALETTES[current]
}

function apply() {
  current = resolve(getPref())
  const root = document.documentElement
  root.dataset.theme = current
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current === 'light' ? '#f4f6fa' : '#0b1220')
  listeners.forEach((l) => l())
}

export function setPref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref)
  } catch {
    /* storage unavailable */
  }
  apply()
}

if (typeof window !== 'undefined') {
  apply()
  media?.addEventListener?.('change', () => {
    if (getPref() === 'system') apply()
  })
}

export function useTheme() {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  return { pref: getPref(), theme: current, setPref }
}
