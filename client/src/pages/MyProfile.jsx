import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import RegistrationList from '../components/RegistrationList';

export default function MyProfile() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({
    name: user?.name || '',
    university: user?.university || '',
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [registrations, setRegistrations] = useState(null);
  const [registrationsError, setRegistrationsError] = useState('');

  const loadRegistrations = useCallback(async () => {
    try {
      const response = await api.get('/participant/dashboard');
      setRegistrations(response.data.myRegistrations || []);
      setRegistrationsError('');
    } catch (requestError) {
      setRegistrationsError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const submit = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setBusy(true);
    try {
      const res = await api.put('/participant/profile', form);
      updateUser(res.data.user);
      setMessage(res.data.message || 'Profile saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl profile-page">
      <div className="page-heading mb-6">
        <div>
          <p className="eyebrow">Account / Participant</p>
          <h1>My Profile</h1>
          <p className="mt-2 text-sm text-zinc-400">
          Only your name and university can be changed here.
          </p>
        </div>
        <div className="profile-hero">
          <span className="profile-avatar" aria-hidden="true">{user?.name?.slice(0, 1) || 'P'}</span>
          <div>
            <strong className="block font-display">{user?.name}</strong>
            <span className="text-sm text-zinc-400">{user?.role}</span>
          </div>
        </div>
      </div>
      <section className="card">
        <h2 className="font-display text-xl font-semibold">Personal details</h2>
        <form className="form-stack mt-5" onSubmit={submit}>
          <div>
            <label className="label" htmlFor="name">
              Name
            </label>
            <input
              id="name"
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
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
              onChange={(e) => setForm({ ...form, university: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-sm bg-ink-800 p-3">
              <span className="label mb-0">Email (fixed)</span>
              <span className="mt-1 block break-all text-sm text-zinc-400">{user?.email}</span>
            </div>
            <div className="rounded-sm bg-ink-800 p-3">
              <span className="label mb-0">Division (fixed)</span>
              <span className="mt-1 block text-sm text-zinc-400">{user?.division}</span>
            </div>
          </div>
          {message && (
            <p className="notice notice-ok">
              {message}
            </p>
          )}
          {error && (
            <p className="notice notice-error">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary self-start" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </form>
      </section>
      <div className="mt-6">
        <RegistrationList
          registrations={registrations || []}
          loading={registrations === null && !registrationsError}
          error={registrationsError}
          onWithdraw={loadRegistrations}
        />
      </div>
    </div>
  );
}
