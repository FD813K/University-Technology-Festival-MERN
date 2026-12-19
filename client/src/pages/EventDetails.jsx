import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import StateBadge from '../components/StateBadge';
import { useAuth } from '../context/AuthContext';

export default function EventDetails() {
  const { code } = useParams();
  const location = useLocation();
  const { user, loading: authLoading } = useAuth();
  const [event, setEvent] = useState(null);
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState('');
  const [teamName, setTeamName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [error, setError] = useState('');
  const [registering, setRegistering] = useState(false);
  const [teamBusy, setTeamBusy] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    setEvent(null);
    setError('');
    api
      .get(`/events/${code}`)
      .then(async (res) => {
        setEvent(res.data.event);
        if (user?.role === 'participant') {
          const teamResponse = await api.get('/participant/teams');
          const eventTeams = teamResponse.data.teams.filter(
            (team) => team.active && team.event?.code === res.data.event.code
          );
          setTeams(eventTeams);
          setSelectedTeam((current) => eventTeams.some((team) => team.id === current)
            ? current
            : eventTeams.find((team) => team.isCaptain)?.id || '');
        } else {
          setTeams([]);
        }
      })
      .catch((err) => setError(errorMessage(err)));
  }, [authLoading, code, user?.role]);

  const registerForEvent = async () => {
    setRegistering(true);
    setError('');
    try {
      const res = await api.post(
        `/participant/events/${code}/register`,
        event.format === 'Competition' ? { teamId: selectedTeam } : {}
      );
      setEvent((current) => ({
        ...current,
        isRegistered: true,
        entryStatus: res.data.status,
        registeredCount: res.data.registeredCount,
        occupancy: res.data.registeredCount,
        vacancies: res.data.vacancies,
        queueSize: res.data.queueSize,
      }));
      if (event.format === 'Competition') {
        setTeams((current) => current.map((team) =>
          team.id === selectedTeam ? { ...team, locked: true, entryStatus: res.data.status } : team
        ));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRegistering(false);
    }
  };

  const createTeam = async (e) => {
    e.preventDefault();
    setTeamBusy(true);
    setError('');
    try {
      const response = await api.post(`/participant/events/${code}/teams`, { name: teamName });
      setTeamName('');
      setSelectedTeam(response.data.team._id);
      const current = await api.get('/participant/teams');
      setTeams(current.data.teams.filter((team) => team.active && team.event?.code === event.code));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setTeamBusy(false);
    }
  };

  const invite = async (e) => {
    e.preventDefault();
    setTeamBusy(true);
    setError('');
    try {
      await api.post(`/participant/events/${code}/teams/${selectedTeam}/invitations`, { email: inviteEmail });
      setInviteEmail('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setTeamBusy(false);
    }
  };

  if (error && !event) {
    return (
      <div className="card mx-auto mt-10 max-w-lg text-center">
        <p className="eyebrow justify-center">Festival / Event record</p>
        <h1 className="page-title">Event Details</h1>
        <p className="notice notice-error mt-4">{error}</p>
        <Link to="/events" className="btn btn-secondary mt-4">
          Back to Events
        </Link>
      </div>
    );
  }
  if (authLoading || !event) {
    return <div className="loading-state">Loading event details…</div>;
  }

  const nextPath = encodeURIComponent(location.pathname);
  const selected = teams.find((team) => String(team.id) === String(selectedTeam));
  const canSubmitTeam = Boolean(
    selected?.isCaptain &&
    selected.members.length >= 2 &&
    selected.members.length <= 4 &&
    !selected.locked
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/events" className="subtle-link text-sm">
        ← Back to Events
      </Link>
      <article className="card details-panel mt-4">
        <header className="details-banner">
          <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="event-code">
            {event.code}
          </span>
          <StateBadge state={event.state} />
        </div>
        <h1 className="eyebrow mt-6">Event Details / {event.format}</h1>
        <h2 className="page-title">{event.title}</h2>
        <p className="details-description mt-4 whitespace-pre-line text-sm">
          {event.description}
        </p>
        </header>

        <dl className="details-list">
          {[
            ['Format', event.format],
            [
              'Capacity',
              `${event.occupancy ?? event.registeredCount} / ${event.capacity} confirmed entries · ${event.vacancies ?? Math.max(0, event.capacity - event.registeredCount)} vacancies`,
            ],
            ['Waiting list', `${event.queueSize ?? 0} entries`],
            ['Entry fee', `PKR ${event.fee.toLocaleString('en-PK')}`],
            ['Organizer', event.organizer || '—'],
            ['Event date', event.scheduleStatus === 'scheduled' ? event.scheduledDay || 'Unscheduled' : 'Unscheduled'],
            ['Event start time', event.scheduleStatus === 'scheduled' && event.scheduledStart
              ? `${new Date(event.scheduledStart).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })} PKT`
              : 'To be announced'],
            ['Event end time', event.scheduleStatus === 'scheduled' && event.scheduledEnd
              ? `${new Date(event.scheduledEnd).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })} PKT`
              : 'To be announced'],
            ['Venue', event.scheduleStatus === 'scheduled' ? event.venueName || 'To be announced' : 'To be announced'],
            ['Registration opens', event.openingDisplay],
            ['Registration closes', event.closingDisplay],
            ['Registration state', event.state],
          ].map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
        <section className="registration-panel" aria-live="polite">
          <div>
            <p className="eyebrow">Take part / Registration</p>
            <h2>Join this event</h2>
            <p>
              One participant account reserves one entry. For competitions, that entry represents one team.
              {event.fee > 0 && ' Entry-fee payments are not processed by this site.'}
            </p>
          </div>
          <div className="registration-actions">
            {error && <p className="notice notice-error">{error}</p>}
            {event.isRegistered ? (
              <p className="notice notice-ok">
                {event.entryStatus === 'waiting'
                  ? 'Your entry is on the waiting list.'
                  : 'Your entry is confirmed.'}
              </p>
            ) : event.state !== 'Open' ? (
              <p className="notice">
                Registration is available while the event is open. Current state: {event.state}.
              </p>
            ) : user?.role === 'participant' ? (
              event.format === 'Workshop' ? (
                <div className="space-y-3">
                  <p className="text-sm text-zinc-400">
                    {event.remainingAllowance === 0 && event.vacancies > 0
                      ? 'You have no confirmed-entry allowance remaining. You may still join the waiting list if the event is full.'
                      : 'One workshop registration occupies one event place.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={registerForEvent}
                    disabled={registering}
                  >
                    {registering ? 'Submitting…' : event.vacancies === 0 ? 'Join waiting list' : 'Register for workshop'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {teams.length === 0 ? (
                    <form className="flex flex-wrap gap-2" onSubmit={createTeam}>
                      <input className="input min-w-48 flex-1" value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={80} required placeholder="Team name" aria-label="Team name" />
                      <button type="submit" className="btn btn-secondary" disabled={teamBusy || event.state !== 'Open'}>
                        {teamBusy ? 'Creating…' : 'Form a team'}
                      </button>
                    </form>
                  ) : (
                    <>
                      <label className="label" htmlFor="competition-team">Your competition team</label>
                      <select id="competition-team" className="input" value={selectedTeam} onChange={(e) => setSelectedTeam(e.target.value)}>
                        {teams.map((team) => (
                          <option key={team.id} value={team.id}>{team.name} · {team.members.length}/4 members</option>
                        ))}
                      </select>
                      {selected && (
                        <div className="rounded-sm bg-ink-800 p-3 text-left">
                          <p className="text-sm">Captain: {selected.members.find((member) => String(member.participant) === String(selected.captain))?.name || '—'}</p>
                          <ul className="mt-2 space-y-1 text-sm text-zinc-400">
                            {selected.members.map((member) => <li key={member.participant}>{member.name} · Division {member.division}</li>)}
                          </ul>
                          {selected.isCaptain && !selected.locked && selected.members.length < 4 && (
                            <form className="mt-3 flex flex-wrap gap-2" onSubmit={invite}>
                              <input className="input min-w-48 flex-1" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required placeholder="Registered participant email" aria-label="Invite participant by email" />
                              <button type="submit" className="btn btn-secondary" disabled={teamBusy}>{teamBusy ? 'Sending…' : 'Invite'}</button>
                            </form>
                          )}
                        </div>
                      )}
                      {selected?.isCaptain && selected.members.length < 2 && (
                        <p className="notice">Invite participants and wait for them to accept. A competition entry requires 2–4 accepted members.</p>
                      )}
                      {selected && !selected.isCaptain && (
                        <p className="notice">Only the team captain may submit the entry.</p>
                      )}
                      {selected?.isCaptain && selected.members.length >= 2 && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={registerForEvent}
                          disabled={registering || !canSubmitTeam}
                        >
                          {registering ? 'Submitting…' : event.vacancies === 0 ? 'Submit team to waiting list' : 'Submit team entry'}
                        </button>
                      )}
                    </>
                  )}
                  {teams.length === 0 && <p className="text-sm text-zinc-400">A competition team takes one place and has 2–4 accepted participants.</p>}
                </div>
              )
            ) : user ? (
              <>
                <p className="notice">Only participant accounts can register for events.</p>
                <Link to={`/signin?next=${nextPath}`} className="btn btn-secondary">
                  Sign in with a participant account
                </Link>
              </>
            ) : (
              <div className="registration-actions">
                <Link to={`/signin?next=${nextPath}`} className="btn btn-primary">
                  Sign in to participate
                </Link>
                <Link to={`/register?next=${nextPath}`} className="btn btn-secondary">
                  Create participant account
                </Link>
              </div>
            )}
          </div>
        </section>
      </article>
    </div>
  );
}
