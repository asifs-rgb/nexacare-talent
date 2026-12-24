import { useState } from 'react';
import { ApiFailure, post, tokens } from '../lib/api';
import { useAuth } from '../lib/auth';

const POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12,72}$/;

export function ChangePassword({ onClose }: { onClose: () => void }) {
  const { reload } = useAuth();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!POLICY.test(newPassword)) {
      setError('Use at least 12 characters with an uppercase letter, a lowercase letter and a number.');
      return;
    }
    if (newPassword !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const session = await post<{ accessToken: string; refreshToken: string }>('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      tokens.set(session.accessToken, session.refreshToken);
      await reload();
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Change password</h2>
          <button className="btn sm ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {done ? (
          <div className="card-body stack">
            <div className="notice">Password changed. Every other signed-in session has been signed out.</div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="card-body stack" onSubmit={submit}>
            {error ? <div className="error-box">{error}</div> : null}
            <div className="field">
              <label className="label">Current password</label>
              <input className="input" type="password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="field">
              <label className="label">New password</label>
              <input className="input" type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} required />
            </div>
            <div className="field">
              <label className="label">Confirm new password</label>
              <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            <p className="muted small">At least 12 characters, one uppercase, one lowercase, one number.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                Change password
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
