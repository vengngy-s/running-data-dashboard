# Running Data Dashboard

A personal running analytics web app: distance by week, month, quarter and year, exact-distance personal records, performance trends, a running calendar, activity history, goals and automatic insights.

Built with React + TypeScript + Vite + Tailwind CSS + Recharts and hosted for free on GitHub Pages. Phase 2 adds Supabase and Phase 3 adds Garmin Connect sync.

> **Status: Phase 1 complete.** Every page, filter and chart works on realistic sample data (two years of runs in Phnom Penh). The sample activities go through the same import pipeline that real Garmin and FIT data will use.

## Features (Phase 1)

| Page | What it does |
|---|---|
| Dashboard | 8 summary cards with a comparison against the previous period; filter by This Week, Month, Quarter, Year, All Time or a custom range; distance chart, goals, recent runs, PRs and insights |
| Distance | Weekly (ISO), monthly, quarterly and yearly totals; switch between km, sessions and time; % change; year-to-date progress compared with last year; breakdown table |
| Personal Records | 1K, 5K, 10K, 15K, half marathon and marathon from the **fastest continuous GPS segment**, with date, activity, previous record and improvement; record progression chart; verified vs estimated labels; longest run, fastest pace, most elevation, best week and month, most runs in a month, longest streak |
| Performance | Pace, HR, cadence, duration, elevation, frequency and pace-variability trends; pace vs HR and distance vs pace scatter plots; HR and pace distributions; filter by activity type and date range |
| Calendar | 12-month heatmap plus a month view with daily km; click a day to see its runs |
| Activities | Search, date filter, sort (date, distance, pace, duration), pagination, CSV export, and a detail page with route map, pace, HR and elevation charts, laps and best efforts |
| Goals | Weekly, monthly and yearly distance and run-count goals; progress bars with an on-pace marker; hit/miss history |
| Insights | Statements computed from your data, e.g. week-over-week change, 90-day pace change, new PRs, year over year |
| Settings | Timezone; which activity types count (running only by default) |

## Run it locally (Windows, macOS or Linux)

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # calculation tests
npm run build      # production build in dist/
```

## Deploy to GitHub Pages

1. Push this project to a GitHub repository, for example `running-data-dashboard`.
2. In the repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes the app to `https://<your-username>.github.io/<repo-name>/`.

The workflow sets `VITE_BASE=/<repo-name>/` automatically, so the repository name doesn't matter. Refreshing a deep link such as `/records` works because the build also writes `404.html` as a copy of `index.html`.

## How the numbers are calculated

- Distance in km = metres / 1000. Pace (min/km) = duration (s) / distance (km). Speed (km/h) = km / hours.
- **Average pace over many runs** = total time / total distance, not an average of per-run paces.
- **Average heart rate over many runs** is weighted by each run's duration.
- Grouping uses the **local calendar date** in your configured timezone. Weeks are ISO weeks (Monday to Sunday, ISO week-year). Quarters are Q1 = Jan–Mar through Q4 = Oct–Dec.
- "vs previous period" compares the **same number of elapsed days**. For example, 1–18 December is compared with 1–18 November.
- Walking, cycling and swimming are excluded unless you turn them on in Settings.

### Personal records

At import, each run's full-resolution data (about one point per second) is scanned with a two-pointer sweep to find the fastest continuous stretch of exactly 1 km, 5 km and so on. The segment start is interpolated between samples. Gaps longer than 30 s break a segment, and segments faster than 2:20/km are rejected as GPS errors.

- **Verified**: the segment comes from an outdoor GPS track.
- **Estimated**: there is no verified effort, so the value comes from treadmill or indoor distance, or from the average pace of a summary-only import. These are always labelled.

After the PR scan, only a thinned copy of each run (about one point every 5 s) is kept for charts and the map. This keeps the free Supabase database small without losing PR accuracy.

## Project structure

```
src/
  lib/            pure logic (tested): dates, formatting, processing (PRs, laps, thinning), stats, insights, goals
  data/sample.ts  deterministic sample generator that runs the real import pipeline
  data/store.tsx  data provider: pages only use useAppData(), so Phase 2 swaps the source without touching pages
  components/     layout (sidebar, top bar, mobile bottom nav), cards, charts helpers, map
  pages/          one file per page
.github/workflows/deploy.yml
```

## Roadmap

| Phase | Scope |
|---|---|
| 1 ✅ | Full dashboard UI and analytics on sample data |
| 2 | Supabase: database, auth (sign-in for you only), profile, goals and settings stored server-side, Row Level Security |
| 3 | Garmin Connect **Personal API**: you create a key in Garmin Connect (Settings → Personal API Key). A Supabase Edge Function stores it as a secret, exchanges it for tokens and pulls activities. Includes manual sync, last-sync time, duplicate prevention and clear errors |
| 4 | File import: .FIT, .GPX, .TCX and Garmin CSV, through the same import pipeline |
| 5 | Analytics refinements on real data |
| 6 | PWA: manifest, service worker, install on Android and iOS, offline viewing of loaded data |
| 7 | Final deployment docs and Supabase setup guide |

### Planned Supabase schema (Phase 2)

Same tables as the original spec, with the storage change agreed for the free tier:

- `profiles`, `activities` (summary columns plus `has_gps`, `source`, a unique `(user_id, garmin_activity_id)` key and a unique `(user_id, start_time, distance)` fallback for duplicate prevention), `running_goals`, `sync_history`
- `activity_streams`: **one row per activity** holding the thinned arrays (time, distance, lat/lng, HR, elevation, cadence) as compact JSON, instead of one row per GPS point
- `activity_best_efforts` (`activity_id`, `distance_key`, `seconds`, `method`, `verified`): computed at import; `personal_records` is derived from it
- `activity_laps`
- RLS on every table: `user_id = auth.uid()`

## Security

- No secrets in the frontend or the repo. Only the public Supabase URL and anon key go in the browser (`.env.example`).
- The Garmin Personal API key and any service-role key live only in Supabase Edge Function secrets.
- Garmin's Personal API is for your own data. This app is set up for a single user.

## Map tiles

Route maps use the CARTO dark basemap with OpenStreetMap data (free, attribution shown).
