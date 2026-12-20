import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay } from '../utils/karachiTime';

export default function OrganizerEventEntries() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState({});
  const [busyId, setBusyId] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await api.get(`/organizer/events/${id}/entries`);
      setData(response.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, [id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const withdraw = async (entryId) => {
    setBusyId(entryId);
    setError('');
    try {
      await api.post(`/organizer/events/${id}/entries/${entryId}/withdraw`, {
        reason: reasons[entryId] || '',
      });
      setReasons((current) => ({ ...current, [entryId]: '' }));
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyId('');
    }
  };

  if (error && !data) return <p className="notice notice-error mx-auto mt-10 max-w-2xl">{error}</p>;
  if (!data) return <div className="loading-state">Loading event entries…</div>;
  const { event, capacity, claims, pendingInvitations } = data;

  return (
    <div className="page-stack mx-auto max-w-6xl">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Organizer / Event operations</p>
          <h1>{event.code} · Entries</h1>
          <p className="mt-1 text-sm text-zinc-400">{event.title}</p>
        </div>
        <Link to="/organizer/events" className="btn btn-secondary">Manage Events</Link>
      </div>
      {error && <p className="notice notice-error">{error}</p>}

      <section className="stat-grid">
        {[
          ['Capacity', capacity.capacity],
          ['Occupancy', capacity.occupancy],
          ['Vacancies', capacity.vacancies],
          ['Queue size', capacity.queueSize],
        ].map(([label, count]) => (
          <div className="stat-tile" key={label}>
            <span className="stat-label">{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">Claims / Roster snapshots</p><h2>Entries and waiting claims</h2></div>
          <span className="section-kicker">{claims.length} RECORDS</span>
        </div>
        {claims.length === 0 ? <p className="empty-state">No entries have been submitted.</p> : (
          <div className="space-y-3">
            {claims.map((claim) => (
              <article key={claim._id || claim.id} className="rounded-sm border border-white/10 bg-ink-800 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="event-code">{claim.status}</span>
                      {claim.teamName && <span className="text-sm">{claim.teamName}</span>}
                      {claim.legacy && <span className="text-xs text-amber-300">Legacy record</span>}
                    </div>
                    <p className="mt-2 text-sm text-zinc-400">
                      Captain/entrant: {claim.captainName}
                      {claim.queueSequence ? ` · Queue sequence ${claim.queueSequence}` : ''}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Submitted {claim.submittedAt ? formatKarachiDisplay(claim.submittedAt) : '—'}
                      {claim.confirmedAt ? ` · Confirmed ${formatKarachiDisplay(claim.confirmedAt)}` : ''}
                    </p>
                  </div>
                  {claim.active && (
                    <div className="min-w-60 flex-1 md:max-w-md">
                      <label className="label" htmlFor={`reason-${claim._id || claim.id}`}>Required withdrawal reason</label>
                      <div className="flex gap-2">
                        <input
                          id={`reason-${claim._id || claim.id}`}
                          className="input"
                          value={reasons[claim._id || claim.id] || ''}
                          onChange={(eventChange) => setReasons((current) => ({ ...current, [claim._id || claim.id]: eventChange.target.value }))}
                          maxLength={500}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === (claim._id || claim.id) || !(reasons[claim._id || claim.id] || '').trim()}
                          onClick={() => withdraw(claim._id || claim.id)}
                        >
                          {claim.legacy ? 'Withdraw legacy entry' : 'Withdraw'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  {claim.members.map((member) => (
                    <li key={member.participant} className="rounded-sm bg-ink-900 px-3 py-2">
                      {member.name} · {member.email} · Division {member.division}
                    </li>
                  ))}
                </ul>
                {claim.blockingMembers?.length > 0 && (
                  <p className="notice notice-error mt-3">
                    Blocked by allowance: {claim.blockingMembers.map((member) => `${member.name} (${member.confirmedCount}/5 confirmed)`).join(', ')}. Claim priority is retained.
                  </p>
                )}
                {claim.blockingConflicts?.length > 0 && (
                  <p className="notice notice-error mt-3">
                    Blocked by session conflicts: {claim.blockingConflicts.map((conflict) =>
                      `${conflict.eventCode} (${conflict.type}, ${formatKarachiDisplay(conflict.start)}–${formatKarachiDisplay(conflict.end)})`
                    ).join('; ')}. Claim priority is retained.
                  </p>
                )}
                {claim.entryUnavailable && (
                  <p className="notice notice-error mt-3">This claim is no longer eligible for promotion. Its queue record has been retained for review.</p>
                )}
                {claim.withdrawalReason && <p className="mt-2 text-sm text-zinc-400">Withdrawal reason: {claim.withdrawalReason}</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">Invitations / Outstanding</p><h2>Pending team invitations</h2></div>
          <span className="section-kicker">{pendingInvitations.length} PENDING</span>
        </div>
        {pendingInvitations.length === 0 ? <p className="empty-state">No pending invitations.</p> : (
          <ul className="space-y-2">
            {pendingInvitations.map((invitation) => (
              <li key={invitation._id} className="rounded-sm bg-ink-800 p-3 text-sm">
                {invitation.team?.name} · {invitation.sender?.name} invited {invitation.recipient?.name} · {formatKarachiDisplay(invitation.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
