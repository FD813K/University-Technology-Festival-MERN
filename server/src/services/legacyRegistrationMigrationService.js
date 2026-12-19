const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const EntryMember = require('../models/EntryMember');
const CompetitionTeam = require('../models/CompetitionTeam');
const TeamMembership = require('../models/TeamMembership');
const Invitation = require('../models/Invitation');
const Notification = require('../models/Notification');
const LegacyRegistrationMigrationAudit = require('../models/LegacyRegistrationMigrationAudit');
const { eventState } = require('../utils/states');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { processDueClosingsInSession } = require('./closingService');
const {
  countConfirmedForEvent,
  countConfirmedForParticipant,
  settleEventClaims,
  settleAllWaitingClaims,
} = require('./entryService');

function assessLegacyRegistration(registration, event, participant, audit) {
  const active = !registration.archivedAt &&
    !registration.supersededByEntry &&
    registration.legacyStatus !== 'withdrawn';
  const unresolved = active && !audit;
  return {
    registrationId: String(registration._id),
    eventCode: event?.code || registration.eventCodeSnapshot || 'Unknown event',
    eventTitle: event?.title || registration.eventTitleSnapshot || 'Event record unavailable',
    format: event?.format || registration.eventFormatSnapshot || 'Unknown',
    participant: participant?.name || 'Participant record unavailable',
    email: participant?.email || '',
    division: participant?.division || '',
    currentStatus: registration.archivedAt
      ? 'archived'
      : registration.supersededByEntry
        ? 'superseded'
        : registration.legacyStatus === 'withdrawn'
          ? 'withdrawn'
          : audit
            ? `confirmed (approved: ${audit.treatment})`
            : 'confirmed (unresolved)',
    approvedTreatment: audit ? audit.treatment : null,
    unresolved,
    consequences: active
      ? {
        confirmedOccupancy: event ? 1 : 0,
        participantAllowance: 1,
        competitionTeamConflict: (event?.format || registration.eventFormatSnapshot) === 'Competition',
        eventRecordMissing: !event,
      }
      : {
        confirmedOccupancy: 0,
        participantAllowance: 0,
        competitionTeamConflict: false,
        eventRecordMissing: !event,
      },
    cp606OptionC: event?.code === 'CP606' && active
      ? 'Keep this EventRegistration document and its original history; when an approved team replacement is created, link it through supersededByEntry and sourceLegacyRegistration. The legacy row remains visible as superseded and is excluded from occupancy and allowance counts.'
      : null,
  };
}

async function getLegacyRegistrationMigrationReport() {
  const registrations = await EventRegistration.find({ archivedAt: null })
    .populate('event')
    .populate('participant', 'name email division')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const audits = await LegacyRegistrationMigrationAudit.find({
    registration: { $in: registrations.map((registration) => registration._id) },
  }).lean();
  const auditByRegistration = new Map(audits.map((audit) => [String(audit.registration), audit]));
  return registrations.map((registration) => assessLegacyRegistration(
    registration,
    registration.event,
    registration.participant,
    auditByRegistration.get(String(registration._id))
  ));
}

function validateApprovalManifest(report, manifest) {
  if (!manifest || manifest.approved !== true || !String(manifest.approvedBy || '').trim()) {
    throw new HttpError(400, 'Migration requires an explicit approved manifest with an approver.');
  }
  const approvedAt = new Date(manifest.approvedAt);
  if (!Number.isFinite(approvedAt.getTime())) {
    throw new HttpError(400, 'Migration approval must include a valid approvedAt timestamp.');
  }
  if (!Array.isArray(manifest.records)) {
    throw new HttpError(400, 'Migration approval must list the treatment for every unresolved record.');
  }
  const expected = new Set(report.filter((record) => record.unresolved).map((record) => record.registrationId));
  const byId = new Map();
  for (const decision of manifest.records) {
    const id = String(decision.registrationId || '');
    if (!expected.has(id)) throw new HttpError(400, `Migration manifest includes unknown or already resolved record ${id}.`);
    if (byId.has(id)) throw new HttpError(400, `Migration manifest repeats record ${id}.`);
    if (decision.approved !== true) throw new HttpError(400, `Treatment for ${id} is not explicitly approved.`);
    if (!['preserve_legacy', 'withdraw_legacy', 'supersede_with_team_entry'].includes(decision.treatment)) {
      throw new HttpError(400, `Treatment for ${id} is unresolved.`);
    }
    if (decision.treatment === 'supersede_with_team_entry' && !mongoose.isValidObjectId(decision.teamId)) {
      throw new HttpError(400, `Option C for ${id} must identify the approved replacement team.`);
    }
    byId.set(id, decision);
  }
  const missing = [...expected].filter((id) => !byId.has(id));
  if (missing.length) {
    throw new HttpError(400, `No migration was run. Explicit approved treatments are required for every unresolved record: ${missing.join(', ')}.`);
  }
  return { approvedAt, byId };
}

