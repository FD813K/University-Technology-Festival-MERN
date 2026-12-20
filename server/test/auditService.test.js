const test = require('node:test');
const assert = require('node:assert/strict');
const AuditLog = require('../src/models/AuditLog');
const Event = require('../src/models/Event');
const User = require('../src/models/User');
const auditService = require('../src/services/auditService');

const originalFind = AuditLog.find;
const originalCountDocuments = AuditLog.countDocuments;
const originalFindOne = Event.findOne;
const originalUserFind = User.find;

test('administrator audit listing applies filters and paginates safely', async () => {
  const eventId = '0123456789abcdef01234567';
  const actorId = '1123456789abcdef01234567';
  let auditFilter;
  Event.findOne = () => ({
    select() { return this; },
    lean: async () => ({ _id: eventId }),
  });
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: actorId }],
  });
  AuditLog.find = (filter) => {
    auditFilter = filter;
    return {
      populate() { return this; },
      sort() { return this; },
      skip(value) { assert.equal(value, 25); return this; },
      limit(value) { assert.equal(value, 25); return this; },
      lean: async () => [{
        _id: '2123456789abcdef01234567',
        event: { code: 'CP606', title: 'Competition' },
        actor: { name: 'Admin' },
        actorRole: 'admin',
        action: 'payment_verified',
        festivalTime: new Date('2026-12-27T04:00:00Z'),
        entityType: 'PaymentSubmission',
        before: { status: 'pending' },
        after: { status: 'verified', accessToken: 'must not appear' },
      }],
    };
  };
  AuditLog.countDocuments = async () => 51;

  try {
    const result = await auditService.listAudit({
      event: 'CP606',
      action: 'payment_verified',
      actor: actorId,
      from: '2026-12-27T00:00:00.000Z',
      to: '2026-12-28T00:00:00.000Z',
      page: '2',
      limit: '25',
    });
    assert.deepEqual(
      auditFilter.$and[0].$or.map((item) => item.eventCode || String(item.event)),
      ['CP606', eventId]
    );
    assert.equal(auditFilter.action, 'payment_verified');
    assert.equal(String(auditFilter.actor), actorId);
    assert.equal(auditFilter.festivalTime.$gte.toISOString(), '2026-12-27T00:00:00.000Z');
    assert.equal(auditFilter.festivalTime.$lte.toISOString(), '2026-12-28T00:00:00.000Z');
    assert.deepEqual(result.pagination, { page: 2, limit: 25, total: 51, pages: 3 });
    assert.equal(result.auditRecords[0].eventCode, 'CP606');
    assert.deepEqual(result.auditRecords[0].after, { status: 'verified' });
  } finally {
    AuditLog.find = originalFind;
    AuditLog.countDocuments = originalCountDocuments;
    Event.findOne = originalFindOne;
    User.find = originalUserFind;
  }
});

test('system audit records are displayed as System and invalid ranges are rejected', async () => {
  const result = auditService.serializeAuditRecord({
    _id: '0123456789abcdef01234567',
    actor: null,
    actorRole: 'System',
    action: 'event_closed',
    festivalTime: new Date('2026-12-27T04:00:00Z'),
    entityType: 'Event',
  });
  assert.equal(result.actor, 'System');
  await assert.rejects(
    auditService.listAudit({ from: '2026-12-28T00:00:00Z', to: '2026-12-27T00:00:00Z' }),
    (error) => error.status === 400
  );
});

test.after(() => {
  AuditLog.find = originalFind;
  AuditLog.countDocuments = originalCountDocuments;
  Event.findOne = originalFindOne;
  User.find = originalUserFind;
});
