import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/auth'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import DashboardPage from './pages/DashboardPage'
import GrowthPage from './pages/GrowthPage'
import DailyLogPage from './pages/DailyLogPage'
import VaccinePage from './pages/VaccinePage'
import MilestonePage from './pages/MilestonePage'
import AIBrainPage from './pages/AIBrainPage'
import HealthPage from './pages/HealthPage'
import RemindersPage from './pages/RemindersPage'
import FamilyPage from './pages/FamilyPage'
import SettingsPage from './pages/SettingsPage'
import SceneAssistantPage from './pages/SceneAssistantPage'
import EventsPage from './pages/EventsPage'
import EventDetailPage from './pages/EventDetailPage'
import Layout from './components/Layout'

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken)
  return accessToken ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
          <Route index element={<DashboardPage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/:eventId" element={<EventDetailPage />} />
          <Route path="child/:id/growth" element={<GrowthPage />} />
          <Route path="child/:id/daily" element={<DailyLogPage />} />
          <Route path="child/:id/vaccines" element={<VaccinePage />} />
          <Route path="child/:id/milestones" element={<MilestonePage />} />
          <Route path="child/:id/health" element={<HealthPage />} />
          <Route path="child/:id/reminders" element={<RemindersPage />} />
          <Route path="ai" element={<AIBrainPage />} />
          <Route path="scene/:sceneType" element={<SceneAssistantPage />} />
          <Route path="family" element={<FamilyPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
