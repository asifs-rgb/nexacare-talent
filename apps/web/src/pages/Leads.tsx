import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiFailure, get, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { money, when } from '../lib/format';

interface LeadRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: string;
  sourceKind: string;
  countryInterest: string | null;
  jobCategory: string | null;
  assignedTo: { id: string; fullName: string } | null;
  nextFollowUpAt: string | null;
  createdAt: string;
}

interface LeadPage {
  total: number;
  page: number;
  totalPages: number;
  rows: LeadRow[];
}

interface LeadDetail extends LeadRow {
  person: { fullName: string; phone: string | null; whatsapp: string | null; email: string | null; country: string | null; qualification: string | null };
  statusHistory: Array<{ id: string; fromStatus: string | null; toStatus: string; reason: string | null; createdAt: string }>;
  notes: Array<{ id: string; body: string; createdAt: string }>;
  followUps: Array<{ id: string; dueAt: string; status: string; note: string | null }>;
  interests: Array<{ id: string; level: string | null; job: { id: string; title: string; country: string; status: string } }>;
  payments: Array<{ id: string; reference: string; amount: string; currency: string; status: string }>;
  timeline: Array<{ at: string; kind: string; text: string }>;
}

const NEXT_STATUS: Record<string, string[]> = {
  NEW: ['CONTACTED', 'LOST'],
  ASSIGNED: ['CONTACTED', 'ON_HOLD', 'UNREACHABLE'],
  CONTACTED: ['INTERESTED', 'FOLLOW_UP', 'NOT_INTERESTED'],
  INTERESTED: ['FOLLOW_UP', 'PAYMENT_PENDING', 'ON_HOLD'],
  FOLLOW_UP: ['CONTACTED', 'INTERESTED', 'PAYMENT_PENDING'],
  PAYMENT_PENDING: ['CONVERTED', 'LOST'],
  ON_HOLD: ['CONTACTED', 'LOST'],
  UNREACHABLE: ['CONTACTED', 'LOST'],
};

