import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Empty, ErrorBox, PageHead, Status, Stat } from '../components/bi';
import { money, titleCase } from '../lib/format';

interface Payment {
  id: string;
  reference: string;
  amount: string;
  currency: string;
  status: string;
  method: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  lead: { id: string; person: { fullName: string; phone: string | null } } | null;
}

interface Summary {
  pendingSubmissions: number;
  verifiedAmount: number;
  pendingAmount: number;
  refundedAmount: number;
}

export function Payments() {
  const { can } = useAuth();
  const [rows, setRows] = useState<Payment[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, totals] = await Promise.all([get<Payment[]>('/finance/payments'), get<Summary>('/finance/payments/summary')]);
      setRows(list);
      setSummary(totals);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not load payments.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (payment: Payment, approve: boolean) => {
    try {
      await patch(`/finance/payments/${payment.id}/verify`, { approve, reason: approve ? undefined : 'Rejected by finance' });
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The payment could not be updated.');
    }
  };

  return (
    <>
      <PageHead
        title="Finance"
        subtitle="Payments are verified by finance — the person who submitted one cannot approve it, and only a verified payment converts a lead."
      />

      <ErrorBox error={error} />

      {summary ? (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <Stat label="Awaiting verification" value={summary.pendingSubmissions} />
          <Stat label="Verified revenue" value={money(summary.verifiedAmount)} />
          <Stat label="Pending amount" value={money(summary.pendingAmount)} />
          <Stat label="Refunded" value={money(summary.refundedAmount)} />
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <h2>Payments</h2>
        </div>
        <div className="table-wrap">
          {rows?.length ? (
            <table>
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Lead</th>
                  <th className="num">Amount</th>
                  <th>Method</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{p.reference}</td>
                    <td>
                      {p.lead?.person.fullName ?? <span className="muted">No lead linked</span>}
                      <div className="muted small">{p.lead?.person.phone ?? ''}</div>
                    </td>
                    <td className="num">{money(p.amount, p.currency)}</td>
                    <td>{p.method ? titleCase(p.method) : '—'}</td>
                    <td>
                      <Status value={p.status} />
                    </td>
                    <td>
                      {p.status === 'SUBMITTED' && can('payments.verify') ? (
                        <div className="row">
                          <button className="btn sm primary" onClick={() => void decide(p, true)}>
                            Verify
                          </button>
                          <button className="btn sm danger" onClick={() => void decide(p, false)}>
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
            <Empty>{rows ? 'No payments recorded yet.' : 'Loading payments…'}</Empty>
          )}
        </div>
      </div>
    </>
  );
}
