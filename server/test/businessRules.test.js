const test = require('node:test');
const assert = require('node:assert/strict');
const {
  karachiToInstant,
  isValidKarachiDate,
  formatKarachiDateTime,
  formatKarachiDate,
  addDaysToDateStr,
  hasMinutePrecision,
} = require('../src/utils/time');
const { eventState, sortCatalog } = require('../src/utils/states');
const {
  isValidEventCode,
  parseWholeNumberInRange,
  validateEventOccurrence,
} = require('../src/utils/eventValidation');
const {
  validateEventWindow,
  validateRegistrationClosing,
  festivalDateChangeViolation,
  competitionWindowCapViolation,
} = require('../src/utils/festivalRules');

function instant(value) {
  const parsed = karachiToInstant(value);
  assert.ok(parsed, `Expected valid Pakistan-time date: ${value}`);
  return parsed;
}

test('Pakistan-time conversion uses UTC+05:00 and round-trips to minute precision', () => {
  const parsed = instant('2026-12-17T14:08');
  assert.equal(parsed.toISOString(), '2026-12-17T09:08:00.000Z');
  assert.equal(formatKarachiDateTime(parsed), '2026-12-17T14:08');
  assert.equal(formatKarachiDate(parsed), '2026-12-17');
  assert.equal(hasMinutePrecision(parsed), true);
});

test('Pakistan-time parsing rejects malformed and impossible calendar values', () => {
  for (const value of [
    '2026-02-29T10:00',
    '2026-13-01T10:00',
    '2026-12-17T24:00',
    '2026-12-17T10:60',
    '2026-12-17T10:00:30',
    '17-12-2026T10:00',
    '',
    null,
  ]) {
    assert.equal(karachiToInstant(value), null, `Should reject ${String(value)}`);
  }
});