async function supersedeWithTeamEntry({ registration, event, team, session, approvedAt }) {
  if (!event || !event.published || event.format !== 'Competition') {
    throw new HttpError(409, 'Option C requires an existing published competition.');
  }
  if (!team || !team.event.equals(event._id) || team.lockedByEntry) {
    throw new HttpError(409, 'Option C requires an unlocked replacement team for the same competition.');
  }
  if (team.members.length < 2 || team.members.length > 4) {
    throw new HttpError(409, 'Option C replacement team must have 2 to 4 accepted members.');
  }
  if (!team.members.some((member) => member.participant.equals(registration.participant))) {
    throw new HttpError(409, 'Option C replacement team must include the participant from the legacy record.');
  }
  const festival = await requireFestival(session);
  await processDueClosingsInSession(festival.clock, session);
  if (eventState(event, festival.clock) !== 'Open') {
    throw new HttpError(409, 'Option C replacement can be created only while the competition is open.');
  }
  const memberIds = team.members.map((member) => member.participant);
  const memberships = await TeamMembership.find({
    event: event._id,
    team: team._id,
    participant: { $in: memberIds },
    active: true,
  }).session(session);
  if (memberships.length !== memberIds.length) {
    throw new HttpError(409, 'Option C team roster includes an inactive or inconsistent membership.');
  }

  for (const participantId of memberIds) {
    const activeEntry = await EntryMember.exists({
      event: event._id,
      participant: participantId,
      active: true,
      archivedAt: null,
    }).session(session);
    const otherLegacy = await EventRegistration.exists({
      _id: { $ne: registration._id },
      event: event._id,
      participant: participantId,
      supersededByEntry: null,
      legacyStatus: { $ne: 'withdrawn' },
      archivedAt: null,
    }).session(session);
    if (activeEntry || otherLegacy) {
      throw new HttpError(409, `Option C cannot proceed: a replacement team member already has an active entry for ${event.code}.`);
    }
  }
  const activeTeamEntry = await EventEntry.exists({
    event: event._id,
    entrantKey: `team:${team._id}`,
    active: true,
  }).session(session);
  if (activeTeamEntry) throw new HttpError(409, 'Option C replacement team already has an active entry.');

  registration.legacyStatus = 'withdrawn';
  await registration.save({ session });
  await settleEventClaims(event, session);
  const occupancy = await countConfirmedForEvent(event._id, session);
  let allowed = true;
  for (const member of team.members) {
    if (await countConfirmedForParticipant(member.participant, session) >= 5) allowed = false;
  }
  const confirmed = occupancy < event.capacity && allowed;
  const submittedAt = registration.createdAt;
  let queueSequence;
  if (!confirmed) {
    const sequenced = await Event.findOneAndUpdate(
      { _id: event._id },
      { $inc: { nextQueueSequence: 1 } },
      { new: true, session }
    );
    queueSequence = sequenced.nextQueueSequence;
  }
  const captain = team.members.find((member) => member.participant.equals(team.captain));
  if (!captain) throw new HttpError(409, 'Option C replacement team must include its captain.');
  const [entry] = await EventEntry.create([{
    event: event._id,
    eventCode: event.code,
    eventTitleSnapshot: event.title,
    eventFormatSnapshot: event.format,
    eventFeeSnapshot: event.fee,
    sourceLegacyRegistration: registration._id,
    kind: 'team',
    team: team._id,
    entrantKey: `team:${team._id}`,
    captain: captain.participant,
    captainName: captain.name,
    division: captain.division,
    members: team.members.map((member) => ({
      participant: member.participant,
      name: member.name,
      email: member.email,
      division: member.division,
    })),
    status: confirmed ? 'confirmed' : 'waiting',
    active: true,
    queueSequence,
    submittedAt,
    confirmedAt: confirmed ? approvedAt : undefined,
  }], { session });
  registration.supersededByEntry = entry._id;
  await registration.save({ session });
  await EntryMember.insertMany(memberIds.map((participant) => ({
    event: event._id,
    entry: entry._id,
    participant,
    active: true,
  })), { session, ordered: true });
  team.lockedByEntry = entry._id;
  await team.save({ session });
  await Invitation.updateMany(
    { team: team._id, status: 'pending' },
    { $set: { status: 'expired', decidedAt: new Date() } },
    { session }
  );

  const notices = team.members.map((member) => ({
    recipient: member.participant,
    event: event._id,
    eventCode: event.code,
    team: team._id,
    entry: entry._id,
    kind: confirmed ? 'entry_confirmed' : 'entry_waiting',
    message: confirmed
      ? `Your team entry for ${event.code} is confirmed.`
      : `Your team entry for ${event.code} is on the waiting list.`,
    dedupeKey: `migration:${entry._id}:${member.participant}`,
    occurredAt: approvedAt,
  }));
  await Notification.insertMany(notices, { session, ordered: true });
  return entry._id;
}

