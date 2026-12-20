const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const { eventState } = require('../utils/states');
const {
  validateEventWindow,
  validateRegistrationClosing,
  competitionWindowCapViolation,
} = require('../utils/festivalRules');
const { requireFestival, festivalDates, withFestivalMutationLock } = require('../services/festivalService');
const { karachiToInstant, formatKarachiDisplay, formatKarachiDateTime } = require('../utils/time');
const { HttpError } = require('../middleware/auth');
const {
  isValidEventCode,
  parseWholeNumberInRange,
  validateOptionalEventOccurrence,
} = require('../utils/eventValidation');
const { publicEventJSON } = require('./publicController');
const { eventCapacitySummaries, eventCapacitySummary, entryConfirmationBlockers, DIVISION_RANK } = require('../services/entryService');
const EventEntry = require('../models/EventEntry');
const Invitation = require('../models/Invitation');
const { processDueClosings } = require('../services/closingService');

function ownEventJSON(event, clock, capacitySummary = {}) {
  return {
    ...publicEventJSON(event, clock),
    ...capacitySummary,
    description: event.description,
    capacity: event.capacity,
    published: event.published,
    openingInput: formatKarachiDateTime(event.opening),
    closingInput: formatKarachiDateTime(event.closing),
  };
}

function parseWindow(body) {
  const parse = (value) => (value instanceof Date ? value : karachiToInstant(value));
  const opening = parse(body.opening);
  const closing = parse(body.closing);
  const problems = [];
  if (!opening) problems.push('Opening time must be a valid date and time (YYYY-MM-DDTHH:mm, Pakistan time, one-minute precision).');
  if (!closing) problems.push('Closing time must be a valid date and time (YYYY-MM-DDTHH:mm, Pakistan time, one-minute precision).');
  return { opening, closing, problems };
}

function hasOccurrenceValues(date, start, end) {
  return [date, start, end].some((value) =>
    value !== undefined &&
    value !== null &&
    (typeof value !== 'string' || value.trim() !== '')
  );
}

/** Lists the logged-in organizer's own events, including drafts. */
async function listMine(req, res, next) {
  try {
    const festival = await requireFestival();
    await processDueClosings(festival.clock);
    const { search } = req.query;
    const query = { organizer: req.user._id };
    let events = await Event.find(query).populate('organizer', 'name').lean();
    if (search && String(search).trim()) {
      const value = String(search).trim().toLowerCase();
      events = events.filter((event) =>
        event.title.toLowerCase().includes(value) || event.code.toLowerCase().includes(value)
      );
    }
    events.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const summaries = await eventCapacitySummaries(events);
    res.json({
      events: events.map((event) => ownEventJSON(event, festival.clock, summaries.get(String(event._id)))),
      festivalDates: festivalDates(festival.firstDate),
      festivalClock: festival.clock.toISOString(),
      festivalClockDisplay: formatKarachiDisplay(festival.clock),
    });
  } catch (err) {
    next(err);
  }
}

