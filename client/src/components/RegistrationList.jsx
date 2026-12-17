import { Link } from 'react-router-dom';
import StateBadge from './StateBadge';
import EventSchedule from './EventSchedule';

export default function RegistrationList({ registrations = [], loading = false, error = '' }) {
  return (
    <section className="card">
      <div className="section-heading mb-4">
        <div>
          <p className="eyebrow">Your schedule / Participation</p>
          <h2>Registered events</h2>
        </div>
        {!loading && !error && (
          <span className="section-kicker">{registrations.length} REGISTERED</span>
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
        <ul className="registration-list">
          {registrations.map((registration) => (
            <li key={registration.code} className="registration-row">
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
                <EventSchedule event={registration} className="mt-2 max-w-md" />
              </div>
              <Link to={`/events/${registration.code}`} className="btn btn-secondary">
                View event
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
