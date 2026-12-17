import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, homeForRole } from '../context/AuthContext';
import { errorMessage } from '../api/client';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    university: '',
    division: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const user = await register(form);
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
          <p className="eyebrow">Join the festival / 02</p>
          <h2>Find your people. Build what's next.</h2>
          <p>Create a participant account to take part in festival events.</p>
        </div>
        <span className="auth-aside-note">One community / many disciplines</span>
      </aside>
      <section className="auth-form">
        <p className="eyebrow">Account registration</p>
        <h1>Register</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Public registration is for participants.
        </p>
        <form className="form-stack mt-6" onSubmit={submit}>
          <div>
            <label className="label" htmlFor="name">
              Name
            </label>
            <input id="name" className="input" required value={form.name} onChange={set('name')} />
          </div>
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
              onChange={set('email')}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className="input"
              required
              minLength={8}
              value={form.password}
              onChange={set('password')}
            />
          </div>
          <div>
            <label className="label" htmlFor="university">
              University
            </label>
            <input
              id="university"
              className="input"
              required
              value={form.university}
              onChange={set('university')}
            />
          </div>
          <div>
            <label className="label" htmlFor="division">
              Academic Division
            </label>
            <select
              id="division"
              className="input"
              required
              value={form.division}
              onChange={set('division')}
            >
              <option value="" disabled>
                Select division…
              </option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </div>
          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary mt-1" disabled={busy}>
            {busy ? 'Creating account…' : 'Register'}
          </button>
        </form>
        <p className="mt-6 text-sm text-zinc-400">
          Already registered?{' '}
          <Link to="/signin" className="subtle-link">
            Sign In
          </Link>
        </p>
      </section>
    </div>
  );
}
