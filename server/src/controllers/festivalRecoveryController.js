const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const EventEntry = require('../models/EventEntry');
const EntryMember = require('../models/EntryMember');
const CompetitionTeam = require('../models/CompetitionTeam');
const TeamMembership = require('../models/TeamMembership');
const Invitation = require('../models/Invitation');
const Festival = require('../models/Festival');
const FestivalRecoveryAudit = require('../models/FestivalRecoveryAudit');
const {
  assertFestivalRecoveryEnabled,
  withFestivalRecoveryTransaction,
} = require('../services/festivalRecoveryService');
const { festivalDateChangeViolation } = require('../utils/festivalRules');
const { festivalDates } = require('../services/festivalService');
const {
  karachiToInstant,
  isValidKarachiDate,
  hasMinutePrecision,
  formatKarachiDateTime,
} = require('../utils/time');
const { validateEventOccurrence } = require('../utils/eventValidation');
const { HttpError } = require('../middleware/auth');

const RESET_CONFIRMATION = 'RESET ENTIRE FESTIVAL';

async function getFestivalInSession(session) {
  const festival = await Festival.findOne({ singleton: 'festival' }).session(session);
  if (!festival) throw new HttpError(404, 'Festival configuration was not found.');
  return festival;
}

function auditIdentity(user) {
  if (!user || user.role !== 'admin' || !user._id || !user.name || !user.email) {
    throw new HttpError(403, 'An authenticated administrator is required for festival recovery.');
  }
  return {
    adminId: user._id,
    adminName: user.name,
    adminEmail: user.email,
  };
}

async function writeAudit(session, user, operation, previousValue, newValue) {
  const entry = new FestivalRecoveryAudit({
    operation,
    ...auditIdentity(user),
    previousValue,
    newValue,
  });
  await entry.save({ session });
  return entry;
}

function dateResetViolation(events, firstDate) {
  const standardViolation = festivalDateChangeViolation(events, firstDate);
  if (standardViolation) return standardViolation;

  const dates = festivalDates(firstDate);
  for (const event of events) {
    const hasSchedule = [event.eventDate, event.eventStartTime, event.eventEndTime]
      .some((value) => value !== undefined && value !== null && value !== '');
    if (
      hasSchedule &&
      validateEventOccurrence(
        event.eventDate,
        event.eventStartTime,
        event.eventEndTime,
        dates
      ).length
    ) {
      return `Changing the festival date would invalidate the existing occurrence schedule for event ${event.code}.`;
    }
  }
  return null;
}

async function resetClock(req, res, next) {
  try {
    assertFestivalRecoveryEnabled();
    const body = req.body || {};
    if (body.confirmed !== true) {
      throw new HttpError(400, 'Confirm the festival clock reset before submitting it.');
    }
    const nextClock = karachiToInstant(body.time);
    if (!nextClock || !hasMinutePrecision(nextClock)) {
      throw new HttpError(400, 'Clock reset requires a valid Pakistan-time value with one-minute precision (YYYY-MM-DDTHH:mm).');
    }

    const result = await withFestivalRecoveryTransaction(async (session) => {
      const festival = await getFestivalInSession(session);
      const previousValue = {
        clockPakistanTime: festival.clock ? formatKarachiDateTime(festival.clock) : null,
      };
      const newValue = { clockPakistanTime: formatKarachiDateTime(nextClock) };
      festival.clock = nextClock;
      await festival.save({ session });
      const audit = await writeAudit(session, req.user, 'clock_reset', previousValue, newValue);
      return { festival, audit };
    });

    res.json({
      message: 'Festival clock reset. Event states now reflect the new time.',
      clock: result.festival.clock.toISOString(),
      audit: result.audit,
    });
  } catch (err) {
    next(err);
  }
}

