import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { ChangePassword } from './ChangePassword';

interface NavItem {
  to: string;
  label: string;
  anyOf?: string[];
  tag?: string;
}

const GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Workspace',
    items: [
      { to: '/', label: 'Overview' },
      { to: '/jobs', label: 'Job Discovery', anyOf: ['jobs.view'] },
    ],
  },
  {
    title: 'Revenue',
    items: [
      { to: '/crm', label: 'Sales CRM', anyOf: ['leads.view_all', 'leads.view_assigned'] },
      { to: '/recruitment', label: 'Recruitment', anyOf: ['candidates.view'] },
      { to: '/finance', label: 'Finance', anyOf: ['payments.view'] },
    ],
  },
  {
    title: 'People',
    items: [
      { to: '/lms', label: 'Learning & Admissions', anyOf: ['courses.view', 'students.view'] },
      { to: '/hr', label: 'HR', anyOf: ['employees.view'] },
    ],
  },
  {
    title: 'Platform',
    items: [
      { to: '/users', label: 'User Management', anyOf: ['users.manage'] },
      { to: '/audit', label: 'Audit Logs', anyOf: ['audit.view'] },
      { to: '/roadmap', label: 'Module Roadmap', tag: 'status' },
    ],
  },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, canAny, logout } = useAuth();
  const [showPassword, setShowPassword] = useState(false);

  const initials = (user?.fullName ?? '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">N</div>
          <div>
            <div className="brand-name">NexaCare Talent</div>
            <div className="brand-sub">Operations platform</div>
          </div>
        </div>

        <nav className="nav">
          {GROUPS.map((group) => {
            const items = group.items.filter((item) => !item.anyOf || canAny(...item.anyOf));
            if (!items.length) return null;
            return (
              <div key={group.title}>
                <div className="nav-group">{group.title}</div>
                {items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.to === '/'}>
                    <span>{item.label}</span>
                    {item.tag ? <span className="pill">{item.tag}</span> : null}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto', padding: '14px 10px 4px', fontSize: 11.5, color: '#7d90a6' }}>
          {user?.roles.join(' · ')}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <div>
              <div className="topbar-title">NexaCare Talent</div>
              <div className="topbar-sub">One platform for jobs, sales, recruitment, learning, finance and HR</div>
            </div>
          </div>
          <div className="who">
            <div style={{ textAlign: 'right' }} className="small">
              <div style={{ fontWeight: 600 }}>{user?.fullName}</div>
              <div className="muted">{user?.roles[0] ?? ''}</div>
            </div>
            <div className="avatar">{initials}</div>
            <button className="btn sm ghost" onClick={() => setShowPassword(true)}>
              Password
            </button>
            <button className="btn sm ghost" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
      {showPassword ? <ChangePassword onClose={() => setShowPassword(false)} /> : null}
    </div>
  );
}
