import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ApiFailure } from '../lib/api';

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.error.message : 'Could not sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <div className="login-head">
          <div className="brand" style={{ padding: 0 }}>
            <div className="brand-mark">N</div>
            <div>
              <div className="brand-name" style={{ color: '#101828' }}>NexaCare Talent</div>
              <div className="brand-sub" style={{ color: '#667085' }}>Operations platform</div>
            </div>
          </div>
          <h1 style={{ marginTop: 20, fontSize: 22 }}>Sign in</h1>
          <p className="muted small" style={{ marginTop: 4 }}>Use the account your administrator created for you.</p>
        </div>
        <form className="login-body" onSubmit={submit}>
          {error ? <div className="error-box">{error}</div> : null}
          <div className="field">
            <label className="label" htmlFor="email">Work email</label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button className="btn primary wide" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <div className="login-note">
            First time here? Use the activation link / token your administrator sent you — <Link to="/activate">activate your account</Link>.
          </div>
        </form>
      </div>
    </div>
  );
}