async function listEntries(req, res, next) {
  try {
    const festival = await requireFestival();
    await processDueClosings(festival.clock);
    const currentFestival = await requireFestival();
    const event = await findOwnEvent(req);
    const [entries, legacyRegistrations, pendingInvitations, capacity] = await Promise.all([
      EventEntry.find({ event: event._id }).populate('team', 'name').lean(),
      EventRegistration.find({ event: event._id })
        .populate('participant', 'name email division')
        .lean(),
      Invitation.find({ event: event._id, status: 'pending' })
        .populate('team', 'name')
        .populate('sender', 'name email')
        .populate('recipient', 'name email')
        .sort({ createdAt: 1 })
        .lean(),
      eventCapacitySummary(event),
    ]);

    const waiting = entries
      .filter((entry) => entry.status === 'waiting' && entry.active)
      .sort((left, right) =>
        DIVISION_RANK[left.division] - DIVISION_RANK[right.division] ||
        left.queueSequence - right.queueSequence
      );
    const nonWaiting = entries
      .filter((entry) => !(entry.status === 'waiting' && entry.active))
      .sort((left, right) => new Date(right.submittedAt) - new Date(left.submittedAt));
    const claims = [];
    for (const entry of [...waiting, ...nonWaiting]) {
      const blockingMembers = [];
      let blockingConflicts = [];
      let entryUnavailable = false;
      if (entry.status === 'waiting' && entry.active) {
        const blockers = await entryConfirmationBlockers(entry);
        blockingMembers.push(...blockers.blockingMembers);
        blockingConflicts = blockers.blockingConflicts;
        entryUnavailable = blockers.unavailable;
      }
      claims.push({
        ...entry,
        teamName: entry.team ? entry.team.name : null,
        blockingMembers,
        blockingConflicts,
        entryUnavailable,
      });
    }

    const legacyClaims = legacyRegistrations.map((registration) => ({
      id: registration._id,
      event: registration.event,
      eventCode: event.code,
      kind: 'legacy',
      status: registration.supersededByEntry
        ? 'superseded'
        : registration.legacyStatus || 'confirmed',
      active: !registration.supersededByEntry && registration.legacyStatus !== 'withdrawn',
      legacy: true,
      submittedAt: registration.createdAt,
      confirmedAt: registration.createdAt,
      withdrawnAt: registration.withdrawnAt || null,
      withdrawalReason: registration.withdrawalReason || '',
      captainName: registration.participant ? registration.participant.name : 'Legacy participant',
      members: registration.participant ? [{
        participant: registration.participant._id,
        name: registration.participant.name,
        email: registration.participant.email,
        division: registration.participant.division,
      }] : [],
      blockingMembers: [],
      supersededByEntry: registration.supersededByEntry || null,
    }));

    res.json({
      event: ownEventJSON(event, currentFestival.clock, capacity),
      capacity,
      claims: [...claims, ...legacyClaims],
      pendingInvitations,
    });
  } catch (err) {
    next(err);
  }
}

/** Creates a draft while holding the shared calendar lock against date changes. */
async function create(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await requireFestival();
      const body = req.body || {};
      const problems = [];
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      if (!isValidEventCode(code)) {
        problems.push('Event codes may contain only uppercase English letters and digits.');
      } else if (await Event.exists({ code })) {
        problems.push(`Event code ${code} is already in use.`);
      }
      if (!body.title || !String(body.title).trim()) problems.push('Title cannot be blank.');
      if (!body.description || !String(body.description).trim()) problems.push('Description cannot be blank.');
      if (!['Workshop', 'Competition'].includes(body.format)) problems.push('Format must be Workshop or Competition.');

      const capacity = parseWholeNumberInRange(body.capacity, 1, 24);
      if (capacity === null) problems.push('Capacity must be a whole number between 1 and 24.');
      const fee = parseWholeNumberInRange(body.fee, 0, 5500);
      if (fee === null) problems.push('Entry fee must be a whole number between PKR 0 and PKR 5,500.');

      const { opening, closing, problems: windowProblems } = parseWindow(body);
      problems.push(...windowProblems);
      if (opening && closing) problems.push(...validateEventWindow(opening, closing));
      if (closing) problems.push(...validateRegistrationClosing(closing, festival.firstDate));
      problems.push(...validateOptionalEventOccurrence(
        body.eventDate,
        body.eventStartTime,
        body.eventEndTime,
        festivalDates(festival.firstDate)
      ));
      if (body.venue !== undefined && body.venue !== null && typeof body.venue !== 'string') {
        problems.push('Venue must be text.');
      }
      if (problems.length) throw new HttpError(400, problems.join(' '));

      const event = await Event.create({
        code,
        title: String(body.title).trim(),
        description: String(body.description).trim(),
        format: body.format,
        capacity,
        fee,
        opening,
        closing,
        eventDate: typeof body.eventDate === 'string' && body.eventDate.trim() ? body.eventDate.trim() : undefined,
        eventStartTime: typeof body.eventStartTime === 'string' && body.eventStartTime.trim() ? body.eventStartTime.trim() : undefined,
        eventEndTime: typeof body.eventEndTime === 'string' && body.eventEndTime.trim() ? body.eventEndTime.trim() : undefined,
        venue: typeof body.venue === 'string' ? body.venue.trim() : '',
        organizer: req.user._id,
        published: false,
      });
      return { event, clock: festival.clock };
    });

    res.status(201).json({
      event: ownEventJSON(result.event, result.clock),
      message: 'Event created as a draft.',
    });
  } catch (err) {
    next(err);
  }
}

async function findOwnEvent(req) {
  const event = await Event.findById(req.params.id).populate('organizer', 'name');
  if (!event) throw new HttpError(404, 'Event not found.');
  if (!event.organizer || !event.organizer._id.equals(req.user._id)) {
    throw new HttpError(403, 'Only the owner may perform event-management operations on this event.');
  }
  return event;
}

