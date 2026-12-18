import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { appUrl, cloudEnabled, supabase } from '../lib/supabase'

export type AuthStatus =
  | 'local' // Supabase not configured: demo mode, no sign-in
  | 'loading'
  | 'signedOut'
  | 'noAccess' // signed in, but not the owner of this app
  | 'ready'

interface AuthCtx {
  status: AuthStatus
  user: User | null
  /** True after opening a password-reset link, until a new password is set. */
  recovery: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  sendReset: (email: string) => Promise<string | null>
  setNewPassword: (password: string) => Promise<string | null>
}

const Ctx = createContext<AuthCtx | null>(null)

function friendly(msg: string) {
  if (/invalid login credentials/i.test(msg)) return 'Wrong email or password.'
  if (/email not confirmed/i.test(msg)) return 'This email has not been confirmed yet. Check your inbox.'
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.'
  if (/failed to fetch|network/i.test(msg)) return 'Cannot reach the server. Check your internet connection.'
  return msg
}

async function isOwner(): Promise<boolean> {
  const { data, error } = await supabase!.from('rdd_owner').select('user_id').maybeSingle()
  return !error && !!data
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>(cloudEnabled ? 'loading' : 'local')
  const [recovery, setRecovery] = useState(false)

  const evaluate = useCallback(async (s: Session | null) => {
    setSession(s)
    if (!s) return setStatus('signedOut')
    setStatus((await isOwner()) ? 'ready' : 'noAccess')
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => evaluate(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'PASSWORD_RECOVERY') {
        // Defer: calling Supabase inside this callback can deadlock the client.
        setTimeout(() => evaluate(s), 0)
      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSession(s)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [evaluate])

  const value: AuthCtx = {
    status,
    user: session?.user ?? null,
    recovery,
    signIn: async (email, password) => {
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
      return error ? friendly(error.message) : null
    },
    signOut: async () => {
      await supabase?.auth.signOut()
      setRecovery(false)
      // Remove saved copies of your data from this device.
      try {
        await caches.delete('rdd-api')
      } catch {
        /* Cache Storage unavailable */
      }
    },
    sendReset: async (email) => {
      const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl('reset-password') })
      return error ? friendly(error.message) : null
    },
    setNewPassword: async (password) => {
      const { error } = await supabase!.auth.updateUser({ password })
      if (error) return friendly(error.message)
      setRecovery(false)
      return null
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside provider')
  return c
}
