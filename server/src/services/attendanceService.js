const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EntryInvoice = require('../models/EntryInvoice');
const EntryAttendance = require('../models/EntryAttendance');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { eventState } = require('../utils/states');
const { recordAudit } = require('./auditService');

async function openAttendance({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    if (!event.published || event.canceledAt) throw new HttpError(409, 'Only a published active event can open attendance.');
    if (event.scheduleStatus !== 'scheduled') throw new HttpError(409, 'Attendance requires a scheduled event.');
    if (eventState(event, festival.clock) !== 'Closed') {
      throw new HttpError(409, 'Attendance can open only after registration closes.');
    }
    if (event.attendanceOpenedAt) return { event, duplicate: true };
    event.attendanceOpenedAt = festival.clock;
    await event.save({ session });
    await recordAudit({
      event: event._id,
      action: 'attendance_opened',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Event',
      entityId: event._id,
      after: { attendanceOpenedAt: festival.clock },
      session,
    });
    return { event, duplicate: false };
  });
}

async function markAttendance({ eventId, entryId, participantId, decision, user }) {
  if (![eventId, entryId, participantId].every(mongoose.isValidObjectId)) {
    throw new HttpError(400, 'Event, entry or participant identifier is invalid.');
  }
  if (!['present', 'absent'].includes(decision)) throw new HttpError(400, 'Attendance decision must be present or absent.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    if (!event.attendanceOpenedAt) throw new HttpError(409, 'Attendance is not open.');
    if (event.attendanceFinalizedAt) throw new HttpError(409, 'Final attendance cannot be revised.');
    const entry = await EventEntry.findOne({
      _id: entryId,
      event: event._id,
      status: 'confirmed',
      active: true,
    }).session(session);
    if (!entry) throw new HttpError(404, 'Confirmed entry not found.');
    const member = entry.members.find((item) => String(item.participant) === String(participantId));
    if (!member) throw new HttpError(400, 'The participant is not on this entry roster.');
    if (decision === 'present') {
      const invoice = await EntryInvoice.findOne({ entry: entry._id }).session(session);
      if (!invoice || invoice.status !== 'settled') {
        throw new HttpError(409, 'Only members of fully settled entries may be marked present.');
      }
    }
    const existing = await EntryAttendance.findOne({
      event: event._id,
      entry: entry._id,
      participant: participantId,
    }).session(session);
    if (existing) {
      if (existing.decision === decision) return { attendance: existing, duplicate: true };
      existing.decision = decision;
      existing.decidedAt = festival.clock;
      existing.decidedBy = user._id;
      await existing.save({ session });
      return { attendance: existing, duplicate: false };
    }
    const [attendance] = await EntryAttendance.create([{
      event: event._id,
      entry: entry._id,
      participant: participantId,
      decision,
      decidedAt: festival.clock,
      decidedBy: user._id,
    }], { session });
    await recordAudit({
      event: event._id,
      action: 'attendance_marked',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'EntryAttendance',
      entityId: attendance._id,
      after: attendance.toObject(),
      session,
    });
    return { attendance, duplicate: false };
  });
}

async function finalizeAttendance({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    if (!event.attendanceOpenedAt) throw new HttpError(409, 'Attendance is not open.');
    if (event.attendanceFinalizedAt) return { event, duplicate: true };
    const entries = await EventEntry.find({
      event: event._id,
      status: 'confirmed',
      active: true,
    }).session(session).lean();
    const participantIds = entries.flatMap((entry) => entry.members.map((member) => member.participant));
    const decisions = await EntryAttendance.find({
      event: event._id,
      participant: { $in: participantIds },
    }).session(session).lean();
    const decided = new Set(decisions.map((item) => `${item.entry}:${item.participant}`));
    const missing = entries.flatMap((entry) =>
      entry.members
        .filter((member) => !decided.has(`${entry._id}:${member.participant}`))
        .map((member) => ({ entryId: entry._id, participantId: member.participant }))
    );
    if (missing.length) {
      throw new HttpError(409, 'Every confirmed member needs a present or absent decision before finalization.');
    }
    event.attendanceFinalizedAt = festival.clock;
    await event.save({ session });
    await recordAudit({
      event: event._id,
      action: 'attendance_finalized',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Event',
      entityId: event._id,
      after: { attendanceFinalizedAt: festival.clock },
      session,
    });
    return { event, duplicate: false };
  });
}

module.exports = { openAttendance, markAttendance, finalizeAttendance };
