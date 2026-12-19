import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import EventCard from '../components/EventCard';
import Pagination from '../components/Pagination';

const DEFAULTS = { search: '', format: '', state: '', day: '', venue: '', sort: '', order: 'asc', page: 1 };

export default function Events() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({
    search: params.get('search') || '',
    format: params.get('format') || '',
    state: params.get('state') || '',
    day: params.get('day') || '',
    venue: params.get('venue') || '',
    sort: params.get('sort') || '',
    order: params.get('order') || 'asc',
    page: parseInt(params.get('page') || '1', 10) || 1,
  });
  const [applied, setApplied] = useState(filters);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const qs = new URLSearchParams();
    Object.entries(applied).forEach(([k, v]) => {
      if (v !== '' && !(k === 'page' && v === 1) && !(k === 'order' && v === 'asc')) {
        qs.set(k, String(v));
      }
    });
    setParams(qs, { replace: true });
    api
      .get('/events', { params: applied })
      .then((res) => {
        setData(res.data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)));
  }, [applied, setParams]);

  // changing any filter or sorting option returns to page one
  const update = (patch) => {
    const next = { ...filters, ...patch, page: patch.page ?? 1 };
    setFilters(next);
    setApplied(next);
  };

  const clearFilters = () => {
    setFilters(DEFAULTS);
    setApplied(DEFAULTS);
  };

  const hasActiveFilters = useMemo(
    () =>
      filters.search !== '' ||
      filters.format !== '' ||
      filters.state !== '' ||
      filters.day !== '' ||
      filters.venue !== '' ||
      filters.sort !== '' ||
      filters.order !== 'asc',
    [filters]
  );

  return (
    <div className="page-stack events-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Discover / Compete / Create</p>
          <h1>Events</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {data ? `${data.total} event${data.total === 1 ? '' : 's'} found` : 'Loading…'}
          </p>
        </div>
        <div>
          <label className="label" htmlFor="day">Festival day</label>
          <input id="day" className="input" type="date" value={filters.day} onChange={(e) => update({ day: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="venue">Venue code</label>
          <input id="venue" className="input" placeholder="e.g. HALL1" value={filters.venue} onChange={(e) => update({ venue: e.target.value })} />
        </div>
        <button type="button" className="btn btn-secondary" onClick={clearFilters}>
          Clear Filters
        </button>
      </div>

      <div className="filter-panel">
        <div className="lg:col-span-2">
          <label className="label" htmlFor="search">
            Title search
          </label>
          <input
            id="search"
            className="input"
            placeholder="Search by title…"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="format">
            Format
          </label>
          <select
            id="format"
            className="input"
            value={filters.format}
            onChange={(e) => update({ format: e.target.value })}
          >
            <option value="">All formats</option>
            <option value="Workshop">Workshop</option>
            <option value="Competition">Competition</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="state">
            State
          </label>
          <select
            id="state"
            className="input"
            value={filters.state}
            onChange={(e) => update({ state: e.target.value })}
          >
            <option value="">All states</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Open">Open</option>
            <option value="Closed">Closed</option>
            <option value="Canceled">Canceled</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="sort">
              Sort by
            </label>
            <select
              id="sort"
              className="input"
              value={filters.sort}
              onChange={(e) => update({ sort: e.target.value })}
            >
              <option value="">Default (state)</option>
              <option value="fee">Fee</option>
              <option value="closing">Registration closing time</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="order">
              Order
            </label>
            <select
              id="order"
              className="input"
              value={filters.order}
              onChange={(e) => update({ order: e.target.value })}
              disabled={!filters.sort}
            >
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
        </div>
      </div>

      {error && <div className="notice notice-error">{error}</div>}

      {data && data.events.length === 0 && (
        <div className="empty-state">
          <h2 className="font-display text-lg font-semibold">No events match your filters</h2>
          <p>
            {hasActiveFilters
              ? 'Try a different search term or clear the filters to see the full catalog.'
              : 'The catalog is empty.'}
          </p>
          {hasActiveFilters && (
            <button type="button" className="btn btn-secondary mt-4" onClick={clearFilters}>
              Clear Filters
            </button>
          )}
        </div>
      )}

      {data && data.events.length > 0 && (
        <>
          <div className="event-grid">
            {data.events.map((e) => (
              <EventCard key={e.code} event={e} />
            ))}
          </div>
          <Pagination page={data.page} pages={data.pages} onChange={(p) => update({ page: p })} />
        </>
      )}
    </div>
  );
}
