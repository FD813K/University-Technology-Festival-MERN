const test = require('node:test');
const assert = require('node:assert/strict');
const { registrationError } = require('../src/utils/registrationRules');

const opening = new Date('2026-12-17T10:00:00.000Z');
const closing = new Date('2026-12-17T11:00:00.000Z');
const openEvent = { published: true, opening, closing, capacity: 2 };

test('registration is allowed only while an event is open and has remaining capacity', () => {
  assert.equal(registrationError(openEvent, opening, 0), null);
  assert.equal(registrationError(openEvent, opening, 1), null);
  assert.equal(registrationError(openEvent, opening, 2), 'This event is full.');
});

test('registration rejects upcoming, closed, and unpublished events', () => {
  assert.match(registrationError(openEvent, new Date(opening.getTime() - 1), 0), /event is Upcoming/);
  assert.match(registrationError(openEvent, closing, 0), /event is Closed/);
  assert.match(
    registrationError({ ...openEvent, published: false }, opening, 0),
    /event is Draft/
  );
});
