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
  const [error, setError] = useState('');
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    setEvent(null);
    setError('');
    api
      .get(`/events/${code}`)
      .then((res) => setEvent(res.data.event))
      .catch((err) => setError(errorMessage(err)));
  }, [authLoading, code]);

  const registerForEvent = async () => {
    setRegistering(true);
    setError('');
    try {
      const res = await api.post(`/participant/events/${code}/register`);
      setEvent((current) => ({
        ...current,
        isRegistered: true,
        registeredCount: res.data.registeredCount,
      }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRegistering(false);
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
  const isFull = event.registeredCount >= event.capacity;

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
              `${event.registeredCount} / ${event.capacity} ${event.format === 'Workshop' ? 'attendees' : 'teams'} registered`,
            ],
            ['Entry fee', `PKR ${event.fee.toLocaleString('en-PK')}`],
            ['Organizer', event.organizer || '—'],
            ['Event date', event.eventDate || 'To be announced'],
            ['Event start time', event.eventStartTime ? `${event.eventStartTime} PKT` : 'To be announced'],
            ['Event end time', event.eventEndTime ? `${event.eventEndTime} PKT` : 'To be announced'],
            ['Venue', event.venue || 'To be announced'],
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
              <p className="notice notice-ok">You’re registered for this event.</p>
            ) : event.state !== 'Open' ? (
              <p className="notice">
                Registration is available while the event is open. Current state: {event.state}.
              </p>
            ) : isFull ? (
              <p className="notice notice-error">This event has reached its capacity.</p>
            ) : user?.role === 'participant' ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={registerForEvent}
                disabled={registering}
              >
                {registering ? 'Registering…' : 'Register to participate'}
              </button>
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
