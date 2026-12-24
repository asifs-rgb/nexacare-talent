import { PageHead } from '../components/bi';

const MODULES: Array<{ name: string; state: string; note: string }> = [
  { name: 'Job Discovery', state: 'Working', note: 'Catalogue, filters, vacancy arithmetic, Excel import with review queue' },
  { name: 'Sales CRM', state: 'Working', note: 'Leads, admin-only assignment, notes, follow-ups, job interests, timeline' },
  { name: 'Recruitment operations', state: 'Working', note: 'Candidates, staged workflow with enforced transitions, stage history' },
  { name: 'LMS and admissions', state: 'Working', note: 'Courses, students, enrolments, progress and certificate issue at 100%' },
  { name: 'HR', state: 'Working', note: 'Employees, departments, leave requests with inclusive day count and approvals' },
  { name: 'Finance (payments)', state: 'Working', note: 'Payment records, submission, finance verification, conversion gate' },
  { name: 'Users, roles, audit', state: 'Working', note: 'Invitations, RBAC on the backend, protected Super Admin, audit trail' },
  { name: 'Invoices, receipts, ledgers', state: 'Schema ready', note: 'Tables modelled; documents and reports next' },
  { name: 'Google Sheets sync', state: 'Awaiting credentials', note: 'Adapter, locking and history designed; live sync off until approved' },
  { name: 'Telephony', state: 'Awaiting provider', note: 'Provider-independent call records and manual fallback' },
  { name: 'Document storage', state: 'Not started', note: 'Private storage, validation and retention rules' },
];

export function Roadmap() {
  return (
    <>
      <PageHead
        title="Module roadmap"
        subtitle="What is live in this build, what the database already models, and what is waiting on a decision or credentials."
      />
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Module</th>
                <th>State</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {MODULES.map((m) => (
                <tr key={m.name}>
                  <td style={{ fontWeight: 600 }}>{m.name}</td>
                  <td>
                    <span className={`badge ${m.state === 'Working' ? 'green' : m.state === 'Not started' ? 'red' : 'amber'}`}>
                      {m.state}
                    </span>
                  </td>
                  <td className="muted small">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
