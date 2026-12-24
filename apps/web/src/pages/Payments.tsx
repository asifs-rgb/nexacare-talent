import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, get, patch, post } from '../lib/api';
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
  const [showCreate, setShowCreate] = useState(false);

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

  const submitPayment = async (payment: Payment) => {
    try {
      await patch(`/finance/payments/${payment.id}/submit`, {});
      await load();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The payment could not be submitted.');
    }
  };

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
        actions={
          can('payments.submit') ? (
            <button className="btn primary" onClick={() => setShowCreate(true)}>
              Record payment
            </button>
          ) : null
        }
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
                      {p.status === 'PENDING' && can('payments.submit') ? (
                        <button className="btn sm" onClick={() => void submitPayment(p)}>
                          Submit for verification
                        </button>
                      ) : null}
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

      {showCreate ? <CreatePayment onClose={() => setShowCreate(false)} onCreated={() => void load()} /> : null}
    </>
  );
}

function CreatePayment({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ leadId: '', amount: '', method: 'UPI', note: '' });
  const [leads, setLeads] = useState<Array<{ id: string; name: string; phone: string | null }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get<{ rows: Array<{ id: string; name: string; phone: string | null }> }>('/crm/leads?perPage=100')
      .then((res) => setLeads(res.rows))
      .catch(() => setLeads(null));
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/finance/payments', {
        leadId: form.leadId || undefined,
        amount: Number(form.amount),
        method: form.method,
        note: form.note || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not record the payment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Record a payment</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="card-body stack" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          {leads ? (
            <div className="field">
              <label className="label">Lead (optional)</label>
              <select className="select" value={form.leadId} onChange={set('leadId')}>
                <option value="">No lead linked</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} {l.phone ? `· ${l.phone}` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="grid cols-2">
            <div className="field">
              <label className="label">Amount (INR) *</label>
              <input className="input" type="number" min={1} step="0.01" value={form.amount} onChange={set('amount')} required />
            </div>
            <div className="field">
              <label className="label">Method</label>
              <select className="select" value={form.method} onChange={set('method')}>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank transfer</option>
                <option value="CARD">Card</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label className="label">Note</label>
            <input className="input" value={form.note} onChange={set('note')} placeholder="Advance, invoice no., reference…" />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              Save payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