async function applyLegacyRegistrationMigration(manifest) {
  const report = await getLegacyRegistrationMigrationReport();
  const { approvedAt, byId } = validateApprovalManifest(report, manifest);
  return withFestivalTransaction(async (session) => {
    const currentUnresolved = await EventRegistration.find({
      archivedAt: null,
      supersededByEntry: null,
      legacyStatus: { $ne: 'withdrawn' },
    }).select('_id').session(session);
    const priorAudits = await LegacyRegistrationMigrationAudit.find({
      registration: { $in: currentUnresolved.map((registration) => registration._id) },
    }).select('registration').session(session);
    const alreadyTreated = new Set(priorAudits.map((audit) => String(audit.registration)));
    const expectedIds = new Set(report.filter((item) => item.unresolved).map((item) => item.registrationId));
    const currentIds = new Set(currentUnresolved
      .map((registration) => String(registration._id))
      .filter((id) => !alreadyTreated.has(id)));
    if (
      currentIds.size !== expectedIds.size ||
      [...currentIds].some((id) => !expectedIds.has(id))
    ) {
      throw new HttpError(409, 'No migration was committed. The legacy registration set changed after the report; generate a new report and approval manifest.');
    }

    const summary = [];
    for (const record of report.filter((item) => item.unresolved)) {
      const decision = byId.get(record.registrationId);
      const registration = await EventRegistration.findById(record.registrationId).session(session);
      if (!registration || registration.archivedAt || registration.supersededByEntry ||
        registration.legacyStatus === 'withdrawn') {
        throw new HttpError(409, `Legacy record ${record.registrationId} changed after the report; no migration was committed.`);
      }
      const event = await Event.findById(registration.event).session(session);
      let linkedEntry = null;
      if (decision.treatment === 'withdraw_legacy') {
        const reason = String(decision.reason || '').trim();
        if (!reason) throw new HttpError(400, `Withdrawal treatment for ${record.registrationId} requires a reason.`);
        registration.legacyStatus = 'withdrawn';
        registration.withdrawnAt = approvedAt;
        registration.withdrawalReason = reason;
        await registration.save({ session });
        if (event) {
          await Notification.create([{
            recipient: registration.participant,
            event: event._id,
            eventCode: event.code,
            kind: 'entry_withdrawn',
            message: `Your legacy entry for ${event.code} was withdrawn during the approved migration. Reason: ${reason}`,
            dedupeKey: `migration-withdrawal:${registration._id}`,
            occurredAt: approvedAt,
          }], { session });
        }
      } else if (decision.treatment === 'supersede_with_team_entry') {
        const team = await CompetitionTeam.findById(decision.teamId).session(session);
        linkedEntry = await supersedeWithTeamEntry({ registration, event, team, session, approvedAt });
      }
      await LegacyRegistrationMigrationAudit.create([{
        registration: registration._id,
        treatment: decision.treatment,
        approvedBy: String(manifest.approvedBy).trim(),
        approvedAt,
        entry: linkedEntry,
        reason: String(decision.reason || '').trim(),
      }], { session });
      summary.push({ registrationId: record.registrationId, treatment: decision.treatment, entryId: linkedEntry });
    }
    if (summary.length) {
      const festival = await requireFestival(session);
      await settleAllWaitingClaims(festival.clock, session);
    }
    return { migrated: summary.length, records: summary };
  });
}

module.exports = {
  assessLegacyRegistration,
  getLegacyRegistrationMigrationReport,
  validateApprovalManifest,
  applyLegacyRegistrationMigration,
};
