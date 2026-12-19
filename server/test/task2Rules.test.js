const test = require('node:test');
const assert = require('node:assert/strict');
const Invitation = require('../src/models/Invitation');
const FestivalMutationLock = require('../src/models/FestivalMutationLock');
const { sortWaitingClaims, firstEligibleWaitingClaim } = require('../src/services/entryService');
const {
  assessLegacyRegistration,
  validateApprovalManifest,
} = require('../src/services/legacyRegistrationMigrationService');

test('waiting claims rank divisions first and use atomic queue sequence within each division', () => {
  const claims = [
    { id: 'a-later', division: 'A', queueSequence: 4 },
    { id: 'c-first', division: 'C', queueSequence: 1 },
    { id: 'b-later', division: 'B', queueSequence: 3 },
    { id: 'a-first', division: 'A', queueSequence: 2 },
    { id: 'b-first', division: 'B', queueSequence: 1 },
  ];

  assert.deepEqual(
    sortWaitingClaims(claims).map((claim) => claim.id),
    ['b-first', 'b-later', 'a-first', 'a-later', 'c-first']
  );
});

test('a blocked claim retains its sequence while the next eligible claim can be selected', async () => {
  const blocked = { id: 'blocked', division: 'B', queueSequence: 1 };
  const eligible = { id: 'eligible', division: 'B', queueSequence: 2 };
  const selected = await firstEligibleWaitingClaim(
    [eligible, blocked],
    async (claim) => claim.id !== 'blocked'
  );

  assert.equal(selected.id, 'eligible');
  assert.equal(blocked.queueSequence, 1);
});

test('pending invitation uniqueness is a database partial unique index on team and recipient', () => {
  const uniquePendingIndex = Invitation.schema.indexes().find(([fields, options]) =>
    fields.team === 1 &&
    fields.recipient === 1 &&
    options.unique === true &&
    options.partialFilterExpression?.status === 'pending'
  );
  assert.ok(uniquePendingIndex);
});

test('festival mutation lock declares its unique key index only once', () => {
  const keyIndexes = FestivalMutationLock.schema.indexes().filter(([fields]) =>
    fields.key === 1
  );
  assert.equal(keyIndexes.length, 1);
  assert.equal(keyIndexes[0][1].unique, true);
});

test('CP606 Option C preserves the legacy record and removes double counting only through an approved link', () => {
  const report = assessLegacyRegistration(
    {
      _id: 'legacy-id',
      createdAt: new Date('2026-12-01T10:00:00Z'),
      legacyStatus: 'confirmed',
    },
    { code: 'CP606', title: 'Capture the Flag', format: 'Competition' },
    { name: 'Participant', email: 'participant@example.test', division: 'A' }
  );

  assert.equal(report.unresolved, true);
  assert.equal(report.consequences.confirmedOccupancy, 1);
  assert.equal(report.consequences.participantAllowance, 1);
  assert.match(report.cp606OptionC, /EventRegistration document/);
  assert.match(report.cp606OptionC, /supersededByEntry/);
  assert.match(report.cp606OptionC, /excluded from occupancy and allowance counts/);
});

test('migration refuses to process missing or unapproved treatments', () => {
  const report = [
    { registrationId: 'legacy-1', unresolved: true },
    { registrationId: 'legacy-2', unresolved: true },
  ];
  assert.throws(
    () => validateApprovalManifest(report, {
      approved: true,
      approvedBy: 'administrator',
      approvedAt: '2026-12-18T00:00:00Z',
      records: [{ registrationId: 'legacy-1', treatment: 'preserve_legacy', approved: true }],
    }),
    /every unresolved record/
  );
  assert.throws(
    () => validateApprovalManifest(report, {
      approved: true,
      approvedBy: 'administrator',
      approvedAt: '2026-12-18T00:00:00Z',
      records: [
        { registrationId: 'legacy-1', treatment: 'preserve_legacy', approved: true },
        { registrationId: 'legacy-2', treatment: 'withdraw_legacy', approved: false },
      ],
    }),
    /not explicitly approved/
  );
});
