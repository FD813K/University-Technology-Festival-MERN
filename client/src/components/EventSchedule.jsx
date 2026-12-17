export default function EventSchedule({ event, className = '' }) {
  const time =
    event.eventStartTime && event.eventEndTime
      ? `${event.eventStartTime}–${event.eventEndTime} PKT`
      : 'To be announced';

  return (
    <dl className={`grid gap-y-1 text-xs ${className}`}>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event date</dt>
        <dd className="text-right">{event.eventDate || 'To be announced'}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event time</dt>
        <dd className="text-right">{time}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Venue</dt>
        <dd className="text-right">{event.venue || 'To be announced'}</dd>
      </div>
    </dl>
  );
}