export function Leads() {
  const { can } = useAuth();
  const [data, setData] = useState<LeadPage | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '20' });
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      setData(await get<LeadPage>(`/crm/leads?${params.toString()}`));
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load leads.');
    }
  }, [page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHead
        title="Sales CRM"
        subtitle="Admin assigns leads; a salesperson sees only their own. Conversion needs a payment finance has verified."
        actions={
          <>
            {can('leads.import') ? (
              <Link className="btn" to="/crm/import">
                Import Excel / CSV
              </Link>
            ) : null}
            {can('leads.create') ? (
              <button className="btn primary" onClick={() => setShowCreate(true)}>
                Add lead
              </button>
            ) : null}
          </>
        }
      />

      <ErrorBox error={error} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filters">
            <div className="field" style={{ flex: 1, minWidth: 220 }}>
              <label className="label">Search</label>
              <input
                className="input"
                placeholder="Name, phone or email"
                value={q}
                onChange={(e) => {
                  setPage(1);
                  setQ(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label className="label">Status</label>
              <select
                className="select"
                value={status}
                onChange={(e) => {
                  setPage(1);
                  setStatus(e.target.value);
                }}
              >
                <option value="">Any status</option>
                {['NEW', 'ASSIGNED', 'CONTACTED', 'INTERESTED', 'FOLLOW_UP', 'PAYMENT_PENDING', 'CONVERTED', 'LOST', 'NOT_INTERESTED', 'UNREACHABLE', 'ON_HOLD'].map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ').toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {data?.rows.length ? (
            <table>
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Interest</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((lead) => (
                  <tr key={lead.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedId(lead.id)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{lead.name}</div>
                      <div className="muted small">{lead.phone ?? lead.email ?? '—'}</div>
                    </td>
                    <td>
                      {lead.countryInterest ?? '—'}
                      <div className="muted small">{lead.jobCategory ?? ''}</div>
                    </td>
                    <td>
                      <Status value={lead.status} />
                    </td>
                    <td>{lead.assignedTo?.fullName ?? <span className="muted">Unassigned</span>}</td>
                    <td className="muted small">{when(lead.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>{data ? 'No leads yet.' : 'Loading leads…'}</Empty>
          )}
        </div>
        {data && data.totalPages > 1 ? (
          <div className="card-body spread">
            <span className="muted small">
              Page {data.page} of {data.totalPages} · {data.total} leads
            </span>
            <div className="row">
              <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <button className="btn sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {selectedId ? (
        <LeadPanel id={selectedId} onClose={() => setSelectedId(null)} onChanged={() => void load()} />
      ) : null}

      {showCreate ? <CreateLead onClose={() => setShowCreate(false)} onCreated={() => void load()} /> : null}
    </>
  );
}

function LeadPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [users, setUsers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [jobs, setJobs] = useState<Array<{ id: string; title: string; country: string }>>([]);
  const [note, setNote] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');
  const [jobToLink, setJobToLink] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLead(await get<LeadDetail>(`/crm/leads/${id}`));
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load this lead.');
    }
  }, [id]);

  useEffect(() => {
    void load();
    if (can('leads.assign')) {
      get<Array<{ id: string; fullName: string }>>('/crm/leads/assignable-users').then(setUsers).catch(() => setUsers([]));
    }
    if (can('jobs.view')) {
      get<{ rows: Array<{ id: string; title: string; country: string }> }>('/jobs?perPage=100')
        .then((res) => setJobs(res.rows))
        .catch(() => setJobs([]));
    }
  }, [load, can]);

  const assign = async (assignedToId: string) => {
    try {
      await patch(`/crm/leads/${id}/assign`, { assignedToId });
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not assign this lead.');
    }
  };

  const move = async (next: string) => {
    try {
      await patch(`/crm/leads/${id}/status`, { status: next });
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'That status change is not allowed.');
    }
  };

  const convert = async () => {
    try {
      await post(`/crm/leads/${id}/convert`);
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Conversion is not allowed yet.');
    }
  };

  const addFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpAt) return;
    try {
      await post(`/crm/leads/${id}/follow-ups`, { dueAt: new Date(followUpAt).toISOString(), note: followUpNote || undefined });
      setFollowUpAt('');
      setFollowUpNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not add the follow-up.');
    }
  };

  const completeFollowUp = async (followUpId: string) => {
    try {
      await patch(`/crm/leads/${id}/follow-ups/${followUpId}/complete`, {});
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not complete the follow-up.');
    }
  };

  const linkJob = async () => {
    if (!jobToLink) return;
    try {
      await post(`/crm/leads/${id}/job-interests`, { jobId: jobToLink });
      setJobToLink('');
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not link the job.');
    }
  };

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    try {
      await post(`/crm/leads/${id}/notes`, { body: note.trim() });
      setNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not add the note.');
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <div>
            <h2>{lead?.person.fullName ?? 'Loading…'}</h2>
            <div className="muted small">{lead ? `${lead.person.phone ?? ''} ${lead.person.email ?? ''}` : ''}</div>
          </div>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {lead ? (
          <div className="card-body stack">
            <ErrorBox error={error} />
            <div className="split">
              <div className="stack">
                <dl className="dl">
                  <dt>Status</dt>
                  <dd>
                    <Status value={lead.status} />
                  </dd>
                  <dt>Owner</dt>
                  <dd>{lead.assignedTo?.fullName ?? 'Unassigned'}</dd>
                  <dt>Country interest</dt>
                  <dd>{lead.countryInterest ?? 'Not recorded'}</dd>
                  <dt>Job category</dt>
                  <dd>{lead.jobCategory ?? 'Not recorded'}</dd>
                  <dt>Qualification</dt>
                  <dd>{lead.person.qualification ?? 'Not recorded'}</dd>
                </dl>

                {can('leads.assign') ? (
                  <div className="field">
                    <label className="label">Assign to</label>
                    <select className="select" value={lead.assignedTo?.id ?? ''} onChange={(e) => void assign(e.target.value)}>
                      <option value="">Choose a sales owner…</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div className="row">
                  {(NEXT_STATUS[lead.status] ?? [])
                    .filter((s) => s !== 'CONVERTED')
                    .map((s) => (
                      <button key={s} className="btn sm" onClick={() => void move(s)}>
                        {s.replace(/_/g, ' ').toLowerCase()}
                      </button>
                    ))}
                  {lead.status === 'PAYMENT_PENDING' && can('leads.convert') ? (
                    <button className="btn sm primary" onClick={() => void convert()}>
                      Convert (needs verified payment)
                    </button>
                  ) : null}
                </div>

                <form className="row" onSubmit={addNote}>
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="Add a note…"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button className="btn">Add note</button>
                </form>

                <div>
                  <h3 style={{ marginBottom: 8 }}>Follow-ups</h3>
                  {lead.followUps.length ? (
                    <div className="stack" style={{ marginBottom: 8 }}>
                      {lead.followUps.map((f) => (
                        <div key={f.id} className="spread">
                          <span className="small">
                            {when(f.dueAt)}
                            {f.note ? ` — ${f.note}` : ''}
                          </span>
                          <span className="row">
                            <Status value={f.status} />
                            {f.status === 'PENDING' ? (
                              <button className="btn sm" onClick={() => void completeFollowUp(f.id)}>
                                Done
                              </button>
                            ) : null}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <form className="row" onSubmit={addFollowUp}>
                    <input
                      className="input"
                      type="datetime-local"
                      style={{ maxWidth: 220 }}
                      value={followUpAt}
                      onChange={(e) => setFollowUpAt(e.target.value)}
                      required
                    />
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 140 }}
                      placeholder="Follow-up note"
                      value={followUpNote}
                      onChange={(e) => setFollowUpNote(e.target.value)}
                    />
                    <button className="btn">Add follow-up</button>
                  </form>
                </div>

                <div>
                  <h3 style={{ marginBottom: 8 }}>Job interests</h3>
                  {jobs.length ? (
                    <div className="row" style={{ marginBottom: 8 }}>
                      <select className="select" style={{ flex: 1 }} value={jobToLink} onChange={(e) => setJobToLink(e.target.value)}>
                        <option value="">Link a job…</option>
                        {jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} — {j.country}
                          </option>
                        ))}
                      </select>
                      <button className="btn" onClick={() => void linkJob()} disabled={!jobToLink}>
                        Link job
                      </button>
                    </div>
                  ) : null}
                  {lead.interests.length ? (
                    <div className="stack">
                      {lead.interests.map((i) => (
                        <div key={i.id} className="spread">
                          <span>
                            {i.job.title} <span className="muted small">· {i.job.country}</span>
                          </span>
                          <Status value={i.job.status} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                {lead.payments.length ? (
                  <div>
                    <h3 style={{ marginBottom: 8 }}>Payments</h3>
                    <div className="stack">
                      {lead.payments.map((p) => (
                        <div key={p.id} className="spread">
                          <span className="mono">{p.reference}</span>
                          <span>{money(p.amount, p.currency)}</span>
                          <Status value={p.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="card" style={{ boxShadow: 'none' }}>
                <div className="card-head">
                  <h3>Timeline</h3>
                </div>
                <div className="card-body" style={{ maxHeight: 420, overflowY: 'auto' }}>
                  <div className="timeline">
                    {lead.timeline.map((t, index) => (
                      <div className="timeline-item" key={`${t.at}-${index}`}>
                        <div className="timeline-dot" />
                        <div>
                          <div style={{ fontSize: 13 }}>{t.text}</div>
                          <div className="muted small">
                            {when(t.at)} · {t.kind}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="empty">Loading…</div>
        )}
      </div>
    </div>
  );
}

function CreateLead({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', countryInterest: '', jobCategory: '', note: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/crm/leads', {
        fullName: form.fullName,
        phone: form.phone || undefined,
        email: form.email || undefined,
        countryInterest: form.countryInterest || undefined,
        jobCategory: form.jobCategory || undefined,
        note: form.note || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the lead.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add a lead</h2>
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
              <label className="label">Phone</label>
              <input className="input" value={form.phone} onChange={set('phone')} placeholder="+91…" />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label className="label">Country interest</label>
              <input className="input" value={form.countryInterest} onChange={set('countryInterest')} />
            </div>
            <div className="field">
              <label className="label">Job category</label>
              <input className="input" value={form.jobCategory} onChange={set('jobCategory')} />
            </div>
            <div className="field">
              <label className="label">First note</label>
              <input className="input" value={form.note} onChange={set('note')} />
            </div>
          </div>
          <p className="muted small">Phone or email is required — duplicates on either are refused.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save lead
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
