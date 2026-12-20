const test = require('node:test');
const assert = require('node:assert/strict');
const PaymentSubmission = require('../src/models/PaymentSubmission');
const Appeal = require('../src/models/Appeal');
const Venue = require('../src/models/Venue');
const Evaluation = require('../src/models/Evaluation');
const IdempotencyRecord = require('../src/models/IdempotencyRecord');
const { eventState } = require('../src/utils/states');
const { publicEventJSON } = require('../src/controllers/publicController');
const { errorHandler } = require('../src/middleware/errorHandler');
const { validateOptionalEventOccurrence } = require('../src/utils/eventValidation');
const { safeAuditValue } = require('../src/services/auditService');
const { executeIdempotent, hashRequest } = require('../src/services/idempotencyService');
const { scheduleNotificationDedupeKey } = require('../src/services/scheduleService');
const {
  compareRankings,
  sameScores,
  validateScores,
  validateDraftScores,
} = require('../src/services/judgingService');
const { chooseRegistrationStatus } = require('../src/services/registrationService');
const {
  roundHalfUp,
  chargeForFee,
  validSessionTime,
  sessionOnFestivalDay,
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
  assert.equal(validSessionTime(new Date('2026-12-18T19:00:00Z')), false);
});

test('Task 3 sessions must start and end on the selected festival day', () => {
  assert.equal(
    sessionOnFestivalDay(
      new Date('2026-12-27T04:00:00Z'),
      new Date('2026-12-27T05:00:00Z'),
      '2026-12-27'
    ),
    true
  );
  assert.equal(
    sessionOnFestivalDay(
      new Date('2026-12-26T04:00:00Z'),
      new Date('2026-12-27T05:00:00Z'),
      '2026-12-27'
    ),
    false
  );
});

test('Task 3 event occurrence fields are optional until a structured allocation is created', () => {
  const festivalDates = ['2026-12-27', '2026-12-28', '2026-12-29'];
  assert.deepEqual(validateOptionalEventOccurrence('', '', '', festivalDates), []);
  assert.deepEqual(validateOptionalEventOccurrence(undefined, undefined, undefined, festivalDates), []);
  assert.ok(validateOptionalEventOccurrence(20261227, '', '', festivalDates).length > 0);
  assert.ok(validateOptionalEventOccurrence('2026-12-27', '', '', festivalDates).length > 0);
  assert.deepEqual(
    validateOptionalEventOccurrence('2026-12-27', '09:00', '10:00', festivalDates),
    []
  );
});

test('Task 3 qualification rounds required headcount up and display scores half-up', () => {
  assert.equal(qualifyHeadcount(2), 2);
  assert.equal(qualifyHeadcount(3), 3);
  assert.equal(qualifyHeadcount(4), 3);
  assert.equal(displayScore(72.345), '72.35');
});

test('Task 3 schedule notification keys are unique per allocation version', () => {
  const firstMove = scheduleNotificationDedupeKey('allocation', 1, 'entry', 'participant');
  const retry = scheduleNotificationDedupeKey('allocation', 1, 'entry', 'participant');
  const nextMove = scheduleNotificationDedupeKey('allocation', 2, 'entry', 'participant');
  assert.equal(firstMove, retry);
  assert.notEqual(firstMove, nextMove);
});

test('Task 3 judge scores require explicit whole-number values and retries can be recognized', () => {
  const valid = { design: 0, execution: 50, impact: 100 };
  assert.deepEqual(validateScores(valid), valid);
  for (const invalid of ['', null, false, undefined, 1.5, -1, 101]) {
    assert.throws(
      () => validateScores({ design: invalid, execution: 50, impact: 100 }),
      (error) => error.status === 400
    );
  }
  assert.equal(sameScores({ ...valid, author: 'judge', submittedAt: new Date() }, valid), true);
  assert.equal(sameScores({ ...valid, impact: 99 }, valid), false);
  assert.equal(sameScores(null, valid), false);
});

test('evaluation drafts accept partial scores while submitted versions require every criterion', async () => {
  const user = '1123456789abcdef01234567';
  const event = '2123456789abcdef01234567';
  const entry = '3123456789abcdef01234567';
  const partialDraft = new Evaluation({
    event,
    entry,
    judge: user,
    draft: { design: 80, author: user, submittedAt: new Date() },
  });
  await assert.doesNotReject(partialDraft.validate());

  const incompleteSubmission = new Evaluation({
    event,
    entry,
    judge: user,
    current: { design: 80, execution: 70, author: user, submittedAt: new Date() },
  });
  await assert.rejects(incompleteSubmission.validate());
});

test('audit snapshots omit secret-like fields recursively', () => {
  assert.deepEqual(
    safeAuditValue({
      action: 'payment_submitted',
      passwordHash: 'secret',
      nested: { accessToken: 'secret', safeValue: 3 },
    }),
    { action: 'payment_submitted', nested: { safeValue: 3 } }
  );
});

test('judge drafts may be incomplete but supplied scores remain validated', () => {
  assert.deepEqual(validateDraftScores({}), {});
  assert.deepEqual(validateDraftScores({ design: 80 }), { design: 80 });
  assert.throws(
    () => validateDraftScores({ impact: 100.5 }),
    (error) => error.status === 400
  );
  assert.throws(
    () => validateDraftScores({ execution: null }),
    (error) => error.status === 400
  );
});

