import { useState, type FormEvent } from 'react'
import { Check, KeyRound, LogOut, UserRound } from 'lucide-react'
import { useAppData } from '../data/store'
import { useAuth } from '../data/auth'
import { Badge, Card, PageHeader } from '../components/ui'
import { fmtKm } from '../lib/format'
import { dayKey, formatDayKey } from '../lib/dates'
import InstallCard from '../components/InstallCard'

export default function Profile() {
  const { profile, updateDisplayName, mode, isSample, runs, settings } = useAppData()
  const { signOut, setNewPassword, user } = useAuth()
  const [name, setName] = useState(profile.displayName ?? '')
  const [nameMsg, setNameMsg] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const saveName = async (e: FormEvent) => {
    e.preventDefault()
    const err = await updateDisplayName(name)
    setNameMsg(err ? `Could not save: ${err}` : 'Saved')
  }
  const savePw = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setPwMsg({ ok: false, text: 'Use at least 8 characters.' })
    if (pw !== pw2) return setPwMsg({ ok: false, text: 'The two passwords do not match.' })
    const err = await setNewPassword(pw)
    setPwMsg(err ? { ok: false, text: err } : { ok: true, text: 'Password changed. RunLedger uses the same password now.' })
    if (!err) {
      setPw('')
      setPw2('')
    }
  }

  const first = runs.length ? runs[runs.length - 1] : null
  const total = runs.reduce((a, r) => a + r.distanceMeters, 0)

  return (
    <div>
      <PageHeader title="Profile" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Account" action={<Badge tone={mode === 'cloud' ? 'good' : 'warn'}>{mode === 'cloud' ? 'Signed in' : 'Local demo mode'}</Badge>}>
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
              <UserRound size={22} aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="truncate font-medium">{profile.displayName || 'Runner'}</div>
              <div className="truncate text-sm text-ink-3">{profile.email ?? user?.email ?? 'Not signed in'}</div>
            </div>
          </div>
          <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={saveName}>
            <label className="flex flex-1 flex-col gap-1 text-xs text-ink-2">
              Display name
              <input className="input" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setNameMsg(null) }} />
            </label>
            <button className="btn" type="submit">
              <Check size={15} /> Save
            </button>
          </form>
          {nameMsg && <p className="mt-2 text-xs text-ink-2" role="status">{nameMsg}</p>}
          {mode === 'cloud' && (
            <button className="btn mt-5" onClick={signOut}>
              <LogOut size={15} /> Sign out
            </button>
          )}
        </Card>

        <Card title="Your running history" subtitle={isSample ? 'Sample data until your first Garmin sync' : undefined}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Runs</dt>
              <dd className="text-lg font-semibold tabular">{runs.length.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Total distance</dt>
              <dd className="text-lg font-semibold tabular">{fmtKm(total, 0)} km</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">First run</dt>
              <dd className="font-medium">{first ? formatDayKey(dayKey(first.startTime, settings.timezone)) : '–'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Timezone</dt>
              <dd className="font-medium">{settings.timezone}</dd>
            </div>
          </dl>
        </Card>

        <InstallCard />

        {mode === 'cloud' && (
          <Card title="Change password" subtitle="Shared with RunLedger: both apps use the same account">
            <form className="flex flex-col gap-3" onSubmit={savePw}>
              <input className="input" type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" />
              <input className="input" type="password" autoComplete="new-password" placeholder="Repeat new password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label="Repeat new password" />
              {pwMsg && <p className={`text-xs ${pwMsg.ok ? 'text-[#4ade80]' : 'text-bad'}`} role="status">{pwMsg.text}</p>}
              <button className="btn self-start" type="submit" disabled={!pw}>
                <KeyRound size={15} /> Change password
              </button>
            </form>
          </Card>
        )}
      </div>
    </div>
  )
}
