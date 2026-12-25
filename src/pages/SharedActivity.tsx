import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Eye } from 'lucide-react'
import ActivityView from '../components/ActivityView'
import { Logo } from '../components/Layout'
import ThemeMenu from '../components/ThemeMenu'
import { Empty, Loading } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useTheme } from '../lib/theme'
import { PR_DISTANCES, type PrDistanceKey } from '../lib/types'
import type { SharePr } from '../lib/shareImage'
import * as db from '../data/db'

/** Read-only page for one activity, opened from a share link. No sign-in. */
export default function SharedActivity() {
  const { token } = useParams()
  const { theme } = useTheme()
  const [data, setData] = useState<db.SharedActivity | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    if (!supabase || !token) {
      setData(null)
      return
    }
    db.fetchSharedActivity(supabase, token)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [token])

  useEffect(() => {
    if (data) document.title = `${data.activity.name} · Vengngy Running Data`
  }, [data])

  const prSet = useMemo<SharePr | null>(() => {
    if (!data) return null
    // The longest distance this run set a record for.
    const set = [...data.prsSet].sort((x, y) => meters(y.key) - meters(x.key))[0]
    if (!set) return null
    return { label: PR_DISTANCES.find((d) => d.key === set.key)!.label, seconds: set.seconds, improvement: set.previous != null ? set.previous - set.seconds : null }
  }, [data])

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/90 px-4 backdrop-blur sm:px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[11px] text-ink-2 sm:inline-flex">
            <Eye size={12} aria-hidden /> View only
          </span>
          <ThemeMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] px-4 pb-10 pt-5 sm:px-6">
        {error ? (
          <Empty>Couldn't load this activity: {error}</Empty>
        ) : data === undefined ? (
          <Loading />
        ) : data === null ? (
          <div className="mx-auto mt-16 max-w-md text-center">
            <h1 className="text-lg font-semibold">This link isn't available</h1>
            <p className="mt-2 text-sm text-ink-2">The link may be mistyped, or the owner has stopped sharing this activity.</p>
          </div>
        ) : (
          <ActivityView
            key={theme}
            activity={data.activity}
            points={data.points}
            tz={data.timezone}
            isCurrentPr={(k: PrDistanceKey) => data.prsSet.some((p) => p.key === k && p.current)}
            prSet={prSet}
            top={
              <p className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-2">
                <Eye size={15} aria-hidden /> {data.athlete ? `${data.athlete}'s activity` : 'Shared activity'} · view only
              </p>
            }
          />
        )}
      </main>
    </div>
  )
}

const meters = (k: PrDistanceKey) => PR_DISTANCES.find((d) => d.key === k)!.meters
