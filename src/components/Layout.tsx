import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity as ActivityIcon,
  BarChart3,
  CalendarDays,
  Gauge,
  LayoutDashboard,
  Lightbulb,
  Menu,
  RefreshCw,
  Settings as SettingsIcon,
  Target,
  Trophy,
  UserRound,
  X,
} from 'lucide-react'
import { useAppData } from '../data/store'
import { useInstall } from '../lib/install'
import { useTheme } from '../lib/theme'
import ThemeMenu from './ThemeMenu'
import { Loading } from './ui'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/distance', label: 'Distance', icon: BarChart3 },
  { to: '/records', label: 'Personal Records', short: 'Records', icon: Trophy },
  { to: '/performance', label: 'Performance', icon: Gauge },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/activities', label: 'Activities', icon: ActivityIcon },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
  { to: '/profile', label: 'Profile', icon: UserRound },
]

const MOBILE_MAIN = ['/', '/distance', '/records', '/activities']

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden>
        <rect width="64" height="64" rx="14" className="fill-panel-2" />
        <path d="M14 44 L26 28 L34 36 L50 18" fill="none" className="stroke-accent" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="50" cy="18" r="4" className="fill-ink" />
      </svg>
      <div className="leading-tight">
        <div className="text-sm font-semibold">Vengngy Running Data</div>
        <div className="text-[11px] text-ink-3">Personal analytics</div>
      </div>
    </div>
  )
}

function timeAgo(iso: string | null) {
  if (!iso) return 'Never synced'
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return 'Synced just now'
  if (s < 3600) return `Synced ${Math.floor(s / 60)} min ago`
  if (s < 86400) return `Synced ${Math.floor(s / 3600)} h ago`
  return `Synced ${new Date(iso).toLocaleDateString()}`
}

function SyncButton({ compact = false }: { compact?: boolean }) {
  const { sync, runSync } = useAppData()
  const busy = sync.status === 'syncing'
  return (
    <div className="flex items-center gap-3">
      {!compact && <span className="hidden text-xs text-ink-3 sm:inline">{busy ? 'Syncing…' : timeAgo(sync.lastSyncAt)}</span>}
      <button className="btn" onClick={() => runSync()} disabled={busy} title="Sync with Garmin">
        <RefreshCw size={15} className={busy ? 'animate-spin' : ''} aria-hidden />
        {!compact && <span>Sync</span>}
      </button>
    </div>
  )
}

export default function Layout() {
  const { ready, isSample, sync, mode, profile, loadError, reload, newPrs, dismissNewPrs } = useAppData()
  const [moreOpen, setMoreOpen] = useState(false)
  const inst = useInstall()
  const { theme } = useTheme()
  const loc = useLocation()
  const current = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))

  return (
    <div className="flex min-h-full">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-nav px-3 py-5 lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <nav className="mt-8 flex flex-col gap-0.5">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-accent-soft font-medium text-accent-ink' : 'text-ink-2 hover:bg-panel hover:text-ink'}`
              }
            >
              <n.icon size={17} aria-hidden />
              {n.label}
            </NavLink>
          ))}
        </nav>
        {!inst.installed && inst.canPrompt && (
          <button className="btn mt-auto mb-3 justify-center" onClick={inst.install}>
            Install app
          </button>
        )}
        <div className={`${!inst.installed && inst.canPrompt ? '' : 'mt-auto '}rounded-xl border border-line bg-panel p-3 text-xs text-ink-2`}>
          <div className="mb-1 flex items-center gap-1.5 font-medium text-ink">
            <span className={`h-2 w-2 rounded-full ${isSample ? 'bg-warn-ink' : 'bg-good'}`} />
            {isSample ? 'Sample data' : 'Your data'}
          </div>
          {isSample
            ? mode === 'cloud'
              ? 'No activities imported yet. Press Sync to import your Garmin history.'
              : 'Local demo mode: Supabase is not configured.'
            : timeAgo(sync.lastSyncAt)}
          {mode === 'cloud' && (
            <NavLink to="/profile" className="mt-2 block truncate border-t border-line pt-2 text-ink-3 hover:text-ink">
              {profile.displayName || profile.email}
            </NavLink>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/90 px-4 backdrop-blur sm:px-6">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="hidden text-sm text-ink-2 lg:block">{current?.label}</div>
          <div className="flex items-center gap-2">
            {isSample && <span className="hidden rounded-md border border-warn-line bg-warn-bg px-2 py-1 text-[11px] font-medium text-warn-ink sm:inline">Sample data</span>}
            <ThemeMenu />
            <SyncButton />
          </div>
        </header>

        {newPrs.length > 0 && (
          <div className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-accent-line bg-accent-soft px-3 py-2 text-sm text-accent-ink sm:mx-6" role="status">
            <span className="font-medium">
              🏆 New {newPrs[newPrs.length - 1].label} PR{newPrs.length > 1 ? ` and ${newPrs.length - 1} more` : ''}!
            </span>
            <Link to={`/activities/${newPrs[newPrs.length - 1].activityId}?share=pr`} onClick={dismissNewPrs} className="btn btn-primary px-3 py-1 text-xs">
              Share it
            </Link>
            <button onClick={dismissNewPrs} className="ml-auto text-xs underline">
              Dismiss
            </button>
          </div>
        )}
        {loadError && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-err-line bg-err-bg px-3 py-2 text-xs text-err-ink sm:mx-6" role="alert">
            <span>Couldn't load your data: {loadError}</span>
            <button className="btn px-2 py-1 text-xs" onClick={reload}>
              Retry
            </button>
          </div>
        )}
        {sync.message && (sync.status !== 'idle' || /failed/i.test(sync.message)) && (
          <div className={`mx-4 mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs sm:mx-6 ${sync.status === 'error' || /failed/i.test(sync.message) ? 'border-err-line bg-err-bg text-err-ink' : 'border-line bg-panel text-ink-2'}`} role="status">
            {sync.status === 'syncing' && <RefreshCw size={13} className="shrink-0 animate-spin" aria-hidden />}
            {sync.message}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10">{ready ? (
            <Suspense fallback={<Loading />}>
              <Outlet key={theme} />
            </Suspense>
          ) : (
            <Loading />
          )}</main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-nav/95 backdrop-blur lg:hidden" aria-label="Main">
        <div className="grid grid-cols-5">
          {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMoreOpen(false)} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] ${isActive ? 'text-accent' : 'text-ink-3'}`}>
              <n.icon size={20} aria-hidden />
              {n.short ?? n.label}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen((o) => !o)} className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${moreOpen || !MOBILE_MAIN.includes(current?.to ?? '/') ? 'text-accent' : 'text-ink-3'}`} aria-expanded={moreOpen}>
            {moreOpen ? <X size={20} /> : <Menu size={20} />}
            More
          </button>
        </div>
      </nav>
      {moreOpen && (
        <div className="fixed inset-0 z-20 bg-black/50 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-3 bottom-20 rounded-2xl border border-line bg-panel p-2" onClick={(e) => e.stopPropagation()}>
            {NAV.filter((n) => !MOBILE_MAIN.includes(n.to)).map((n) => (
              <NavLink key={n.to} to={n.to} onClick={() => setMoreOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-4 py-3 text-sm ${isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink'}`}>
                <n.icon size={18} aria-hidden />
                {n.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
