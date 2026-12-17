/**
 * Time utilities — Asia/Karachi timezone, one-minute precision.
 *
 * Pakistan has used UTC+5 year-round with no daylight-saving changes since
 * 2009, so a fixed offset is exact. All conversions are done arithmetically
 * (shift by the offset and read UTC getters) which makes the behaviour
 * deterministic regardless of the host machine's timezone.
 *
 * IMPORTANT (assignment rule): the application's business logic must never
 * use Date.now()/the wall clock to decide event states. The single source of
 * truth is the stored festival clock loaded from MongoDB. The real time is
 * only used in the seed script to pick sensible demo values.
 */

const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000; // UTC+05:00, no DST

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a wall-clock datetime in Asia/Karachi ("YYYY-MM-DDTHH:mm") into a
 * UTC Date instant. Returns null when the string is malformed or the date
 * does not exist on the calendar.
 */
function karachiToInstant(karachiDateTime) {
  if (typeof karachiDateTime !== 'string') return null;
  const s = karachiDateTime.trim();
  if (!DATETIME_RE.test(s)) return null;
  const [datePart, timePart] = s.split(/[T ]/);
  const [y, mo, d] = datePart.split('-').map(Number);
  const [h, mi] = timePart.split(':').map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi) - KARACHI_OFFSET_MS;
  // Verify the wall time really exists (rejects e.g. 2026-02-30T10:00).
  const check = new Date(ms + KARACHI_OFFSET_MS);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== mi
  ) {
    return null;
  }
  return new Date(ms);
}

/** Validate a calendar date string "YYYY-MM-DD". Returns the string or null. */
function isValidKarachiDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr.trim())) return null;
  const [y, mo, d] = dateStr.trim().split('-').map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return dateStr.trim();
}

/** Shift an instant into Karachi wall time and read its fields. */
function karachiParts(date) {
  const shifted = new Date(date.getTime() + KARACHI_OFFSET_MS);
  const p2 = (n) => String(n).padStart(2, '0');
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    yyyy: shifted.getUTCFullYear(),
    mm: p2(shifted.getUTCMonth() + 1),
    dd: p2(shifted.getUTCDate()),
    hh: p2(shifted.getUTCHours()),
    mi: p2(shifted.getUTCMinutes()),
  };
}

/** Instant -> "YYYY-MM-DDTHH:mm" (Karachi), suitable for datetime-local inputs. */
function formatKarachiDateTime(date) {
  const p = karachiParts(date);
  return `${p.yyyy}-${p.mm}-${p.dd}T${p.hh}:${p.mi}`;
}

/** Instant -> "YYYY-MM-DD" (Karachi). */
function formatKarachiDate(date) {
  const p = karachiParts(date);
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

/** Instant -> human readable "DD Mon YYYY, HH:mm" (Karachi). */
function formatKarachiDisplay(date) {
  const p = karachiParts(date);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${p.dd} ${months[p.month - 1]} ${p.yyyy}, ${p.hh}:${p.mi}`;
}

/** True when the instant has one-minute precision (seconds and ms are zero). */
function hasMinutePrecision(date) {
  return date instanceof Date && date.getSeconds() === 0 && date.getMilliseconds() === 0;
}

/** Today's date in Karachi as "YYYY-MM-DD" (seed script convenience only). */
function todayKarachi() {
  return formatKarachiDate(new Date());
}

/** Add days to a "YYYY-MM-DD" string, returning "YYYY-MM-DD". */
function addDaysToDateStr(dateStr, days) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return formatKarachiDate(new Date(Date.UTC(y, mo - 1, d + days)));
}

module.exports = {
  KARACHI_OFFSET_MS,
  karachiToInstant,
  isValidKarachiDate,
  formatKarachiDateTime,
  formatKarachiDate,
  formatKarachiDisplay,
  hasMinutePrecision,
  todayKarachi,
  addDaysToDateStr,
};
