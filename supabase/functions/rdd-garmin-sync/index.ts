// Supabase Edge Function: sync your Garmin activities into the rdd_ tables.
//
// Called by the app (Sync button, signed-in owner) or by the daily pg_cron job
// (x-cron-secret header). Deploy with JWT verification off; this function does
// its own checks:
//   npx supabase functions deploy rdd-garmin-sync --remote=<project-ref> --use-api --no-verify-jwt
//
// Secrets (Supabase → Edge Functions → Secrets):
//   GARMIN_PERSONAL_API_KEY  your Garmin Connect Personal API key
//   RDD_CRON_SECRET          random value created by supabase/setup_daily_sync.sql
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { garminApi } from '../_shared/garmin.ts'
import { syncOnce, type SyncRepo, type SyncState } from '../_shared/sync.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

function repoFor(db: SupabaseClient): SyncRepo {
  const check = <T>(r: { data: T; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  return {
    async getState(userId) {
      const row = check(await db.from('rdd_sync_state').select('backfill_done,backfill_offset,total_imported,synced_through').eq('user_id', userId).maybeSingle())
      return (row as SyncState | null) ?? { backfill_done: false, backfill_offset: 0, total_imported: 0, synced_through: null }
    },
    async saveState(userId, s) {
      check(await db.from('rdd_sync_state').upsert({ user_id: userId, ...s, updated_at: new Date().toISOString() }))
    },
    async knownGarminIds(userId, ids) {
      if (!ids.length) return new Set()
      const rows = check(await db.from('rdd_activities').select('garmin_activity_id').eq('user_id', userId).in('garmin_activity_id', ids)) as { garmin_activity_id: string }[]
      return new Set(rows.map((r) => r.garmin_activity_id))
    },
    async latestGarminStart(userId) {
      const row = check(await db.from('rdd_activities').select('start_time').eq('user_id', userId).eq('source', 'garmin').order('start_time', { ascending: false }).limit(1).maybeSingle()) as { start_time: string } | null
      return row?.start_time ?? null
    },
    async importActivity(p) {
      return check(await db.rpc('rdd_import_activity', { p })) as 'inserted' | 'duplicate'
    },
    async getCachedToken(userId) {
      const row = check(await db.from('rdd_garmin_auth').select('access_token,expires_at').eq('user_id', userId).maybeSingle()) as { access_token: string; expires_at: string } | null
      return row ? { token: row.access_token, expiresAt: Date.parse(row.expires_at) } : null
    },
    async saveToken(userId, token, expiresAt) {
      check(await db.from('rdd_garmin_auth').upsert({ user_id: userId, access_token: token, expires_at: new Date(expiresAt).toISOString() }))
    },
  }
}

async function ownerId(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.from('rdd_owner').select('user_id').limit(1).maybeSingle()
  return (data as { user_id: string } | null)?.user_id ?? null
}

/** Constant-time comparison for the cron secret. */
function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const garminKey = (Deno.env.get('GARMIN_PERSONAL_API_KEY') ?? '').trim()
  if (!url || !serviceKey) return json({ error: 'Supabase environment is missing.' }, 500)
  if (!garminKey) return json({ error: 'GARMIN_PERSONAL_API_KEY is not set. Add it in Supabase → Edge Functions → Secrets.' }, 500)

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // ---- who is calling? ----
  const owner = await ownerId(db)
  if (!owner) return json({ error: 'No owner is set up. Run supabase/setup_owner.sql.' }, 500)
  const cronSecret = Deno.env.get('RDD_CRON_SECRET') ?? ''
  const viaCron = sameSecret(req.headers.get('x-cron-secret') ?? '', cronSecret)
  if (!viaCron) {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: { user: null }, error: null }
    if (error || !data.user) return json({ error: 'Please sign in again.' }, 401)
    if (data.user.id !== owner) return json({ error: 'This account cannot sync this dashboard.' }, 403)
  }

  const started = Date.now()
  try {
    const result = await syncOnce({ userId: owner, repo: repoFor(db), garmin: garminApi(garminKey), budgetMs: 90_000, maxFiles: 12 })
    if (result.done || viaCron) {
      await db.from('rdd_sync_history').insert({
        user_id: owner,
        sync_status: result.summaryOnly ? 'partial' : 'success',
        imported_count: result.imported,
        skipped_count: result.skipped,
        error_message: result.summaryOnly ? `${result.summaryOnly} run file(s) could not be read; saved from the summary.` : null,
      })
    }
    console.log(JSON.stringify({ source: viaCron ? 'cron' : 'app', ms: Date.now() - started, ...result }))
    return json(result)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('sync failed:', message)
    await db.from('rdd_sync_history').insert({ user_id: owner, sync_status: 'error', error_message: message.slice(0, 500) })
    return json({ error: message }, 502)
  }
})
