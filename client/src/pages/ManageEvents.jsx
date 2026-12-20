import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import StateBadge from '../components/StateBadge';
import EventSchedule from '../components/EventSchedule';

const EMPTY_FORM = {
  code: '',
  title: '',
  description: '',
  format: 'Workshop',
  capacity: 20,
  fee: 0,
  opening: '',
  closing: '',
  eventDate: '',
  eventStartTime: '',
  eventEndTime: '',
  venue: '',
};

function previousCalendarDate(date) {
  const previous = new Date(`${date}T00:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

export default function ManageEvents() {
  const [events, setEvents] = useState(null);
  const [festivalDates, setFestivalDates] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [originalWindow, setOriginalWindow] = useState(null);
  const [lockedAfterOpening, setLockedAfterOpening] = useState(false); // null = create mode (hidden)
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState(null); // {type: 'ok'|'err', text}
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const registrationClosingMax = festivalDates
    ? `${previousCalendarDate(festivalDates[0])}T23:59`
    : undefined;
  const registrationCutoff = festivalDates ? `${festivalDates[0]}T00:00` : null;
  const windowInputMax = (value, originalValue) =>
    originalValue && registrationCutoff && value === originalValue && value >= registrationCutoff
      ? undefined
      : registrationClosingMax;

  const load = () =>
    api
      .get('/organizer/events')
      .then((res) => {
        setEvents(res.data.events);
        setFestivalDates(res.data.festivalDates);
      })
      .catch((err) => setNotice({ type: 'err', text: errorMessage(err) }));

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!events) return [];
    if (!search.trim()) return events;
    const s = search.trim().toLowerCase();
    return events.filter(
      (e) => e.title.toLowerCase().includes(s) || e.code.toLowerCase().includes(s)
    );
  }, [events, search]);

  const startCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setOriginalWindow(null);
    setLockedAfterOpening(false);
    setShowForm(true);
    setNotice(null);
  };

  const startEdit = (e) => {
    setForm({
      code: e.code,
      title: e.title,
      description: e.description,
      format: e.format,
      capacity: e.capacity,
      fee: e.fee,
      opening: e.openingInput, // Karachi wall time for the datetime-local input
      closing: e.closingInput,
      eventDate: e.eventDate || '',
      eventStartTime: e.eventStartTime || '',
      eventEndTime: e.eventEndTime || '',
      venue: e.venue || '',
    });
    setOriginalWindow({ opening: e.openingInput, closing: e.closingInput });
    setEditingId(e.id);
    setLockedAfterOpening(Boolean(e.published && (e.state === 'Open' || e.state === 'Closed')));
    setShowForm(true);
    setNotice(null);
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!lockedAfterOpening) {
      const registrationWindowChanged =
        !editingId ||
        form.opening !== originalWindow?.opening ||
        form.closing !== originalWindow?.closing;
      if (registrationWindowChanged && form.closing >= registrationCutoff) {
        setNotice({
          type: 'err',
          text: 'Registration must close before 00:00 on the first festival date.',
        });
        return;
      }
      const hasOccurrence = Boolean(form.eventDate || form.eventStartTime || form.eventEndTime);
      if (hasOccurrence) {
        if (!festivalDates?.includes(form.eventDate)) {
          setNotice({ type: 'err', text: 'Event date must fall within the festival’s three-day period.' });
          return;
        }
        if (!form.eventStartTime || !form.eventEndTime || form.eventStartTime >= form.eventEndTime) {
          setNotice({ type: 'err', text: 'Provide a valid event start and end time, with the start before the end.' });
          return;
        }
      }
    }
    setBusy(true);
    setNotice(null);
    try {
      const payload = { title: form.title, description: form.description };
      if (!editingId || !lockedAfterOpening) {
        Object.assign(payload, {
          code: form.code,
          format: form.format,
          capacity: Number(form.capacity),
          fee: Number(form.fee),
          opening: form.opening,
          closing: form.closing,
          eventDate: form.eventDate,
          eventStartTime: form.eventStartTime,
          eventEndTime: form.eventEndTime,
          venue: form.venue,
        });
      }
      const res = editingId
        ? await api.put(`/organizer/events/${editingId}`, payload)
        : await api.post('/organizer/events', payload);
      setNotice({ type: 'ok', text: res.data.message });
      setShowForm(false);
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const act = async (id, action) => {
    setNotice(null);
    try {
      const res = await api.post(`/organizer/events/${id}/${action}`);
      setNotice({ type: 'ok', text: res.data.message });
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    }
  };

  const deleteEvent = async (event) => {
    const confirmed = window.confirm(
      `Delete draft "${event.title}" (${event.code})? This cannot be undone. Drafts with participant registrations cannot be deleted.`
    );
    if (!confirmed) return;

    setDeletingId(event.id);
    setNotice(null);
    try {
      const res = await api.delete(`/organizer/events/${event.id}`);
      setNotice({ type: 'ok', text: res.data.message });
      await load();
    } catch (err) {
      setNotice({ type: 'err', text: errorMessage(err) });
    } finally {
      setDeletingId(null);
    }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="page-stack manage-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Operations / Program</p>
          <h1>Manage Events</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Create, edit, publish and unpublish your own events. Delete drafts you no longer need.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={startCreate}>
          Create Event
        </button>
      </div>

      {notice && (
        <p
          className={`notice ${
            notice.type === 'ok'
              ? 'notice-ok'
              : 'notice-error'
          }`}
        >
          {notice.text}
        </p>
      )}

      {showForm && (
        <form className="card grid gap-4 md:grid-cols-2 event-editor" onSubmit={submit}>
          <div className="md:col-span-2">
            <p className="eyebrow">{editingId ? 'Edit event / Existing record' : 'New event / Draft'}</p>
            <h2 className="font-display text-2xl font-bold">{editingId ? 'Update your event' : 'Create Event'}</h2>
          </div>
          <div>
            <label className="label" htmlFor="code">
              Event code (uppercase letters and digits, immutable)
            </label>
            <input
              id="code"
              className="input font-mono"
              required
              disabled={Boolean(editingId)}
              pattern="[A-Z0-9]+"
              title="Only uppercase English letters and digits"
              value={form.code}
              onChange={set('code')}
            />
          </div>
          <div>
            <label className="label" htmlFor="title">
              Title
            </label>
            <input id="title" className="input" required value={form.title} onChange={set('title')} />
          </div>
          {lockedAfterOpening && (
            <p className="md:col-span-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
              This event has opened. Only Title and Description can be edited.
            </p>
          )}
          <div className="md:col-span-2">
            <label className="label" htmlFor="description">
              Description
            </label>
            <textarea
              id="description"
              className="input min-h-[88px]"
              required
              value={form.description}
              onChange={set('description')}
            />
          </div>
          <div>
            <label className="label" htmlFor="format">
              Format
            </label>
            <select id="format" className="input" value={form.format} onChange={set('format')} disabled={lockedAfterOpening}>
              <option value="Workshop">Workshop</option>
              <option value="Competition">Competition</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="capacity">
                Capacity (1–24)
              </label>
              <input
                id="capacity"
                type="number"
                disabled={lockedAfterOpening}
                min="1"
                max="24"
                step="1"
                className="input"
                required
                value={form.capacity}
                onChange={set('capacity')}
              />
            </div>
            <div>
              <label className="label" htmlFor="fee">
                Fee (PKR 0–5,500)
              </label>
              <input
                id="fee"
                type="number"
                disabled={lockedAfterOpening}
                min="0"
                max="5500"
                step="1"
                className="input"
                required
                value={form.fee}
                onChange={set('fee')}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="opening">
              Registration opens (Pakistan Standard Time)
            </label>
            <input
              id="opening"
              type="datetime-local"
              disabled={lockedAfterOpening}
              className="input"
              max={windowInputMax(form.opening, originalWindow?.opening)}
              required
              value={form.opening}
              onChange={set('opening')}
            />
          </div>
          <div>
            <label className="label" htmlFor="closing">
              Registration closes (Pakistan Standard Time)
            </label>
            <input
              id="closing"
              type="datetime-local"
              disabled={lockedAfterOpening}
              className="input"
              max={windowInputMax(form.closing, originalWindow?.closing)}
              required
              value={form.closing}
              onChange={set('closing')}
            />
          </div>
          <div className="md:col-span-2 border-t border-white/10 pt-4">
            <p className="eyebrow">Actual event occurrence / Pakistan Standard Time (PKT)</p>
            <p className="mt-1 text-sm text-zinc-400">
              Separate from the registration window. Event date must be one of the festival’s three days.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="eventDate">
              Event date
            </label>
            <input
              id="eventDate"
              type="date"
              min={festivalDates?.[0]}
              max={festivalDates?.[2]}
              disabled={lockedAfterOpening}
              className="input"
              value={form.eventDate}
              onChange={set('eventDate')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="eventStartTime">
                Event start time (PKT)
              </label>
              <input
                id="eventStartTime"
                type="time"
                step="60"
                disabled={lockedAfterOpening}
                className="input"
                value={form.eventStartTime}
                onChange={set('eventStartTime')}
              />
            </div>
            <div>
              <label className="label" htmlFor="eventEndTime">
                Event end time (PKT)
              </label>
              <input
                id="eventEndTime"
                type="time"
                step="60"
                disabled={lockedAfterOpening}
                className="input"
                value={form.eventEndTime}
                onChange={set('eventEndTime')}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="venue">
              Venue (optional)
            </label>
            <input
              id="venue"
              className="input"
              disabled={lockedAfterOpening}
              value={form.venue}
              onChange={set('venue')}
            />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editingId ? 'Save' : 'Create Event'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="search-band">
        <div>
        <p className="eyebrow">Your catalog</p>
        <label className="label" htmlFor="search">
          Search your events by title or code
        </label>
        <input
          id="search"
          className="input max-w-md"
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        </div>
        {events && <span className="section-kicker">{filtered.length} / {events.length} RECORDS</span>}
      </div>

      {!events ? (
        <div className="loading-state">Loading your events…</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h2 className="font-display text-lg font-semibold">No events to show</h2>
          <p>
          {events.length === 0
            ? 'You have no events yet — use Create Event to add your first draft.'
            : 'No events match your search.'}
          </p>
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table min-w-[940px]">
            <thead>
              <tr>
                <th className="th">Code</th>
                <th className="th">Title</th>
                <th className="th">Format</th>
                <th className="th">Fee</th>
                <th className="th">Event schedule</th>
                <th className="th">Registration closes</th>
                <th className="th">State</th>
                <th className="th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td className="td">
                    <Link to={`/events/${e.code}`} className="event-code">
                      {e.code}
                    </Link>
                  </td>
                  <td className="td max-w-[220px] truncate" title={e.title}>
                    {e.title}
                  </td>
                  <td className="td">{e.format}</td>
                  <td className="td">PKR {e.fee.toLocaleString('en-PK')}</td>
                  <td className="td min-w-[210px]">
                    <EventSchedule event={e} />
                  </td>
                  <td className="td whitespace-nowrap text-zinc-400">{e.closingDisplay}</td>
                  <td className="td">
                    <StateBadge state={e.state} />
                  </td>
                  <td className="td">
                    <div className="action-row">
                      <button type="button" className="btn btn-secondary px-3 py-1 text-xs" onClick={() => startEdit(e)}>
                        Edit
                      </button>
                      {e.state === 'Draft' && (
                        <button
                          type="button"
                          className="btn btn-primary px-3 py-1 text-xs"
                          onClick={() => act(e.id, 'publish')}
                        >
                          Publish
                        </button>
                      )}
                      {e.state === 'Upcoming' && (
                        <button
                          type="button"
                          className="btn btn-danger px-3 py-1 text-xs"
                          onClick={() => act(e.id, 'unpublish')}
                        >
                          Unpublish
                        </button>
                      )}
                      {e.state === 'Draft' && (
                        <button
                          type="button"
                          className="btn btn-danger px-3 py-1 text-xs"
                          onClick={() => deleteEvent(e)}
                          disabled={deletingId !== null}
                        >
                          {deletingId === e.id ? 'Deleting…' : 'Delete'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
