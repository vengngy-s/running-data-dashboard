import { useEffect, useRef, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemePref } from '../lib/theme'

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

/** Top-bar button: shows the current choice; opens Light / Dark / System. */
export default function ThemeMenu() {
  const { pref, setPref } = useTheme()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const Current = OPTIONS.find((o) => o.value === pref)!.icon
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <button className="btn px-2.5" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title={`Theme: ${pref}`} aria-label="Theme">
        <Current size={16} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-40 rounded-xl border border-line bg-panel p-1 shadow-xl">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              role="menuitemradio"
              aria-checked={pref === o.value}
              onClick={() => {
                setPref(o.value)
                setOpen(false)
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${pref === o.value ? 'bg-accent-soft text-accent-ink' : 'text-ink hover:bg-panel-2'}`}
            >
              <o.icon size={15} aria-hidden />
              <span className="flex-1 text-left">{o.label}</span>
              {pref === o.value && <Check size={14} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export { OPTIONS as THEME_OPTIONS }
