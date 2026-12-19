const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const Venue = require('../models/Venue');
const EntryMember = require('../models/EntryMember');
const { eventState, sortCatalog } = require('../utils/states');
const { requireFestival, festivalDates } = require('../services/festivalService');
const { formatKarachiDateTime, formatKarachiDisplay } = require('../utils/time');
const { HttpError } = require('../middleware/auth');
const {
  eventCapacitySummaries,
  countConfirmedForParticipant,
} = require('../services/entryService');
const { processDueClosings } = require('../services/closingService');

function publicEventJSON(event, clock) {
  return {
    id: event._id,
    code: event.code,
    title: event.title,
    description: event.description,
    format: event.format,
    fee: event.fee,
    capacity: event.capacity,
    opening: event.opening.toISOString(),
    closing: event.closing.toISOString(),
    openingDisplay: formatKarachiDisplay(event.opening),
    closingDisplay: formatKarachiDisplay(event.closing),
    eventDate: event.eventDate || null,
    eventStartTime: event.eventStartTime || null,
    eventEndTime: event.eventEndTime || null,
    venue: event.venue || '',
    venueId: event.venueId?._id || event.venueId || null,
    venueCode: event.venueId?.code || null,
    venueName: event.venueId?.name || event.venue || null,
    scheduledDay: event.scheduledDay || null,
    scheduledStart: event.scheduledStart ? event.scheduledStart.toISOString() : null,
    scheduledEnd: event.scheduledEnd ? event.scheduledEnd.toISOString() : null,
    scheduleStatus: event.scheduleStatus || 'unscheduled',
    scheduleVersion: event.scheduleVersion || 0,
    canceledAt: event.canceledAt ? event.canceledAt.toISOString() : null,
    cancellationReason: event.cancellationReason || null,
    state: eventState(event, clock),
    organizer: event.organizer && event.organizer.name ? event.organizer.name : undefined,
  };
}

/**
 * Home payload: festival title, dates, profile ID, stored festival time,
 * total published events, and the next three registration deadlines.
 * Deadlines = published events whose closing time is strictly after the
 * stored clock, earliest closing first, event code ascending on ties.
 */
