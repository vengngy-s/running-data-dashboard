import { lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import { RangeProvider } from './components/ui'
import { AppDataProvider } from './data/store'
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

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  // BASE_URL is "/<repo>/" on GitHub Pages and "/" locally.
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '')
  return (
    <AppDataProvider>
      <RangeProvider>
        <BrowserRouter basename={basename}>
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
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </RangeProvider>
    </AppDataProvider>
  )
}