test('calendar date validation and date addition handle leap years and year boundaries', () => {
  assert.equal(isValidKarachiDate('2028-02-29'), '2028-02-29');
  assert.equal(isValidKarachiDate('2027-02-29'), null);
  assert.equal(addDaysToDateStr('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToDateStr('2028-02-28', 1), '2028-02-29');
});

test('event state boundaries are Upcoming before opening, Open at opening, Closed at closing', () => {
  const open = instant('2026-12-17T10:00');
  const close = instant('2026-12-17T11:00');
  const item = { published: true, opening: open, closing: close };
  assert.equal(eventState({ ...item, published: false }, instant('2026-12-17T10:30')), 'Draft');
  assert.equal(eventState(item, instant('2026-12-17T09:59')), 'Upcoming');
  assert.equal(eventState(item, open), 'Open');
  assert.equal(eventState(item, new Date(close.getTime() - 1)), 'Open');
  assert.equal(eventState(item, close), 'Closed');
});

test('default catalog groups Upcoming, Open, Closed then closing time and text code', () => {
  const clock = instant('2026-12-17T12:00');
  const items = [
    { code: 'Z9', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T18:00'), fee: 10 },
    { code: 'B2', published: true, opening: instant('2026-12-17T10:00'), closing: instant('2026-12-17T15:00'), fee: 20 },
    { code: 'A10', published: true, opening: instant('2026-12-17T13:00'), closing: instant('2026-12-17T17:00'), fee: 30 },
    { code: 'A2', published: true, opening: instant('2026-12-17T13:00'), closing: instant('2026-12-17T17:00'), fee: 40 },
    { code: 'C3', published: true, opening: instant('2026-12-17T09:00'), closing: instant('2026-12-17T12:00'), fee: 50 },
  ];
  const sorted = sortCatalog(items, { clock });
  assert.deepEqual(sorted.map((item) => item.code), ['A10', 'A2', 'B2', 'Z9', 'C3']);
});

test('explicit fee sort replaces state grouping; ties always use code ascending', () => {
  const clock = instant('2026-12-17T12:00');
  const items = [
    { code: 'Z9', published: true, opening: instant('2026-12-17T13:00'), closing: instant('2026-12-17T18:00'), fee: 100 },
    { code: 'B2', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T10:00'), fee: 300 },
    { code: 'A2', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T11:00'), fee: 300 },
    { code: 'C1', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T11:00'), fee: 100 },
  ];
  assert.deepEqual(sortCatalog(items, { sort: 'fee', order: 'desc', clock }).map((e) => e.code), ['A2', 'B2', 'C1', 'Z9']);
  assert.deepEqual(sortCatalog(items, { sort: 'fee', order: 'asc', clock }).map((e) => e.code), ['C1', 'Z9', 'A2', 'B2']);
});

test('registration closing must be strictly before midnight on the first festival date', () => {
  assert.deepEqual(validateRegistrationClosing(instant('2026-12-17T23:59'), '2026-12-18'), []);
  for (const date of ['2026-12-18T00:00', '2026-12-18T23:59', '2026-12-19T23:59']) {
    assert.ok(
      validateRegistrationClosing(instant(date), '2026-12-18').some((message) => message.includes('strictly before')),
      `Closing at ${date} must be rejected`
    );
  }
});

test('changing the festival date rejects existing event closings or occurrence dates it invalidates', () => {
  const validEvent = {
    code: 'OK1',
    closing: instant('2026-12-17T23:59'),
    eventDate: '2026-12-18',
  };
  assert.equal(festivalDateChangeViolation([validEvent], '2026-12-18'), null);
  assert.match(
    festivalDateChangeViolation([{ ...validEvent, closing: instant('2026-12-18T00:00') }], '2026-12-18'),
    /invalidate event OK1/
  );
  assert.match(
    festivalDateChangeViolation([validEvent], '2026-12-19'),
    /invalidate event OK1/
  );
});

test('event windows still require opening strictly before closing', () => {
  assert.deepEqual(validateEventWindow(instant('2026-12-18T10:00'), instant('2026-12-18T11:00')), []);
  assert.ok(validateEventWindow(instant('2026-12-20T11:00'), instant('2026-12-20T10:00')).some((m) => m.includes('Opening time')));
});

test('event occurrence dates are limited to the festival days and times use minute precision', () => {
  const dates = ['2026-12-18', '2026-12-19', '2026-12-20'];
  for (const date of dates) {
    assert.deepEqual(validateEventOccurrence(date, '09:01', '10:59', dates), []);
  }
  assert.ok(validateEventOccurrence('2026-12-21', '09:01', '10:59', dates).some((m) => m.includes('festival dates')));
  assert.ok(validateEventOccurrence('2026-02-30', '09:01', '10:59', dates).some((m) => m.includes('valid calendar date')));
  assert.ok(validateEventOccurrence('2026-12-19', '10:00', '10:00', dates).some((m) => m.includes('precede')));
  assert.ok(validateEventOccurrence('2026-12-19', '09:00:30', '10:00', dates).some((m) => m.includes('one-minute precision')));
});

test('two same-fee competition windows may overlap, but a third is rejected', () => {
  const peers = [
    { opening: instant('2026-12-20T10:00'), closing: instant('2026-12-20T12:00') },
    { opening: instant('2026-12-20T11:00'), closing: instant('2026-12-20T13:00') },
  ];
  const two = { opening: instant('2026-12-20T11:30'), closing: instant('2026-12-20T14:00') };
  assert.equal(competitionWindowCapViolation(peers.slice(0, 1), two), null);
  assert.match(competitionWindowCapViolation(peers, two), /at most two/);
});

test('half-open intervals allow a new competition to start exactly when another closes', () => {
  const peers = [
    { opening: instant('2026-12-20T10:00'), closing: instant('2026-12-20T12:00') },
    { opening: instant('2026-12-20T10:30'), closing: instant('2026-12-20T12:00') },
  ];
  const next = { opening: instant('2026-12-20T12:00'), closing: instant('2026-12-20T13:00') };
  assert.equal(competitionWindowCapViolation(peers, next), null);
});

test('nested windows and simultaneous openings enforce peak concurrency', () => {
  const nested = [
    { opening: instant('2026-12-20T09:00'), closing: instant('2026-12-20T18:00') },
    { opening: instant('2026-12-20T10:00'), closing: instant('2026-12-20T17:00') },
  ];
  assert.match(
    competitionWindowCapViolation(nested, { opening: instant('2026-12-20T11:00'), closing: instant('2026-12-20T12:00') }),
    /at most two/
  );
  assert.equal(
    competitionWindowCapViolation([], { opening: instant('2026-12-20T10:00'), closing: instant('2026-12-20T10:00') })?.includes('valid opening time'),
    true
  );
});

test('interval cap implementation matches a brute-force oracle over deterministic random schedules', () => {
  let seed = 0xC336;
  const random = (max) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };
  const base = instant('2026-12-20T00:00').getTime();
  const minute = 60_000;

  for (let trial = 0; trial < 500; trial += 1) {
    const windows = Array.from({ length: 2 + random(18) }, () => {
      const start = random(600);
      const length = 1 + random(180);
      return { opening: new Date(base + start * minute), closing: new Date(base + (start + length) * minute) };
    });
    const candidate = windows.pop();
    const peers = windows;
    const boundaries = [...peers, candidate].map((w) => w.opening.getTime());
    const maxActive = Math.max(...boundaries.map((time) =>
      [...peers, candidate].filter((w) => w.opening.getTime() <= time && time < w.closing.getTime()).length
    ));
    const expectedViolation = maxActive > 2;
    const actualViolation = Boolean(competitionWindowCapViolation(peers, candidate));
    assert.equal(actualViolation, expectedViolation, `random schedule trial ${trial}`);
  }
});

test('large interval sweep remains correct with thousands of windows', () => {
  const base = instant('2026-12-20T00:00').getTime();
  const windows = Array.from({ length: 10000 }, (_, index) => ({
    opening: new Date(base + index * 10 * 60_000),
    closing: new Date(base + (index * 10 + 5) * 60_000),
  }));
  const candidate = { opening: new Date(base + 100_000 * 60_000), closing: new Date(base + 100_005 * 60_000) };
  assert.equal(competitionWindowCapViolation(windows, candidate), null);
});


test('event codes accept only uppercase English letters and digits', () => {
  for (const valid of ['A', 'ABC123', '2026', 'ROBOTICS9']) assert.equal(isValidEventCode(valid), true);
  for (const invalid of ['abc', 'AbC1', 'A-1', 'A_1', 'A 1', '', ' ', null, 123]) {
    assert.equal(isValidEventCode(invalid), false, `Should reject ${String(invalid)}`);
  }
  assert.equal(isValidEventCode(' ABC123 '), true, 'surrounding whitespace is trimmed');
});

test('capacity boundaries and whole-number constraints', () => {
  assert.equal(parseWholeNumberInRange(1, 1, 24), 1);
  assert.equal(parseWholeNumberInRange('24', 1, 24), 24);
  for (const invalid of [undefined, null, '', ' ', 0, 25, -1, 1.5, '1.5', 'not-a-number', '0x10', '1e1', false, [], Infinity]) {
    assert.equal(parseWholeNumberInRange(invalid, 1, 24), null, `Should reject ${String(invalid)}`);
  }
});

test('entry fee accepts inclusive PKR 0–5,500 boundaries and rejects blanks/fractions', () => {
  assert.equal(parseWholeNumberInRange(0, 0, 5500), 0);
  assert.equal(parseWholeNumberInRange('5500', 0, 5500), 5500);
  for (const invalid of [undefined, null, '', ' ', -1, 5501, 0.5, '2.75', 'invalid', '0x10', '1e1', false, [], Infinity]) {
    assert.equal(parseWholeNumberInRange(invalid, 0, 5500), null, `Should reject ${String(invalid)}`);
  }
});

test('explicit closing-time sort asc/desc replaces state grouping and keeps text-code ties ascending', () => {
  const clock = instant('2026-12-17T12:00');
  const items = [
    { code: 'Z9', published: true, opening: instant('2026-12-17T13:00'), closing: instant('2026-12-17T18:00'), fee: 100 },
    { code: 'A10', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T11:00'), fee: 200 },
    { code: 'A2', published: true, opening: instant('2026-12-17T08:00'), closing: instant('2026-12-17T11:00'), fee: 300 },
    { code: 'B1', published: true, opening: instant('2026-12-17T13:00'), closing: instant('2026-12-17T16:00'), fee: 400 },
  ];
  assert.deepEqual(sortCatalog(items, { sort: 'closing', order: 'asc', clock }).map((e) => e.code), ['A10', 'A2', 'B1', 'Z9']);
  assert.deepEqual(sortCatalog(items, { sort: 'closing', order: 'desc', clock }).map((e) => e.code), ['Z9', 'B1', 'A10', 'A2']);
});