async function homeSummary(req, res, next) {
  try {
    const festival = await requireFestival();
    const published = await Event.find({ published: true }).populate('organizer', 'name').lean();
    const clock = festival.clock;

    const closingSoon = published
      .filter((e) => e.closing.getTime() > clock.getTime())
      .sort((a, b) => {
        if (a.closing.getTime() !== b.closing.getTime()) {
          return a.closing.getTime() - b.closing.getTime();
        }
        return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
      })
      .slice(0, 3)
      .map((e) => ({
        code: e.code,
        title: e.title,
        closing: e.closing.toISOString(),
        closingDisplay: formatKarachiDisplay(e.closing),
        eventDate: e.eventDate || null,
        eventStartTime: e.eventStartTime || null,
        eventEndTime: e.eventEndTime || null,
        venue: e.venue || '',
        state: eventState(e, clock),
      }));
    const deadlineSummaries = await eventCapacitySummaries(
      published.filter((event) => closingSoon.some((deadline) => deadline.code === event.code))
    );

    res.json({
      title: festival.title,
      firstDate: festival.firstDate,
      festivalDates: festivalDates(festival.firstDate),
      clock: clock.toISOString(),
      clockDisplay: formatKarachiDisplay(clock),
      clockInput: formatKarachiDateTime(clock),
      profileId: req.user ? req.user._id.toString() : null,
      profileName: req.user ? req.user.name : null,
      totalPublished: published.length,
      deadlines: closingSoon.map((deadline) => {
        const event = published.find((item) => item.code === deadline.code);
        return { ...deadline, ...(event && deadlineSummaries.get(String(event._id))) };
      }),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Public event catalog. Published events only; drafts never appear here.
 * Query: search, format, state, sort (fee|closing), order (asc|desc), page.
 * Six results per page; total count reflects all matches before pagination.
 */
async function catalog(req, res, next) {
  try {
    const festival = await requireFestival();
    await processDueClosings(festival.clock);
    const clock = festival.clock;
    const { search, format, state, sort, order, day, venue } = req.query;
    if (sort && !['fee', 'closing'].includes(sort)) {
      throw new HttpError(400, 'Sort must be fee or closing.');
    }
    if (order && !['asc', 'desc'].includes(order)) {
      throw new HttpError(400, 'Sort order must be asc or desc.');
    }
    let page = parseInt(req.query.page, 10);
    if (!Number.isInteger(page) || page < 1) page = 1;
    const limit = 6;

    const query = { published: true };
    if (format) {
      if (!['Workshop', 'Competition'].includes(format)) {
        throw new HttpError(400, 'Format filter must be Workshop or Competition.');
      }
      query.format = format;
    }
    if (search && String(search).trim()) {
      // case-insensitive substring match after trimming
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.title = { $regex: escaped, $options: 'i' };
    }

    if (day) {
      if (!festivalDates(festival.firstDate).includes(day)) {
        throw new HttpError(400, 'Day filter must be one of the three festival dates.');
      }
      query.scheduledDay = day;
    }
    if (venue) {
      const selectedVenue = await Venue.findOne({
        code: String(venue).trim().toUpperCase(),
      }).lean();
      if (!selectedVenue) throw new HttpError(404, 'Venue not found.');
      query.venueId = selectedVenue._id;
    }
    let events = await Event.find(query)
      .populate('organizer', 'name')
      .populate('venueId', 'code name');
    if (state) {
      if (!['Upcoming', 'Open', 'Closed', 'Canceled'].includes(state)) {
        throw new HttpError(400, 'State filter must be Upcoming, Open, Closed or Canceled.');
      }
      events = events.filter((e) => eventState(e, clock) === state);
    }

    const sorted = sortCatalog(events, { sort, order, clock });
    const total = sorted.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    if (page > pages) page = pages;
    const slice = sorted.slice((page - 1) * limit, page * limit);
    const summaries = await eventCapacitySummaries(slice);

    res.json({
      events: slice.map((e) => ({
        ...publicEventJSON(e, clock),
        ...summaries.get(String(e._id)),
      })),
      total,
      page,
      pages,
      limit,
    });
  } catch (err) {
    next(err);
  }
}

/** Public event details by code. Drafts: owner and administrator only. */
async function eventDetails(req, res, next) {
  try {
    const festival = await requireFestival();
    await processDueClosings(festival.clock);
    const clock = festival.clock;
    const code = String(req.params.code || '').toUpperCase();
    const event = await Event.findOne({ code })
      .populate('organizer', 'name')
      .populate('venueId', 'code name');
    if (!event) throw new HttpError(404, `No event found with code ${code}.`);

    if (!event.published) {
      const isOwner = Boolean(req.user && event.organizer && req.user._id.equals(event.organizer._id));
      const isAdmin = req.user && req.user.role === 'admin';
      if (!isOwner && !isAdmin) {
        // drafts must never be accessible to unauthorized users — respond as
        // if the record does not exist so drafts are not leaked
        throw new HttpError(404, `No event found with code ${code}.`);
      }
    }

    const [summary, userEntryMember, legacyRegistration] = await Promise.all([
      eventCapacitySummaries([event]).then((items) => items.get(String(event._id))),
      req.user && req.user.role === 'participant'
        ? EntryMember.findOne({ event: event._id, participant: req.user._id, active: true })
            .populate('entry')
            .populate({ path: 'entry', populate: { path: 'team', select: 'name captain' } })
            .lean()
        : null,
      req.user && req.user.role === 'participant'
        ? EventRegistration.exists({
            event: event._id,
            participant: req.user._id,
            supersededByEntry: null,
            legacyStatus: { $ne: 'withdrawn' },
            archivedAt: null,
          })
        : null,
    ]);
    const remainingAllowance = req.user && req.user.role === 'participant'
      ? Math.max(0, 5 - await countConfirmedForParticipant(req.user._id))
      : null;

    res.json({
      event: {
        ...publicEventJSON(event, clock),
        ...summary,
        registeredCount: summary.occupancy,
        isRegistered: Boolean(userEntryMember || legacyRegistration),
        entryStatus: userEntryMember ? userEntryMember.entry.status : legacyRegistration ? 'confirmed' : null,
        remainingAllowance,
        team: userEntryMember && userEntryMember.entry.team
          ? {
            id: userEntryMember.entry.team._id,
            name: userEntryMember.entry.team.name,
            captain: userEntryMember.entry.team.captain,
          }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { homeSummary, catalog, eventDetails, publicEventJSON };
