const test = require('node:test');
const assert = require('node:assert/strict');
const festivalService = require('../src/services/festivalService');
const Event = require('../src/models/Event');
const IdempotencyRecord = require('../src/models/IdempotencyRecord');

const originalTransaction = festivalService.withFestivalTransaction;
const originalFindEvent = Event.findOne;
const originalFindIdempotencyRecord = IdempotencyRecord.findOne;
let idempotencyLookups = 0;

festivalService.withFestivalTransaction = async (operation) => operation({});
const scheduleService = require('../src/services/scheduleService');

test('schedule retries verify event ownership before reading cached idempotency results', async () => {
  Event.findOne = () => ({
    session: async () => null,
  });
  IdempotencyRecord.findOne = () => {
    idempotencyLookups += 1;
    return { session: async () => null };
  };

  await assert.rejects(
    scheduleService.allocateEvent({
      eventId: '0123456789abcdef01234567',
      user: { _id: '1123456789abcdef01234567' },
      venueId: '2123456789abcdef01234567',
      day: '2026-12-27',
      start: '2026-12-27T04:00:00.000Z',
      end: '2026-12-27T05:00:00.000Z',
      expectedVersion: 1,
      idempotencyKey: 'known-schedule-key',
    }),
    (error) => error.status === 404
  );
  assert.equal(idempotencyLookups, 0);
});

test.after(() => {
  festivalService.withFestivalTransaction = originalTransaction;
  Event.findOne = originalFindEvent;
  IdempotencyRecord.findOne = originalFindIdempotencyRecord;
});
