import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import RegistrationList from '../components/RegistrationList';
import EventSchedule from '../components/EventSchedule';

export default function ParticipantDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/participant/dashboard');
      setData(response.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="notice notice-error mx-auto mt-10 max-w-lg">{error}</div>
    );
  }
  if (!data) {
    return <div className="loading-state">Loading your festival dashboard…</div>;
  }

  const { identity, personalInfo, festival, openEvents, myRegistrations = [], allowance, unreadCount = 0 } = data;

  return (
    <div className="page-stack participant-page">
      <div className="page-heading">
        <div>
        <p className="eyebrow">Your festival / Participant</p>
        <h1>Participant Dashboard</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Signed in as {identity.name} · {identity.email}
        </p>
        </div>
        <Link to="/profile" className="btn btn-secondary">Edit My Profile</Link>
        <div className="flex flex-wrap gap-2">
          <Link to="/teams" className="btn btn-secondary">My Teams</Link>
          <Link to="/notifications" className="btn btn-secondary">Notifications ({unreadCount})</Link>
        </div>
      </div>

      <div className="dashboard-grid participant-dashboard-grid">
        <section className="card participant-card participant-info-card">
          <p className="eyebrow">01 / Allowance</p>
          <h2 className="participant-card-title">Confirmed entries</h2>
          <p className="mt-3 text-sm text-zinc-400">
            {allowance?.confirmed ?? 0} of {allowance?.limit ?? 5} confirmed · {allowance?.remaining ?? 5} remaining
          </p>
          <p className="mt-2 text-sm text-zinc-500">Waiting-list entries do not use allowance.</p>
        </section>

        <section className="card participant-card participant-info-card">
          <p className="eyebrow">02 / Account</p>
          <h2 className="participant-card-title">Personal information</h2>
          <dl className="participant-info-list">
            <div>
              <dt>Name</dt>
              <dd>{personalInfo.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{personalInfo.email}</dd>
            </div>
            <div>
              <dt>University</dt>
              <dd>{personalInfo.university}</dd>
            </div>
            <div>
              <dt>Division</dt>
              <dd>{personalInfo.division}</dd>
            </div>
          </dl>
          <Link to="/profile" className="btn btn-secondary participant-profile-link">
            My Profile
          </Link>
        </section>

        <section className="card participant-card participant-info-card">
          <p className="eyebrow">03 / Schedule</p>
          <h2 className="participant-card-title">Festival information</h2>
          <dl className="participant-info-list">
            <div>
              <dt>Title</dt>
              <dd>{festival.title}</dd>
            </div>
            <div>
              <dt>Dates</dt>
              <dd>
                {festival.festivalDates[0]} → {festival.festivalDates[2]}
              </dd>
            </div>
            <div>
              <dt>Festival time</dt>
              <dd>{festival.clockDisplay}</dd>
            </div>
          </dl>
        </section>

        <section className="card participant-card participant-events-card">
          <div className="participant-events-heading">
            <div>
              <p className="eyebrow">04 / Registration</p>
              <h2 className="participant-card-title">Open events</h2>
            </div>
            <span className="participant-open-count">
              {openEvents.length} {openEvents.length === 1 ? 'EVENT' : 'EVENTS'}
            </span>
          </div>
          {openEvents.length === 0 ? (
            <p className="participant-events-empty">
              No events are open for registration right now.
            </p>
          ) : (
            <ul className="participant-events-list">
              {openEvents.map((e) => (
                <li key={e.code}>
                  <Link
                    to={`/events/${e.code}`}
                    className="participant-event-card"
                  >
                    <div className="participant-event-top">
                      <span className="event-code">{e.code}</span>
                      <span className="participant-event-format">{e.format}</span>
                    </div>
                    <h3 className="participant-event-title">{e.title}</h3>
                    <div className="participant-event-meta">
                      <span>PKR {e.fee.toLocaleString('en-PK')}</span>
                      <span>Closes {e.closingDisplay}</span>
                    </div>
                    <EventSchedule event={e} className="participant-event-schedule" />
                    <span className={e.isRegistered ? 'registration-chip' : 'participant-event-action'}>
                    {e.isRegistered ? (e.entryStatus === 'waiting' ? 'Waiting list' : 'Confirmed') : `${e.vacancies} places · ${e.queueSize} waiting`}
                      {!e.isRegistered && <span aria-hidden="true"> →</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <RegistrationList registrations={myRegistrations} onWithdraw={load} />
    </div>
  );
}
