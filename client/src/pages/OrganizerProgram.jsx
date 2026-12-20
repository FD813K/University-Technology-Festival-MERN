import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay, formatKarachiInput, karachiInputToISOString } from '../utils/karachiTime';

export default function OrganizerProgram() {
  const [events, setEvents] = useState(null);
  const [venues, setVenues] = useState([]);
  const [judges, setJudges] = useState([]);
  const [entries, setEntries] = useState({});
  const [schedule, setSchedule] = useState({});
  const [judgeIds, setJudgeIds] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async (refreshSchedule = false) => {
    try {
      const [eventResponse, venueResponse, judgeResponse] = await Promise.all([
        api.get('/organizer/events'),
        api.get('/organizer/venues'),
        api.get('/organizer/judges'),
      ]);
      setEvents(eventResponse.data.events);
      setVenues(venueResponse.data.venues);
      setJudges(judgeResponse.data.judges);
      setSchedule((current) => {
        const next = { ...current };
        for (const event of eventResponse.data.events) {
          if (refreshSchedule || !next[event.id]) {
            next[event.id] = {
              venueId: event.venueId?._id || event.venueId || '',
              day: event.scheduledDay || '',
              start: formatKarachiInput(event.scheduledStart),
              end: formatKarachiInput(event.scheduledEnd),
            };
          }
        }
        return next;
      });
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadEntries = async (eventId) => {
    try {
      const response = await api.get(`/organizer/events/${eventId}/entries`);
      setEntries((current) => ({ ...current, [eventId]: response.data.claims }));
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const act = async (eventId, path, body = {}, headers) => {
    setBusy(eventId);
    setNotice('');
    try {
      await api.post(`/organizer/events/${eventId}/${path}`, body, headers ? { headers } : undefined);
      await load(true);
      await loadEntries(eventId);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  const allocate = async (event) => {
    const value = schedule[event.id] || {};
    const start = karachiInputToISOString(value.start);
    const end = karachiInputToISOString(value.end);
    if (!value.venueId || !value.day || !start || !end) {
      setNotice('Select a venue, festival day, and valid PKT start and end times.');
      return;
    }
    const key = `schedule:${event.id}:${value.venueId}:${value.day}:${value.start}:${value.end}:${event.scheduleVersion}`;
    setBusy(event.id);
    setNotice('');
    try {
      await api.post(`/organizer/events/${event.id}/schedule`, {
        venueId: value.venueId,
        day: value.day,
        start: value.start,
        end: value.end,
        expectedVersion: event.scheduleVersion,
      }, { headers: { 'Idempotency-Key': key } });
      await load(true);
      await loadEntries(event.id);
    } catch (error) {
      const current = error.response?.data?.latestAllocation;
      if (current) {
        setSchedule((previous) => ({
          ...previous,
          [event.id]: {
            venueId: current.venueId || '',
            day: current.day || '',
            start: formatKarachiInput(current.start),
            end: formatKarachiInput(current.end),
          },
        }));
        await load(true);
      }
      const conflicts = error.response?.data?.conflicts;
      const detail = Array.isArray(conflicts) && conflicts.length
        ? ` Conflicts: ${conflicts.map((item) =>
          `${item.eventCode || 'Event'} (${item.type}${item.start && item.end
            ? `, ${formatKarachiDisplay(item.start)}–${formatKarachiDisplay(item.end)}`
            : ''})`
        ).join('; ')}.`
        : '';
      setNotice(`${error.response?.data?.message || errorMessage(error)}${detail}`);
    } finally {
      setBusy('');
    }
  };

  if (!events) return <div className="loading-state">Loading program…</div>;

  return (
    <div className="page-stack mx-auto max-w-6xl">
      <div className="page-heading"><div><p className="eyebrow">Organizer / Program</p><h1>Scheduling and attendance</h1></div></div>
      {notice && <p className="notice notice-error">{notice}</p>}
      {events.map((event) => (
        <article className="card" key={event.id}>
          <div className="section-heading">
            <div><span className="event-code">{event.code}</span><h2 className="mt-2">{event.title}</h2></div>
            <span className="section-kicker">{event.scheduleStatus || 'unscheduled'} · allocation v{event.scheduleVersion || 0}</span>
          </div>
          {event.scheduleStatus === 'scheduled' && (
            <p className="mt-3 text-sm text-zinc-400">
              Current allocation: {venues.find((venue) => String(venue._id) === String(event.venueId?._id || event.venueId))?.code || 'Venue'} ·
              {' '}{event.scheduledDay} · {formatKarachiDisplay(event.scheduledStart)}–{formatKarachiDisplay(event.scheduledEnd)}
            </p>
          )}
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <select className="input" value={schedule[event.id]?.venueId || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], venueId: e.target.value } }))}>
              <option value="">Venue</option>
              {venues.map((venue) => <option value={venue._id} key={venue._id}>{venue.code} · {venue.name} · {venue.seats} seats</option>)}
            </select>
            <input className="input" type="date" value={schedule[event.id]?.day || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], day: e.target.value } }))} />
            <input className="input" aria-label="Session start in Pakistan time" type="datetime-local" step="1800" value={schedule[event.id]?.start || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], start: e.target.value } }))} />
            <input className="input" aria-label="Session end in Pakistan time" type="datetime-local" step="1800" value={schedule[event.id]?.end || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], end: e.target.value } }))} />
          </div>
          {(() => {
            const selectedVenue = venues.find((venue) => String(venue._id) === String(schedule[event.id]?.venueId));
            const requiredSeats = event.format === 'Competition' ? event.capacity * 4 : event.capacity;
            return (
              <p className={`mt-2 text-sm ${selectedVenue && selectedVenue.seats < requiredSeats ? 'text-rose-300' : 'text-zinc-400'}`}>
                Required seats: {requiredSeats} · Venue capacity: {selectedVenue ? selectedVenue.seats : 'Select a venue'}
                {selectedVenue && selectedVenue.seats < requiredSeats ? ' · Insufficient capacity for this event.' : ''}
              </p>
            );
          })()}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy === event.id} onClick={() => allocate(event)}>Allocate or move session</button>
            <button type="button" className="btn btn-secondary" disabled={busy === event.id} onClick={() => act(event.id, 'open-attendance')}>Open attendance</button>
            <button type="button" className="btn btn-secondary" disabled={busy === event.id} onClick={() => act(event.id, 'finalize-attendance')}>Finalize attendance</button>
            {event.format === 'Competition' && <button type="button" className="btn btn-secondary" disabled={busy === event.id} onClick={() => act(event.id, 'publish-results')}>Publish results</button>}
          </div>
          {event.format === 'Competition' && (
            <div className="mt-4 grid gap-2 sm:grid-cols-4">
              {[0, 1, 2].map((index) => (
                <select className="input" key={index} value={judgeIds[event.id]?.[index] || ''} onChange={(e) => setJudgeIds((c) => {
                  const next = [...(c[event.id] || [])];
                  next[index] = e.target.value;
                  return { ...c, [event.id]: next };
                })}>
                  <option value="">Judge {index + 1}</option>
                  {judges.map((judge) => <option value={judge.id} key={judge.id}>{judge.name}</option>)}
                </select>
              ))}
              <button type="button" className="btn btn-secondary" disabled={busy === event.id} onClick={() => act(event.id, 'judges', { judgeIds: judgeIds[event.id] || [] })}>Assign 3 judges</button>
            </div>
          )}
          <button type="button" className="btn btn-secondary mt-4" onClick={() => loadEntries(event.id)}>Load entries</button>
          {entries[event.id]?.map((entry) => (
            <div className="mt-3 rounded-sm bg-ink-800 p-3" key={entry._id || entry.id}>
              <p>{entry.captainName} · {entry.status}</p>
              {entry.members?.map((member) => (
                <div className="mt-2 flex flex-wrap items-center gap-2" key={member.participant}>
                  <span>{member.name}</span>
                  <button type="button" className="btn btn-secondary" onClick={() => act(event.id, `attendance/${entry._id}/${member.participant}`, { decision: 'present' })}>Present</button>
                  <button type="button" className="btn btn-secondary" onClick={() => act(event.id, `attendance/${entry._id}/${member.participant}`, { decision: 'absent' })}>Absent</button>
                </div>
              ))}
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}
