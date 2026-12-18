// Minimal client for the Garmin Connect Personal API (your own data only).
// Endpoints follow Garmin's official example client:
// https://github.com/garmin/connect-personal-api-python

import type { ActivityType } from './types.ts'

export const GARMIN_BASE_URL = 'https://personal.connectapi.garmin.com'
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token'

export class GarminError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
    this.name = 'GarminError'
  }
}

/** Activity summary as returned by the activity list endpoint (fields used here). */
export interface GarminActivitySummary {
  activityId: number | string
  activityName?: string | null
  startTimeGMT?: string | null // "2026-12-17 22:30:00"
  activityType?: { typeKey?: string | null } | null
  distance?: number | null
  duration?: number | null
  movingDuration?: number | null
  elapsedDuration?: number | null
  averageHR?: number | null
  maxHR?: number | null
  averageRunningCadenceInStepsPerMinute?: number | null
  averageBikingCadenceInRevPerMinute?: number | null
  elevationGain?: number | null
  calories?: number | null
  hasPolyline?: boolean | null
}

export interface GarminToken {
  token: string
  expiresAt: number // epoch ms
}

function jwtExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (typeof payload.exp === 'number') return payload.exp * 1000
  } catch {
    /* not a JWT: fall through */
  }
  return Date.now() + 23 * 3600 * 1000 // tokens last 24 h
}

function explain(status: number, body: string, what: string) {
  if (status === 401 || status === 403)
    return `${what}: Garmin refused the request (${status}). The Personal API key may be wrong, expired or deleted. Create a new key and update GARMIN_PERSONAL_API_KEY.`
  if (status === 429) return `${what}: Garmin is rate-limiting requests (429). Try again later.`
  if (status >= 500)
    return `${what}: Garmin had a server error (${status})${body ? `: ${body.slice(0, 200)}` : ''}. If this keeps happening, the API key may be invalid: create a new one and update GARMIN_PERSONAL_API_KEY.`
  return `${what}: Garmin returned ${status}${body ? `: ${body.slice(0, 200)}` : ''}`
}

export interface GarminApi {
  getToken(): Promise<GarminToken>
  search(token: string, start: number, limit: number): Promise<GarminActivitySummary[]>
  download(token: string, activityId: string): Promise<Uint8Array>
}

const USER_AGENT = 'running-data-dashboard/1.0 (personal use)'

/** Retries once after a short pause when Garmin answers 5xx (temporary server errors). */
async function withRetry(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  const res = await fetchImpl(url, init)
  if (res.status < 500) return res
  await res.body?.cancel()
  await new Promise((r) => setTimeout(r, 1500))
  return fetchImpl(url, init)
}

export function garminApi(apiKey: string, fetchImpl: typeof fetch = fetch, baseUrl = GARMIN_BASE_URL): GarminApi {
  // Keys copied from a web page can pick up invisible characters; keep only the key itself.
  const key = apiKey.replace(/[\s\u200B-\u200D\uFEFF]+/g, '').replace(/^["']|["']$/g, '')
  return {
    async getToken() {
      const res = await withRetry(fetchImpl, baseUrl + TOKEN_PATH, {
        method: 'POST',
        headers: { Accept: '*/*', Authorization: `ApiKey ${key}`, 'User-Agent': USER_AGENT, 'Content-Length': '0' },
        body: '',
      })
      const text = (await res.text()).trim()
      if (!res.ok) throw new GarminError(explain(res.status, text, 'Getting a Garmin access token'), res.status)
      // The token endpoint returns the bearer token as plain text (sometimes JSON-wrapped).
      let token = text
      if (text.startsWith('{')) {
        const j = JSON.parse(text)
        token = j.access_token ?? j.accessToken ?? j.token ?? ''
      }
      if (!token) throw new GarminError('Garmin returned an empty access token', 502)
      return { token, expiresAt: jwtExpiry(token) }
    },
    async search(token, start, limit) {
      const url = `${baseUrl}/activitylist-service/activities/search/activities?start=${start}&limit=${limit}`
      const res = await withRetry(fetchImpl, url, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT } })
      if (!res.ok) throw new GarminError(explain(res.status, await res.text(), 'Listing activities'), res.status)
      const body = await res.json()
      return Array.isArray(body) ? body : (body?.activityList ?? body?.activities ?? [])
    },
    async download(token, activityId) {
      if (!/^\d+$/.test(activityId)) throw new GarminError(`Invalid activity id ${activityId}`, 400)
      const res = await withRetry(fetchImpl, `${baseUrl}/download-service/files/activity/${activityId}`, {
        headers: { Accept: 'application/zip, application/x-zip-compressed, application/octet-stream', Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT },
      })
      if (!res.ok) throw new GarminError(explain(res.status, await res.text(), `Downloading activity ${activityId}`), res.status)
      const buf = new Uint8Array(await res.arrayBuffer())
      if (!buf.length) throw new GarminError(`Activity ${activityId} file was empty`, 502)
      return buf
    },
  }
}

export function mapGarminTypeKey(key?: string | null): ActivityType {
  const k = (key ?? '').toLowerCase()
  if (k === 'trail_running') return 'trail_running'
  if (k === 'treadmill_running' || k === 'indoor_running') return 'treadmill_running'
  if (k === 'track_running') return 'track_running'
  if (k.includes('run')) return 'running' // running, street_running, virtual_run, ultra_run, obstacle_run
  if (k.includes('walk') || k === 'hiking') return 'walking'
  if (k.includes('cycling') || k.includes('biking') || k.includes('ride') || k === 'bmx') return 'cycling'
  if (k.includes('swim')) return 'swimming'
  return 'other'
}

/** "2026-12-17 22:30:00" (GMT) → ISO string */
export function garminGmtToIso(s?: string | null): string | null {
  if (!s) return null
  const iso = s.trim().replace(' ', 'T')
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  return isNaN(d.getTime()) ? null : d.toISOString()
}
