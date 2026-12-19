import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';

const recoveryControlsAvailable =
  import.meta.env.MODE === 'development' || import.meta.env.MODE === 'test';

export default function AdminDashboard() {
  const [config, setConfig] = useState(null);
  const [form, setForm] = useState({ title: '', firstDate: '', clock: '' });
  const [advanceTo, setAdvanceTo] = useState('');
  const [resetClockTo, setResetClockTo] = useState('');
  const [resetFirstDateTo, setResetFirstDateTo] = useState('');
  const [recoveryAudit, setRecoveryAudit] = useState([]);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/festival');
      setConfig(res.data);
      setForm({ title: res.data.title, firstDate: res.data.firstDate, clock: '' });
      setAdvanceTo(res.data.clockInput || '');
      setResetClockTo(res.data.clockInput || '');
      setResetFirstDateTo(res.data.firstDate || '');
      if (recoveryControlsAvailable && res.data.recoveryEnabled) {
        const auditResponse = await api.get('/admin/festival/recovery/audit');
        setRecoveryAudit(auditResponse.data.entries);
      } else {
        setRecoveryAudit([]);
      }
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveConfig = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const payload = { title: form.title };
      if (!config.clock && form.clock) payload.clock = form.clock;
      if (!config.datesLocked && form.firstDate) payload.firstDate = form.firstDate;
      const res = await api.put('/admin/festival', payload);
      setNotice({ type: 'ok', text: res.data.message });
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const advance = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post('/admin/festival/advance-clock', { time: advanceTo });
      setNotice({ type: 'ok', text: `${res.data.message} New stored time: ${res.data.clockDisplay}.` });
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const runRecovery = async (path, payload, confirmation) => {
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(path, payload);
      setNotice({ type: 'ok', text: res.data.message });
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const resetClock = (e) => {
    e.preventDefault();
    return runRecovery(
      '/admin/festival/recovery/clock',
      { time: resetClockTo, confirmed: true },
      `Set the stored festival clock to ${resetClockTo} Pakistan time? Event states will be recalculated; registrations may reopen or close, but existing registration records will be preserved.`
    );
  };

  const resetFirstDate = (e) => {
    e.preventDefault();
    return runRecovery(
      '/admin/festival/recovery/first-date',
      { firstDate: resetFirstDateTo, confirmed: true },
      `Change the first festival date to ${resetFirstDateTo}? The change will be rejected if any existing event schedule or registration closing would become invalid. No event records will be changed.`
    );
  };

  const resetEntireFestival = async () => {
    const confirmation = window.prompt(
      'This deletes event documents, archives registration and entry history, expires pending invitations, and clears festival configuration. User accounts and recovery audit records are preserved. Type RESET ENTIRE FESTIVAL to continue.'
    );
    if (confirmation !== 'RESET ENTIRE FESTIVAL') return;
    await runRecovery(
      '/admin/festival/recovery/entire',
      { confirmation },
      'This operation permanently deletes event documents, archives registration and entry history, and clears the festival clock, dates and first-publication lock. User accounts will remain. Continue?'
    );
  };

  if (loading && !config) {
    return <div className="loading-state">Loading festival controls…</div>;
  }

  if (!config) {
    return (
      <div className="card mx-auto mt-10 max-w-lg">
        <p className="eyebrow">Festival control / Notice</p>
        <h1 className="page-title">Admin Dashboard</h1>
        <p className="notice notice-error mt-4">
          {notice?.text || 'The festival configuration could not be loaded.'}
        </p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          onClick={() => {
            setNotice(null);
            load();
          }}
          disabled={loading}
        >
          {loading ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <div className="page-stack admin-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Festival control / P21</p>
          <h1>Admin Dashboard</h1>
          <p className="mt-1 text-sm text-zinc-400">Festival configuration, clock and totals.</p>
        </div>
        <Link to="/admin/users" className="btn btn-secondary">
          Users
        </Link>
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

      <div className="admin-controls">
        <form className="card form-stack" onSubmit={saveConfig}>
          <div>
            <p className="eyebrow">01 / Calendar</p>
            <h2 className="font-display text-2xl font-semibold">Festival configuration</h2>
          </div>
          <div>
            <label className="label" htmlFor="title">
              Festival title
            </label>
            <input
              id="title"
              className="input"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="firstDate">
              First festival date
            </label>
            <input
              id="firstDate"
              type="date"
              className="input"
              required
              disabled={config.datesLocked}
              value={form.firstDate}
              onChange={(e) => setForm({ ...form, firstDate: e.target.value })}
            />
            {config.datesLocked && (
              <p className="mt-1 text-xs text-amber-300/80">
                Locked — the first event has been published and the festival dates can no longer
                change.
              </p>
            )}
          </div>
          {!config.clock && (
            <div>
              <label className="label" htmlFor="clock">
                Initial festival clock (Pakistan time)
              </label>
              <input
                id="clock"
                type="datetime-local"
                className="input"
                required
                value={form.clock}
                onChange={(e) => setForm({ ...form, clock: e.target.value })}
              />
            </div>
          )}
          <button type="submit" className="btn btn-primary self-start" disabled={busy}>
            Save
          </button>
        </form>

        <div className="flex flex-col gap-4">
          <section className="clock-panel">
            <p className="eyebrow">02 / Stored clock · Pakistan time</p>
            <h2 className="font-display text-lg font-semibold">Current festival time</h2>
            <p className="mt-3 font-display text-3xl font-bold text-amber-400">
              {config.clockDisplay || '—'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Pakistan time · one-minute precision · the single source of truth for event states
            </p>
          </section>

          <form className="card form-stack" onSubmit={advance}>
            <div>
              <p className="eyebrow">03 / State transitions</p>
              <label className="label mb-0" htmlFor="advance">
              Advance Clock to a later date and time
              </label>
            </div>
            <div className="advance-row">
              <input
                id="advance"
                type="datetime-local"
                className="input flex-1"
                required
                value={advanceTo}
                onChange={(e) => setAdvanceTo(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Advance Clock
              </button>
            </div>
          </form>

        </div>
      </div>

      <div className="admin-summary-grid">
        <section className="card">
          <p className="eyebrow">04 / Community</p>
          <h2 className="font-display text-xl font-semibold">Accounts by role</h2>
          <div className="stat-grid mt-4">
            {Object.entries(config.accountsByRole).map(([role, count]) => (
              <div key={role} className="stat-tile">
                <strong>{count}</strong>
                <div className="stat-label">
                  {role}s
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <p className="eyebrow">05 / Program</p>
          <h2 className="font-display text-xl font-semibold">Events by state</h2>
          <div className="stat-grid mt-4">
            {Object.entries(config.eventCounts).map(([state, count]) => (
              <div key={state} className="stat-tile">
                <strong>{count}</strong>
                <div className="stat-label">
                  {state}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-zinc-400">
            Published events: <span className="font-semibold text-amber-400">{config.publishedTotal}</span>
            {' · '}Total events (including drafts): {config.totalEvents}
          </p>
        </section>
      </div>

      {recoveryControlsAvailable && config.recoveryEnabled && (
        <section className="card form-stack">
          <div>
            <p className="eyebrow">06 / Development and testing only</p>
            <h2 className="font-display text-2xl font-semibold">Special Settings</h2>
            <p className="mt-1 text-sm text-zinc-400">
              These recovery controls are unavailable in production. Every completed operation is
              recorded with the administrator identity and previous/new values.
            </p>
            <p className="notice notice-error mt-3">
              These are intentional development/testing recovery exceptions for accidental clock
              advances, incorrect test dates, and clearing test festival data. They do not change
              the production rules: the clock remains forward-only and the first publication
              permanently locks the festival date. Keep the environment, admin, confirmation, and
              transaction safeguards in place; never use these controls on production data.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <form className="form-stack rounded border border-zinc-700 p-4" onSubmit={resetClock}>
              <div>
                <h3 className="font-display text-lg font-semibold">Reset Festival Clock</h3>
                <p className="mt-1 text-sm text-zinc-400">
                  Set any Pakistan-time date and time at one-minute precision. Event states will be
                  recalculated; events and registrations are preserved.
                </p>
              </div>
              <label className="label" htmlFor="reset-clock">
                New stored clock (Pakistan time)
              </label>
              <input
                id="reset-clock"
                type="datetime-local"
                className="input"
                required
                value={resetClockTo}
                onChange={(e) => setResetClockTo(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary self-start" disabled={busy}>
                Reset Festival Clock
              </button>
            </form>

            <form className="form-stack rounded border border-zinc-700 p-4" onSubmit={resetFirstDate}>
              <div>
                <h3 className="font-display text-lg font-semibold">Reset Festival First Date</h3>
                <p className="mt-1 text-sm text-zinc-400">
                  Changes the three-day festival period independently of the clock. Existing records
                  are validated and never rescheduled or deleted.
                </p>
              </div>
              <label className="label" htmlFor="reset-first-date">
                New first festival date
              </label>
              <input
                id="reset-first-date"
                type="date"
                className="input"
                required
                value={resetFirstDateTo}
                onChange={(e) => setResetFirstDateTo(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary self-start" disabled={busy}>
                Reset Festival First Date
              </button>
            </form>
          </div>

          <div className="rounded border border-red-800/70 p-4">
            <h3 className="font-display text-lg font-semibold">Reset Entire Festival</h3>
            <p className="mt-1 text-sm text-zinc-400">
              Transactionally deletes all events and registrations, clears the festival
              configuration and publication lock, and preserves every user account.
            </p>
            <button
              type="button"
              className="btn btn-secondary mt-4"
              disabled={busy}
              onClick={resetEntireFestival}
            >
              Reset Entire Festival
            </button>
          </div>

          <div>
            <h3 className="font-display text-lg font-semibold">Recovery audit log</h3>
            {recoveryAudit.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">No recovery operations recorded.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {recoveryAudit.map((entry) => (
                  <li key={entry._id} className="rounded border border-zinc-700 p-3">
                    <p className="text-sm font-semibold">
                      {entry.operation.replace(/_/g, ' ')} · {entry.adminName} ({entry.adminEmail})
                    </p>
                    <p className="text-xs text-zinc-400">
                      {new Date(entry.createdAt).toLocaleString('en-PK', {
                        timeZone: 'Asia/Karachi',
                      })}{' '}
                      PKT
                    </p>
                    <pre className="mt-2 overflow-auto text-xs text-zinc-300">
                      {JSON.stringify(
                        { previous: entry.previousValue, new: entry.newValue },
                        null,
                        2
                      )}
                    </pre>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      )}

      <footer className="card">
        <p className="eyebrow">Recovery policy</p>
        <p className="text-sm text-zinc-400">
          Recovery actions exist only for development/testing, to correct accidental clock advances
          or festival-date setup mistakes and to clear test festival data. They are not a change to
          the production requirements: production keeps the clock forward-only and permanently
          locks the festival date after first publication. Recovery controls and APIs are disabled
          in production.
        </p>
      </footer>
    </div>
  );
}
