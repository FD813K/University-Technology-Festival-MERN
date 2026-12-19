import { Link } from 'react-router-dom';
import StateBadge from './StateBadge';
import EventSchedule from './EventSchedule';

/** One public catalog / dashboard event result. */
export default function EventCard({ event }) {
  return (
    <Link
      to={`/events/${event.code}`}
      className="event-card group focus-visible:outline-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="event-code">
          {event.code}
        </span>
        <StateBadge state={event.state} />
      </div>
      <h3>
        {event.title}
      </h3>
      <dl className="mt-auto grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt>Format</dt>
        <dd className="text-right">{event.format}</dd>
        <dt>Entry fee</dt>
        <dd className="text-right">PKR {event.fee.toLocaleString('en-PK')}</dd>
        <dt>Confirmed places</dt>
        <dd className="text-right">{event.occupancy ?? 0} / {event.capacity}</dd>
        <dt>Vacancies / waiting</dt>
        <dd className="text-right">{event.vacancies ?? event.capacity} / {event.queueSize ?? 0}</dd>
        <dt>Registration closes</dt>
        <dd className="text-right">{event.closingDisplay}</dd>
      </dl>
      <EventSchedule event={event} className="mt-3 border-t border-white/10 pt-3" />
    </Link>
  );
}
