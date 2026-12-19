const test = require('node:test');
const assert = require('node:assert/strict');
const PaymentSubmission = require('../src/models/PaymentSubmission');
const Appeal = require('../src/models/Appeal');
const Venue = require('../src/models/Venue');
const { eventState } = require('../src/utils/states');
const { publicEventJSON } = require('../src/controllers/publicController');
const {
  roundHalfUp,
  chargeForFee,
  validSessionTime,
  qualifyHeadcount,
  displayScore,
} = require('../src/utils/task3Rules');

test('Task 3 charges use the strict midpoint and halves round up', () => {
  const opening = new Date('2026-12-18T10:00:00Z');
  const closing = new Date('2026-12-18T14:00:00Z');
  assert.deepEqual(
    chargeForFee(100, new Date('2026-12-18T11:59:59Z'), opening, closing),
    { discountPercent: 10, charge: 90 }
  );
  assert.deepEqual(
    chargeForFee(100, new Date('2026-12-18T12:00:00Z'), opening, closing),
    { discountPercent: 0, charge: 100 }
  );
  assert.equal(roundHalfUp(4.5), 5);
  assert.equal(roundHalfUp(0.9), 1);
});

test('Task 3 session times use half-hour boundaries and positive scheduled duration', () => {
  assert.equal(validSessionTime(new Date('2026-12-18T04:00:00Z')), true);
  assert.equal(validSessionTime(new Date('2026-12-18T04:30:00Z')), true);
  assert.equal(validSessionTime(new Date('2026-12-18T13:00:00Z')), true);
  assert.equal(validSessionTime(new Date('2026-12-18T04:15:00Z')), false);
  assert.equal(validSessionTime(new Date('2026-12-18T13:30:00Z')), false);
});

test('Task 3 qualification rounds required headcount up and display scores half-up', () => {
  assert.equal(qualifyHeadcount(2), 2);
  assert.equal(qualifyHeadcount(3), 3);
  assert.equal(qualifyHeadcount(4), 3);
  assert.equal(displayScore(72.345), '72.35');
});

test('Task 3 payment references and pending entry uniqueness are database constraints', () => {
  const referenceIndex = PaymentSubmission.schema.indexes().find(([fields, options]) =>
    fields.normalizedReference === 1 && options.unique === true
  );
  const pendingEntryIndex = PaymentSubmission.schema.indexes().find(([fields, options]) =>
    fields.entry === 1 &&
    options.unique === true &&
    options.partialFilterExpression?.status === 'pending'
  );
  assert.ok(referenceIndex);
  assert.ok(pendingEntryIndex);
});

test('Task 3 appeals allow only one criterion challenge per team and competition', () => {
  const appealIndex = Appeal.schema.indexes().find(([fields, options]) =>
    fields.event === 1 &&
    fields.entry === 1 &&
    options.unique === true
  );
  assert.ok(appealIndex);
});

test('Task 3 venue code and name are unique and seats are positive', () => {
  assert.ok(Venue.schema.indexes().some(([fields, options]) =>
    fields.code === 1 && options.unique === true
  ));
  assert.ok(Venue.schema.indexes().some(([fields, options]) =>
    fields.name === 1 && options.unique === true
  ));
  assert.equal(Venue.schema.path('seats').options.min, 1);
});

test('Task 3 canceled events remain public cancellation records', () => {
  const event = {
    published: true,
    canceledAt: new Date('2026-12-18T10:00:00Z'),
    opening: new Date('2026-12-18T09:00:00Z'),
    closing: new Date('2026-12-18T11:00:00Z'),
  };
  assert.equal(eventState(event, new Date('2026-12-18T10:30:00Z')), 'Canceled');
});

test('Task 3 unscheduled events never expose legacy venue fields as allocations', () => {
  const event = {
    _id: 'event-id',
    code: 'LIVE1',
    title: 'Live event',
    description: 'Live event description',
    format: 'Workshop',
    fee: 100,
    capacity: 10,
    opening: new Date('2026-12-18T04:00:00Z'),
    closing: new Date('2026-12-18T05:00:00Z'),
    eventDate: '2026-12-27',
    eventStartTime: '09:00',
    eventEndTime: '10:00',
    venue: 'Legacy Venue',
    scheduleStatus: 'unscheduled',
  };
  const publicEvent = publicEventJSON(event, new Date('2026-12-18T04:30:00Z'));
  assert.equal(publicEvent.scheduleStatus, 'unscheduled');
  assert.equal(publicEvent.venueName, null);
  assert.equal(publicEvent.scheduledDay, null);
  assert.equal(publicEvent.scheduledStart, null);
  assert.equal(publicEvent.scheduledEnd, null);
});