/** Rejected edits are never persisted; all calendar-sensitive edits are serialized. */
async function update(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await requireFestival();
      const clock = festival.clock;
      const event = await findOwnEvent(req);
      if (event.canceledAt) throw new HttpError(409, 'A canceled event cannot be reopened or edited.');
      const body = req.body || {};
      const state = eventState(event, clock);
      const problems = [];
      if (body.code !== undefined && String(body.code).trim() !== event.code) {
        problems.push('Event code is immutable and cannot be changed after creation.');
      }

      const nextTitle = body.title !== undefined ? String(body.title).trim() : event.title;
      const nextDescription = body.description !== undefined ? String(body.description).trim() : event.description;
      if (!nextTitle) problems.push('Title cannot be blank.');
      if (!nextDescription) problems.push('Description cannot be blank.');
      event.title = nextTitle;
      event.description = nextDescription;

      if (!event.published || state === 'Upcoming') {
        if (body.format !== undefined) {
          if (!['Workshop', 'Competition'].includes(body.format)) problems.push('Format must be Workshop or Competition.');
          else event.format = body.format;
        }
        if (body.capacity !== undefined) {
          const capacity = parseWholeNumberInRange(body.capacity, 1, 24);
          if (capacity === null) problems.push('Capacity must be a whole number between 1 and 24.');
          else event.capacity = capacity;
        }
        if (body.fee !== undefined) {
          const fee = parseWholeNumberInRange(body.fee, 0, 5500);
          if (fee === null) problems.push('Entry fee must be a whole number between PKR 0 and PKR 5,500.');
          else event.fee = fee;
        }

        const occurrenceFields = ['eventDate', 'eventStartTime', 'eventEndTime', 'venue'];
        const occurrenceChanged = occurrenceFields.some((field) => body[field] !== undefined);
        if (occurrenceChanged) {
          const eventDate = body.eventDate !== undefined ? body.eventDate : event.eventDate;
          const eventStartTime = body.eventStartTime !== undefined ? body.eventStartTime : event.eventStartTime;
          const eventEndTime = body.eventEndTime !== undefined ? body.eventEndTime : event.eventEndTime;
          if (!hasOccurrenceValues(eventDate, eventStartTime, eventEndTime)) {
            event.eventDate = undefined;
            event.eventStartTime = undefined;
            event.eventEndTime = undefined;
          }
          problems.push(...validateOptionalEventOccurrence(
            eventDate,
            eventStartTime,
            eventEndTime,
            festivalDates(festival.firstDate)
          ));
          if (body.venue !== undefined && body.venue !== null && typeof body.venue !== 'string') {
            problems.push('Venue must be text.');
          }
          if (hasOccurrenceValues(eventDate, eventStartTime, eventEndTime)) {
            if (typeof eventDate === 'string') event.eventDate = eventDate.trim();
            if (typeof eventStartTime === 'string') event.eventStartTime = eventStartTime.trim();
            if (typeof eventEndTime === 'string') event.eventEndTime = eventEndTime.trim();
          }
          if (body.venue !== undefined) event.venue = typeof body.venue === 'string' ? body.venue.trim() : '';
        }

        const { opening, closing, problems: windowProblems } = parseWindow({
          opening: body.opening !== undefined ? body.opening : event.opening,
          closing: body.closing !== undefined ? body.closing : event.closing,
        });
        problems.push(...windowProblems);
        if (opening && closing) {
          problems.push(...validateEventWindow(opening, closing));
          const registrationWindowChanged =
            opening.getTime() !== event.opening.getTime() ||
            closing.getTime() !== event.closing.getTime();
          if (registrationWindowChanged) {
            problems.push(...validateRegistrationClosing(closing, festival.firstDate));
          }
          if (event.published && opening.getTime() <= clock.getTime()) {
            problems.push('A published Upcoming event must remain scheduled to open after the current festival clock.');
          }
          event.opening = opening;
          event.closing = closing;
        }
      } else if (
        body.format !== undefined || body.capacity !== undefined || body.fee !== undefined ||
        body.opening !== undefined || body.closing !== undefined ||
        body.eventDate !== undefined || body.eventStartTime !== undefined ||
        body.eventEndTime !== undefined || body.venue !== undefined
      ) {
        problems.push(`This event is ${state}: after a published event opens, only the title and description remain editable.`);
      }

      // Event code is immutable and is never copied from request data.
      if (problems.length) throw new HttpError(400, problems.join(' '));

      if (event.published && event.format === 'Competition') {
        const peers = await Event.find({
          published: true,
          format: 'Competition',
          fee: event.fee,
          _id: { $ne: event._id },
        });
        const violation = competitionWindowCapViolation(peers, event);
        if (violation) throw new HttpError(409, violation);
      }

      await event.save();
      return { event, clock };
    });

    res.json({ event: ownEventJSON(result.event, result.clock), message: 'Event saved.' });
  } catch (err) {
    next(err);
  }
}

