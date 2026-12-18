import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Public values only (safe in the browser). They come from GitHub repository
// secrets at build time, or from .env.local when developing.
// Trim spaces, line breaks and stray quotes that sneak in when pasting secrets.
const clean = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/^["']|["']$/g, '').trim() : '') || undefined
const url = clean(import.meta.env.VITE_SUPABASE_URL)?.replace(/\/+$/, '')
const key = clean(import.meta.env.VITE_SUPABASE_ANON_KEY)

/** null = not configured: the app runs in local demo mode without sign-in. */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Separate storage key so this app's session never mixes with RunLedger's.
          storageKey: 'rdd-auth',
        },
      })
    : null

export const cloudEnabled = supabase !== null
export const supabaseUrl = url ?? null

/** Where password-reset emails send you back to (must be in Supabase Auth → Redirect URLs). */
export function appUrl(path = '') {
  return `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}
