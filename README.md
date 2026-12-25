# Running Data Dashboard

A personal running analytics web app: distance by week, month, quarter and year, exact-distance personal records, performance trends, a running calendar, activity history, goals and automatic insights.

Built with React + TypeScript + Vite + Tailwind CSS + Recharts and hosted for free on GitHub Pages. Phase 2 adds Supabase and Phase 3 adds Garmin Connect sync.

> **Status: Phase 3 complete.** Sign-in, profile, goals and settings are stored in Supabase (shared with the RunLedger project, owner-only), and activities sync from Garmin Connect: on demand with the Sync button and automatically every morning. Until the first sync, the dashboard shows clearly labelled sample data.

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

## Install on your phone

The site is an installable app (PWA). **Android (Chrome):** menu ⋮ → *Install app*, or the Install button on the Profile page. **iPhone (Safari):** Share → *Add to Home Screen*. It opens full-screen, updates itself, and shows your last loaded data offline.

**Automatic Garmin check:** every time the app opens, every hour while it stays open, when you return to it after more than an hour, and daily at 06:15 (server job). Each check only adds activities that aren't stored yet.

## Run it locally (Windows, macOS or Linux)

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # calculation tests
npm run build      # production build in dist/
```

## Connect Supabase (Phase 2, one-time)

This app shares the **RunLedger** Supabase project. Every table is prefixed `rdd_`, so nothing touches RunLedger's data, and only one account (yours) can use it.

1. **Create the tables.** Supabase → SQL Editor → New query → paste `supabase/migrations/001_running_data_init.sql` → Run. It is safe to re-run.
2. **Make yourself the owner.** Open `supabase/setup_owner.sql`, replace `YOUR_EMAIL@example.com` with the email you use for RunLedger, paste it into a new query and run it. It should return one row with your email.
3. **Allow the password-reset link.** Supabase → Authentication → URL Configuration → Redirect URLs → add `https://<your-username>.github.io/running-data-dashboard/**`. Leave the Site URL as it is (RunLedger's).
4. **Give the build the public keys.** GitHub repo → Settings → Secrets and variables → Actions → New repository secret:
   - `VITE_SUPABASE_URL`: Supabase → Project Settings → API → Project URL
   - `VITE_SUPABASE_ANON_KEY`: the **anon / publishable** key (never the service_role / secret key)
5. Re-run the **Deploy to GitHub Pages** workflow. The site now asks you to sign in with your RunLedger email and password.

Without step 4 the site keeps working in local demo mode (sample data, no sign-in). For local development, copy `.env.example` to `.env.local` and fill in the same two values.

**Access rules:** the database only accepts the user listed in `rdd_owner`. Any other RunLedger account that signs in sees a "No access" screen and can't read or write anything (enforced by Row Level Security, not just the UI). There is no sign-up page. Changing your password here also changes it for RunLedger, because both apps use the same account.

## Garmin sync (Phase 3, one-time)

The sync runs in a Supabase Edge Function (`supabase/functions/rdd-garmin-sync`) that uses the **Garmin Connect Personal API** with your own key. For every new run it downloads the original FIT file, finds exact-distance PRs from the full 1-second data, keeps laps and a thinned track (~1 point / 5 s), and skips anything already imported. Walks, rides and swims are stored as summaries. The first sync imports your whole history in batches (about 12 runs per call, to stay within the Edge Function limits); the app keeps calling until it's done.

