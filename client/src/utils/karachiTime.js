const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;

function partsInKarachi(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
}

export function formatKarachiInput(value) {
  const parts = partsInKarachi(value);
  return parts
    ? `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
    : '';
}

export function karachiInputToISOString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const [datePart, timePart] = value.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  const timestamp = Date.UTC(year, month - 1, day, hour, minute) - KARACHI_OFFSET_MS;
  const roundTrip = new Date(timestamp + KARACHI_OFFSET_MS);
  if (
    roundTrip.getUTCFullYear() !== year ||
    roundTrip.getUTCMonth() !== month - 1 ||
    roundTrip.getUTCDate() !== day ||
    roundTrip.getUTCHours() !== hour ||
    roundTrip.getUTCMinutes() !== minute
  ) return null;
  return new Date(timestamp).toISOString();
}

export function formatKarachiDisplay(value) {
  const parts = partsInKarachi(value);
  if (!parts) return '';
  const month = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Karachi',
    month: 'short',
  }).format(new Date(value));
  return `${parts.day} ${month} ${parts.year}, ${parts.hour}:${parts.minute} PKT`;
}

export function formatKarachiTime(value) {
  const parts = partsInKarachi(value);
  return parts ? `${parts.hour}:${parts.minute} PKT` : 'Time unavailable';
}
