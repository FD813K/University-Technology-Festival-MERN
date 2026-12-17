import { useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';

const EMPTY = { name: '', email: '', password: '', role: 'organizer' };

export default function Users() {
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [applied, setApplied] = useState({ search: '', role: '' });
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = (params = applied) =>
    api
      .get('/admin/users', { params })
      .then((res) => setUsers(res.data.users))
      .catch((err) => setNotice({ type: 'err', text: errorMessage(err) }));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied]);

  const applyFilters = () => setApplied({ search, role });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post('/admin/users', form);
      setNotice({ type: 'ok', text: res.data.message });
      setForm(EMPTY);
      setShowForm(false);
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="page-stack users-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Festival control / Community</p>
          <h1>Users</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Create organizer and judge accounts, review accounts, and filter by role.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          Create User
        </button>
      </div>

      {notice && (
        <p
          className={`notice ${
            notice.type === 'ok'
              ? 'notice-ok'
              : 'notice-error'
          }`}
        >
          {notice.text}
        </p>
      )}

      {showForm && (
        <form className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-5 user-editor" onSubmit={submit}>
          <div className="lg:col-span-5">
            <p className="eyebrow">New account / Organizer or judge</p>
            <h2 className="font-display text-2xl font-semibold">Create User</h2>
          </div>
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
              className="input"
              required
              minLength={8}
              value={form.password}
              onChange={set('password')}
            />
          </div>
          <div>
            <label className="label" htmlFor="role">
              Role
            </label>
            <select id="role" className="input" value={form.role} onChange={set('role')}>
              <option value="organizer">Organizer</option>
              <option value="judge">Judge</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              Create User
            </button>
          </div>
        </form>
      )}

      <div className="search-band">
        <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="search">
            Search by name or email
          </label>
          <input
            id="search"
            className="input"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyFilters()}
          />
        </div>
        <div className="w-44">
          <label className="label" htmlFor="roleFilter">
            Filter by role
          </label>
          <select
            id="roleFilter"
            className="input"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setApplied((a) => ({ ...a, role: e.target.value }));
            }}
          >
            <option value="">All roles</option>
            <option value="participant">Participant</option>
            <option value="organizer">Organizer</option>
            <option value="judge">Judge</option>
            <option value="admin">Administrator</option>
          </select>
        </div>
        <div className="flex items-end">
          <button type="button" className="btn btn-secondary" onClick={applyFilters}>
            Search
          </button>
        </div>
        </div>
        {users && <span className="section-kicker">{users.length} ACCOUNTS SHOWN</span>}
      </div>

      {!users ? (
        <div className="loading-state">Loading festival accounts…</div>
      ) : users.length === 0 ? (
        <div className="empty-state"><h2>No users found</h2><p>Try a different search or role filter.</p></div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table min-w-[900px]">
            <thead>
              <tr>
                <th className="th">Name</th>
                <th className="th">Email</th>
                <th className="th">Role</th>
                <th className="th">University</th>
                <th className="th">Division</th>
                <th className="th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="td font-medium">{u.name}</td>
                  <td className="td text-zinc-300">{u.email}</td>
                  <td className="td">
                    <span className="state-badge state-upcoming">
                      {u.role}
                    </span>
                  </td>
                  <td className="td max-w-[220px] truncate text-zinc-400" title={u.university}>
                    {u.university || '—'}
                  </td>
                  <td className="td text-zinc-400">{u.division || '—'}</td>
                  <td className="td">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
