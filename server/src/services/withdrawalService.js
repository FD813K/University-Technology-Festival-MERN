const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const EntryMember = require('../models/EntryMember');
const CompetitionTeam = require('../models/CompetitionTeam');
const Notification = require('../models/Notification');
const EntryInvoice = require('../models/EntryInvoice');
const PaymentSubmission = require('../models/PaymentSubmission');
const { eventState } = require('../utils/states');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { processDueClosings, processDueClosingsInSession } = require('./closingService');
const { settleAllWaitingClaims } = require('./entryService');
const { roundHalfUp } = require('../utils/task3Rules');
const { recordAudit } = require('./auditService');

async function withdrawEntry({ entryId, eventId, user, reason }) {
  if (!mongoose.isValidObjectId(entryId)) throw new HttpError(400, 'Entry identifier is invalid.');
  if (eventId && !mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');

  const festival = await requireFestival();
  await processDueClosings(festival.clock);
  return withFestivalTransaction(async (session) => {
    const currentFestival = await requireFestival(session);
    await processDueClosingsInSession(currentFestival.clock, session);

    const entryFilter = { _id: entryId };
    if (eventId) entryFilter.event = eventId;
    const entry = await EventEntry.findOne(entryFilter).session(session);
    if (!entry) {
      const legacyFilter = { _id: entryId };
      if (eventId) legacyFilter.event = eventId;
      const legacy = await EventRegistration.findOne(legacyFilter).session(session);
      if (!legacy) throw new HttpError(404, 'Entry not found.');
      const legacyEvent = await Event.findById(legacy.event).session(session);
      if (!legacyEvent) throw new HttpError(404, 'Event not found.');
      const legacyOwner = legacyEvent.organizer.equals(user._id);
      if (eventId && !legacyOwner) {
        throw new HttpError(403, 'Only the owner of this event may withdraw an entry as organizer.');
      }
      if (!legacyOwner && !legacy.participant.equals(user._id)) {
        throw new HttpError(403, 'Only the registered participant or event owner may withdraw this entry.');
      }
      const legacyReason = String(reason || '').trim();
      if (legacyOwner && !legacyReason) throw new HttpError(400, 'An event owner must provide a withdrawal reason.');
      if (legacyReason.length > 500) throw new HttpError(400, 'Withdrawal reason must be 500 characters or fewer.');
      if (legacy.supersededByEntry || legacy.legacyStatus === 'withdrawn') {
        return { entry: legacy, duplicate: true, promoted: 0 };
      }
      if (!legacyEvent.published || eventState(legacyEvent, currentFestival.clock) !== 'Open') {
        throw new HttpError(409, 'Entries may be withdrawn only before registration closes.');
      }
      const now = currentFestival.clock;
      const before = legacy.toObject();
      legacy.legacyStatus = 'withdrawn';
      legacy.withdrawnAt = now;
      legacy.withdrawalReason = legacyReason;
      await legacy.save({ session });
      await recordAudit({
        event: legacyEvent._id,
        action: 'event_withdrawn',
        actor: user,
        actorRole: user.role,
        festivalTime: now,
        entityType: 'EventRegistration',
        entityId: legacy._id,
        before,
        after: legacy.toObject(),
        session,
      });
      await Notification.create([{
        recipient: legacy.participant,
        event: legacyEvent._id,
        eventCode: legacyEvent.code,
        kind: 'entry_withdrawn',
        message: `Your legacy entry for ${legacyEvent.code} was withdrawn.${legacyReason ? ` Reason: ${legacyReason}` : ''}`,
        dedupeKey: `legacy-withdrawal:${legacy._id}:${legacy.participant}`,
        occurredAt: now,
      }], { session });
      const promoted = await settleAllWaitingClaims(currentFestival.clock, session);
      return { entry: legacy, duplicate: false, promoted };
    }
    const event = await Event.findById(entry.event).session(session);
    if (!event) throw new HttpError(404, 'Event not found.');
    const isOwner = event.organizer.equals(user._id);
    if (eventId && !isOwner) {
      throw new HttpError(403, 'Only the owner of this event may withdraw an entry as organizer.');
    }
    if (!isOwner && !entry.captain.equals(user._id)) {
      throw new HttpError(403, 'Only the workshop entrant or recorded team captain may withdraw this entry.');
    }
    const withdrawalReason = String(reason || '').trim();
    if (isOwner && !withdrawalReason) {
      throw new HttpError(400, 'An event owner must provide a withdrawal reason.');
    }
    if (withdrawalReason.length > 500) throw new HttpError(400, 'Withdrawal reason must be 500 characters or fewer.');

    if (!entry.active) {
      return { entry, duplicate: true, promoted: 0 };
    }
    if (!event.published || eventState(event, currentFestival.clock) !== 'Open') {
      throw new HttpError(409, 'Entries may be withdrawn only before registration closes.');
    }

    const now = currentFestival.clock;
    const hadConfirmedPlace = entry.status === 'confirmed';
    const before = entry.toObject();
    entry.status = 'withdrawn';
    entry.active = false;
    entry.withdrawnAt = now;
    entry.withdrawalReason = withdrawalReason;
    await entry.save({ session });
    await recordAudit({
      event: event._id,
      action: 'event_withdrawn',
      actor: user,
      actorRole: user.role,
      festivalTime: now,
      entityType: 'EventEntry',
      entityId: entry._id,
      before,
      after: entry.toObject(),
      session,
    });
    const invoice = await EntryInvoice.findOne({ entry: entry._id }).session(session);
    if (invoice) {
      if (hadConfirmedPlace && invoice.verifiedAmount > 0) {
        const entitlement = isOwner
          ? invoice.verifiedAmount
          : roundHalfUp(invoice.verifiedAmount * 0.7);
        invoice.refundEntitlement = entitlement;
      }
      invoice.balance = 0;
      invoice.status = 'settled';
      await invoice.save({ session });
      await PaymentSubmission.updateMany(
        { entry: entry._id, status: 'pending' },
        { $set: { status: 'rejected', reason: 'Voided by withdrawal.', decidedAt: now } },
        { session }
      );
    }
    await EntryMember.updateMany(
      { entry: entry._id, active: true },
      { $set: { active: false, deactivatedAt: now } },
      { session }
    );
    if (entry.team) {
      await CompetitionTeam.updateOne(
        { _id: entry.team, lockedByEntry: entry._id },
        { $set: { lockedByEntry: null } },
        { session }
      );
    }
    const suffix = withdrawalReason ? ` Reason: ${withdrawalReason}` : '';
    const notices = entry.members.map((member) => ({
      recipient: member.participant,
      event: event._id,
      eventCode: event.code,
      team: entry.team,
      entry: entry._id,
      kind: 'entry_withdrawn',
      message: `Your entry for ${event.code} was withdrawn.${suffix}`,
      dedupeKey: `withdrawal:${entry._id}:${member.participant}`,
      occurredAt: now,
    }));
    await Notification.insertMany(notices, { session, ordered: true });

    const promoted = await settleAllWaitingClaims(currentFestival.clock, session);
    return { entry, duplicate: false, promoted, hadConfirmedPlace };
  });
}

module.exports = { withdrawEntry };
