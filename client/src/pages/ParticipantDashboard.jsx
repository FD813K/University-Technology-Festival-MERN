import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import RegistrationList from '../components/RegistrationList';
import EventSchedule from '../components/EventSchedule';

export default function ParticipantDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/participant/dashboard')
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) {
    return (
      <div className="notice notice-error mx-auto mt-10 max-w-lg">{error}</div>
    );
  }
  if (!data) {
    return <div className="loading-state">Loading your festival dashboard…</div>;
  }

  const { identity, personalInfo, festival, openEvents, myRegistrations = [] } = data;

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
      </div>

      <div className="dashboard-grid">
        <section className="card">
          <p className="eyebrow">01 / Account</p>
          <h2 className="font-display text-xl font-semibold">Personal information</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Name</dt>
              <dd>{personalInfo.name}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Email</dt>
              <dd className="break-all text-right">{personalInfo.email}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">University</dt>
              <dd className="text-right">{personalInfo.university}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Division</dt>
              <dd>{personalInfo.division}</dd>
            </div>
          </dl>
          <Link to="/profile" className="btn btn-secondary mt-4 w-full">
            My Profile
          </Link>
        </section>

        <section className="card">
          <p className="eyebrow">02 / Schedule</p>
          <h2 className="font-display text-xl font-semibold">Festival information</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Title</dt>
              <dd className="text-right">{festival.title}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Dates</dt>
              <dd className="text-right">
                {festival.festivalDates[0]} → {festival.festivalDates[2]}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-zinc-500">Festival time</dt>
              <dd className="text-right">{festival.clockDisplay}</dd>
            </div>
          </dl>
        </section>

        <section className="card">
          <p className="eyebrow">03 / Registration</p>
          <h2 className="font-display text-xl font-semibold">Open events</h2>
          {openEvents.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-400">
              No events are open for registration right now.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {openEvents.map((e) => (
                <li key={e.code}>
                  <Link
                    to={`/events/${e.code}`}
                    className="deadline-card min-h-0 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="event-code">{e.code}</span>
                      <span className="text-xs text-zinc-500">{e.format}</span>
                    </div>
                    <div className="mt-1 text-sm font-medium">{e.title}</div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      <span>PKR {e.fee.toLocaleString('en-PK')} · registration closes {e.closingDisplay}</span>
                      <span className={e.isRegistered ? 'registration-chip' : 'registration-link-label'}>
                        {e.isRegistered ? 'Registered' : 'View & join'}
                      </span>
                    </div>
                    <EventSchedule event={e} className="mt-2 border-t border-white/10 pt-2" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <RegistrationList registrations={myRegistrations} />
    </div>
  );
}
