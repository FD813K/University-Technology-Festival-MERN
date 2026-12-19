import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import EventSchedule from '../components/EventSchedule';

export default function OrganizerDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/organizer/events')
      .then((res) => setDashboard(res.data))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) {
    return <div className="notice notice-error mx-auto mt-10 max-w-lg">{error}</div>;
  }
  if (!dashboard) {
    return <div className="loading-state">Loading your event operations…</div>;
  }

  const counts = { Draft: 0, Upcoming: 0, Open: 0, Closed: 0 };
  for (const e of dashboard.events) counts[e.state] += 1;

  return (
    <div className="page-stack organizer-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Operations / Overview</p>
          <h1>Organizer Dashboard</h1>
          <p className="mt-1 text-sm text-zinc-400">Events owned by you, by current state.</p>
        </div>
        <Link to="/organizer/events" className="btn btn-primary">
          Manage Events
        </Link>
      </div>

      <section className="home-hero organizer-clock">
        <div className="home-copy">
          <p className="eyebrow">Festival control / Pakistan time</p>
          <h2 className="font-display text-4xl font-bold tracking-tight">{dashboard.festivalClockDisplay}</h2>
          <p className="hero-date">Stored festival clock · controlled by the administrator</p>
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <dt>Your events</dt>
            <dd>{String(dashboard.events.length).padStart(2, '0')}</dd>
          </div>
        </div>
      </section>

      <section>
        <div className="section-heading mb-4">
          <div>
            <p className="eyebrow">Program health</p>
            <h2>Events by state</h2>
          </div>
          <span className="section-kicker">OWNED EVENT TOTALS</span>
        </div>
      <div className="stat-grid">
        {[
          ['Draft', counts.Draft],
          ['Upcoming', counts.Upcoming],
          ['Open', counts.Open],
          ['Closed', counts.Closed],
        ].map(([label, value]) => (
          <div key={label} className="stat-tile">
            <span className="stat-label">{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      </section>

      <section>
        <div className="section-heading mb-4">
          <div>
            <p className="eyebrow">Program / Occurrence schedule</p>
            <h2>Your event schedule</h2>
          </div>
          <Link to="/organizer/events" className="subtle-link">Manage events</Link>
        </div>
        {dashboard.events.length === 0 ? (
          <p className="empty-state">You have no events scheduled yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {dashboard.events.map((event) => (
              <article key={event.id} className="card">
                <div className="flex items-center justify-between gap-3">
                  <Link to={`/events/${event.code}`} className="event-code">{event.code}</Link>
                  <span className="text-xs text-zinc-500">{event.state}</span>
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold">{event.title}</h3>
                <p className="mt-2 text-sm text-zinc-400">
                  Occupancy {event.occupancy ?? 0}/{event.capacity} · {event.vacancies ?? event.capacity} vacancies · {event.queueSize ?? 0} waiting
                </p>
                <EventSchedule event={event} className="mt-3 border-t border-white/10 pt-3" />
                <Link to={`/organizer/events/${event.id}/entries`} className="btn btn-secondary mt-3">
                  View entries and claims
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
