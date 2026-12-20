const test = require('node:test');
const assert = require('node:assert/strict');
const festivalService = require('../src/services/festivalService');
const auditService = require('../src/services/auditService');
const Event = require('../src/models/Event');
const EventAllocation = require('../src/models/EventAllocation');
const JudgeAssignment = require('../src/models/JudgeAssignment');
const User = require('../src/models/User');

const originalTransaction = festivalService.withFestivalTransaction;
const originalRequireFestival = festivalService.requireFestival;
const originalRecordAudit = auditService.recordAudit;
const originalEventFindOne = Event.findOne;
const originalEventFind = Event.find;
const originalAllocationFindOne = EventAllocation.findOne;
const originalAllocationFind = EventAllocation.find;
const originalAssignmentFind = JudgeAssignment.find;
const originalAssignmentDeleteMany = JudgeAssignment.deleteMany;
const originalAssignmentInsertMany = JudgeAssignment.insertMany;
const originalUserFind = User.find;

const eventId = '0123456789abcdef01234567';
const organizerId = '1123456789abcdef01234567';
const judgeIds = [
  '2123456789abcdef01234567',
  '3123456789abcdef01234567',
  '4123456789abcdef01234567',
];
const currentAllocation = {
  event: eventId,
  start: new Date('2026-12-27T04:00:00.000Z'),
  end: new Date('2026-12-27T05:00:00.000Z'),
};
const event = {
  _id: eventId,
  organizer: organizerId,
  format: 'Competition',
  scheduleStatus: 'scheduled',
};

festivalService.withFestivalTransaction = async (operation) => operation({});
festivalService.requireFestival = async () => ({ clock: new Date('2026-12-20T04:00:00Z') });
auditService.recordAudit = async () => {};
const judgingService = require('../src/services/judgingService');

let existingAssignments = [];
let otherAssignments = [];
let otherAllocations = [];
let selectedUsers = judgeIds.map((_id) => ({ _id, role: 'judge' }));
let deletes;
let inserts;

function configureMocks() {
  existingAssignments = [];
  otherAssignments = [];
  otherAllocations = [];
  selectedUsers = judgeIds.map((_id) => ({ _id, role: 'judge' }));
  deletes = 0;
  inserts = [];
  Event.findOne = () => ({ session: async () => event });
  EventAllocation.findOne = () => ({ session: async () => currentAllocation });
  EventAllocation.find = (filter) => ({
    session() { return this; },
    lean: async () => otherAllocations.filter((allocation) =>
      filter.start.$lt > allocation.start &&
      filter.end.$gt < allocation.end
    ),
  });
  Event.find = () => ({
    select() { return this; },
    session() { return this; },
    lean: async () => otherAllocations.map((allocation) => ({
      _id: allocation.event,
      code: allocation.code || 'OTHER',
    })),
  });
  let assignmentQuery = 0;
  JudgeAssignment.find = () => {
    assignmentQuery += 1;
    const values = assignmentQuery === 1 ? existingAssignments : otherAssignments;
    return {
      session() { return this; },
      lean: async () => values,
      then(resolve, reject) {
        return Promise.resolve(values).then(resolve, reject);
      },
    };
  };
  JudgeAssignment.deleteMany = async () => {
    deletes += 1;
    return {};
  };
  JudgeAssignment.insertMany = async (values) => {
    inserts = values;
    return values;
  };
  User.find = () => ({ session: async () => selectedUsers });
}

test('three distinct judges can be assigned to an active scheduled competition', async () => {
  configureMocks();
  const result = await judgingService.assignJudges({
    eventId,
    user: { _id: organizerId, role: 'organizer' },
    judgeIds,
  });
  assert.deepEqual(result.judgeIds, judgeIds);
  assert.equal(deletes, 1);
  assert.equal(inserts.length, 3);
});

test('judge assignment rejects duplicate ids and non-judge users without replacing assignments', async () => {
  configureMocks();
  await assert.rejects(
    judgingService.assignJudges({
      eventId,
      user: { _id: organizerId, role: 'organizer' },
      judgeIds: [judgeIds[0], judgeIds[0], judgeIds[2]],
    }),
    (error) => error.status === 400
  );
  selectedUsers = [{ _id: judgeIds[0], role: 'judge' }, { _id: judgeIds[1], role: 'participant' }];
  await assert.rejects(
    judgingService.assignJudges({
      eventId,
      user: { _id: organizerId, role: 'organizer' },
      judgeIds,
    }),
    (error) => error.status === 400
  );
  assert.equal(deletes, 0);
  selectedUsers = judgeIds.map((_id) => ({ _id, role: 'judge' }));
});

test('overlapping judge sessions reject assignment, while back-to-back sessions are allowed', async () => {
  configureMocks();
  const otherEvent = '5123456789abcdef01234567';
  otherAssignments = [{ event: otherEvent, judge: judgeIds[0] }];
  otherAllocations = [{
    event: otherEvent,
    code: 'OTHER',
    start: new Date('2026-12-27T04:30:00.000Z'),
    end: new Date('2026-12-27T05:30:00.000Z'),
  }];
  await assert.rejects(
    judgingService.assignJudges({
      eventId,
      user: { _id: organizerId, role: 'organizer' },
      judgeIds,
    }),
    (error) => error.status === 409 && error.conflicts[0].eventCode === 'OTHER'
  );
  assert.equal(deletes, 0);

  configureMocks();
  otherAssignments = [{ event: otherEvent, judge: judgeIds[0] }];
  otherAllocations = [{
    event: otherEvent,
    code: 'OTHER',
    start: new Date('2026-12-27T03:00:00.000Z'),
    end: new Date('2026-12-27T04:00:00.000Z'),
  }];
  const result = await judgingService.assignJudges({
    eventId,
    user: { _id: organizerId, role: 'organizer' },
    judgeIds,
  });
  assert.deepEqual(result.judgeIds, judgeIds);
  assert.equal(deletes, 1);
});

test('judge assignments stay fixed after the first evaluation submission', async () => {
  configureMocks();
  existingAssignments = [{ fixedAt: new Date('2026-12-20T04:00:00Z') }];
  await assert.rejects(
    judgingService.assignJudges({
      eventId,
      user: { _id: organizerId, role: 'organizer' },
      judgeIds,
    }),
    (error) => error.status === 409
  );
  assert.equal(deletes, 0);
  existingAssignments = [];
});

test('repeating the current judge assignment does not rewrite it or add an audit event', async () => {
  configureMocks();
  existingAssignments = judgeIds.map((judge) => ({ judge }));
  const result = await judgingService.assignJudges({
    eventId,
    user: { _id: organizerId, role: 'organizer' },
    judgeIds: [...judgeIds].reverse(),
  });
  assert.equal(result.duplicate, true);
  assert.equal(deletes, 0);
  assert.equal(inserts.length, 0);
});

test.after(() => {
  festivalService.withFestivalTransaction = originalTransaction;
  festivalService.requireFestival = originalRequireFestival;
  auditService.recordAudit = originalRecordAudit;
  Event.findOne = originalEventFindOne;
  Event.find = originalEventFind;
  EventAllocation.findOne = originalAllocationFindOne;
  EventAllocation.find = originalAllocationFind;
  JudgeAssignment.find = originalAssignmentFind;
  JudgeAssignment.deleteMany = originalAssignmentDeleteMany;
  JudgeAssignment.insertMany = originalAssignmentInsertMany;
  User.find = originalUserFind;
});
