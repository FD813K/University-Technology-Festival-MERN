import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';

export default function OrganizerProgram() {
  const [events, setEvents] = useState(null);
  const [venues, setVenues] = useState([]);
  const [judges, setJudges] = useState([]);
  const [entries, setEntries] = useState({});
  const [schedule, setSchedule] = useState({});
  const [judgeIds, setJudgeIds] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [eventResponse, venueResponse, judgeResponse] = await Promise.all([
        api.get('/organizer/events'),
        api.get('/organizer/venues'),
        api.get('/organizer/judges'),
      ]);
      setEvents(eventResponse.data.events);
      setVenues(venueResponse.data.venues);
      setJudges(judgeResponse.data.judges);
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
      await load();
      await loadEntries(eventId);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  const allocate = async (event) => {
    const value = schedule[event.id] || {};
    const key = `schedule:${event.id}:${value.venueId}:${value.day}:${value.start}:${value.end}:${event.scheduleVersion}`;
    await act(event.id, 'schedule', {
      venueId: value.venueId,
      day: value.day,
      start: value.start ? new Date(value.start).toISOString() : undefined,
      end: value.end ? new Date(value.end).toISOString() : undefined,
      expectedVersion: event.scheduleVersion,
    }, { 'Idempotency-Key': key });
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
            <span className="section-kicker">{event.scheduleStatus || 'unscheduled'}</span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <select className="input" value={schedule[event.id]?.venueId || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], venueId: e.target.value } }))}>
              <option value="">Venue</option>
              {venues.map((venue) => <option value={venue._id} key={venue._id}>{venue.code} · {venue.name} · {venue.seats} seats</option>)}
            </select>
            <input className="input" type="date" value={schedule[event.id]?.day || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], day: e.target.value } }))} />
            <input className="input" type="datetime-local" value={schedule[event.id]?.start || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], start: e.target.value } }))} />
            <input className="input" type="datetime-local" value={schedule[event.id]?.end || ''} onChange={(e) => setSchedule((c) => ({ ...c, [event.id]: { ...c[event.id], end: e.target.value } }))} />
          </div>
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
