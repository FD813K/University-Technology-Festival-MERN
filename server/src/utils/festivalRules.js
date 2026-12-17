const { addDaysToDateStr, karachiToInstant } = require('./time');

/** Event registration and festival calendar compatibility rules. */

/**
 * Basic window validation shared by create/edit/publish:
 *  - opening strictly precedes closing
 * Returns an array of human-readable rejection reasons (empty = valid).
 */
function validateEventWindow(opening, closing) {
  const problems = [];
  if (!(opening.getTime() < closing.getTime())) {
    problems.push('Opening time must precede closing time.');
  }
  return problems;
}

function validateRegistrationClosing(closing, firstFestivalDate) {
  const problems = [];
  const festivalStart = karachiToInstant(`${firstFestivalDate}T00:00`);

  if (!festivalStart) {
    problems.push('First festival date must be a valid calendar date (YYYY-MM-DD).');
  } else if (
    !(closing instanceof Date) ||
    !Number.isFinite(closing.getTime()) ||
    closing.getTime() >= festivalStart.getTime()
  ) {
    problems.push('Registration closing time must be strictly before 00:00 on the first festival date.');
  }

  return problems;
}

function festivalDateChangeViolation(events, firstFestivalDate) {
  const festivalStart = karachiToInstant(`${firstFestivalDate}T00:00`);
  if (!festivalStart) return 'First festival date must be a valid calendar date (YYYY-MM-DD).';
  const dates = [
    firstFestivalDate,
    addDaysToDateStr(firstFestivalDate, 1),
    addDaysToDateStr(firstFestivalDate, 2),
  ];
  const invalidEvent = events.find((event) => {
    const closing = event.closing instanceof Date ? event.closing.getTime() : NaN;
    const closingInvalid = !Number.isFinite(closing) || closing >= festivalStart.getTime();
    const occurrenceInvalid = event.eventDate && !dates.includes(event.eventDate);
    return closingInvalid || occurrenceInvalid;
  });
  if (!invalidEvent) return null;
  return (
    `Changing the festival date would invalidate event ${invalidEvent.code}: ` +
    'registration must close before the festival starts and any scheduled event date ' +
    "must remain within the festival's three days."
  );
}

/**
 * Assigned publication constraint (rule 03):
 * "Among published competitions with the same entry fee, at most two
 *  registration windows may be open at any one instant. The restriction
 *  applies across the full calendar, including future windows."
 * Windows that meet exactly at a closing time do not overlap, so windows are
 * treated as half-open intervals [opening, closing).
 *
 * @param {Array}  peers    published competitions with the same fee,
 *                          EXCLUDING the event being published/edited
 * @param {object} candidate { opening: Date, closing: Date }
 * @returns {string|null} rejection reason, or null when the constraint holds
 */
function competitionWindowCapViolation(peers, candidate) {
  const points = [];
  for (const event of [...peers, candidate]) {
    const opening = event.opening instanceof Date ? event.opening.getTime() : NaN;
    const closing = event.closing instanceof Date ? event.closing.getTime() : NaN;
    if (!Number.isFinite(opening) || !Number.isFinite(closing) || opening >= closing) {
      return 'Publication rejected: every competition must have a valid opening time before its closing time.';
    }
    // End points sort before start points at the same instant, implementing
    // [opening, closing) and allowing one window to start as another closes.
    points.push({ time: closing, delta: -1 }, { time: opening, delta: 1 });
  }
  points.sort((a, b) => a.time - b.time || a.delta - b.delta);

  let active = 0;
  for (const point of points) {
    active += point.delta;
    if (active > 2) {
      return (
        'Publication rejected: among published competitions with the same entry fee, ' +
        'at most two registration windows may be open at any one instant. ' +
        'This change would open a third overlapping window.'
      );
    }
  }
  return null;
}

module.exports = {
  validateEventWindow,
  validateRegistrationClosing,
  festivalDateChangeViolation,
  competitionWindowCapViolation,
};
