import { formatKarachiTime } from '../utils/karachiTime';

export default function EventSchedule({ event, className = '' }) {
  const scheduledTime = event.scheduleStatus === 'scheduled' && event.scheduledStart && event.scheduledEnd
    ? `${event.scheduledStartDisplay || formatKarachiTime(event.scheduledStart)}–${event.scheduledEndDisplay || formatKarachiTime(event.scheduledEnd)}`
    : 'Unscheduled';

  return (
    <dl className={`grid gap-y-1 text-xs ${className}`}>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event date</dt>
        <dd className="text-right">{event.scheduleStatus === 'scheduled' ? event.scheduledDay || 'Date unavailable' : 'Unscheduled'}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event time</dt>
        <dd className="text-right">{scheduledTime}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Venue</dt>
        <dd className="text-right">{event.scheduleStatus === 'scheduled' ? event.venueName || event.venueCode || 'Venue unavailable' : 'Unscheduled'}</dd>
      </div>
    </dl>
  );
}
