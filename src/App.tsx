import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Layout from './components/Layout'
import { Loading, RangeProvider } from './components/ui'
import { AppDataProvider } from './data/store'
import { AuthProvider, useAuth } from './data/auth'
import { LoginPage, NewPasswordPage } from './pages/Auth'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Distance = lazy(() => import('./pages/Distance'))
const Records = lazy(() => import('./pages/Records'))
const Performance = lazy(() => import('./pages/Performance'))
const CalendarPage = lazy(() => import('./pages/Calendar'))
const Activities = lazy(() => import('./pages/Activities'))
const ActivityDetail = lazy(() => import('./pages/ActivityDetail'))
const Goals = lazy(() => import('./pages/Goals'))
const Insights = lazy(() => import('./pages/Insights'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const Profile = lazy(() => import('./pages/Profile'))
const SharedActivity = lazy(() => import('./pages/SharedActivity'))

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** Decides between sign-in, password reset and the dashboard. */
function Gate() {
  const { status, recovery } = useAuth()
  const nav = useNavigate()
  if (status === 'loading') return <Loading />
  if (recovery) return <NewPasswordPage onDone={() => nav('/', { replace: true })} />
  if (status === 'signedOut' || status === 'noAccess') return <LoginPage />
  return (
    <AppDataProvider>
      <RangeProvider>
        <ScrollTop />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="distance" element={<Distance />} />
            <Route path="records" element={<Records />} />
            <Route path="performance" element={<Performance />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="activities" element={<Activities />} />
            <Route path="activities/:id" element={<ActivityDetail />} />
            <Route path="goals" element={<Goals />} />
            <Route path="insights" element={<Insights />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </RangeProvider>
    </AppDataProvider>
  )
}

export default function App() {
  // BASE_URL is "/<repo>/" on GitHub Pages and "/" locally.
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '')
  return (
    <AuthProvider>
      <BrowserRouter basename={basename}>
        <Routes>
          {/* View-only share links work without signing in. */}
          <Route
            path="share/:token"
            element={
              <Suspense fallback={<Loading />}>
                <SharedActivity />
              </Suspense>
            }
          />
          <Route path="*" element={<Gate />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
