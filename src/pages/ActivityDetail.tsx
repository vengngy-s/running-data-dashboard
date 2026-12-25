import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Link2, Link2Off } from 'lucide-react'
import { useAppData } from '../data/store'
import { Empty } from '../components/ui'
import ActivityView from '../components/ActivityView'
import { computePRs } from '../lib/stats'
import type { PrDistanceKey, StreamPoint } from '../lib/types'
import type { SharePr } from '../lib/shareImage'
import { appUrl, supabase } from '../lib/supabase'
import * as db from '../data/db'

export default function ActivityDetail() {
  const { id } = useParams()
  const { getActivity, getStream, settings, runs, mode } = useAppData()
  const a = id ? getActivity(id) : undefined
  const [points, setPoints] = useState<StreamPoint[] | null | undefined>(undefined)
  const [search, setSearch] = useSearchParams()

  useEffect(() => {
    let live = true
    setPoints(undefined)
    if (id) getStream(id).then((p) => live && setPoints(p))
    return () => {
      live = false
    }
  }, [id, getStream])

  const prs = useMemo(() => computePRs(runs), [runs])
  const prSet = useMemo<SharePr | null>(() => {
    if (!a) return null
    // Did this run set a new personal record when it happened? Use the longest one.
    const set = prs
      .map((p) => {
        const i = p.history.findIndex((h) => h.activity.id === a.id && h.verified)
        return i < 0 ? null : { label: p.label, seconds: p.history[i].seconds, improvement: i > 0 ? p.history[i - 1].seconds - p.history[i].seconds : null }
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
    return set.length ? set[set.length - 1] : null
  }, [a, prs])
  const isCurrentPr = useCallback((key: PrDistanceKey) => !!a && prs.find((x) => x.key === key)?.current?.activity.id === a.id, [a, prs])

  const link = useShareLink(mode === 'cloud' && a ? a.id : null)

  if (!a) return <Empty>Activity not found.</Empty>

  return (
    <ActivityView
      key={a.id}
      activity={a}
      points={points}
      tz={settings.timezone}
      isCurrentPr={isCurrentPr}
      prSet={prSet}
      openShare={search.get('share') === 'pr' ? 'pr' : undefined}
      onShareClosed={() => search.get('share') && setSearch({}, { replace: true })}
      top={
        <Link to="/activities" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft size={15} /> Activities
        </Link>
      }
      actions={
        link.enabled && (
          <button className="btn" onClick={link.copy} disabled={link.token === undefined || link.busy}>
            {link.copied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
            {link.copied ? 'Link copied' : 'Copy link'}
          </button>
        )
      }
      notice={link.enabled && (link.token || link.error) ? <ShareLinkNotice link={link} /> : null}
    />
  )
}

type ShareLink = ReturnType<typeof useShareLink>

/** One view-only link per activity: create on first copy, turn off any time. */
function useShareLink(activityId: string | null) {
  const [token, setToken] = useState<string | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    let live = true
    setToken(undefined)
    setError(null)
    if (!activityId || !supabase) return
    db.fetchShareToken(supabase, activityId)
      .then((t) => live && setToken(t))
      .catch((e: Error) => {
        if (!live) return
        setToken(null)
        setError(e.message)
      })
    return () => {
      live = false
    }
  }, [activityId])

  const url = token ? appUrl(`share/${token}`) : null

  const copy = async () => {
    if (!activityId || !supabase) return
    setError(null)
    let t = token
    if (!t) {
      setBusy(true)
      try {
        t = await db.createShare(supabase, activityId)
        setToken(t)
      } catch (e) {
        setError((e as Error).message)
        return
      } finally {
        setBusy(false)
      }
    }
    try {
      await navigator.clipboard.writeText(appUrl(`share/${t}`))
      setCopyFailed(false)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyFailed(true) // e.g. iOS after a network wait: the link is shown to copy by hand
    }
  }

  const stop = async () => {
    if (!activityId || !supabase) return
    if (!window.confirm('Stop sharing this activity? The link will stop working for everyone who has it.')) return
    setBusy(true)
    setError(null)
    try {
      await db.deleteShare(supabase, activityId)
      setToken(null)
      setCopyFailed(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return { enabled: !!activityId && !!supabase, token, url, busy, copied, error, copyFailed, copy, stop }
}

function ShareLinkNotice({ link }: { link: ShareLink }) {
  if (link.error) return <p className="mb-4 rounded-lg border border-err-line bg-err-bg px-3 py-2 text-sm text-err-ink" role="alert">{link.error}</p>
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
      <Link2 size={15} className="text-accent" aria-hidden />
      <span className="text-ink-2">Shared · anyone with the link can view this activity</span>
      {link.copyFailed && link.url && (
        <input
          readOnly
          value={link.url}
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
          aria-label="Share link"
          className="min-w-0 flex-1 rounded-md border border-line bg-panel-2 px-2 py-1 text-xs"
        />
      )}
      <button onClick={link.stop} disabled={link.busy} className="ml-auto inline-flex items-center gap-1 text-xs text-ink-2 underline hover:text-ink">
        <Link2Off size={13} aria-hidden /> Stop sharing
      </button>
    </div>
  )
}
