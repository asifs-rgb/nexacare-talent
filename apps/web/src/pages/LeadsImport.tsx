import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiFailure, post } from '../lib/api';
import { Empty, ErrorBox, PageHead } from '../components/bi';

interface ImportRow {
  rowNumber: number;
  row: {
    fullName: string | null;
    phone: string | null;
    email: string | null;
    countryInterest: string | null;
    jobCategory: string | null;
    note: string | null;
  };
  issues: Array<{ code: string; message: string }>;
  disposition: string;
}

interface Preview {
  fileName: string;
  headers: string[];
  mapping: Record<string, string>;
  unknownHeaders: string[];
  counts: { totalRows: number; validRows: number; reviewRows: number; duplicateRows: number };
  rows: ImportRow[];
  truncated: boolean;
}

const TONE: Record<string, string> = { VALID: 'green', REVIEW: 'amber', DUPLICATE: 'amber' };

export function LeadsImport() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose an .xlsx, .xls or .csv file first.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = new FormData();
      body.append('file', file);
      setPreview(await post<Preview>('/crm/leads/import/preview', body));
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The file could not be read.');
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
      const rows = preview.rows.filter((r) => r.disposition === 'VALID').map((r) => r.row);
      const result = await post<{ created: number; skipped: number }>('/crm/leads/import/commit', {
        rows,
        fileName: preview.fileName,
      });
      setNotice(`${result.created} lead${result.created === 1 ? '' : 's'} created. ${result.skipped} skipped as duplicates.`);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'The import could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Import leads"
        subtitle="Upload an Excel or CSV file. Valid rows are created; rows with problems or duplicates are shown but skipped."
        actions={
          <Link className="btn" to="/crm">
            Back to CRM
          </Link>
        }
      />

      <ErrorBox error={error} />
      {notice ? <div className="notice" style={{ marginBottom: 16 }}>{notice}</div> : null}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <form className="row" onSubmit={upload}>
            <input className="input" type="file" accept=".xlsx,.xls,.csv" ref={fileRef} style={{ maxWidth: 340 }} />
            <button className="btn primary" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              Read file
            </button>
          </form>
          <p className="muted small" style={{ marginTop: 10 }}>
            Columns are recognised by name: Name, Phone/Mobile, Email, Country, Category, Qualification, Experience,
            Source, Remarks. The first sheet is read.
          </p>
        </div>
      </div>

      {preview ? (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>{preview.fileName}</h2>
              <div className="muted small">
                {preview.counts.validRows} ready · {preview.counts.reviewRows} need review · {preview.counts.duplicateRows}{' '}
                duplicates skipped
              </div>
            </div>
            <button className="btn primary" onClick={() => void commit()} disabled={busy || preview.counts.validRows === 0}>
              Import {preview.counts.validRows} lead{preview.counts.validRows === 1 ? '' : 's'}
            </button>
          </div>
          <div className="card-body stack">
            {preview.unknownHeaders.length ? (
              <div className="notice">Columns kept but not imported: {preview.unknownHeaders.join(', ')}</div>
            ) : null}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Country</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="num">{r.rowNumber}</td>
                      <td>{r.row.fullName ?? '—'}</td>
                      <td>{r.row.phone ?? '—'}</td>
                      <td>{r.row.email ?? '—'}</td>
                      <td>{r.row.countryInterest ?? '—'}</td>
                      <td>
                        <span className={`badge ${TONE[r.disposition] ?? ''}`}>{r.disposition.toLowerCase()}</span>
                        {r.issues.length ? <div className="muted small">{r.issues.map((i) => i.message).join(' ')}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.truncated ? <p className="muted small">Showing the first 200 rows.</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
