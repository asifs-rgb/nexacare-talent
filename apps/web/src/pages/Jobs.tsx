import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiFailure, get, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status } from '../components/bi';
import { money, titleCase } from '../lib/format';

interface Job {
  id: string;
  title: string;
  country: string;
  destination: string | null;
  category: string | null;
  salaryAmount: string | null;
  salaryCurrency: string;
  qualification: string | null;
  experience: string | null;
  skills: string[];
  totalVacancies: number;
  filledVacancies: number;
  remainingVacancies: number;
  status: string;
  employer: { id: string; name: string } | null;
  createdAt: string;
}

interface JobPage {
  total: number;
  page: number;
  totalPages: number;
  rows: Job[];
}

const STATUSES = ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED', 'FILLED', 'ARCHIVED'];

export function Jobs() {
  const { can } = useAuth();
  const [data, setData] = useState<JobPage | null>(null);
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Job | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '20' });
      if (q) params.set('q', q);
      if (country) params.set('country', country);
      if (status) params.set('status', status);
      setData(await get<JobPage>(`/jobs?${params.toString()}`));
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load jobs.');
    }
  }, [page, q, country, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const setFilled = async (job: Job, filled: number) => {
    try {
      const updated = await patch<Job>(`/jobs/${job.id}/filled`, { filledVacancies: filled });
      setSelected(updated);
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not update the vacancy count.');
    }
  };

  const changeStatus = async (job: Job, next: string) => {
    try {
      const updated = await patch<Job>(`/jobs/${job.id}/status`, { status: next });
      setSelected(updated);
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not change the status.');
    }
  };

  return (
    <>
      <PageHead
        title="Job Discovery"
        subtitle="Internal catalogue the sales team searches when matching a customer to an opportunity."
        actions={
          <>
            {can('jobs.import') ? (
              <Link className="btn" to="/jobs/import">
                Import Excel
              </Link>
            ) : null}
            {can('jobs.create') ? (
              <button className="btn primary" onClick={() => setShowCreate(true)}>
                Add job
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
                placeholder="Title, employer or skill"
                value={q}
                onChange={(e) => {
                  setPage(1);
                  setQ(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label className="label">Country</label>
              <input
                className="input"
                placeholder="e.g. UAE"
                value={country}
                onChange={(e) => {
                  setPage(1);
                  setCountry(e.target.value);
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
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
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
                  <th>Job</th>
                  <th>Country</th>
                  <th>Employer</th>
                  <th className="num">Salary</th>
                  <th className="num">Vacancies</th>
                  <th className="num">Remaining</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((job) => (
                  <tr key={job.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(job)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{job.title}</div>
                      <div className="muted small">{job.category ?? '—'}</div>
                    </td>
                    <td>
                      {job.country}
                      {job.destination ? <div className="muted small">{job.destination}</div> : null}
                    </td>
                    <td>{job.employer?.name ?? '—'}</td>
                    <td className="num">{job.salaryAmount ? money(job.salaryAmount, job.salaryCurrency) : '—'}</td>
                    <td className="num">
                      {job.filledVacancies}/{job.totalVacancies}
                    </td>
                    <td className="num">{job.remainingVacancies}</td>
                    <td>
                      <Status value={job.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>
              {data ? 'No jobs match these filters. Add a job or import your spreadsheet.' : 'Loading jobs…'}
            </Empty>
          )}
        </div>
        {data && data.totalPages > 1 ? (
          <div className="card-body spread">
            <span className="muted small">
              Page {data.page} of {data.totalPages} · {data.total} jobs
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

      {selected ? (
        <JobPanel
          job={selected}
          canEdit={can('jobs.edit')}
          canPublish={can('jobs.manage_status')}
          onClose={() => setSelected(null)}
          onFilled={setFilled}
          onStatus={changeStatus}
        />
      ) : null}

      {showCreate ? <CreateJob onClose={() => setShowCreate(false)} onCreated={() => void load()} /> : null}
    </>
  );
}

function JobPanel({
  job,
  canEdit,
  canPublish,
  onClose,
  onFilled,
  onStatus,
}: {
  job: Job;
  canEdit: boolean;
  canPublish: boolean;
  onClose: () => void;
  onFilled: (job: Job, filled: number) => Promise<void>;
  onStatus: (job: Job, status: string) => Promise<void>;
}) {
  const [filled, setFilled] = useState(String(job.filledVacancies));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <div>
            <h2>{job.title}</h2>
            <div className="muted small">
              {job.employer?.name ?? 'Employer not recorded'} · {job.country}
              {job.destination ? ` · ${job.destination}` : ''}
            </div>
          </div>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="card-body stack">
          <dl className="dl">
            <dt>Status</dt>
            <dd>
              <Status value={job.status} />
            </dd>
            <dt>Salary</dt>
            <dd>{job.salaryAmount ? money(job.salaryAmount, job.salaryCurrency) : 'Not recorded'}</dd>
            <dt>Qualification</dt>
            <dd>{job.qualification ?? 'Not recorded'}</dd>
            <dt>Experience</dt>
            <dd>{job.experience ?? 'Not recorded'}</dd>
            <dt>Skills</dt>
            <dd>{job.skills.length ? job.skills.join(', ') : 'Not recorded'}</dd>
            <dt>Vacancies</dt>
            <dd>
              {job.filledVacancies} filled of {job.totalVacancies} · <strong>{job.remainingVacancies} remaining</strong>
            </dd>
          </dl>

          {canEdit ? (
            <div className="row" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div className="field" style={{ maxWidth: 180 }}>
                <label className="label">Filled vacancies</label>
                <input className="input" type="number" min={0} max={job.totalVacancies} value={filled} onChange={(e) => setFilled(e.target.value)} />
              </div>
              <button
                className="btn"
                onClick={() => void onFilled(job, Number(filled))}
                disabled={!Number.isInteger(Number(filled)) || Number(filled) < 0}
              >
                Update filled
              </button>
            </div>
          ) : null}

          {canPublish ? (
            <div className="row">
              {['OPEN', 'ON_HOLD', 'CLOSED'].map((next) => (
                <button key={next} className="btn sm" disabled={job.status === next} onClick={() => void onStatus(job, next)}>
                  {next === 'OPEN' ? 'Publish' : next === 'ON_HOLD' ? 'Put on hold' : 'Close'}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function CreateJob({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({
    title: '',
    country: '',
    destination: '',
    employerName: '',
    category: '',
    salaryAmount: '',
    salaryCurrency: 'INR',
    qualification: '',
    experience: '',
    skills: '',
    totalVacancies: '1',
    filledVacancies: '0',
    status: 'DRAFT',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/jobs', {
        title: form.title,
        country: form.country,
        destination: form.destination || undefined,
        employerName: form.employerName || undefined,
        category: form.category || undefined,
        salaryAmount: form.salaryAmount ? Number(form.salaryAmount) : undefined,
        salaryCurrency: form.salaryCurrency || undefined,
        qualification: form.qualification || undefined,
        experience: form.experience || undefined,
        skills: form.skills
          ? form.skills.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
        totalVacancies: Number(form.totalVacancies),
        filledVacancies: Number(form.filledVacancies),
        status: form.status,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not save the job.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Add a job</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Job title *</label>
              <input className="input" value={form.title} onChange={set('title')} required />
            </div>
            <div className="field">
              <label className="label">Country *</label>
              <input className="input" value={form.country} onChange={set('country')} required />
            </div>
            <div className="field">
              <label className="label">Employer</label>
              <input className="input" value={form.employerName} onChange={set('employerName')} placeholder="Created automatically if new" />
            </div>
            <div className="field">
              <label className="label">Destination / city</label>
              <input className="input" value={form.destination} onChange={set('destination')} />
            </div>
            <div className="field">
              <label className="label">Category</label>
              <input className="input" value={form.category} onChange={set('category')} />
            </div>
            <div className="field">
              <label className="label">Qualification</label>
              <input className="input" value={form.qualification} onChange={set('qualification')} />
            </div>
            <div className="field">
              <label className="label">Salary</label>
              <input className="input" type="number" min={0} step="0.01" value={form.salaryAmount} onChange={set('salaryAmount')} />
            </div>
            <div className="field">
              <label className="label">Currency</label>
              <input className="input" value={form.salaryCurrency} onChange={set('salaryCurrency')} maxLength={8} />
            </div>
            <div className="field">
              <label className="label">Experience</label>
              <input className="input" value={form.experience} onChange={set('experience')} />
            </div>
            <div className="field">
              <label className="label">Skills (comma separated)</label>
              <input className="input" value={form.skills} onChange={set('skills')} />
            </div>
            <div className="field">
              <label className="label">Total vacancies *</label>
              <input className="input" type="number" min={0} value={form.totalVacancies} onChange={set('totalVacancies')} required />
            </div>
            <div className="field">
              <label className="label">Filled vacancies</label>
              <input className="input" type="number" min={0} value={form.filledVacancies} onChange={set('filledVacancies')} />
            </div>
            <div className="field">
              <label className="label">Status</label>
              <select className="select" value={form.status} onChange={set('status')}>
                <option value="DRAFT">Draft</option>
                <option value="OPEN">Open</option>
              </select>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              Save job
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
