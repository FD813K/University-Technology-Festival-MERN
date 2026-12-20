const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const EntryMember = require('../models/EntryMember');
const Notification = require('../models/Notification');
const { ensureInvoice } = require('./paymentService');
const { entryScheduleConflicts } = require('./scheduleService');
const { requireFestival } = require('./festivalService');
const { eventState } = require('../utils/states');
const { recordAudit } = require('./auditService');
const DIVISION_RANK = { B: 0, A: 1, C: 2 };
const PARTICIPANT_ALLOWANCE = 5;

function sortWaitingClaims(claims) {
  return claims.slice().sort((left, right) =>
    DIVISION_RANK[left.division] - DIVISION_RANK[right.division] ||
    left.queueSequence - right.queueSequence
  );
}

async function firstEligibleWaitingClaim(claims, isEligible) {
  for (const claim of sortWaitingClaims(claims)) {
    if (await isEligible(claim)) return claim;
  }
  return null;
}

async function countConfirmedForEvent(eventId, session) {
  const newEntries = await EventEntry.countDocuments({
    event: eventId,
    status: 'confirmed',
    active: true,
    archivedAt: null,
  }).session(session);
  const legacyEntries = await EventRegistration.countDocuments({
    event: eventId,
    supersededByEntry: null,
    legacyStatus: { $ne: 'withdrawn' },
    archivedAt: null,
  }).session(session);
  return newEntries + legacyEntries;
}

async function countWaitingForEvent(eventId, session) {
  return EventEntry.countDocuments({
    event: eventId,
    status: 'waiting',
    active: true,
    archivedAt: null,
  }).session(session);
}

async function countConfirmedForParticipant(participantId, session) {
  const newEntries = await EventEntry.countDocuments({
    status: 'confirmed',
    active: true,
    archivedAt: null,
    'members.participant': participantId,
  }).session(session);
  const legacyEntries = await EventRegistration.countDocuments({
    participant: participantId,
    supersededByEntry: null,
    legacyStatus: { $ne: 'withdrawn' },
    archivedAt: null,
  }).session(session);
  return newEntries + legacyEntries;
}

async function canConfirmEntry(entry, session) {
  const invalidEntry = !entry ||
    entry.status !== 'waiting' ||
    !entry.active ||
    entry.archivedAt ||
    !Number.isInteger(entry.eventFeeSnapshot) ||
    !Array.isArray(entry.members) ||
    entry.members.length === 0;
  if (invalidEntry) return false;
  const event = await Event.findById(entry.event).session(session);
  if (!event || !event.published || event.canceledAt) return false;
  const festival = await requireFestival(session);
  if (eventState(event, festival.clock) !== 'Open') return false;
  const memberIds = entry.members.map((member) => member.participant);
  const activeMemberships = await EntryMember.countDocuments({
    entry: entry._id,
    participant: { $in: memberIds },
    active: true,
  }).session(session);
  if (activeMemberships !== memberIds.length) return false;
  for (const member of entry.members) {
    if (await countConfirmedForParticipant(member.participant, session) >= PARTICIPANT_ALLOWANCE) {
      return false;
    }
  }
  if (event && (await entryScheduleConflicts(event, entry.members, session)).length) {
    return false;
  }
  return true;
}

async function entryConfirmationBlockers(entry, session) {
  const blockers = { blockingMembers: [], blockingConflicts: [], unavailable: false };
  if (!entry || entry.status !== 'waiting' || !entry.active || entry.archivedAt ||
    !Number.isInteger(entry.eventFeeSnapshot) ||
    !Array.isArray(entry.members) || !entry.members.length) {
    blockers.unavailable = true;
    return blockers;
  }
  const event = await Event.findById(entry.event).session(session);
  const festival = await requireFestival(session);
  if (!event || !event.published || event.canceledAt || eventState(event, festival.clock) !== 'Open') {
    blockers.unavailable = true;
    return blockers;
  }
  const memberIds = entry.members.map((member) => member.participant);
  const activeMemberships = await EntryMember.countDocuments({
    entry: entry._id,
    participant: { $in: memberIds },
    active: true,
  }).session(session);
  if (activeMemberships !== memberIds.length) blockers.unavailable = true;
  for (const member of entry.members) {
    const confirmedCount = await countConfirmedForParticipant(member.participant, session);
    if (confirmedCount >= PARTICIPANT_ALLOWANCE) {
      blockers.blockingMembers.push({ ...member, confirmedCount, allowance: PARTICIPANT_ALLOWANCE });
    }
  }
  blockers.blockingConflicts = await entryScheduleConflicts(event, entry.members, session);
  return blockers;
}

async function notifyEntryMembers(entry, kind, message, dedupePrefix, session, occurredAt = new Date()) {
  const notices = entry.members.map((member) => ({
    recipient: member.participant,
    event: entry.event,
    eventCode: entry.eventCode,
    team: entry.team,
    entry: entry._id,
    kind,
    message,
    dedupeKey: `${dedupePrefix}:${member.participant}`,
    occurredAt,
  }));
  if (notices.length) await Notification.insertMany(notices, { session, ordered: true });
}

