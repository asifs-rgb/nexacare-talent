import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Shell } from './components/Shell';
import { Login } from './pages/Login';
import { Activate } from './pages/Activate';
import { Overview } from './pages/Overview';
import { Jobs } from './pages/Jobs';
import { ImportJobs } from './pages/ImportJobs';
import { Leads } from './pages/Leads';
import { LeadsImport } from './pages/LeadsImport';
import { Payments } from './pages/Payments';
import { Users } from './pages/Users';
import { AuditLogs } from './pages/AuditLogs';
import { Roadmap } from './pages/Roadmap';
import { Recruitment } from './pages/Recruitment';
import { Lms } from './pages/Lms';
import { Hr } from './pages/Hr';

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Loading your workspace…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  const { user, loading } = useAuth();

  if (loading) return <div className="empty">Loading…</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/activate" element={user ? <Navigate to="/" replace /> : <Activate />} />
      <Route
        path="/*"
        element={
          <Protected>
            <Shell>
              <Routes>
                <Route path="/" element={<Overview />} />
                <Route path="/jobs" element={<Jobs />} />
                <Route path="/jobs/import" element={<ImportJobs />} />
                <Route path="/crm" element={<Leads />} />
                <Route path="/crm/import" element={<LeadsImport />} />
                <Route path="/finance" element={<Payments />} />
                <Route path="/recruitment" element={<Recruitment />} />
                <Route path="/lms" element={<Lms />} />
                <Route path="/hr" element={<Hr />} />
                <Route path="/users" element={<Users />} />
                <Route path="/audit" element={<AuditLogs />} />
                <Route path="/roadmap" element={<Roadmap />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Shell>
          </Protected>
        }
      />
    </Routes>
  );
}
