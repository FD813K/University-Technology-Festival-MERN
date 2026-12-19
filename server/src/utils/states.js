/**
 * Event state calculation — derived exclusively from:
 *   publication status, opening time, closing time, and the STORED festival clock.
 * The real wall clock is never consulted.
 */

const PUBLIC_STATES = ['Upcoming', 'Open', 'Closed', 'Canceled'];
const STATE_RANK = { Upcoming: 0, Open: 1, Closed: 2, Canceled: 3 };

/**
 * Half-open window semantics: Open from the opening instant until
 * immediately before closing; Closed from the closing instant onward.
 */
function eventState(event, clock) {
  if (event.canceledAt) return 'Canceled';
  if (!event.published) return 'Draft';
  if (clock.getTime() < event.opening.getTime()) return 'Upcoming';
  if (clock.getTime() < event.closing.getTime()) return 'Open';
  return 'Closed';
}

/** Text comparison of event codes (uppercase letters and digits only). */
function compareCodes(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Sort a list of published events for the public catalog.
 * Default: state order Upcoming -> Open -> Closed, then earliest closing time,
 * then event code ascending. An explicit fee/closing sort (either direction)
 * replaces state grouping; equal values break by code ascending.
 *
 * @param {Array}  events
 * @param {object} opts  { sort: 'fee'|'closing'|undefined, order: 'asc'|'desc', clock: Date }
 */
function sortCatalog(events, { sort, order, clock } = {}) {
  const dir = order === 'desc' ? -1 : 1;
  const list = [...events];
  if (sort === 'fee' || sort === 'closing') {
    list.sort((a, b) => {
      const va = sort === 'fee' ? a.fee : a.closing.getTime();
      const vb = sort === 'fee' ? b.fee : b.closing.getTime();
      if (va !== vb) return va < vb ? -dir : dir;
      return compareCodes(a.code, b.code);
    });
    return list;
  }
  list.sort((a, b) => {
    const ra = STATE_RANK[eventState(a, clock)];
    const rb = STATE_RANK[eventState(b, clock)];
    if (ra !== rb) return ra - rb;
    if (a.closing.getTime() !== b.closing.getTime()) {
      return a.closing.getTime() - b.closing.getTime();
    }
    return compareCodes(a.code, b.code);
  });
  return list;
}

module.exports = { PUBLIC_STATES, STATE_RANK, eventState, compareCodes, sortCatalog };
