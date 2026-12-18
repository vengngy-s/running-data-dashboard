// Core domain types. Field names map 1:1 to the planned Supabase columns
// (camelCase here, snake_case in the database).

export type ActivityType =
  | 'running'
  | 'trail_running'
  | 'treadmill_running'
  | 'track_running'
  | 'walking'
  | 'cycling'
  | 'swimming'
  | 'other'

export const RUNNING_TYPES: ActivityType[] = ['running', 'trail_running', 'treadmill_running', 'track_running']

export const ACTIVITY_TYPE_LABEL: Record<ActivityType, string> = {
  running: 'Running',
  trail_running: 'Trail Running',
  treadmill_running: 'Treadmill',
  track_running: 'Track',
  walking: 'Walking',
  cycling: 'Cycling',
  swimming: 'Swimming',
  other: 'Other',
}

export type ActivitySource = 'sample' | 'garmin' | 'fit' | 'gpx' | 'tcx' | 'csv'

export type PrDistanceKey = '1k' | '5k' | '10k' | '15k' | 'half' | 'marathon'

export const PR_DISTANCES: { key: PrDistanceKey; label: string; meters: number }[] = [
  { key: '1k', label: '1 KM', meters: 1000 },
  { key: '5k', label: '5 KM', meters: 5000 },
  { key: '10k', label: '10 KM', meters: 10000 },
  { key: '15k', label: '15 KM', meters: 15000 },
  { key: 'half', label: 'Half Marathon', meters: 21097.5 },
  { key: 'marathon', label: 'Marathon', meters: 42195 },
]

/**
 * Best effort for one standard distance inside one activity.
 * verified = found as the fastest continuous segment in full-resolution outdoor track data.
 * estimated = derived from average pace (no track data) or from indoor/treadmill distance.
 */
export interface BestEffort {
  key: PrDistanceKey
  seconds: number
  verified: boolean
  method: 'segment' | 'indoor_segment' | 'average_pace'
}

export interface Lap {
  index: number
  distanceMeters: number
  durationSeconds: number
  avgHeartRate: number | null
  elevationGain: number
}

export interface Activity {
  id: string
  garminActivityId: string | null
  name: string
  type: ActivityType
  startTime: string // ISO 8601, UTC
  distanceMeters: number
  durationSeconds: number
  avgHeartRate: number | null
  maxHeartRate: number | null
  avgCadence: number | null // steps per minute
  elevationGain: number | null
  calories: number | null
  source: ActivitySource
  hasGps: boolean
  hasStream: boolean
  /** Computed once at import from the full-resolution data. */
  bestEfforts: BestEffort[]
  laps: Lap[]
}

/** One thinned sample (~every 5 s) kept for charts and the route map. */
export interface StreamPoint {
  t: number // seconds since start
  d: number // cumulative meters
  lat: number | null
  lng: number | null
  hr: number | null
  ele: number | null
  cad: number | null
}

export type GoalType = 'weekly_distance' | 'monthly_distance' | 'yearly_distance' | 'weekly_runs' | 'yearly_runs'

export const GOAL_LABEL: Record<GoalType, string> = {
  weekly_distance: 'Weekly distance',
  monthly_distance: 'Monthly distance',
  yearly_distance: 'Yearly distance',
  weekly_runs: 'Runs per week',
  yearly_runs: 'Runs per year',
}

export interface Goal {
  id: string
  type: GoalType
  target: number // km for distance goals, count for run goals
  createdAt: string
}

export interface Settings {
  timezone: string
  includedTypes: ActivityType[]
}
