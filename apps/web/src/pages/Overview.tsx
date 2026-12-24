import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../lib/api';
import { useAuth } from '../lib/auth';
import { PageHead, Stat, Status } from '../components/bi';
import { money } from '../lib/format';

interface JobOverview {
  jobs: number;
  totalVacancies: number;
  filledVacancies: number;
  remainingVacancies: number;
  byStatus: Array<{ status: string; count: number }>;
  byCountry: Array<{ country: string; openJobs: number; totalVacancies: number; filledVacancies: number }>;
}

interface ReportOverview {
  crm: { leads: number; converted: number; overdueFollowUps: number; byStatus: Array<{ status: string; count: number }> };
  finance: { verifiedRevenue: number };
}

export function Overview() {
  const { user, canAny } = useAuth();
  const [jobs, setJobs] = useState<JobOverview | null>(null);
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const requests: Promise<unknown>[] = [];
        if (canAny('jobs.view')) requests.push(get<JobOverview>('/jobs/overview').then(setJobs));
        if (canAny('reports.view')) requests.push(get<ReportOverview>('/reports/overview').then(setReport));
        await Promise.all(requests);
      } catch {
        setError('Some figures could not be loaded. Refresh to try again.');
      }
    })();
  }, [canAny]);

  const firstName = user?.fullName.split(' ')[0] ?? 'there';

  return (
    <>
      <PageHead
        title={`Good to see you, ${firstName}`}
        subtitle="Live figures from your database — nothing here is illustrative."
      />

      {error ? <div className="error-box" style={{ marginBottom: 16 }}>{error}</div> : null}

      {jobs ? (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <Stat label="Jobs" value={jobs.jobs} note={`${jobs.byStatus.find((s) => s.status === 'OPEN')?.count ?? 0} open`} />
          <Stat label="Total vacancies" value={jobs.totalVacancies.toLocaleString('en-IN')} />
          <Stat label="Filled" value={jobs.filledVacancies.toLocaleString('en-IN')} />
          <Stat
            label="Remaining"
            value={jobs.remainingVacancies.toLocaleString('en-IN')}
            note="Total − filled, computed by the platform"
          />
        </div>
      ) : null}

      {report ? (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <Stat label="Leads" value={report.crm.leads} />
          <Stat label="Converted" value={report.crm.converted} note="After a verified payment" />
          <Stat label="Overdue follow-ups" value={report.crm.overdueFollowUps} />
          <Stat label="Verified revenue" value={money(report.finance.verifiedRevenue)} />
        </div>
      ) : null}

      <div className="split">
        <div className="card">
          <div className="card-head">
            <h2>Jobs by country</h2>
            <Link className="small" to="/jobs">All jobs</Link>
          </div>
          <div className="table-wrap">
            {jobs?.byCountry.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Country</th>
                    <th className="num">Open jobs</th>
                    <th className="num">Vacancies</th>
                    <th className="num">Filled</th>
                    <th className="num">Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.byCountry.map((row) => (
                    <tr key={row.country}>
                      <td>{row.country}</td>
                      <td className="num">{row.openJobs}</td>
                      <td className="num">{row.totalVacancies}</td>
                      <td className="num">{row.filledVacancies}</td>
                      <td className="num">{Math.max(0, row.totalVacancies - row.filledVacancies)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">No open jobs yet. Add one from Job Discovery, or import your Excel sheet.</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h2>CRM pipeline</h2>
            <Link className="small" to="/crm">Open CRM</Link>
          </div>
          <div className="card-body stack">
            {report?.crm.byStatus.length ? (
              report.crm.byStatus.map((s) => (
                <div key={s.status} className="spread">
                  <Status value={s.status} />
                  <strong>{s.count}</strong>
                </div>
              ))
            ) : (
              <p className="muted small">No leads yet. Create the first one in Sales CRM.</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
