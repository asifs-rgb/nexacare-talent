import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { Empty, PageHead } from '../components/bi';
import { when } from '../lib/format';

interface AuditRow {
  id: string;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  createdAt: string;
}

export function AuditLogs() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    get<{ total: number; rows: AuditRow[] }>(`/audit-logs?page=${page}`)
      .then((r) => {
        setRows(r.rows);
        setTotal(r.total);
      })
      .catch(() => setRows([]));
  }, [page]);

  return (
    <>
      <PageHead title="Audit Logs" subtitle="Every mutation is recorded with its actor, route and outcome." />
      <div className="card">
        <div className="table-wrap">
          {rows?.length ? (
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="muted small">{when(r.createdAt)}</td>
                    <td>{r.actorEmail ?? 'system'}</td>
                    <td className="mono">{r.action}</td>
                    <td className="muted small">
                      {r.entityType}
                      {r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ''}
                    </td>
                    <td className="muted small">{r.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>{rows ? 'No audit entries yet.' : 'Loading…'}</Empty>
          )}
        </div>
        <div className="card-body spread">
          <span className="muted small">{total} entries</span>
          <div className="row">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <button className="btn sm" disabled={rows ? rows.length < 25 : true} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
