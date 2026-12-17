const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Event = require('../src/models/Event');

test('user validation normalizes email with Mongoose middleware', async () => {
  const user = new User({
    name: 'Test User',
    email: '  Test@Example.COM  ',
    passwordHash: 'test-hash',
    role: 'organizer',
  });

  await user.validate();
  assert.equal(user.email, 'test@example.com');
});

test('legacy organizer-pending records remain valid without participant-only profile fields', async () => {
  const user = new User({
    name: 'Organizer Applicant',
    email: 'organizer@example.com',
    passwordHash: 'test-hash',
    role: 'organizer_pending',
  });

  await user.validate();
  assert.equal(user.role, 'organizer_pending');
  assert.equal(user.division, undefined);
});

test('event validation rejects a closing time that is not after opening', async () => {
  const event = new Event({
    code: 'TEST1',
    title: 'Test Event',
    description: 'A test event',
    format: 'Workshop',
    capacity: 10,
    fee: 100,
    opening: new Date('2026-12-17T10:00:00.000Z'),
    closing: new Date('2026-12-17T10:00:00.000Z'),
    organizer: new mongoose.Types.ObjectId(),
  });

  await assert.rejects(event.validate(), /Opening time must precede closing time/);
});

test('legacy event documents remain valid without the separate occurrence fields', async () => {
  const event = new Event({
    code: 'LEGACY1',
    title: 'Legacy Event',
    description: 'An existing event without occurrence data',
    format: 'Workshop',
    capacity: 10,
    fee: 100,
    opening: new Date('2026-12-17T05:00:00.000Z'),
    closing: new Date('2026-12-17T06:00:00.000Z'),
    organizer: new mongoose.Types.ObjectId(),
  });

  await event.validate();
  assert.equal(event.eventDate, undefined);
});

test('event occurrence times must use minute precision and start before end', async () => {
  const event = new Event({
    code: 'SCHED1',
    title: 'Scheduled Event',
    description: 'An event with an occurrence schedule',
    format: 'Workshop',
    capacity: 10,
    fee: 100,
    opening: new Date('2026-12-17T05:00:00.000Z'),
    closing: new Date('2026-12-17T06:00:00.000Z'),
    eventDate: '2026-12-18',
    eventStartTime: '10:00',
    eventEndTime: '10:00:30',
    organizer: new mongoose.Types.ObjectId(),
  });

  await assert.rejects(event.validate(), /Event end time must be valid Pakistan time with one-minute precision/);
  event.eventEndTime = '10:00';
  await assert.rejects(event.validate(), /Event start time must precede event end time/);
});
