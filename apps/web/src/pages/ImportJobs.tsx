import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiFailure, get, post } from '../lib/api';
import { Empty, ErrorBox, PageHead } from '../components/bi';
import { when } from '../lib/format';

interface PreviewRow {
  rowNumber: number;
  normalised: Record<string, unknown>;
  issues: Array<{ field: string; code: string; severity: string; message: string }>;
  disposition: string;
}

interface Preview {
  batchId: string;
  fileName: string;
  sheetName: string;
  sheetNames: string[];
  headers: string[];
  mapping: Record<string, string>;
  unknownHeaders: string[];
  targetFields: Array<{ key: string; label: string; required?: boolean }>;
  counts: { totalRows: number; validRows: number; reviewRows: number; errorRows: number };
  rows: PreviewRow[];
  truncatedPreview: boolean;
}

interface Batch {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  committedRows: number;
  reviewRows: number;
  createdAt: string;
  createdBy: string | null;
}

const DISPOSITION_TONE: Record<string, string> = {
  VALID: 'green',
  UPDATED: 'green',
  REVIEW: 'amber',
  CRITICAL_REVIEW: 'red',
  DUPLICATE: 'amber',
  ERROR: 'red',
  SKIPPED: '',
};

export function ImportJobs() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadBatches = async () => {
    try {
      setBatches(await get<Batch[]>('/jobs/import/batches'));
    } catch {
      /* the history is secondary — a failure here should not block the upload */
    }
  };

  useEffect(() => {
    void loadBatches();
  }, []);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose an .xlsx or .xls file first.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await post<Preview>('/jobs/import/preview', body);
      setPreview(result);
      setNotice(`${result.counts.totalRows} rows read. Nothing has been saved yet — review, then confirm.`);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The workbook could not be read.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const result = await post<{ created: number; updated: number; stillInReview: number }>(
        `/jobs/import/${preview.batchId}/commit`,
      );
      setNotice(
        `Imported ${result.created} new job${result.created === 1 ? '' : 's'}, updated ${result.updated}. ${result.stillInReview} row(s) stay in review.`,
      );
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
      await loadBatches();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The import could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Import jobs from Excel"
        subtitle="Headers are detected automatically, unknown columns are preserved, and anything uncertain waits for a human."
        actions={
          <Link className="btn" to="/jobs">
            Back to jobs
          </Link>
        }
      />

      <ErrorBox error={error} />
      {notice ? <div className="notice" style={{ marginBottom: 16 }}>{notice}</div> : null}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <form className="row" onSubmit={upload}>
            <input className="input" type="file" accept=".xlsx,.xls" ref={fileRef} style={{ maxWidth: 340 }} />
            <button className="btn primary" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              Read workbook
            </button>
          </form>
          <p className="muted small" style={{ marginTop: 10 }}>
            Rule: a missing title or an unclear status goes to review, a missing country goes to critical review, and
            nothing is overwritten silently.
          </p>
        </div>
      </div>

      {preview ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div>
              <h2>{preview.fileName}</h2>
              <div className="muted small">
                Sheet “{preview.sheetName}” · {preview.counts.validRows} ready · {preview.counts.reviewRows} to review ·{' '}
                {preview.counts.errorRows} blocked
              </div>
            </div>
            <button className="btn primary" onClick={() => void commit()} disabled={busy || preview.counts.validRows === 0}>
              Confirm import
            </button>
          </div>
          <div className="card-body stack">
            {preview.unknownHeaders.length ? (
              <div className="notice">Kept but not imported: {preview.unknownHeaders.join(', ')}</div>
            ) : null}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Title</th>
                    <th>Country</th>
                    <th className="num">Vacancies</th>
                    <th>Status</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="num">{row.rowNumber}</td>
                      <td>{String(row.normalised.title ?? '—')}</td>
                      <td>{String(row.normalised.country ?? '—')}</td>
                      <td className="num">
                        {String(row.normalised.filledVacancies ?? 0)}/{String(row.normalised.totalVacancies ?? 0)}
                      </td>
                      <td>{String(row.normalised.status ?? 'DRAFT')}</td>
                      <td>
                        <span className={`badge ${DISPOSITION_TONE[row.disposition] ?? ''}`}>
                          {row.disposition.replace('_', ' ').toLowerCase()}
                        </span>
                        {row.issues.length ? (
                          <div className="muted small" style={{ marginTop: 4 }}>
                            {row.issues.map((i) => i.message).join(' ')}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.truncatedPreview ? <p className="muted small">Showing the first 100 rows.</p> : null}
          </div>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <h2>Import history</h2>
        </div>
        <div className="table-wrap">
          {batches.length ? (
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Status</th>
                  <th className="num">Rows</th>
                  <th className="num">Imported</th>
                  <th className="num">In review</th>
                  <th>When</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>{b.fileName}</td>
                    <td>{b.status.replace(/_/g, ' ').toLowerCase()}</td>
                    <td className="num">{b.totalRows}</td>
                    <td className="num">{b.committedRows}</td>
                    <td className="num">{b.reviewRows}</td>
                    <td className="muted small">{when(b.createdAt)}</td>
                    <td className="muted small">{b.createdBy ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No imports yet.</Empty>
          )}
        </div>
      </div>
    </>
  );
}