async function confirmWaitingEntry(entry, session) {
  const festival = await requireFestival(session);
  const now = festival.clock;
  const before = entry.toObject();
  entry.status = 'confirmed';
  entry.confirmedAt = now;
  await entry.save({ session });
  const event = await Event.findById(entry.event).session(session);
  await ensureInvoice(entry, event, session);
  await notifyEntryMembers(
    entry,
    'entry_promoted',
    `Your waiting-list entry for ${entry.eventCode} has been confirmed.`,
    `promotion:${entry._id}`,
    session,
    now
  );
  await recordAudit({
    event: event._id,
    action: 'entry_promoted',
    actorRole: 'System',
    festivalTime: now,
    entityType: 'EventEntry',
    entityId: entry._id,
    before,
    after: entry.toObject(),
    session,
  });
}

async function settleEventClaims(event, session) {
  let promoted = 0;
  while (await countConfirmedForEvent(event._id, session) < event.capacity) {
    const waiting = await EventEntry.find({
      event: event._id,
      status: 'waiting',
      active: true,
      archivedAt: null,
    })
      .session(session)
      .lean();
    const eligible = await firstEligibleWaitingClaim(
      waiting,
      (claim) => canConfirmEntry(claim, session)
    );
    if (!eligible) break;

    const entry = await EventEntry.findOne({
      _id: eligible._id,
      status: 'waiting',
      active: true,
      archivedAt: null,
    }).session(session);
    if (!entry || !await canConfirmEntry(entry, session)) continue;
    await confirmWaitingEntry(entry, session);
    promoted += 1;
  }
  return promoted;
}

async function settleAllWaitingClaims(clock, session) {
  let promoted = 0;
  while (true) {
    const events = await Event.find({
      published: true,
      canceledAt: null,
      opening: { $lte: clock },
      closing: { $gt: clock },
    })
      .session(session)
      .lean();
    events.sort((left, right) =>
      left.fee - right.fee || (left.code < right.code ? -1 : left.code > right.code ? 1 : 0)
    );

    let nextEntry = null;
    for (const event of events) {
      if (await countConfirmedForEvent(event._id, session) >= event.capacity) continue;
      const waiting = await EventEntry.find({
        event: event._id,
        status: 'waiting',
        active: true,
        archivedAt: null,
      })
        .session(session)
        .lean();
      nextEntry = await firstEligibleWaitingClaim(
        waiting,
        (claim) => canConfirmEntry(claim, session)
      );
      if (nextEntry) break;
    }
    if (!nextEntry) break;

    const entry = await EventEntry.findOne({
      _id: nextEntry._id,
      status: 'waiting',
      active: true,
      archivedAt: null,
    }).session(session);
    if (!entry || !await canConfirmEntry(entry, session)) continue;
    await confirmWaitingEntry(entry, session);
    promoted += 1;
  }
  return promoted;
}

async function eventCapacitySummary(event, session) {
  const confirmed = await countConfirmedForEvent(event._id, session);
  const waiting = await countWaitingForEvent(event._id, session);
  return {
    capacity: event.capacity,
    occupancy: confirmed,
    vacancies: Math.max(0, event.capacity - confirmed),
    queueSize: waiting,
  };
}

async function eventCapacitySummaries(events, session) {
  if (!events.length) return new Map();
  const eventIds = events.map((event) => event._id);
  const confirmedEntries = await EventEntry.aggregate([
    { $match: { event: { $in: eventIds }, status: 'confirmed', active: true, archivedAt: null } },
    { $group: { _id: '$event', count: { $sum: 1 } } },
  ]).session(session);
  const legacyEntries = await EventRegistration.aggregate([
    { $match: { event: { $in: eventIds }, supersededByEntry: null, legacyStatus: { $ne: 'withdrawn' }, archivedAt: null } },
    { $group: { _id: '$event', count: { $sum: 1 } } },
  ]).session(session);
  const waitingEntries = await EventEntry.aggregate([
    { $match: { event: { $in: eventIds }, status: 'waiting', active: true, archivedAt: null } },
    { $group: { _id: '$event', count: { $sum: 1 } } },
  ]).session(session);
  const confirmedByEvent = new Map(confirmedEntries.map((row) => [String(row._id), row.count]));
  const legacyByEvent = new Map(legacyEntries.map((row) => [String(row._id), row.count]));
  const waitingByEvent = new Map(waitingEntries.map((row) => [String(row._id), row.count]));
  return new Map(events.map((event) => {
    const occupancy = (confirmedByEvent.get(String(event._id)) || 0) +
      (legacyByEvent.get(String(event._id)) || 0);
    return [String(event._id), {
      capacity: event.capacity,
      occupancy,
      vacancies: Math.max(0, event.capacity - occupancy),
      queueSize: waitingByEvent.get(String(event._id)) || 0,
    }];
  }));
}

async function activeEntryForParticipant(eventId, participantId, session) {
  const entryMember = await EntryMember.findOne({
    event: eventId,
    participant: participantId,
    active: true,
    archivedAt: null,
  })
    .populate('entry')
    .session(session);
  if (entryMember) return entryMember.entry;

  return EventRegistration.findOne({
    event: eventId,
    participant: participantId,
    supersededByEntry: null,
    legacyStatus: { $ne: 'withdrawn' },
    archivedAt: null,
  }).session(session);
}

module.exports = {
  DIVISION_RANK,
  PARTICIPANT_ALLOWANCE,
  sortWaitingClaims,
  firstEligibleWaitingClaim,
  countConfirmedForEvent,
  countWaitingForEvent,
  countConfirmedForParticipant,
  canConfirmEntry,
  entryConfirmationBlockers,
  notifyEntryMembers,
  settleEventClaims,
  settleAllWaitingClaims,
  eventCapacitySummary,
  eventCapacitySummaries,
  activeEntryForParticipant,
};
