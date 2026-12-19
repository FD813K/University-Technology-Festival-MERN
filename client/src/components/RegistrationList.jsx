import { useState } from 'react';
import { Link } from 'react-router-dom';
import StateBadge from './StateBadge';
import EventSchedule from './EventSchedule';
import api, { errorMessage } from '../api/client';

export default function RegistrationList({ registrations = [], loading = false, error = '', onWithdraw }) {
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');

  const withdraw = async (id) => {
    setBusyId(id);
    setActionError('');
    try {
      await api.post(`/participant/entries/${id}/withdraw`);
      if (onWithdraw) await onWithdraw();
    } catch (requestError) {
      setActionError(errorMessage(requestError));
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="card">
      <div className="section-heading mb-4">
        <div>
          <p className="eyebrow">Your schedule / Participation</p>
          <h2>Registered events</h2>
        </div>
        {!loading && !error && (
          <span className="section-kicker">{registrations.length} HISTORY</span>
        )}
      </div>
      {loading ? (
        <p className="text-sm text-zinc-500">Loading your registered events…</p>
      ) : error ? (
        <p className="notice notice-error">{error}</p>
      ) : registrations.length === 0 ? (
        <div className="registration-empty">
          <p>You haven’t registered for an event yet.</p>
          <Link to="/events?state=Open" className="btn btn-primary">
            Browse open events
          </Link>
        </div>
      ) : (
        <>
        {actionError && <p className="notice notice-error mb-3">{actionError}</p>}
        <ul className="registration-list">
          {registrations.map((registration) => (
          <li key={registration.id || registration.code} className="registration-row">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="event-code">{registration.code}</span>
                  <StateBadge state={registration.state} />
                </div>
                <h3>{registration.title}</h3>
                <p>
                  {registration.format} · PKR {registration.fee.toLocaleString('en-PK')} ·
                  {' '}registered {registration.registeredAt}
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Entry: {registration.status || 'confirmed'}
                  {registration.teamName ? ` · Team ${registration.teamName}` : ''}
                  {registration.captain ? ` · Captain ${registration.captain}` : ''}
                  {registration.confirmedAt ? ` · Confirmed ${new Date(registration.confirmedAt).toLocaleString()}` : ''}
                </p>
                {registration.members?.length > 1 && (
                  <p className="mt-1 text-xs text-zinc-500">
                    Roster: {registration.members.map((member) => member.name).join(', ')}
                  </p>
                )}
                <EventSchedule event={registration} className="mt-2 max-w-md" />
              </div>
              <Link to={`/events/${registration.code}`} className="btn btn-secondary">
                View event
              </Link>
              {registration.id &&
                !registration.archived &&
                registration.canWithdraw !== false &&
                ['confirmed', 'waiting'].includes(registration.status) &&
                registration.state === 'Open' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === registration.id}
                    onClick={() => withdraw(registration.id)}
                  >
                    {busyId === registration.id ? 'Withdrawing…' : 'Withdraw'}
                  </button>
                )}
            </li>
          ))}
        </ul>
        </>
      )}
    </section>
  );
}
