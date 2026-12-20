const { isValidKarachiDate } = require('./time');

const EVENT_TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Pure validators shared by API controllers and the automated rule tests. */
function isValidEventCode(value) {
  return typeof value === 'string' && /^[A-Z0-9]+$/.test(value.trim());
}

function validateEventOccurrence(eventDate, startTime, endTime, festivalDates) {
  const problems = [];
  const normalizedDate = typeof eventDate === 'string' ? isValidKarachiDate(eventDate) : null;
  const normalizedStart = typeof startTime === 'string' ? startTime.trim() : '';
  const normalizedEnd = typeof endTime === 'string' ? endTime.trim() : '';

  if (!normalizedDate) {
    problems.push('Event date must be a valid calendar date (YYYY-MM-DD, Pakistan time).');
  } else if (!festivalDates.includes(normalizedDate)) {
    problems.push('Event date must fall within the festival dates.');
  }
  if (!EVENT_TIME_RE.test(normalizedStart)) {
    problems.push('Event start time must be valid Pakistan time with one-minute precision (HH:mm).');
  }
  if (!EVENT_TIME_RE.test(normalizedEnd)) {
    problems.push('Event end time must be valid Pakistan time with one-minute precision (HH:mm).');
  }
  if (
    EVENT_TIME_RE.test(normalizedStart) &&
    EVENT_TIME_RE.test(normalizedEnd) &&
    normalizedStart >= normalizedEnd
  ) {
    problems.push('Event start time must precede event end time.');
  }

  return problems;
}

function validateOptionalEventOccurrence(eventDate, startTime, endTime, festivalDates) {
  const hasAnyValue = [eventDate, startTime, endTime]
    .some((value) =>
      value !== undefined &&
      value !== null &&
      (typeof value !== 'string' || value.trim() !== '')
    );
  return hasAnyValue
    ? validateEventOccurrence(eventDate, startTime, endTime, festivalDates)
    : [];
}

/**
 * Parses an integer form/API value without treating null or an empty string as
 * zero. Returns null when absent, fractional, unsafe, or outside the range.
 */
function parseWholeNumberInRange(value, minimum, maximum) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    value = Number(trimmed);
  } else if (typeof value !== 'number') {
    return null;
  }
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) return null;
  return value;
}

module.exports = {
  isValidEventCode,
  parseWholeNumberInRange,
  validateEventOccurrence,
  validateOptionalEventOccurrence,
};
