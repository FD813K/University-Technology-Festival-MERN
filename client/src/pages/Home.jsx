import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StateBadge from '../components/StateBadge';
import EventSchedule from '../components/EventSchedule';

export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/festival')
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) {
    return (
      <div className="card mx-auto mt-10 max-w-lg">
        <p className="eyebrow">Festival / Notice</p>
        <h1 className="page-title">Home</h1>
        <p className="notice notice-error mt-4">{error}</p>
      </div>
    );
  }
  if (!data) {
    return <div className="loading-state">Loading festival information…</div>;
  }

  return (
    <div className="page-stack">
      <section className="home-hero">
        <div className="home-copy">
          <h1 className="eyebrow screen-name">Home / P21 / University Technology Festival</h1>
          <p className="hero-title">{data.title}</p>
          <p className="hero-date">
            {data.festivalDates[0]} — {data.festivalDates[2]} <span aria-hidden="true">/</span> Three days for what comes next.
          </p>
          <div className="hero-actions">
          <Link to="/events" className="btn btn-primary">
            Browse Events
          </Link>
          {!user && (
            <>
              <Link to="/register" className="btn btn-secondary">
                Register
              </Link>
              <Link to="/signin" className="btn btn-secondary">
                Sign In
              </Link>
            </>
          )}
          </div>
        </div>
        <dl className="hero-stats">
          <div className="hero-stat">
            <dt>Profile ID</dt>
            <dd className="profile-id">{user ? user.id : 'Visitor — sign in to view'}</dd>
          </div>
          <div className="hero-stat">
            <dt>Festival time / PKT</dt>
            <dd>{data.clockDisplay}</dd>
          </div>
          <div className="hero-stat">
            <dt>Published events</dt>
            <dd>{String(data.totalPublished).padStart(2, '0')}</dd>
          </div>
        </dl>
      </section>

      <section className="deadline-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Don't miss the window</p>
            <h2>Next registration deadlines</h2>
          </div>
          <span className="section-kicker">01 — 03 / UPCOMING CLOSES</span>
        </div>
        {data.deadlines.length === 0 ? (
          <p className="empty-state mt-4">
            No published events are still accepting registrations.
          </p>
        ) : (
          <ul className="deadline-grid list-none p-0">
            {data.deadlines.map((d) => (
              <li key={d.code}>
                <Link to={`/events/${d.code}`} className="deadline-card">
                  <div className="flex items-center justify-between">
                    <span className="event-code">
                      {d.code}
                    </span>
                    <StateBadge state={d.state} />
                  </div>
                  <span className="font-display text-lg font-semibold leading-tight">{d.title}</span>
                  <span className="mt-auto text-sm text-zinc-400">
                    Registration closes {d.closingDisplay}
                  </span>
                  <EventSchedule event={d} className="border-t border-white/10 pt-3" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
