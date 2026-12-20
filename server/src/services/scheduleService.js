const mongoose = require('mongoose');
const Event = require('../models/Event');
const Venue = require('../models/Venue');
const EventAllocation = require('../models/EventAllocation');
const EventEntry = require('../models/EventEntry');
const JudgeAssignment = require('../models/JudgeAssignment');
const Notification = require('../models/Notification');
const { HttpError } = require('../middleware/auth');
const { requireFestival, festivalDates, withFestivalTransaction } = require('./festivalService');
const { recordAudit } = require('./auditService');
const { validSessionTime, sessionOnFestivalDay } = require('../utils/task3Rules');
const { karachiToInstant } = require('../utils/time');
const { executeIdempotent } = require('./idempotencyService');

function normalizedCode(value) {
  return String(value || '').trim().toUpperCase();
}

function scheduleNotificationDedupeKey(allocationId, version, entryId, participantId) {
  return `schedule:${allocationId}:${version}:${entryId}:${participantId}`;
}

async function createVenue({ user, code, name, seats }) {
  const normalizedName = String(name || '').trim();
  const venueCode = normalizedCode(code);
  if (!venueCode || !/^[A-Z0-9]+$/.test(venueCode)) {
    throw new HttpError(400, 'Venue code may contain only uppercase letters and digits.');
  }
  if (!normalizedName) throw new HttpError(400, 'Venue name is required.');
  if (!Number.isInteger(Number(seats)) || Number(seats) <= 0) {
    throw new HttpError(400, 'Venue seat count must be a positive whole number.');
  }
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    try {
      const [venue] = await Venue.create([{
        code: venueCode,
        name: normalizedName,
        seats: Number(seats),
      }], { session });
      await recordAudit({
        action: 'venue_created',
        actor: user,
        actorRole: user.role,
        festivalTime: festival.clock,
        entityType: 'Venue',
        entityId: venue._id,
        after: venue.toObject(),
        session,
      });
      return venue;
    } catch (error) {
      if (error && error.code === 11000) {
        throw new HttpError(409, 'Venue code and name must be unique.');
      }
      throw error;
    }
  });
}

async function listVenues() {
  const venues = await Venue.find().sort({ code: 1 }).lean();
  if (!venues.length) return [];
  const allocations = await EventAllocation.find({
    venue: { $in: venues.map((venue) => venue._id) },
    status: 'scheduled',
  }).populate('event', 'code title format capacity').sort({ day: 1, start: 1 }).lean();
  const byVenue = new Map(venues.map((venue) => [String(venue._id), []]));
  for (const allocation of allocations) {
    if (!allocation.event) continue;
    byVenue.get(String(allocation.venue))?.push({
      eventCode: allocation.event.code,
      eventTitle: allocation.event.title,
      day: allocation.day,
      start: allocation.start,
      end: allocation.end,
      version: allocation.version,
      requiredSeats: allocation.event.format === 'Competition'
        ? allocation.event.capacity * 4
        : allocation.event.capacity,
    });
  }
  return venues.map((venue) => ({
    ...venue,
    allocations: byVenue.get(String(venue._id)) || [],
  }));
}

