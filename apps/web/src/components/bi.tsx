import type { ReactNode } from 'react';

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </div>
  );
}

const TONES: Record<string, string> = {
  OPEN: 'green',
  ACTIVE: 'green',
  VERIFIED: 'green',
  CONVERTED: 'green',
  COMPLETED: 'green',
  PRESENT: 'green',
  DRAFT: 'amber',
  PENDING: 'amber',
  SUBMITTED: 'amber',
  NEEDS_REVIEW: 'amber',
  ON_HOLD: 'amber',
  PARTIALLY_PAID: 'amber',
  INVITED: 'blue',
  NEW: 'blue',
  ASSIGNED: 'blue',
  CONTACTED: 'blue',
  INTERESTED: 'blue',
  FOLLOW_UP: 'blue',
  PAYMENT_PENDING: 'amber',
  CLOSED: 'red',
  FILLED: 'blue',
  REJECTED: 'red',
  FAILED: 'red',
  LOST: 'red',
  NOT_INTERESTED: 'red',
  UNREACHABLE: 'red',
  SUSPENDED: 'red',
  DEACTIVATED: 'red',
  ARCHIVED: 'red',
};

export function Status({ value }: { value: string | null | undefined }) {
  const text = value ?? '—';
  const tone = TONES[text] ?? '';
  return <span className={`badge ${tone}`}>{text.replace(/_/g, ' ').toLowerCase()}</span>;
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note ? <div className="stat-note">{note}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="error-box">{error}</div>;
}
