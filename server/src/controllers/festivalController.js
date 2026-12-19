const User = require('../models/User');
const Event = require('../models/Event');
const {
  getFestival,
  requireFestival,
  withFestivalMutationLock,
  withFestivalTransaction,
} = require('../services/festivalService');
const { processDueClosingsInSession } = require('../services/closingService');
const { festivalDateChangeViolation } = require('../utils/festivalRules');
const { eventState } = require('../utils/states');
const { isFestivalRecoveryEnabled } = require('../services/festivalRecoveryService');
const {
  karachiToInstant,
  isValidKarachiDate,
  hasMinutePrecision,
  formatKarachiDateTime,
  formatKarachiDisplay,
} = require('../utils/time');
const { HttpError } = require('../middleware/auth');

/** Admin dashboard: configuration, role totals, and all event-state totals. */
async function getConfig(req, res, next) {
  try {
    const festival = await getFestival();
    const [accountsByRole, events] = await Promise.all([
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      Event.find().lean(),
    ]);

    const counts = { Draft: 0, Upcoming: 0, Open: 0, Closed: 0 };
    let publishedTotal = 0;
    const clock = festival.clock || null;
    for (const event of events) {
      if (!event.published) {
        counts.Draft += 1;
      } else {
        publishedTotal += 1;
        if (clock) counts[eventState(event, clock)] += 1;
        else counts.Upcoming += 1;
      }
    }

    res.json({
      title: festival.title,
      firstDate: festival.firstDate,
      // A published record permanently locks dates even if a previous process
      // failed between publishing the event and persisting the convenience flag.
      datesLocked: Boolean(festival.datesLocked || events.some((event) => event.published)),
      clock: clock ? clock.toISOString() : null,
      clockDisplay: clock ? formatKarachiDisplay(clock) : null,
      clockInput: clock ? formatKarachiDateTime(clock) : '',
      recoveryEnabled: isFestivalRecoveryEnabled(),
      accountsByRole: accountsByRole.reduce((acc, role) => ({ ...acc, [role._id]: role.count }), {
        participant: 0,
        organizer: 0,
        judge: 0,
        admin: 0,
      }),
      eventCounts: counts,
      publishedTotal,
      totalEvents: events.length,
    });
  } catch (err) {
    next(err);
  }
}

/** Saves festival setup; date changes are serialized against event publication. */
async function updateConfig(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await getFestival();
      const body = req.body || {};
      const problems = [];

      if (body.title !== undefined) {
        if (!String(body.title).trim()) problems.push('Festival title cannot be blank.');
        else festival.title = String(body.title).trim();
      }

      if (body.firstDate !== undefined) {
        const firstDate = isValidKarachiDate(body.firstDate);
        if (!firstDate) {
          problems.push('First festival date must be a valid calendar date (YYYY-MM-DD).');
        } else if (firstDate !== festival.firstDate) {
          if (festival.datesLocked) {
            problems.push('The festival dates are locked: the first event has been published, so the first festival date can no longer be changed.');
          } else {
            const events = await Event.find({}, 'code published closing eventDate').lean();
            if (events.some((event) => event.published)) {
              problems.push('The festival dates are locked: the first event has been published, so the first festival date can no longer be changed.');
            } else {
              const violation = festivalDateChangeViolation(events, firstDate);
              if (violation) {
                problems.push(violation);
              } else {
                festival.firstDate = firstDate;
              }
            }
          }
        }
      }

      if (body.clock !== undefined) {
        if (festival.clock) {
          problems.push('The initial festival clock has already been set. Use Advance Clock to move it forward.');
        } else {
          const clock = karachiToInstant(body.clock);
          if (!clock || !hasMinutePrecision(clock)) {
            problems.push('Initial festival clock must be a valid Pakistan-time value with one-minute precision (YYYY-MM-DDTHH:mm).');
          } else {
            festival.clock = clock;
          }
        }
      }

      if (problems.length) throw new HttpError(400, problems.join(' '));
      await festival.save();
      return festival;
    });

    res.json({
      message: 'Festival configuration saved.',
      title: result.title,
      firstDate: result.firstDate,
      clock: result.clock ? result.clock.toISOString() : null,
      clockDisplay: result.clock ? formatKarachiDisplay(result.clock) : null,
      clockInput: result.clock ? formatKarachiDateTime(result.clock) : '',
      datesLocked: result.datesLocked,
    });
  } catch (err) {
    next(err);
  }
}

/** Moves the stored clock strictly forward; never reads the machine clock for event state. */
async function advanceClock(req, res, next) {
  try {
    const festival = await withFestivalTransaction(async (session) => {
      const current = await requireFestival(session);
      const nextClock = karachiToInstant((req.body || {}).time);
      if (!nextClock || !hasMinutePrecision(nextClock)) {
        throw new HttpError(400, 'Advance Clock requires a valid Pakistan-time value with one-minute precision (YYYY-MM-DDTHH:mm).');
      }
      if (nextClock.getTime() <= current.clock.getTime()) {
        throw new HttpError(400, 'The festival clock can only move forward: choose a date and time later than the current stored time.');
      }
      await processDueClosingsInSession(nextClock, session);
      current.clock = nextClock;
      await current.save({ session });
      return current;
    });

    res.json({
      message: 'Festival clock advanced.',
      clock: festival.clock.toISOString(),
      clockDisplay: formatKarachiDisplay(festival.clock),
      clockInput: formatKarachiDateTime(festival.clock),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getConfig, updateConfig, advanceClock };
