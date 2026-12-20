const test = require('node:test');
const assert = require('node:assert/strict');
const festivalService = require('../src/services/festivalService');
const Festival = require('../src/models/Festival');
const Event = require('../src/models/Event');
const EventEntry = require('../src/models/EventEntry');
const EntryInvoice = require('../src/models/EntryInvoice');
const PaymentSubmission = require('../src/models/PaymentSubmission');
const IdempotencyRecord = require('../src/models/IdempotencyRecord');
const { hashRequest } = require('../src/services/idempotencyService');

const originalTransaction = festivalService.withFestivalTransaction;
const originalFindFestival = Festival.findOneAndUpdate;
const originalFindEvent = Event.findById;
const originalFindEntry = EventEntry.findById;
const originalFindInvoice = EntryInvoice.findOne;
const originalCreateInvoice = EntryInvoice.create;
const originalFindPayment = PaymentSubmission.findOne;
const originalFindIdempotencyRecord = IdempotencyRecord.findOne;

festivalService.withFestivalTransaction = async (operation) => operation({});
const paymentService = require('../src/services/paymentService');

test('payment retry returns its cached result after the invoice is settled', async () => {
  const entryId = '0123456789abcdef01234567';
  const participantId = '1123456789abcdef01234567';
  const eventId = '2123456789abcdef01234567';
  const invoice = { _id: 'invoice-id', status: 'settled', balance: 0 };
  const cachedResponse = {
    invoice: { _id: 'invoice-id', balance: 100 },
    payment: { _id: 'payment-id' },
    duplicate: false,
  };

  Festival.findOneAndUpdate = () => Promise.resolve({
    title: 'Local test festival',
    firstDate: '2026-12-27',
    clock: new Date('2026-12-18T04:00:00.000Z'),
  });
  EventEntry.findById = () => ({ session: async () => ({
    _id: entryId,
    event: eventId,
    kind: 'workshop',
    participant: participantId,
    status: 'confirmed',
  }) });
  Event.findById = () => ({ session: async () => ({ _id: eventId }) });
  EntryInvoice.findOne = () => ({ session: async () => invoice });
  IdempotencyRecord.findOne = () => ({
    session: async () => ({
      operation: 'payment_submit',
      requestHash: hashRequest({
        entryId,
        participantId,
        normalizedReference: 'ref-123',
      }),
      response: cachedResponse,
    }),
  });
  PaymentSubmission.findOne = () => {
    throw new Error('A cached retry must not run the payment submission again.');
  };

  const result = await paymentService.submitPayment({
    entryId,
    user: { _id: participantId },
    reference: ' REF-123 ',
    idempotencyKey: 'payment-key',
  });
  assert.equal(result, cachedResponse);
});

test('invoice creation uses immutable entry fee and actual confirmation time', async () => {
  const confirmedAt = new Date('2026-12-18T11:59:00.000Z');
  let created;
  EntryInvoice.findOne = () => ({ session: async () => null });
  EntryInvoice.create = async ([values]) => {
    created = values;
    return [values];
  };
  try {
    await paymentService.ensureInvoice({
      _id: '3123456789abcdef01234567',
      status: 'confirmed',
      eventFeeSnapshot: 100,
      submittedAt: new Date('2026-12-18T10:00:00.000Z'),
      confirmedAt,
    }, {
      _id: '2123456789abcdef01234567',
      code: 'CP606',
      fee: 1000,
      opening: new Date('2026-12-18T10:00:00.000Z'),
      closing: new Date('2026-12-18T14:00:00.000Z'),
    }, {});
    assert.equal(created.originalFee, 100);
    assert.equal(created.originalConfirmationAt, confirmedAt);
    assert.equal(created.discountPercent, 10);
    assert.equal(created.charge, 90);
  } finally {
    EntryInvoice.findOne = originalFindInvoice;
    EntryInvoice.create = originalCreateInvoice;
  }
});

test('invoice creation refuses to invent missing historical financial snapshots', async () => {
  let created = false;
  EntryInvoice.findOne = () => ({ session: async () => null });
  EntryInvoice.create = async () => {
    created = true;
    return [];
  };
  try {
    await assert.rejects(
      paymentService.ensureInvoice({
        _id: '3123456789abcdef01234567',
        status: 'confirmed',
        submittedAt: new Date('2026-12-18T10:00:00.000Z'),
      }, {
        _id: '2123456789abcdef01234567',
        code: 'CP606',
        fee: 1000,
        opening: new Date('2026-12-18T10:00:00.000Z'),
        closing: new Date('2026-12-18T14:00:00.000Z'),
      }, {}),
      (error) => error.status === 409
    );
    assert.equal(created, false);
  } finally {
    EntryInvoice.findOne = originalFindInvoice;
    EntryInvoice.create = originalCreateInvoice;
  }
});

test.after(() => {
  festivalService.withFestivalTransaction = originalTransaction;
  Festival.findOneAndUpdate = originalFindFestival;
  Event.findById = originalFindEvent;
  EventEntry.findById = originalFindEntry;
  EntryInvoice.findOne = originalFindInvoice;
  EntryInvoice.create = originalCreateInvoice;
  PaymentSubmission.findOne = originalFindPayment;
  IdempotencyRecord.findOne = originalFindIdempotencyRecord;
});