/** Publishes a draft only while the stored clock is strictly before opening. */
async function publish(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await requireFestival();
      const clock = festival.clock;
      const event = await findOwnEvent(req);
      if (event.canceledAt) throw new HttpError(409, 'A canceled event cannot be republished.');
      if (event.published) throw new HttpError(400, 'This event is already published.');
      if (clock.getTime() >= event.opening.getTime()) {
        throw new HttpError(400, 'Publication is permitted only before the event opening time. Advance Clock cannot make a draft event publishable after its opening.');
      }

      const problems = [
        ...validateEventWindow(event.opening, event.closing),
        ...validateRegistrationClosing(event.closing, festival.firstDate),
      ];
      problems.push(...validateOptionalEventOccurrence(
        event.eventDate,
        event.eventStartTime,
        event.eventEndTime,
        festivalDates(festival.firstDate)
      ));
      if (problems.length) throw new HttpError(400, problems.join(' '));

      if (event.format === 'Competition') {
        const peers = await Event.find({
          published: true,
          format: 'Competition',
          fee: event.fee,
          _id: { $ne: event._id },
        });
        const violation = competitionWindowCapViolation(peers, event);
        if (violation) throw new HttpError(409, violation);
      }

      event.published = true;
      await event.save();
      if (!festival.datesLocked) {
        try {
          festival.datesLocked = true;
          await festival.save();
        } catch (error) {
          // Best-effort rollback if the date-lock write fails after publication.
          event.published = false;
          try {
            await event.save();
          } catch (rollbackError) {
            console.error('CRITICAL: publication rollback failed:', rollbackError);
          }
          throw error;
        }
      }
      return { event, clock };
    });

    res.json({
      event: ownEventJSON(result.event, result.clock),
      message: `Event ${result.event.code} published.`,
    });
  } catch (err) {
    next(err);
  }
}

/** Unpublishes only before opening; serialization immediately frees its slot. */
async function unpublish(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await requireFestival();
      const event = await findOwnEvent(req);
      if (event.canceledAt) throw new HttpError(409, 'A canceled event cannot be unpublished.');
      if (!event.published) throw new HttpError(400, 'This event is already a draft.');
      const state = eventState(event, festival.clock);
      if (state !== 'Upcoming') {
        throw new HttpError(400, `Publication and unpublication are permitted only before opening. This event is ${state} and can no longer be unpublished.`);
      }

      // A successful first publication permanently locks festival dates.
      // Repair the flag here if the process previously stopped after saving
      // the published event but before saving datesLocked=true.
      if (!festival.datesLocked) {
        festival.datesLocked = true;
        await festival.save();
      }

      event.published = false;
      await event.save();
      return { event, clock: festival.clock };
    });

    res.json({ event: ownEventJSON(result.event, result.clock), message: `Event ${result.event.code} unpublished.` });
  } catch (err) {
    next(err);
  }
}

/** Deletes an organizer-owned draft only when it has no participant records. */
async function remove(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      await requireFestival();
      const event = await findOwnEvent(req);
      if (event.canceledAt) throw new HttpError(409, 'A canceled event cannot be deleted.');
      if (event.published) {
        throw new HttpError(409, 'Only draft events can be deleted. Unpublish an upcoming event first.');
      }
      if (await EventRegistration.exists({ event: event._id })) {
        throw new HttpError(409, 'This draft has participant registrations and cannot be deleted.');
      }
      if (await EventEntry.exists({ event: event._id })) {
        throw new HttpError(409, 'This draft has participant entries and cannot be deleted.');
      }

      const code = event.code;
      await event.deleteOne();
      return { code };
    });

    res.json({
      code: result.code,
      message: `Draft event ${result.code} deleted.`,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listMine, listEntries, create, update, publish, unpublish, remove };