async function updateVenue({ user, venueId, code, name, seats }) {
  if (!mongoose.isValidObjectId(venueId)) throw new HttpError(400, 'Venue identifier is invalid.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const venue = await Venue.findById(venueId).session(session);
    if (!venue) throw new HttpError(404, 'Venue not found.');
    const before = venue.toObject();
    if (code !== undefined) {
      const venueCode = normalizedCode(code);
      if (!venueCode || !/^[A-Z0-9]+$/.test(venueCode)) {
        throw new HttpError(400, 'Venue code may contain only uppercase letters and digits.');
      }
      venue.code = venueCode;
    }
    if (name !== undefined) {
      if (!String(name).trim()) throw new HttpError(400, 'Venue name cannot be blank.');
      venue.name = String(name).trim();
    }
    if (seats !== undefined) {
      if (!Number.isInteger(Number(seats)) || Number(seats) <= 0) {
        throw new HttpError(400, 'Venue seat count must be a positive whole number.');
      }
      venue.seats = Number(seats);
    }
    if (venue.seats < before.seats) {
      const allocations = await EventAllocation.find({
        venue: venue._id,
        status: 'scheduled',
      }).populate('event', 'code format capacity').session(session).lean();
      const incompatible = allocations.find((allocation) => {
        const required = allocation.event?.format === 'Competition'
          ? allocation.event.capacity * 4
          : allocation.event?.capacity;
        return required && venue.seats < required;
      });
      if (incompatible) {
        const required = incompatible.event.format === 'Competition'
          ? incompatible.event.capacity * 4
          : incompatible.event.capacity;
        throw new HttpError(
          409,
          `${incompatible.event.code} requires ${required} seats; this venue would have ${venue.seats}. Capacity cannot be reduced below an active allocation requirement.`
        );
      }
    }
    try {
      await venue.save({ session });
    } catch (error) {
      if (error && error.code === 11000) throw new HttpError(409, 'Venue code and name must be unique.');
      throw error;
    }
    await recordAudit({
      action: 'venue_updated',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Venue',
      entityId: venue._id,
      before,
      after: venue.toObject(),
      session,
    });
    return venue;
  });
}

function sessionProblems(event, venue, day, start, end, festival) {
  const problems = [];
  if (!festivalDates(festival.firstDate).includes(day)) {
    problems.push('The session day must be one of the three festival dates.');
  }
  if (!validSessionTime(start) || !validSessionTime(end)) {
    problems.push('Session times must be on the hour or half hour from 09:00 through 18:00.');
  }
  if (!sessionOnFestivalDay(start, end, day)) {
    problems.push('Session start and end must both fall on the selected festival day.');
  }
  if (start && end && start.getTime() >= end.getTime()) {
    problems.push('Session end must be later than start.');
  }
  const requiredSeats = event.format === 'Competition' ? event.capacity * 4 : event.capacity;
  if (venue.seats < requiredSeats) {
    problems.push(`${venue.code} has ${venue.seats} seats; ${event.format === 'Competition' ? 'a competition' : 'a workshop'} requires ${requiredSeats}.`);
  }
  return problems;
}

async function findConflicts(event, venueId, start, end, session) {
  const allocations = await EventAllocation.find({
    status: 'scheduled',
    event: { $ne: event._id },
    start: { $lt: end },
    end: { $gt: start },
  }).session(session).lean();

  const conflicts = [];
  for (const allocation of allocations) {
    if (String(allocation.venue) === String(venueId)) {
      conflicts.push({
        type: 'venue',
        allocationId: allocation._id,
        eventId: allocation.event,
        start: allocation.start,
        end: allocation.end,
      });
    }

  }

  const confirmedEntries = await EventEntry.find({
    event: event._id,
    status: 'confirmed',
    active: true,
  }).session(session).lean();
  const participantIds = confirmedEntries.flatMap((entry) => entry.members.map((member) => member.participant));

  if (participantIds.length) {
    const otherEntries = await EventEntry.find({
      event: { $ne: event._id },
      status: 'confirmed',
      active: true,
      'members.participant': { $in: participantIds },
    }).session(session).lean();
    const otherEventIds = [...new Set(otherEntries.map((entry) => String(entry.event)))];
    const participantAllocations = await EventAllocation.find({
      event: { $in: otherEventIds },
      status: 'scheduled',
      start: { $lt: end },
      end: { $gt: start },
    }).session(session).lean();
    for (const allocation of participantAllocations) {
      conflicts.push({
        type: 'participant',
        allocationId: allocation._id,
        eventId: allocation.event,
        start: allocation.start,
        end: allocation.end,
      });
    }
  }

  const assignments = await JudgeAssignment.find({ event: event._id }).session(session).lean();
  if (assignments.length) {
    const judgeIds = assignments.map((assignment) => assignment.judge);
    const otherAssignments = await JudgeAssignment.find({
      event: { $ne: event._id },
      judge: { $in: judgeIds },
    }).session(session).lean();
    const otherEventIds = [...new Set(otherAssignments.map((assignment) => String(assignment.event)))];
    const judgeAllocations = await EventAllocation.find({
      event: { $in: otherEventIds },
      status: 'scheduled',
      start: { $lt: end },
      end: { $gt: start },
    }).session(session).lean();
    for (const allocation of judgeAllocations) {
      conflicts.push({
        type: 'judge',
        allocationId: allocation._id,
        eventId: allocation.event,
        start: allocation.start,
        end: allocation.end,
      });
    }
  }

  const eventIds = [...new Set(conflicts.map((conflict) => String(conflict.eventId)))];
  const events = await Event.find({ _id: { $in: eventIds } })
    .session(session)
    .select('code')
    .lean();
  const codes = new Map(events.map((item) => [String(item._id), item.code]));
  return conflicts.map((conflict) => ({
    ...conflict,
    eventCode: codes.get(String(conflict.eventId)) || 'Unknown',
  }));
}