async function resetFirstDate(req, res, next) {
  try {
    assertFestivalRecoveryEnabled();
    const body = req.body || {};
    if (body.confirmed !== true) {
      throw new HttpError(400, 'Confirm the first festival date reset before submitting it.');
    }
    const firstDate = isValidKarachiDate(body.firstDate);
    if (!firstDate) {
      throw new HttpError(400, 'First festival date must be a valid calendar date (YYYY-MM-DD).');
    }

    const result = await withFestivalRecoveryTransaction(async (session) => {
      const festival = await getFestivalInSession(session);
      const events = await Event.find({})
        .select('code closing eventDate eventStartTime eventEndTime')
        .session(session)
        .lean();
      const violation = dateResetViolation(events, firstDate);
      if (violation) throw new HttpError(400, violation);

      const previousValue = {
        firstDate: festival.firstDate || '',
        festivalDates: isValidKarachiDate(festival.firstDate) ? festivalDates(festival.firstDate) : [],
      };
      const newValue = { firstDate, festivalDates: festivalDates(firstDate) };
      festival.firstDate = firstDate;
      await festival.save({ session });
      const audit = await writeAudit(session, req.user, 'first_date_reset', previousValue, newValue);
      return { festival, audit };
    });

    res.json({
      message: 'First festival date reset. Existing events were validated and left unchanged.',
      firstDate: result.festival.firstDate,
      festivalDates: festivalDates(result.festival.firstDate),
      audit: result.audit,
    });
  } catch (err) {
    next(err);
  }
}

async function resetEntireFestival(req, res, next) {
  try {
    assertFestivalRecoveryEnabled();
    if ((req.body || {}).confirmation !== RESET_CONFIRMATION) {
      throw new HttpError(400, `Type "${RESET_CONFIRMATION}" to confirm the entire festival reset.`);
    }

    const result = await withFestivalRecoveryTransaction(async (session) => {
      const festival = await getFestivalInSession(session);
      const eventCount = await Event.countDocuments({}).session(session);
      const registrationCount = await EventRegistration.countDocuments({}).session(session);
      const entryCount = await EventEntry.countDocuments({}).session(session);
      const archivedAt = new Date();
      const previousValue = {
        title: festival.title,
        firstDate: festival.firstDate,
        clockPakistanTime: festival.clock ? formatKarachiDateTime(festival.clock) : null,
        datesLocked: festival.datesLocked,
        eventCount,
        registrationCount,
        entryCount,
      };
      const newValue = {
        title: '',
        firstDate: '',
        clockPakistanTime: null,
        datesLocked: false,
        eventCount: 0,
        registrationCount: 0,
        entryCount: 0,
      };

      const events = await Event.find({}, 'code title format fee').session(session);
      for (const event of events) {
        await EventRegistration.updateMany(
          { event: event._id, archivedAt: null },
          {
            $set: {
              archivedAt,
              eventCodeSnapshot: event.code,
              eventTitleSnapshot: event.title,
              eventFormatSnapshot: event.format,
              eventFeeSnapshot: event.fee,
            },
          },
          { session }
        );
        await EventEntry.updateMany(
          { event: event._id },
          { $set: { active: false, archivedAt } },
          { session }
        );
        await EntryMember.updateMany(
          { event: event._id, active: true },
          { $set: { active: false, deactivatedAt: archivedAt } },
          { session }
        );
        await CompetitionTeam.updateMany(
          { event: event._id },
          { $set: { lockedByEntry: null } },
          { session }
        );
        await TeamMembership.updateMany(
          { event: event._id, active: true },
          { $set: { active: false, leftAt: archivedAt } },
          { session }
        );
        await Invitation.updateMany(
          { event: event._id, status: 'pending' },
          { $set: { status: 'expired', decidedAt: archivedAt } },
          { session }
        );
      }
      await EventRegistration.updateMany(
        { archivedAt: null },
        { $set: { archivedAt } },
        { session }
      );
      const eventDelete = await Event.deleteMany({}, { session });
      festival.title = '';
      festival.firstDate = '';
      festival.clock = undefined;
      festival.datesLocked = false;
      await festival.save({ session });
      const audit = await writeAudit(session, req.user, 'festival_reset', previousValue, newValue);

      return {
        audit,
        eventsDeleted: eventDelete.deletedCount,
        registrationsArchived: registrationCount,
        entriesArchived: entryCount,
      };
    });

    res.json({
      message: 'Festival reset completed. User accounts and recovery audit records were preserved.',
      eventsDeleted: result.eventsDeleted,
      registrationsArchived: result.registrationsArchived,
      entriesArchived: result.entriesArchived,
      audit: result.audit,
    });
  } catch (err) {
    next(err);
  }
}

async function listRecoveryAudit(req, res, next) {
  try {
    assertFestivalRecoveryEnabled();
    const entries = await FestivalRecoveryAudit.find({})
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();
    res.json({ entries });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  resetClock,
  resetFirstDate,
  resetEntireFestival,
  listRecoveryAudit,
  dateResetViolation,
  RESET_CONFIRMATION,
};