1. **Database.** Supabase → SQL Editor → run `supabase/migrations/002_garmin_sync.sql`.
2. **Garmin key.** In Garmin Connect on the web: Settings → Personal API Key → Create Key. Copy it straight into **Supabase → Edge Functions → Secrets** as `GARMIN_PERSONAL_API_KEY`. Never put it in GitHub, a file, or a chat.
3. **Deploy the function** from your laptop (Node.js needed, no Docker):
   ```powershell
   cd "D:\Running Project\running-data-dashboard"
   git pull
   npx supabase login
   npx supabase functions deploy rdd-garmin-sync --remote=<your-project-ref> --use-api --no-verify-jwt
   ```
   `--no-verify-jwt` is intentional: the function checks the caller itself (your signed-in session, or the daily job's secret).
4. **First sync.** Open the app → **Sync**. Keep the tab open while the history imports; the banner shows progress. If it stops (network, closed tab), press Sync again and it continues where it left off.
5. **Daily sync.** Run `supabase/setup_daily_sync.sql` in the SQL Editor. It schedules the sync for 06:15 Phnom Penh time and prints a secret; add it in **Edge Functions → Secrets** as `RDD_CRON_SECRET`.

**Region:** Garmin's Cloudflare protection answers `500` to requests from most cloud regions. In testing only `us-east-1` got through, so the app and the daily job call the function with `?forceFunctionRegion=us-east-1` (the app falls back to other regions if that ever stops working). The function has an owner-only diagnostic: POST `{"debug": true}` reports the key fingerprint, the region and Garmin's answer.

Redeploy the function (step 3) whenever `supabase/functions/` changes. Function logs: Supabase → Edge Functions → rdd-garmin-sync → Logs.

## Share links (one-time setup)

Each activity has a **Copy link** button. It makes a view-only link
(`…/share/<random code>`) that anyone can open without signing in. Viewers see
that one activity only: stats, map, charts, laps, best efforts and share images.
They can't see your other activities, profile, goals or settings.

To turn it on, run `supabase/migrations/003_activity_share_links.sql` once in
Supabase → SQL Editor. **Stop sharing** on the activity page deletes the link
at once; pressing Copy link again later makes a new one.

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
  lib/            pure logic (tested): dates, formatting, stats, insights, goals
supabase/functions/_shared/   code shared by the app and the Edge Function: types, processing (PRs, laps, thinning), FIT parsing, Garmin client, sync
supabase/functions/rdd-garmin-sync/   the Garmin sync Edge Function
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
| 2 ✅ | Supabase: database, auth (sign-in for you only), profile, goals and settings stored server-side, Row Level Security |
| 3 ✅ | Garmin Connect **Personal API**: you create a key in Garmin Connect (Settings → Personal API Key). A Supabase Edge Function stores it as a secret, exchanges it for tokens and pulls activities. Includes manual sync, last-sync time, duplicate prevention and clear errors |
| 4 | File import: .FIT, .GPX, .TCX and Garmin CSV, through the same import pipeline |
| 5 | Analytics refinements on real data |
| 6 ✅ | PWA: manifest, service worker, install on Android and iOS, offline viewing of loaded data |
| 7 | Final deployment docs and Supabase setup guide |

### Database (`supabase/migrations/001_running_data_init.sql`)

| Table | Contents |
|---|---|
| `rdd_owner` | the one account allowed to use the app |
| `rdd_profiles` | email, display name, timezone, activity types counted in statistics |
| `rdd_activities` | one row per activity (summary values). Duplicates are blocked by `(user_id, garmin_activity_id)` and by a start-minute + distance key for file imports. `average_pace` is a generated column |
| `rdd_activity_streams` | **one row per activity** with the thinned track (~1 point / 5 s) as compact column arrays in JSON |
| `rdd_best_efforts` | fastest 1K … marathon per activity, computed at import, with `verified` / `method` |
| `rdd_laps` | auto-laps |
| `rdd_goals` | goal type and target |
| `rdd_sync_history` | each sync: status, time, imported/skipped counts, error |
| `rdd_sync_state` | history-import progress and the time the last complete sync reached |
| `rdd_garmin_auth` | cached Garmin access token (24 h); no policies, readable only by the Edge Function |
| `rdd_personal_records` (view) | current record per distance, verified preferred over estimated |

Row Level Security is on for every table: `user_id = auth.uid()` **and** the user is the owner. Anonymous visitors have no access at all.

## Security

- No secrets in the frontend or the repo. Only the public Supabase URL and anon key go in the browser (`.env.example`).
- The Garmin Personal API key and any service-role key live only in Supabase Edge Function secrets.
- Garmin's Personal API is for your own data. This app is set up for a single user.

## Map tiles

Route maps use OpenStreetMap tiles (free, no API key, attribution shown). In dark mode the tiles are darkened with a CSS filter.
