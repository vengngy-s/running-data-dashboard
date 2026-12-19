import { useState, type FormEvent, type ReactNode } from 'react'
import { KeyRound, LogIn, Mail, ShieldAlert } from 'lucide-react'
import { useAuth } from '../data/auth'

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <svg viewBox="0 0 64 64" className="mb-4 h-12 w-12" aria-hidden>
            <rect width="64" height="64" rx="14" className="fill-panel-2" />
            <path d="M14 44 L26 28 L34 36 L50 18" fill="none" className="stroke-accent" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="50" cy="18" r="4" className="fill-ink" />
          </svg>
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
        </div>
        <div className="card p-5">{children}</div>
      </div>
    </div>
  )
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
      {label}
      <input className="input py-2 text-sm" {...props} />
    </label>
  )
}

function Msg({ tone, children }: { tone: 'error' | 'ok'; children: ReactNode }) {
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-xs ${tone === 'error' ? 'border-err-line bg-err-bg text-err-ink' : 'border-ok-line bg-ok-bg text-ok-ink'}`}>
      {children}
    </p>
  )
}

export function LoginPage() {
  const { signIn, sendReset, status, signOut, user } = useAuth()
  const [view, setView] = useState<'login' | 'forgot'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (status === 'noAccess')
    return (
      <Shell title="No access" subtitle="This dashboard is private.">
        <div className="flex flex-col gap-4 text-sm text-ink-2">
          <div className="flex gap-3">
            <ShieldAlert className="mt-0.5 shrink-0 text-bad" size={18} aria-hidden />
            <p>
              <span className="text-ink">{user?.email}</span> is signed in, but it isn't the owner account of this dashboard.
            </p>
          </div>
          <button className="btn justify-center" onClick={signOut}>
            Sign out
          </button>
        </div>
      </Shell>
    )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    if (view === 'login') {
      const err = await signIn(email, password)
      if (err) setError(err)
    } else {
      const err = await sendReset(email)
      if (err) setError(err)
      else setSent(true)
    }
    setBusy(false)
  }

  return (
    <Shell title={view === 'login' ? 'Vengngy Running Data' : 'Reset password'} subtitle={view === 'login' ? 'Sign in to your running dashboard' : "We'll email you a link to set a new password"}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {view === 'login' && <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        {error && <Msg tone="error">{error}</Msg>}
        {sent && view === 'forgot' && <Msg tone="ok">If that email has an account, a reset link is on its way. Open it on this device.</Msg>}
        <button type="submit" className="btn btn-primary justify-center py-2" disabled={busy}>
          {view === 'login' ? <LogIn size={16} /> : <Mail size={16} />}
          {busy ? 'Please wait…' : view === 'login' ? 'Sign in' : 'Send reset link'}
        </button>
        <button
          type="button"
          className="text-xs text-accent hover:underline"
          onClick={() => {
            setView(view === 'login' ? 'forgot' : 'login')
            setError(null)
            setSent(false)
          }}
        >
          {view === 'login' ? 'Forgot password?' : 'Back to sign in'}
        </button>
      </form>
    </Shell>
  )
}

export function NewPasswordPage({ onDone }: { onDone?: () => void }) {
  const { setNewPassword } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setError('Use at least 8 characters.')
    if (pw !== pw2) return setError('The two passwords do not match.')
    setBusy(true)
    const err = await setNewPassword(pw)
    setBusy(false)
    if (err) setError(err)
    else onDone?.()
  }

  return (
    <Shell title="Set a new password" subtitle="This also changes your RunLedger password, since both apps share the same account.">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="New password" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
        <Field label="Repeat new password" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <Msg tone="error">{error}</Msg>}
        <button type="submit" className="btn btn-primary justify-center py-2" disabled={busy}>
          <KeyRound size={16} /> {busy ? 'Saving…' : 'Save password'}
        </button>
      </form>
    </Shell>
  )
}
