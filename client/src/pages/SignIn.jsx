import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, homeForRole } from '../context/AuthContext';
import { errorMessage } from '../api/client';

export default function SignIn() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await login(form.email, form.password);
      const next = searchParams.get('next');
      const returnToEvent = next && /^\/events\/[A-Za-z0-9]+$/.test(next) ? next : null;
      navigate(returnToEvent || homeForRole(user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <div>
          <p className="eyebrow">Member access / 01</p>
          <h2>Make your next move count.</h2>
          <p>Sign in to pick up where you left off across the University Technology Festival.</p>
        </div>
        <span className="auth-aside-note">Ideas into impact / P21</span>
      </aside>
      <section className="auth-form">
        <p className="eyebrow">Welcome back</p>
        <h1>Sign In</h1>
        <p className="mt-2 text-sm text-zinc-400">Use your festival account to continue.</p>
        <form className="form-stack mt-7" onSubmit={submit}>
          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="input"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className="input"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary mt-1" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
        <p className="mt-6 text-sm text-zinc-400">
          No account yet?{' '}
          <Link to="/register" className="subtle-link">
            Register
          </Link>
        </p>
        <p className="mt-3 text-sm text-zinc-500">
          All account roles use this sign-in page.
        </p>
      </section>
    </div>
  );
}
