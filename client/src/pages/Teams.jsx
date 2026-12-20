import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay } from '../utils/karachiTime';
import { useAuth } from '../context/AuthContext';

export default function Teams() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await api.get('/participant/teams');
      setData(response.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const decide = async (id, decision) => {
    setBusyId(id);
    setError('');
    try {
      await api.post(`/participant/invitations/${id}/${decision}`);
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyId('');
    }
  };

  const leave = async (id) => {
    setBusyId(id);
    setError('');
    try {
      await api.delete(`/participant/teams/${id}/membership`);
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyId('');
    }
  };

  const transfer = async (teamId, participantId) => {
    setBusyId(teamId);
    setError('');
    try {
      await api.put(`/participant/teams/${teamId}/captain`, { participantId });
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyId('');
    }
  };

  if (error && !data) return <p className="notice notice-error mx-auto mt-10 max-w-2xl">{error}</p>;
  if (!data) return <div className="loading-state">Loading your teams…</div>;

  const received = data.invitations.filter((invitation) =>
    invitation.direction === 'received' && invitation.status === 'pending'
  );
  const sent = data.invitations.filter((invitation) =>
    invitation.direction === 'sent' && invitation.status === 'pending'
  );
  const resolvedInvitations = data.invitations.filter((invitation) => invitation.status !== 'pending');

  return (
    <div className="page-stack mx-auto max-w-5xl">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Competitions / Teams</p>
          <h1>My Teams</h1>
          <p className="mt-1 text-sm text-zinc-400">Team membership and invitation history for each competition.</p>
        </div>
        <Link to="/dashboard" className="btn btn-secondary">Participant Dashboard</Link>
      </div>
      {error && <p className="notice notice-error">{error}</p>}

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">Accepted roster</p><h2>Your teams</h2></div>
          <span className="section-kicker">{data.teams.filter((team) => team.active).length} ACTIVE</span>
        </div>
        {data.teams.length === 0 ? (
          <p className="empty-state">You have not joined a competition team yet. Open a competition to form a team or accept an invitation.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.teams.map((team) => (
              <article className="rounded-sm border border-white/10 bg-ink-800 p-4" key={`${team.id}-${team.active}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link className="event-code" to={team.event?.code ? `/events/${team.event.code}` : '/teams'}>
                    {team.event?.code || 'Archived event'}
                  </Link>
                  <span className="text-xs text-zinc-400">
                    {team.entryStatus || (team.active ? 'Roster unlocked' : 'Former member')}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold">{team.name}</h3>
                <p className="text-sm text-zinc-400">{team.event?.title || 'Historical team record'}</p>
                <p className="mt-2 text-sm">Captain: {team.members.find((member) => String(member.participant) === String(team.captain))?.name || '—'}</p>
                <ul className="mt-2 space-y-1 text-sm text-zinc-300">
                  {team.members.map((member) => (
                    <li key={member.participant}>
                      {member.name} · Division {member.division}
                      {String(member.participant) === String(team.captain) ? ' · captain' : ''}
                    </li>
                  ))}
                </ul>
                {team.active && !team.locked && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {!team.isCaptain && (
                      <button type="button" className="btn btn-secondary" disabled={busyId === team.id} onClick={() => leave(team.id)}>
                        Leave team
                      </button>
                    )}
                    {team.isCaptain && team.members.filter((member) => String(member.participant) !== String(user?.id)).map((member) => (
                      <button
                        key={member.participant}
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === team.id}
                        onClick={() => transfer(team.id, member.participant)}
                      >
                        Make {member.name} captain
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">History / Outcomes</p><h2>Resolved invitations</h2></div>
          <span className="section-kicker">{resolvedInvitations.length} RECORDS</span>
        </div>
        {resolvedInvitations.length === 0 ? <p className="empty-state">No resolved invitations.</p> : (
          <ul className="space-y-2">
            {resolvedInvitations.map((invitation) => (
              <li key={invitation.id} className="rounded-sm bg-ink-800 p-3 text-sm">
                <span className="event-code">{invitation.event?.code || invitation.eventCode}</span>
                {' · '}{invitation.team?.name || 'Team'}
                {' · '}{invitation.direction === 'received' ? `from ${invitation.sender?.name || 'participant'}` : `to ${invitation.recipient?.name || 'participant'}`}
                {' · '}{invitation.status}
                {' · '}{formatKarachiDisplay(invitation.decidedAt || invitation.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">Incoming</p><h2>Invitations received</h2></div>
          <span className="section-kicker">{received.length} PENDING</span>
        </div>
        {received.length === 0 ? <p className="empty-state">No pending invitations.</p> : (
          <ul className="space-y-3">
            {received.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-white/10 bg-ink-800 p-4">
                <div>
                  <Link to={invitation.event?.code ? `/events/${invitation.event.code}` : '/teams'} className="event-code">{invitation.event?.code || invitation.eventCode}</Link>
                  <p className="mt-1">{invitation.team?.name} · invited by {invitation.sender?.name}</p>
                  <p className="text-xs text-zinc-500">{invitation.event?.title || invitation.eventTitle}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-primary" disabled={busyId === invitation.id} onClick={() => decide(invitation.id, 'accept')}>Accept</button>
                  <button type="button" className="btn btn-secondary" disabled={busyId === invitation.id} onClick={() => decide(invitation.id, 'decline')}>Decline</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="section-heading mb-4">
          <div><p className="eyebrow">Outgoing</p><h2>Invitations sent</h2></div>
          <span className="section-kicker">{sent.length} PENDING</span>
        </div>
        {sent.length === 0 ? <p className="empty-state">No pending invitations sent.</p> : (
          <ul className="space-y-3">
            {sent.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-white/10 bg-ink-800 p-4">
                <div>
                  <Link to={invitation.event?.code ? `/events/${invitation.event.code}` : '/teams'} className="event-code">{invitation.event?.code || invitation.eventCode}</Link>
                  <p className="mt-1">{invitation.team?.name} · invited {invitation.recipient?.name}</p>
                </div>
                <button type="button" className="btn btn-secondary" disabled={busyId === invitation.id} onClick={() => decide(invitation.id, 'revoke')}>Revoke</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
