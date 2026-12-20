const test = require('node:test');
const assert = require('node:assert/strict');
const festivalService = require('../src/services/festivalService');
const auditService = require('../src/services/auditService');
const Event = require('../src/models/Event');
const RankingVersion = require('../src/models/RankingVersion');
const Appeal = require('../src/models/Appeal');
const EventEntry = require('../src/models/EventEntry');
const Notification = require('../src/models/Notification');

const originalTransaction = festivalService.withFestivalTransaction;
const originalRequireFestival = festivalService.requireFestival;
const originalRecordAudit = auditService.recordAudit;
const originalAppealFindById = Appeal.findById;
const originalEventFindById = Event.findById;
const originalRankingFindOne = RankingVersion.findOne;
const originalRankingCreate = RankingVersion.create;
const originalEntryFindById = EventEntry.findById;
const originalNotificationCreate = Notification.create;

const captainId = '1123456789abcdef01234567';
const appealId = '0123456789abcdef01234567';
const event = { _id: '2123456789abcdef01234567', code: 'CP606' };
const entry = { _id: '3123456789abcdef01234567', captain: captainId };
let notices;
let rankingCreations;
let appeal;

festivalService.withFestivalTransaction = async (operation) => operation({});
festivalService.requireFestival = async () => ({ clock: new Date('2026-12-20T04:00:00Z') });
auditService.recordAudit = async () => {};
const appealService = require('../src/services/appealService');

function configureMocks() {
  notices = [];
  rankingCreations = 0;
  appeal = {
    _id: appealId,
    event: event._id,
    entry: entry._id,
    status: 'pending',
    reason: '',
    toObject() {
      return {
        _id: this._id,
        event: this.event,
        entry: this.entry,
        status: this.status,
        reason: this.reason,
      };
    },
    async save() {},
  };
  Appeal.findById = () => ({ session: async () => appeal });
  Event.findById = () => ({ session: async () => event });
  RankingVersion.findOne = () => ({
    sort() { return this; },
    session: async () => ({
      version: 1,
      rankings: [{ entryId: entry._id, qualified: true, design: 80 }],
    }),
  });
  RankingVersion.create = async () => {
    rankingCreations += 1;
    return [];
  };
  EventEntry.findById = () => ({ session: async () => entry });
  Notification.create = async (records) => {
    notices.push(...records);
    return records;
  };
}

test('rejecting an appeal notifies the appellant once without publishing a ranking', async () => {
  configureMocks();
  const first = await appealService.ruleAppeal({
    appealId,
    user: { _id: '4123456789abcdef01234567', role: 'admin' },
    decision: 'reject',
    reason: 'The submitted evidence does not support a score change.',
  });
  assert.equal(first.appeal.status, 'rejected');
  assert.equal(notices.length, 1);
  assert.equal(String(notices[0].recipient), captainId);
  assert.match(notices[0].message, /rejected/);
  assert.match(notices[0].message, /does not support/);
  assert.equal(rankingCreations, 0);

  const retry = await appealService.ruleAppeal({
    appealId,
    user: { _id: '4123456789abcdef01234567', role: 'admin' },
    decision: 'reject',
    reason: 'retry',
  });
  assert.equal(retry.duplicate, true);
  assert.equal(notices.length, 1);
  assert.equal(rankingCreations, 0);
});

test.after(() => {
  festivalService.withFestivalTransaction = originalTransaction;
  festivalService.requireFestival = originalRequireFestival;
  auditService.recordAudit = originalRecordAudit;
  Appeal.findById = originalAppealFindById;
  Event.findById = originalEventFindById;
  RankingVersion.findOne = originalRankingFindOne;
  RankingVersion.create = originalRankingCreate;
  EventEntry.findById = originalEntryFindById;
  Notification.create = originalNotificationCreate;
});
