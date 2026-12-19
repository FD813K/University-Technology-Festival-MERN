const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Event = require('../src/models/Event');
const EventEntry = require('../src/models/EventEntry');
const EventRegistration = require('../src/models/EventRegistration');
const EntryMember = require('../src/models/EntryMember');
const Notification = require('../src/models/Notification');
const festivalService = require('../src/services/festivalService');
const closingService = require('../src/services/closingService');
const entryService = require('../src/services/entryService');

test('an exact duplicate returns the active entry without writes or a registration transaction', async () => {
  const methods = [
    [Event, 'findOne'],
    [EventEntry, 'findOne'],
    [EventEntry, 'create'],
    [EventRegistration, 'findOne'],
    [EntryMember, 'insertMany'],
    [Notification, 'insertMany'],
    [festivalService, 'requireFestival'],
    [festivalService, 'withFestivalTransaction'],
    [closingService, 'processDueClosings'],
    [entryService, 'countConfirmedForEvent'],
    [entryService, 'countWaitingForEvent'],
  ];
  const originals = methods.map(([object, name]) => [object, name, object[name]]);
  const existingEntry = {
    _id: new mongoose.Types.ObjectId(),
    status: 'confirmed',
    submittedAt: new Date('2026-12-01T10:00:00Z'),
  };
  const event = {
    _id: new mongoose.Types.ObjectId(),
    code: 'UI505',
    format: 'Workshop',
    capacity: 10,
  };
  const participant = { _id: new mongoose.Types.ObjectId() };
  let writeCalls = 0;
  let transactionCalls = 0;

  try {
    Event.findOne = async () => event;
    EventEntry.findOne = async () => existingEntry;
    EventEntry.create = async () => { writeCalls += 1; };
    EventRegistration.findOne = async () => null;
    EntryMember.insertMany = async () => { writeCalls += 1; };
    Notification.insertMany = async () => { writeCalls += 1; };
    festivalService.requireFestival = async () => ({ clock: new Date() });
    festivalService.withFestivalTransaction = async () => {
      transactionCalls += 1;
      throw new Error('Duplicate request must not start a registration transaction.');
    };
    closingService.processDueClosings = async () => 0;
    entryService.countConfirmedForEvent = async () => 3;
    entryService.countWaitingForEvent = async () => 2;

    delete require.cache[require.resolve('../src/services/registrationService')];
    const { submitEntry } = require('../src/services/registrationService');
    const result = await submitEntry({ eventCode: event.code, participant });

    assert.equal(result.entry, existingEntry);
    assert.equal(result.duplicate, true);
    assert.equal(result.status, 'confirmed');
    assert.equal(result.registeredCount, 3);
    assert.equal(result.vacancies, 7);
    assert.equal(result.queueSize, 2);
    assert.equal(writeCalls, 0);
    assert.equal(transactionCalls, 0);
  } finally {
    for (const [object, name, original] of originals) object[name] = original;
    delete require.cache[require.resolve('../src/services/registrationService')];
  }
});