test('registration rejects schedule conflicts only when a place is available', () => {
  const conflict = [{ type: 'participant', eventCode: 'OTHER' }];
  assert.throws(
    () => chooseRegistrationStatus({
      occupancy: 0,
      capacity: 1,
      conflicts: conflict,
      allowanceExceeded: false,
    }),
    (error) => error.status === 409 && error.conflicts === conflict
  );
  assert.equal(chooseRegistrationStatus({
    occupancy: 1,
    capacity: 1,
    conflicts: conflict,
    allowanceExceeded: true,
  }), 'waiting');
  assert.equal(chooseRegistrationStatus({
    occupancy: 0,
    capacity: 1,
    conflicts: [],
    allowanceExceeded: false,
  }), 'confirmed');
  assert.throws(
    () => chooseRegistrationStatus({
      occupancy: 0,
      capacity: 1,
      conflicts: [],
      allowanceExceeded: true,
    }),
    (error) => error.status === 409
  );
});

test('Task 3 ranking ties use original creation order when festival timestamps match', () => {
  const earlier = {
    entryId: 'earlier-entry',
    total: 80,
    impact: 90,
    submittedAt: new Date('2026-12-27T04:00:00.000Z'),
  };
  const later = {
    entryId: 'later-entry',
    total: 80,
    impact: 90,
    submittedAt: new Date('2026-12-27T04:00:00.000Z'),
  };
  const createdAtByEntryId = new Map([
    ['earlier-entry', new Date('2026-12-19T10:00:00.000Z')],
    ['later-entry', new Date('2026-12-19T10:01:00.000Z')],
  ]);
  assert.ok(compareRankings(earlier, later, createdAtByEntryId) < 0);
  assert.ok(compareRankings(later, earlier, createdAtByEntryId) > 0);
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

test('Task 3 conflict responses expose affected records without roster details', () => {
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  errorHandler({
    status: 409,
    message: 'The requested session conflicts.',
    conflicts: [{
      type: 'venue',
      allocationId: 'allocation-id',
      eventId: 'event-id',
      eventCode: 'LIVE1',
    }],
  }, {}, response, () => {});
  assert.equal(response.statusCode, 409);
  assert.deepEqual(response.body.conflicts, [{
    type: 'venue',
    allocationId: 'allocation-id',
    eventId: 'event-id',
    eventCode: 'LIVE1',
  }]);
  assert.equal(JSON.stringify(response.body).includes('members'), false);
});

test('Task 3 idempotency returns one recorded outcome and rejects reused operation keys', async () => {
  const originalFindOne = IdempotencyRecord.findOne;
  const originalCreate = IdempotencyRecord.create;
  const request = { entryId: 'entry-id', normalizedReference: 'ref-123' };
  const existing = {
    operation: 'schedule_allocate',
    requestHash: hashRequest(request),
    response: { allocationId: 'allocation-id' },
  };
  try {
    IdempotencyRecord.findOne = () => ({
      session: async () => existing,
    });
    IdempotencyRecord.create = async () => {
      throw new Error('Existing idempotency outcome must not be rewritten.');
    };
    const result = await executeIdempotent({
      key: 'schedule-key',
      operation: 'schedule_allocate',
      request,
      run: async () => {
        throw new Error('Run must not execute for an existing outcome.');
      },
    });
    assert.deepEqual(result, existing.response);
    await assert.rejects(
      executeIdempotent({
        key: 'schedule-key',
        operation: 'payment_submit',
        request,
        run: async () => ({}),
      }),
      (error) => error.status === 409
    );
    await assert.rejects(
      executeIdempotent({
        key: 'schedule-key',
        operation: 'schedule_allocate',
        request: { ...request, entryId: 'other-entry' },
        run: async () => ({}),
      }),
      (error) => error.status === 409
    );

    IdempotencyRecord.findOne = () => ({
      session: async () => ({ operation: 'schedule_allocate', response: {} }),
    });
    await assert.rejects(
      executeIdempotent({
        key: 'legacy-key',
        operation: 'schedule_allocate',
        request,
        run: async () => ({}),
      }),
      (error) => error.status === 409
    );
    const legacyResponse = { allocation: { version: 1 } };
    IdempotencyRecord.findOne = () => ({
      session: async () => ({
        operation: 'schedule_allocate',
        response: legacyResponse,
      }),
    });
    const replayedLegacy = await executeIdempotent({
      key: 'matching-legacy-key',
      operation: 'schedule_allocate',
      request,
      matchesLegacyResponse: (response) => response.allocation.version === 1,
      run: async () => assert.fail('matching legacy response should be replayed'),
    });
    assert.equal(replayedLegacy, legacyResponse);

    let stored;
    IdempotencyRecord.findOne = () => ({
      session: async () => null,
    });
    IdempotencyRecord.create = async ([record]) => {
      stored = record;
    };
    const newResult = await executeIdempotent({
      key: 'new-key',
      operation: 'payment_submit',
      request,
      run: async () => ({ paymentId: 'payment-id' }),
    });
    assert.deepEqual(newResult, { paymentId: 'payment-id' });
    assert.equal(stored.requestHash, hashRequest(request));
  } finally {
    IdempotencyRecord.findOne = originalFindOne;
    IdempotencyRecord.create = originalCreate;
  }
});
