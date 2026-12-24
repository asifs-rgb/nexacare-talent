import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch, post, del } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { when } from '../lib/format';

interface UserRow {
  id: string;
  email: string;
  fullName: string;
  status: string;
  isSuperAdmin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Array<{ key: string; name: string }>;
}

interface RoleRow {
  key: string;
  name: string;
  permissions: string[];
  isSystem: boolean;
}

export function Users() {
  const { can } = useAuth();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [roleFilter, setRoleFilter] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [users, roleList] = await Promise.all([
        get<{ rows: UserRow[] }>('/users'),
        can('users.manage') ? get<RoleRow[]>('/roles') : Promise.resolve([]),
      ]);
      setRows(users.rows);
      setRoles(roleList);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load users.');
    }
  }, [can]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (user: UserRow, status: string) => {
    try {
      await patch(`/users/${user.id}/status`, { status });
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not change the account status.');
    }
  };

  const remove = async (user: UserRow) => {
    if (!window.confirm(`Remove ${user.fullName}? They lose access immediately.`)) return;
    try {
      await del(`/users/${user.id}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not remove the user.');
    }
  };

  return (
    <>
      <PageHead
        title="User Management"
        subtitle="Accounts, roles and access. Permissions are enforced on the backend for every request."
        actions={
          <button className="btn primary" onClick={() => setShowInvite(true)}>
            Invite user
          </button>
        }
      />

      <ErrorBox error={error} />
      {notice ? <div className="notice" style={{ marginBottom: 16 }}>{notice}</div> : null}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h2>People</h2>
          <select className="select" style={{ maxWidth: 220 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All roles</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div className="table-wrap">
          {rows?.length ? (
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((u) => !roleFilter || u.roles.some((r) => r.key === roleFilter))
                  .map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {u.fullName} {u.isSuperAdmin ? <span className="badge blue">super admin</span> : null}
                        </div>
                        <div className="muted small">{u.email}</div>
                      </td>
                      <td className="small">{u.roles.map((r) => r.name).join(', ')}</td>
                      <td>
                        <Status value={u.status} />
                      </td>
                      <td className="muted small">{u.lastLoginAt ? when(u.lastLoginAt) : 'Never'}</td>
                      <td>
                        {u.isSuperAdmin ? (
                          <span className="muted small">protected</span>
                        ) : (
                          <div className="row">
                            {can('roles.manage') ? (
                              <button className="btn sm" onClick={() => setEditUser(u)}>
                                Roles
                              </button>
                            ) : null}
                            {u.status === 'ACTIVE' ? (
                              <button className="btn sm" onClick={() => void setStatus(u, 'SUSPENDED')}>
                                Suspend
                              </button>
                            ) : (
                              <button className="btn sm" onClick={() => void setStatus(u, 'ACTIVE')}>
                                Activate
                              </button>
                            )}
                            <button className="btn sm danger" onClick={() => void remove(u)}>
                              Remove
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <Empty>{rows ? 'No users yet.' : 'Loading users…'}</Empty>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Roles and permissions</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Role</th>
                <th>Permissions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.key}>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td className="small muted">{r.permissions.length ? r.permissions.join(' · ') : 'All permissions (wildcard)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editUser ? (
        <EditRoles
          user={editUser}
          roles={roles}
          onClose={() => setEditUser(null)}
          onSaved={() => {
            setEditUser(null);
            void load();
          }}
        />
      ) : null}

      {showInvite ? (
        <InviteUser
          roles={roles}
          onClose={() => setShowInvite(false)}
          onCreated={(token, email) => {
            setNotice(`Activation token for ${email}: ${token} — share it securely; it works once and expires in 48 hours.`);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

function InviteUser({
  roles,
  onClose,
  onCreated,
}: {
  roles: RoleRow[];
  onClose: () => void;
  onCreated: (token: string, email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await post<{ email: string; activation: { token: string } }>('/users', {
        email: email.trim(),
        fullName: fullName.trim(),
        roles: selected,
      });
      onCreated(result.activation.token, result.email);
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) =>
    setSelected((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Invite a user</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Full name *</label>
              <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label className="label">Work email *</label>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
          </div>
          <div className="field">
            <label className="label">Roles *</label>
            <div className="row">
              {roles.map((r) => (
                <label key={r.key} className={`badge ${selected.includes(r.key) ? 'blue' : ''}`} style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.key)}
                    onChange={() => toggle(r.key)}
                    style={{ marginRight: 4 }}
                  />
                  {r.name}
                </label>
              ))}
            </div>
          </div>
          <p className="muted small">
            No password is set here. The account is created as invited and you receive a one-time activation token to
            hand over securely.
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !selected.length}>
              Create account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditRoles({ user, roles, onClose, onSaved }: { user: UserRow; roles: RoleRow[]; onClose: () => void; onSaved: () => void }) {
  const [selected, setSelected] = useState<string[]>(user.roles.map((r) => r.key));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (key: string) =>
    setSelected((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await patch(`/users/${user.id}/roles`, { roles: selected });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not change the roles.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <div>
            <h2>Roles for {user.fullName}</h2>
            <div className="muted small">{user.email}</div>
          </div>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="row">
            {roles.map((r) => (
              <label key={r.key} className={`badge ${selected.includes(r.key) ? 'blue' : ''}`} style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={selected.includes(r.key)} onChange={() => toggle(r.key)} style={{ marginRight: 4 }} />
                {r.name}
              </label>
            ))}
          </div>
          <p className="muted small">A user can hold more than one role; the permissions add up. Changes apply on their next request.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !selected.length}>
              Save roles
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
