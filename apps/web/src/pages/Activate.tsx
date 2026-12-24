import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ApiFailure } from '../lib/api';

const POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12,72}$/;

export function Activate() {
  const { bootstrap } = useAuth();
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!POLICY.test(password)) {
      setError('Use at least 12 characters with an uppercase letter, a lowercase letter and a number.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await bootstrap(token.replace(/\s+/g, ''), email.trim(), password, fullName.trim() || undefined);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Activation failed. Check the token and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <div className="login-head">
          <h1 style={{ fontSize: 22 }}>Activate your account</h1>
          <p className="muted small" style={{ marginTop: 6 }}>
            Paste the one-time activation token your administrator gave you, then choose your own password.
            The token works once and expires after 48 hours.
          </p>
        </div>
        <form className="login-body" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="field">
            <label className="label">Activation token</label>
            <textarea
              className="textarea mono"
              rows={2}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste the 64-character token from your invitation"
              required
            />
          </div>
          <div className="field">
            <label className="label">Work email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label className="label">Full name (optional)</label>
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="field">
            <label className="label">New password</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div className="field">
            <label className="label">Confirm password</label>
            <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          <button className="btn primary wide" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {busy ? 'Activating…' : 'Activate and sign in'}
          </button>
          <div className="login-note">
            Already active? <Link to="/login">Sign in</Link>.
          </div>
        </form>
      </div>
    </div>
  );
}
