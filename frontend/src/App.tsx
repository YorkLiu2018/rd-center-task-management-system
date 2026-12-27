import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ToastProvider } from './components/Toast';
import { queryClient } from './lib/queryClient';
import { BoardPage } from './pages/BoardPage';
import { ContactPage } from './pages/ContactPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { GuidePage } from './pages/GuidePage';
import { LessonsPage } from './pages/LessonsPage';
import { LoadPage } from './pages/LoadPage';
import { LoginPage } from './pages/LoginPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ReportsPage } from './pages/ReportsPage';
import { SummaryPage } from './pages/SummaryPage';
import { SystemConfigPage } from './pages/SystemConfigPage';
import { TasksPage } from './pages/TasksPage';
import { TeamPage } from './pages/TeamPage';
import { WorkLogsPage } from './pages/WorkLogsPage';
import { PreferencesProvider } from './preferences/PreferencesContext';

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route
                  element={
                    <ProtectedRoute>
                      <AppShell />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<Navigate to="/board" replace />} />
                  <Route path="/board" element={<BoardPage />} />
                  <Route path="/meetings" element={<MeetingsPage />} />
                  <Route path="/tasks" element={<TasksPage />} />
                  <Route path="/work-logs" element={<WorkLogsPage />} />
                  <Route path="/summary" element={<SummaryPage />} />
                  <Route path="/load" element={<LoadPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/lessons" element={<LessonsPage />} />
                  <Route path="/feedback" element={<FeedbackPage />} />
                  <Route path="/guide" element={<GuidePage />} />
                  <Route path="/contact" element={<ContactPage />} />
                  <Route
                    path="/team"
                    element={
                      <ProtectedRoute adminOnly>
                        <TeamPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/system-config"
                    element={
                      <ProtectedRoute adminOnly>
                        <SystemConfigPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
