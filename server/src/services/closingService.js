const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EntryMember = require('../models/EntryMember');
const Invitation = require('../models/Invitation');
const CompetitionTeam = require('../models/CompetitionTeam');
const EventRegistration = require('../models/EventRegistration');
const Notification = require('../models/Notification');
const { withFestivalTransaction } = require('./festivalService');
const { recordAudit } = require('./auditService');

async function processDueClosingsInSession(through, session) {
  const events = await Event.find({
    published: true,
    canceledAt: null,
    closing: { $lte: through },
    $or: [{ closingProcessedAt: { $exists: false } }, { closingProcessedAt: null }],
  })
    .sort({ closing: 1, code: 1 })
    .session(session);

  for (const event of events) {
    const before = {
      closingProcessedAt: event.closingProcessedAt || null,
      registrationState: 'Open',
    };
    const pendingInvitations = await Invitation.find({ event: event._id, status: 'pending' })
      .populate('team', 'name')
      .session(session);
    if (pendingInvitations.length) {
      await Invitation.updateMany(
        { _id: { $in: pendingInvitations.map((invitation) => invitation._id) }, status: 'pending' },
        { $set: { status: 'expired', decidedAt: event.closing } },
        { session }
      );
    }

    const waitingEntries = await EventEntry.find({
      event: event._id,
      status: 'waiting',
      active: true,
    }).session(session);
    const waitingIds = waitingEntries.map((entry) => entry._id);
    if (waitingIds.length) {
      await EventEntry.updateMany(
        { _id: { $in: waitingIds }, status: 'waiting', active: true },
        { $set: { status: 'expired', active: false } },
        { session }
      );
      await EntryMember.updateMany(
        { entry: { $in: waitingIds }, active: true },
        { $set: { active: false, deactivatedAt: event.closing } },
        { session }
      );
      await CompetitionTeam.updateMany(
        { lockedByEntry: { $in: waitingIds } },
        { $set: { lockedByEntry: null } },
        { session }
      );
    }

    const notices = [];
    for (const invitation of pendingInvitations) {
      notices.push({
        recipient: invitation.recipient,
        event: event._id,
        eventCode: event.code,
        team: invitation.team && invitation.team._id,
        kind: 'invitation_expired',
        message: `Your invitation to ${invitation.team?.name || 'a team'} expired when registration closed for ${event.code}.`,
        dedupeKey: `closing:invitation:${invitation._id}:${invitation.recipient}`,
        occurredAt: event.closing,
      });
    }
    for (const entry of waitingEntries) {
      for (const member of entry.members) {
        notices.push({
          recipient: member.participant,
          event: event._id,
          eventCode: event.code,
          team: entry.team,
          entry: entry._id,
          kind: 'waiting_expired',
          message: `Your waiting-list entry for ${event.code} expired when registration closed.`,
          dedupeKey: `closing:entry:${entry._id}:${member.participant}`,
          occurredAt: event.closing,
        });
      }
    }
    if (notices.length) await Notification.insertMany(notices, { session, ordered: true });

    event.closingProcessedAt = event.closing;
    await event.save({ session });
    await recordAudit({
      event: event._id,
      action: 'event_closing_processed',
      actorRole: 'System',
      festivalTime: event.closing,
      entityType: 'Event',
      entityId: event._id,
      before,
      after: {
        closingProcessedAt: event.closingProcessedAt,
        expiredInvitationIds: pendingInvitations.map((invitation) => invitation._id),
        expiredWaitingEntryIds: waitingIds,
      },
      session,
    });
  }

  return events.length;
}

async function processDueClosings(through) {
  const hasDueClosing = await Event.exists({
    published: true,
    canceledAt: null,
    closing: { $lte: through },
    $or: [{ closingProcessedAt: { $exists: false } }, { closingProcessedAt: null }],
  });
  if (!hasDueClosing) return 0;
  return withFestivalTransaction((session) => processDueClosingsInSession(through, session));
}

module.exports = { processDueClosings, processDueClosingsInSession };
