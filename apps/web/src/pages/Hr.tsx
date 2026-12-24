import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { day } from '../lib/format';

interface Employee {
  id: string;
  employeeNo: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  joinedAt: string | null;
  department: { id: string; name: string } | null;
  designation: { id: string; title: string } | null;
}

interface LeaveRow {
  id: string;
  type: string;
  fromDate: string;
  toDate: string;
  days: string;
  reason: string | null;
  status: string;
  employee: { id: string; name: string; employeeNo: string };
}

export function Hr() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'employees' | 'leave'>('employees');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leave, setLeave] = useState<LeaveRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmployee, setShowEmployee] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, l] = await Promise.all([
        get<Employee[]>(`/hr/employees${q ? `?q=${encodeURIComponent(q)}` : ''}`),
        get<LeaveRow[]>('/hr/leave'),
      ]);
      setEmployees(e);
      setLeave(l);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load HR data.');
    } finally {
      setLoaded(true);
    }
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: LeaveRow, approve: boolean) => {
    try {
      await patch(`/hr/leave/${row.id}/decide`, { approve });
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not update the leave request.');
    }
  };

  return (
    <>
      <PageHead
        title="HR"
        subtitle="Employee records, departments and leave. Leave is counted inclusively; approvals need the leave-approve permission."
        actions={
          <>
            {tab === 'employees' && can('employees.manage') ? (
              <button className="btn primary" onClick={() => setShowEmployee(true)}>
                Add employee
              </button>
            ) : null}
            {tab === 'leave' && (can('employees.manage') || can('attendance.manage')) ? (
              <button className="btn primary" onClick={() => setShowLeave(true)}>
                Request leave
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBox error={error} />

      <div className="tabs">
        <button className={`tab ${tab === 'employees' ? 'active' : ''}`} onClick={() => setTab('employees')}>
          Employees ({employees.length})
        </button>
        <button className={`tab ${tab === 'leave' ? 'active' : ''}`} onClick={() => setTab('leave')}>
          Leave ({leave.length})
        </button>
      </div>

      {tab === 'employees' ? (
        <div className="card">
          <div className="card-body">
            <div className="filters">
              <div className="field" style={{ flex: 1, minWidth: 220 }}>
                <label className="label">Search</label>
                <input className="input" placeholder="Name, employee number or email" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
          </div>
          <div className="table-wrap">
            {employees.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Number</th>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Status</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{e.name}</div>
                        <div className="muted small">{e.email ?? e.phone ?? '—'}</div>
                      </td>
                      <td className="mono">{e.employeeNo}</td>
                      <td>{e.department?.name ?? '—'}</td>
                      <td>{e.designation?.title ?? '—'}</td>
                      <td>
                        <Status value={e.status} />
                      </td>
                      <td className="muted small">{e.joinedAt ? day(e.joinedAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>{loaded ? 'No employees yet.' : 'Loading…'}</Empty>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'leave' ? (
        <div className="card">
          <div className="table-wrap">
            {leave.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>From</th>
                    <th>To</th>
                    <th className="num">Days</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {leave.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{l.employee.name}</div>
                        <div className="muted small mono">{l.employee.employeeNo}</div>
                      </td>
                      <td className="small">{l.type}</td>
                      <td className="small">{day(l.fromDate)}</td>
                      <td className="small">{day(l.toDate)}</td>
                      <td className="num">{Number(l.days)}</td>
                      <td>
                        <Status value={l.status} />
                      </td>
                      <td>
                        {l.status === 'PENDING' && can('leave.approve') ? (
                          <div className="row">
                            <button className="btn sm primary" onClick={() => void decide(l, true)}>
                              Approve
                            </button>
                            <button className="btn sm danger" onClick={() => void decide(l, false)}>
                              Reject
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>{loaded ? 'No leave requests yet.' : 'Loading…'}</Empty>
            )}
          </div>
        </div>
      ) : null}

      {showEmployee ? <CreateEmployee onClose={() => setShowEmployee(false)} onCreated={() => void load()} /> : null}
      {showLeave ? <CreateLeave employees={employees} onClose={() => setShowLeave(false)} onCreated={() => void load()} /> : null}
    </>
  );
}

function CreateEmployee({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', departmentName: '', designationTitle: '', joinedAt: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/hr/employees', {
        fullName: form.fullName,
        email: form.email || undefined,
        phone: form.phone || undefined,
        departmentName: form.departmentName || undefined,
        designationTitle: form.designationTitle || undefined,
        joinedAt: form.joinedAt || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the employee.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add employee</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Full name *</label>
              <input className="input" value={form.fullName} onChange={set('fullName')} required />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label className="label">Phone</label>
              <input className="input" value={form.phone} onChange={set('phone')} />
            </div>
            <div className="field">
              <label className="label">Department</label>
              <input className="input" value={form.departmentName} onChange={set('departmentName')} placeholder="Created if new" />
            </div>
            <div className="field">
              <label className="label">Designation</label>
              <input className="input" value={form.designationTitle} onChange={set('designationTitle')} />
            </div>
            <div className="field">
              <label className="label">Joining date</label>
              <input className="input" type="date" value={form.joinedAt} onChange={set('joinedAt')} />
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save employee
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateLeave({ employees, onClose, onCreated }: { employees: Employee[]; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ employeeId: '', type: 'CASUAL', fromDate: '', toDate: '', reason: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/hr/leave', {
        employeeId: form.employeeId,
        type: form.type,
        fromDate: form.fromDate,
        toDate: form.toDate,
        reason: form.reason || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not record the leave request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Request leave</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="field">
            <label className="label">Employee *</label>
            <select className="select" value={form.employeeId} onChange={set('employeeId')} required>
              <option value="">Choose…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.employeeNo})
                </option>
              ))}
            </select>
          </div>
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Type</label>
              <select className="select" value={form.type} onChange={set('type')}>
                <option value="CASUAL">Casual</option>
                <option value="SICK">Sick</option>
                <option value="EARNED">Earned</option>
              </select>
            </div>
            <div className="field">
              <label className="label">Reason</label>
              <input className="input" value={form.reason} onChange={set('reason')} />
            </div>
            <div className="field">
              <label className="label">From *</label>
              <input className="input" type="date" value={form.fromDate} onChange={set('fromDate')} required />
            </div>
            <div className="field">
              <label className="label">To *</label>
              <input className="input" type="date" value={form.toDate} onChange={set('toDate')} required />
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !form.employeeId}>
              Submit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
