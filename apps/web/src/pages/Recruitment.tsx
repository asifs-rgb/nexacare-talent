import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { day } from '../lib/format';

const NEXT: Record<string, string[]> = {
  NEW: ['SCREENING', 'REJECTED', 'WITHDRAWN'],
  SCREENING: ['DOCUMENTATION', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  DOCUMENTATION: ['EMPLOYER_REVIEW', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  EMPLOYER_REVIEW: ['INTERVIEW', 'OFFER', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW: ['OFFER', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  OFFER: ['PROCESSING', 'REJECTED', 'WITHDRAWN'],
  PROCESSING: ['COMPLETED', 'ON_HOLD', 'REJECTED', 'WITHDRAWN'],
  COMPLETED: [],
  REJECTED: ['NEW'],
  WITHDRAWN: ['NEW'],
  ON_HOLD: ['SCREENING', 'DOCUMENTATION', 'EMPLOYER_REVIEW', 'INTERVIEW', 'REJECTED', 'WITHDRAWN'],
};

interface CandidateRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  stage: string;
  stageChangedAt: string;
  job: { id: string; title: string; country: string; employer: string | null } | null;
}

interface CandidatePage {
  total: number;
  page: number;
  totalPages: number;
  rows: CandidateRow[];
}

export function Recruitment() {
  const { can } = useAuth();
  const [data, setData] = useState<CandidatePage | null>(null);
  const [pipeline, setPipeline] = useState<Array<{ stage: string; count: number }>>([]);
  const [stage, setStage] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '20' });
      if (stage) params.set('stage', stage);
      if (q) params.set('q', q);
      const [list, pipe] = await Promise.all([
        get<CandidatePage>(`/recruitment/candidates?${params.toString()}`),
        get<Array<{ stage: string; count: number }>>('/recruitment/pipeline'),
      ]);
      setData(list);
      setPipeline(pipe);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load candidates.');
    }
  }, [page, stage, q]);

  useEffect(() => {
    void load();
  }, [load]);

  const move = async (id: string, next: string) => {
    try {
      await patch(`/recruitment/candidates/${id}/stage`, { stage: next });
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'That stage change is not allowed.');
    }
  };

  return (
    <>
      <PageHead
        title="Recruitment"
        subtitle="Candidates move stage by stage; nothing is marked completed without passing through processing."
        actions={
          can('candidates.manage') ? (
            <button className="btn primary" onClick={() => setShowCreate(true)}>
              Add candidate
            </button>
          ) : null
        }
      />

      <ErrorBox error={error} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body row">
          {pipeline.length ? (
            pipeline.map((p) => (
              <button
                key={p.stage}
                className={`badge ${stage === p.stage ? 'blue' : ''}`}
                style={{ cursor: 'pointer', border: 0 }}
                onClick={() => {
                  setPage(1);
                  setStage(stage === p.stage ? '' : p.stage);
                }}
              >
                {p.stage.replace(/_/g, ' ').toLowerCase()} · {p.count}
              </button>
            ))
          ) : (
            <span className="muted small">No candidates yet.</span>
          )}
        </div>
      </div>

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
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {data?.rows.length ? (
            <table>
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Job</th>
                  <th>Stage</th>
                  <th>Since</th>
                  {can('candidates.manage') ? <th>Move to</th> : null}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="muted small">{c.phone ?? c.email ?? '—'}</div>
                    </td>
                    <td>
                      {c.job ? (
                        <>
                          {c.job.title}
                          <div className="muted small">
                            {c.job.country}
                            {c.job.employer ? ` · ${c.job.employer}` : ''}
                          </div>
                        </>
                      ) : (
                        <span className="muted">Not linked</span>
                      )}
                    </td>
                    <td>
                      <Status value={c.stage} />
                    </td>
                    <td className="muted small">{day(c.stageChangedAt)}</td>
                    {can('candidates.manage') ? (
                      <td>
                        <select className="select" style={{ maxWidth: 170 }} defaultValue="" onChange={(e) => void move(c.id, e.target.value)}>
                          <option value="">Choose…</option>
                          {(NEXT[c.stage] ?? []).map((n) => (
                            <option key={n} value={n}>
                              {n.replace(/_/g, ' ').toLowerCase()}
                            </option>
                          ))}
                        </select>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>{data ? 'No candidates match these filters.' : 'Loading candidates…'}</Empty>
          )}
        </div>
        {data && data.totalPages > 1 ? (
          <div className="card-body spread">
            <span className="muted small">
              Page {data.page} of {data.totalPages} · {data.total} candidates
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

      {showCreate ? <CreateCandidate onClose={() => setShowCreate(false)} onCreated={() => void load()} /> : null}
    </>
  );
}

function CreateCandidate({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', country: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/recruitment/candidates', {
        fullName: form.fullName,
        phone: form.phone || undefined,
        email: form.email || undefined,
        country: form.country || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not create the candidate.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add candidate</h2>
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
              <input className="input" value={form.phone} onChange={set('phone')} />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label className="label">Country</label>
              <input className="input" value={form.country} onChange={set('country')} />
            </div>
          </div>
          <p className="muted small">Phone or email is required.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
