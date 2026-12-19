export default function EventSchedule({ event, className = '' }) {
  const scheduledTime = event.scheduleStatus === 'scheduled' && event.scheduledStart && event.scheduledEnd
    ? `${new Date(event.scheduledStart).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}–${new Date(event.scheduledEnd).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })} PKT`
    : 'To be announced';

  return (
    <dl className={`grid gap-y-1 text-xs ${className}`}>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event date</dt>
        <dd className="text-right">{event.scheduleStatus === 'scheduled' ? event.scheduledDay || 'Unscheduled' : 'Unscheduled'}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Event time</dt>
        <dd className="text-right">{scheduledTime}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-zinc-500">Venue</dt>
        <dd className="text-right">{event.scheduleStatus === 'scheduled' ? event.venueName || 'To be announced' : 'To be announced'}</dd>
      </div>
    </dl>
  );
}