async function entryScheduleConflicts(event, roster, session) {
  if (!event || event.scheduleStatus !== 'scheduled' || !event.scheduledStart || !event.scheduledEnd) {
    return [];
  }
  const participantIds = roster.map((member) => member.participant);
  const entries = await EventEntry.find({
    event: { $ne: event._id },
    status: 'confirmed',
    active: true,
    'members.participant': { $in: participantIds },
  }).session(session).lean();
  const eventIds = [...new Set(entries.map((entry) => String(entry.event)))];
  if (!eventIds.length) return [];
  const allocations = await EventAllocation.find({
    event: { $in: eventIds },
    status: 'scheduled',
    start: { $lt: event.scheduledEnd },
    end: { $gt: event.scheduledStart },
  }).session(session).lean();
  const affectedEvents = await Event.find({ _id: { $in: allocations.map((item) => item.event) } })
    .session(session)
    .select('code')
    .lean();
  const codes = new Map(affectedEvents.map((item) => [String(item._id), item.code]));
  return allocations.map((allocation) => ({
    type: 'participant',
    allocationId: allocation._id,
    eventId: allocation.event,
    eventCode: codes.get(String(allocation.event)) || 'Unknown',
    start: allocation.start,
    end: allocation.end,
  }));
}

async function allocateEvent({
  eventId,
  user,
  venueId,
  day,
  start,
  end,
  expectedVersion,
  idempotencyKey,
}) {
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(venueId)) {
    throw new HttpError(400, 'Event or venue identifier is invalid.');
  }
  const startDate = start instanceof Date ? start : karachiToInstant(start);
  const endDate = end instanceof Date ? end : karachiToInstant(end);
  if (!startDate || !endDate) {
    throw new HttpError(400, 'Session start and end must be valid Pakistan-time date and time values (YYYY-MM-DDTHH:mm).');
  }
  return withFestivalTransaction(async (session) => {
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    return executeIdempotent({
      key: idempotencyKey,
      operation: 'schedule_allocate',
      request: {
        eventId: String(eventId),
        organizerId: String(user._id),
        venueId: String(venueId),
        day,
        start: startDate,
        end: endDate,
        expectedVersion,
      },
      matchesLegacyResponse: (response) => {
        const allocation = response && response.allocation;
        return Boolean(response && allocation) &&
          String(response.event && (response.event._id || response.event.id)) === String(event._id) &&
          String(allocation.venue) === String(venueId) &&
          allocation.day === day &&
          new Date(allocation.start).getTime() === startDate.getTime() &&
          new Date(allocation.end).getTime() === endDate.getTime() &&
          Number(allocation.version) === Number(expectedVersion) + 1;
      },
      session,
      run: async () => {
        const festival = await requireFestival(session);
        if (!event.published) throw new HttpError(409, 'Only published events can be allocated.');
        if (event.canceledAt) throw new HttpError(409, 'Canceled events cannot be scheduled.');
        if (event.attendanceOpenedAt) throw new HttpError(409, 'A session cannot be moved after attendance opens.');
        if (event.scheduleStatus === 'scheduled' && expectedVersion !== event.scheduleVersion) {
          const current = await EventAllocation.findOne({
            event: event._id,
            status: 'scheduled',
          }).populate('venue', 'code name').session(session).lean();
          const error = new HttpError(409, 'This allocation is obsolete. Review the current allocation before retrying.');
          error.latestAllocation = current ? {
            venueId: current.venue?._id || current.venue,
            venueCode: current.venue?.code || null,
            venueName: current.venue?.name || null,
            day: current.day,
            start: current.start,
            end: current.end,
            version: current.version,
          } : null;
          throw error;
        }
        const venue = await Venue.findById(venueId).session(session);
        if (!venue) throw new HttpError(404, 'Venue not found.');
        const problems = sessionProblems(event, venue, day, startDate, endDate, festival);
        if (problems.length) throw new HttpError(400, problems.join(' '));

        const conflicts = await findConflicts(event, venue._id, startDate, endDate, session);
        if (conflicts.length) {
          const error = new HttpError(409, 'The requested session conflicts with existing commitments.');
          error.conflicts = conflicts;
          throw error;
        }

        const before = {
          scheduleStatus: event.scheduleStatus,
          venueId: event.venueId,
          scheduledDay: event.scheduledDay,
          scheduledStart: event.scheduledStart,
          scheduledEnd: event.scheduledEnd,
          scheduleVersion: event.scheduleVersion,
        };
        const previousStatus = event.scheduleStatus;
        const allocation = await EventAllocation.findOneAndUpdate(
          { event: event._id, status: 'scheduled' },
          {
            $set: {
              venue: venue._id,
              day,
              start: startDate,
              end: endDate,
              version: event.scheduleVersion + 1,
            },
          },
          { upsert: true, new: true, session, setDefaultsOnInsert: true }
        );
        event.venueId = venue._id;
        event.venue = venue.name;
        event.scheduledDay = day;
        event.scheduledStart = startDate;
        event.scheduledEnd = endDate;
        event.scheduleStatus = 'scheduled';
        event.scheduleVersion = allocation.version;
        await event.save({ session });
        const confirmedEntries = await EventEntry.find({
          event: event._id,
          status: 'confirmed',
          active: true,
        }).session(session).lean();
        const notices = confirmedEntries.flatMap((entry) =>
          entry.members.map((member) => ({
            recipient: member.participant,
            event: event._id,
            eventCode: event.code,
            entry: entry._id,
            kind: previousStatus === 'scheduled' ? 'session_moved' : 'session_allocated',
            message: previousStatus === 'scheduled'
              ? `The session for ${event.code} was moved.`
              : `A session was allocated for ${event.code}.`,
            dedupeKey: scheduleNotificationDedupeKey(
              allocation._id,
              allocation.version,
              entry._id,
              member.participant
            ),
            occurredAt: festival.clock,
          }))
        );
        if (notices.length) await Notification.insertMany(notices, { session, ordered: true });
        const { settleAllWaitingClaims } = require('./entryService');
        await settleAllWaitingClaims(festival.clock, session);
        await recordAudit({
          event: event._id,
          action: previousStatus === 'scheduled' ? 'session_moved' : 'session_allocated',
          actor: user,
          actorRole: user.role,
          festivalTime: festival.clock,
          entityType: 'EventAllocation',
          entityId: allocation._id,
          before,
          after: allocation.toObject(),
          session,
        });
        return { event, allocation, conflicts: [] };
        },
      });
    });
}

module.exports = {
  createVenue,
  listVenues,
  updateVenue,
  allocateEvent,
  findConflicts,
  entryScheduleConflicts,
  scheduleNotificationDedupeKey,
};
