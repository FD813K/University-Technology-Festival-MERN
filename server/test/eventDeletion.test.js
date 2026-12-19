const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Event = require('../src/models/Event');
const EventRegistration = require('../src/models/EventRegistration');
const EventEntry = require('../src/models/EventEntry');
const festivalService = require('../src/services/festivalService');

const controllerPath = require.resolve('../src/controllers/eventController');

function invoke(handler, eventId, userId) {
  return new Promise((resolve) => {
    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body });
      },
    };
    const next = (error) => resolve({
      statusCode: error.status || 500,
      body: { message: error.message },
    });
    Promise.resolve(handler({
      params: { id: eventId },
      user: { _id: userId },
    }, response, next)).catch(next);
  });
}

async function withDeleteController(event, hasRegistrations, operation) {
  const original = {
    findById: Event.findById,
    exists: EventRegistration.exists,
    entryExists: EventEntry.exists,
    requireFestival: festivalService.requireFestival,
    withFestivalMutationLock: festivalService.withFestivalMutationLock,
    controller: require.cache[controllerPath],
  };
  const context = {
    registrationQuery: null,
    deleteCount: 0,
    lockCount: 0,
    festivalCount: 0,
  };

  Event.findById = () => ({
    populate: async () => event,
  });
  EventRegistration.exists = async (query) => {
    context.registrationQuery = query;
    return hasRegistrations;
  };
  EventEntry.exists = async () => false;
  festivalService.requireFestival = async () => {
    context.festivalCount += 1;
    return {};
  };
  festivalService.withFestivalMutationLock = async (callback) => {
    context.lockCount += 1;
    return callback();
  };
  event.deleteOne = async () => {
    context.deleteCount += 1;
  };

  delete require.cache[controllerPath];
  try {
    const { remove } = require(controllerPath);
    return await operation(remove, context);
  } finally {
    Event.findById = original.findById;
    EventRegistration.exists = original.exists;
    EventEntry.exists = original.entryExists;
    festivalService.requireFestival = original.requireFestival;
    festivalService.withFestivalMutationLock = original.withFestivalMutationLock;
    delete require.cache[controllerPath];
    if (original.controller) require.cache[controllerPath] = original.controller;
  }
}

function makeEvent({ published = false, owns = true } = {}) {
  const ownerId = new mongoose.Types.ObjectId();
  return {
    _id: new mongoose.Types.ObjectId(),
    code: 'ROB404',
    published,
    organizer: { _id: ownerId },
    actorId: owns ? ownerId : new mongoose.Types.ObjectId(),
  };
}

test('organizers can delete their own unregistered draft under the festival lock', async () => {
  const event = makeEvent();
  await withDeleteController(event, false, async (remove, context) => {
    const response = await invoke(remove, event._id, event.actorId);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, {
      code: event.code,
      message: `Draft event ${event.code} deleted.`,
    });
    assert.deepEqual(context.registrationQuery, { event: event._id });
    assert.equal(context.deleteCount, 1);
    assert.equal(context.lockCount, 1);
    assert.equal(context.festivalCount, 1);
  });
});

test('published events cannot be deleted', async () => {
  const event = makeEvent({ published: true });
  await withDeleteController(event, false, async (remove, context) => {
    const response = await invoke(remove, event._id, event.actorId);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /Only draft events can be deleted/);
    assert.equal(context.registrationQuery, null);
    assert.equal(context.deleteCount, 0);
  });
});

test('drafts with participant registrations cannot be deleted', async () => {
  const event = makeEvent();
  await withDeleteController(event, true, async (remove, context) => {
    const response = await invoke(remove, event._id, event.actorId);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /participant registrations and cannot be deleted/);
    assert.equal(context.deleteCount, 0);
  });
});

test('organizers cannot delete another organizer’s event', async () => {
  const event = makeEvent({ owns: false });
  await withDeleteController(event, false, async (remove, context) => {
    const response = await invoke(remove, event._id, event.actorId);

    assert.equal(response.statusCode, 403);
    assert.match(response.body.message, /Only the owner/);
    assert.equal(context.registrationQuery, null);
    assert.equal(context.deleteCount, 0);
  });
});
