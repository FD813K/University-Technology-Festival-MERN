const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventAllocation = require('../models/EventAllocation');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const EntryMember = require('../models/EntryMember');
const CompetitionTeam = require('../models/CompetitionTeam');
const Invitation = require('../models/Invitation');
const JudgeAssignment = require('../models/JudgeAssignment');
const EntryInvoice = require('../models/EntryInvoice');
const PaymentSubmission = require('../models/PaymentSubmission');
const Notification = require('../models/Notification');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { settleAllWaitingClaims } = require('./entryService');
const { recordAudit } = require('./auditService');

async function cancelEvent({ eventId, user, reason }) {
  if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  const written = String(reason || '').trim();
  if (!written) throw new HttpError(400, 'Cancellation reason is required.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findById(eventId).session(session);
    if (!event) throw new HttpError(404, 'Event not found.');
    if (!event.published) throw new HttpError(409, 'Only published events can be canceled.');
    if (event.canceledAt) return { event, duplicate: true };
    if (event.attendanceOpenedAt) throw new HttpError(409, 'An event cannot be canceled after attendance opens.');

    const before = event.toObject();
    event.canceledAt = festival.clock;
    event.canceledBy = user._id;
    event.cancellationReason = written;
    event.scheduleStatus = 'unscheduled';
    event.venueId = undefined;
    event.venue = '';
    event.scheduledDay = undefined;
    event.scheduledStart = undefined;
    event.scheduledEnd = undefined;
    event.scheduleVersion += 1;
    await event.save({ session });

    await EventAllocation.updateMany(
      { event: event._id, status: 'scheduled' },
      { $set: { status: 'canceled' } },
      { session }
    );
    await JudgeAssignment.deleteMany({ event: event._id }, { session });
    await Invitation.updateMany(
      { event: event._id, status: 'pending' },
      { $set: { status: 'expired', decidedAt: festival.clock } },
      { session }
    );

    const entries = await EventEntry.find({
      event: event._id,
    }).session(session);
    const notices = [];
    for (const entry of entries) {
      if (entry.active) {
        entry.status = 'withdrawn';
        entry.active = false;
        entry.withdrawnAt = festival.clock;
        entry.canceledAt = festival.clock;
        entry.cancellationReason = written;
        await entry.save({ session });
        await EntryMember.updateMany(
          { entry: entry._id, active: true },
          { $set: { active: false, deactivatedAt: festival.clock } },
          { session }
        );
        if (entry.team) {
          await CompetitionTeam.updateOne(
            { _id: entry.team, lockedByEntry: entry._id },
            { $set: { lockedByEntry: null } },
            { session }
          );
        }
        const legacyRegistrations = await EventRegistration.find({
          event: event._id,
          supersededByEntry: null,
          legacyStatus: { $ne: 'withdrawn' },
          archivedAt: null,
        }).session(session);
        for (const legacy of legacyRegistrations) {
          legacy.legacyStatus = 'withdrawn';
          legacy.withdrawnAt = festival.clock;
          legacy.withdrawalReason = written;
          await legacy.save({ session });
          notices.push({
            recipient: legacy.participant,
            event: event._id,
            eventCode: event.code,
            kind: 'event_canceled',
            message: `Event ${event.code} was canceled. Reason: ${written}`,
            dedupeKey: `cancel:${event._id}:legacy:${legacy._id}:${legacy.participant}`,
            occurredAt: festival.clock,
          });
        }
      }
      const invoice = await EntryInvoice.findOne({ entry: entry._id }).session(session);
      if (invoice) {
        const priorEntitlement = invoice.refundEntitlement;
        invoice.refundEntitlement = invoice.verifiedAmount;
        invoice.balance = 0;
        invoice.status = 'settled';
        invoice.canceledAt = festival.clock;
        await invoice.save({ session });
        await PaymentSubmission.updateMany(
          { entry: entry._id, status: 'pending' },
          { $set: { status: 'rejected', reason: 'Voided by event cancellation.', decidedAt: festival.clock } },
          { session }
        );
        if (invoice.refundEntitlement !== priorEntitlement || invoice.verifiedAmount > 0) {
          for (const member of entry.members) {
            notices.push({
              recipient: member.participant,
              event: event._id,
              eventCode: event.code,
              entry: entry._id,
              kind: 'event_canceled',
              message: `Event ${event.code} was canceled. Refund entitlement: PKR ${Math.max(0, invoice.refundEntitlement - invoice.refundPaid)}.`,
              dedupeKey: `cancel:${event._id}:${entry._id}:${member.participant}`,
              occurredAt: festival.clock,
            });
          }
        }
      }
      if (!notices.some((notice) => String(notice.entry) === String(entry._id))) {
        for (const member of entry.members) {
          notices.push({
            recipient: member.participant,
            event: event._id,
            eventCode: event.code,
            entry: entry._id,
            kind: 'event_canceled',
            message: `Event ${event.code} was canceled. Reason: ${written}`,
            dedupeKey: `cancel:${event._id}:${entry._id}:${member.participant}`,
            occurredAt: festival.clock,
          });
        }
      }
    }
    if (notices.length) await Notification.insertMany(notices, { session, ordered: true });
    const promoted = await settleAllWaitingClaims(festival.clock, session);
    await recordAudit({
      event: event._id,
      action: 'event_canceled',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Event',
      entityId: event._id,
      before,
      after: event.toObject(),
      session,
    });
    return { event, entries, promoted, duplicate: false };
  });
}

module.exports = { cancelEvent };
