const bcrypt = require('bcrypt');
const User = require('../models/User');
const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const EventEntry = require('../models/EventEntry');
const EntryMember = require('../models/EntryMember');
const Notification = require('../models/Notification');
const { requireFestival, festivalDates } = require('../services/festivalService');
const { eventState } = require('../utils/states');
const { formatKarachiDisplay } = require('../utils/time');
const { HttpError } = require('../middleware/auth');
const { eventCapacitySummaries, countConfirmedForParticipant } = require('../services/entryService');
const { listParticipantTeams } = require('../services/teamService');
const { processDueClosings } = require('../services/closingService');

/**
 * Admin: creates ORGANIZER or JUDGE accounts only (public registration
 * remains the only way to create participants; admins are seeded).
 */
async function createUser(req, res, next) {
  try {
    const { name, email, password, role } = req.body || {};
    if (!name || !String(name).trim()) throw new HttpError(400, 'Name is required.');
    if (!email || !String(email).trim()) throw new HttpError(400, 'Email is required.');
    if (!password || String(password).length < 8) {
      throw new HttpError(400, 'Password is required and must be at least 8 characters.');
    }
    if (!['organizer', 'judge'].includes(role)) {
      throw new HttpError(400, 'Account role must be organizer or judge.');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) throw new HttpError(409, 'An account with this email address already exists.');

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role,
      university: '',
    });

    res.status(201).json({ user: user.toSafeJSON(), message: `${role === 'organizer' ? 'Organizer' : 'Judge'} account created.` });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin: lists users with optional search (name or email, case-insensitive
 * substring) and role filter. Passwords and password hashes are never exposed.
 */
async function listUsers(req, res, next) {
  try {
    const { search, role } = req.query;
    const query = {};
    if (role) {
      if (!['participant', 'organizer', 'judge', 'admin'].includes(role)) {
        throw new HttpError(400, 'Role filter is invalid.');
      }

      query.role = role;
    }
    let users = await User.find(query).sort({ role: 1, name: 1 }).lean();
    if (search && String(search).trim()) {
      const s = String(search).trim().toLowerCase();
      users = users.filter(
        (u) => u.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s)
      );
    }
    // deliberately return no password material
    res.json({
      users: users.map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        university: u.university,
        division: u.division,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function listJudges(req, res, next) {
  try {
    const judges = await User.find({ role: 'judge' }).sort({ name: 1 }).lean();
    res.json({ judges: judges.map((judge) => ({
      id: judge._id,
      name: judge.name,
      email: judge.email,
    })) });
  } catch (err) {
    next(err);
  }
}

/** Participant dashboard: identity, personal info, open events, festival info. */
async function participantDashboard(req, res, next) {
  try {
    const festival = await requireFestival();
    const clock = festival.clock;
    await processDueClosings(clock);
    const [entries, registrations, memberships, published, notifications, unreadCount, confirmedCount] = await Promise.all([
      EventEntry.find({ 'members.participant': req.user._id })
        .populate('event')
        .populate('team', 'name captain')
        .sort({ submittedAt: -1 })
        .lean(),
      EventRegistration.find({ participant: req.user._id })
        .populate('event')
        .sort({ createdAt: -1 })
        .lean(),
      EntryMember.find({ participant: req.user._id, active: true })
        .populate('entry', 'status')
        .lean(),
      Event.find({ published: true }).populate('organizer', 'name').lean(),
      Notification.find({ recipient: req.user._id }).sort({ occurredAt: -1 }).limit(50).lean(),
      Notification.countDocuments({ recipient: req.user._id, readAt: null }),
      countConfirmedForParticipant(req.user._id),
    ]);
    const entryByEvent = new Map(
      memberships.map((membership) => [
        String(membership.event),
        membership.entry && membership.entry.status,
      ])
    );
    const legacyEventIds = new Set(
      registrations
        .filter((registration) => !registration.supersededByEntry && registration.legacyStatus !== 'withdrawn' && registration.event)
        .map((registration) => String(registration.event._id))
    );
    const capacitySummaries = await eventCapacitySummaries(published);
    const openEvents = published
      .filter((e) => eventState(e, clock) === 'Open')
      .sort((a, b) => {
        if (a.closing.getTime() !== b.closing.getTime()) return a.closing.getTime() - b.closing.getTime();
        return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
      })
      .map((e) => ({
        code: e.code,
        title: e.title,
        format: e.format,
        fee: e.fee,
        ...capacitySummaries.get(String(e._id)),
        isRegistered: Boolean(entryByEvent.get(String(e._id)) || legacyEventIds.has(String(e._id))),
        entryStatus: entryByEvent.get(String(e._id)) || (legacyEventIds.has(String(e._id)) ? 'confirmed' : null),
        closing: e.closing.toISOString(),
        closingDisplay: formatKarachiDisplay(e.closing),
        eventDate: e.eventDate || null,
        eventStartTime: e.eventStartTime || null,
        eventEndTime: e.eventEndTime || null,
        venue: e.venue || '',
      }));
    const myRegistrations = [
      ...entries.map((entry) => ({
        id: entry._id,
        code: entry.event ? entry.event.code : entry.eventCode,
        title: entry.event ? entry.event.title : entry.eventTitleSnapshot || entry.eventCode,
        format: entry.event ? entry.event.format : entry.eventFormatSnapshot,
        fee: entry.event ? entry.event.fee : entry.eventFeeSnapshot || 0,
        state: entry.event ? eventState(entry.event, clock) : 'Closed',
        status: entry.status,
        archived: Boolean(entry.archivedAt),
        legacy: false,
        canWithdraw: String(entry.captain) === String(req.user._id),
        teamName: entry.team ? entry.team.name : null,
        captain: entry.captainName,
        members: entry.members,
        submittedAt: entry.submittedAt,
        confirmedAt: entry.confirmedAt || null,
        closingDisplay: entry.event ? formatKarachiDisplay(entry.event.closing) : '',
        eventDate: entry.event ? entry.event.eventDate || null : null,
        eventStartTime: entry.event ? entry.event.eventStartTime || null : null,
        eventEndTime: entry.event ? entry.event.eventEndTime || null : null,
        venue: entry.event ? entry.event.venue || '' : '',
        registeredAt: formatKarachiDisplay(entry.submittedAt),
      })),
      ...registrations
      .map((registration) => ({
        id: registration._id,
        code: registration.event ? registration.event.code : registration.eventCodeSnapshot || 'Unknown event',
        title: registration.event ? registration.event.title : registration.eventTitleSnapshot || 'Historical registration',
        format: registration.event ? registration.event.format : registration.eventFormatSnapshot || 'Unknown',
        fee: registration.event ? registration.event.fee : registration.eventFeeSnapshot || 0,
        state: registration.event ? eventState(registration.event, clock) : 'Closed',
        status: registration.supersededByEntry
          ? 'superseded'
          : registration.legacyStatus || 'confirmed',
        archived: Boolean(registration.archivedAt),
        legacy: true,
        canWithdraw: true,
        teamName: null,
        captain: req.user.name,
        members: [{
          participant: req.user._id,
          name: req.user.name,
          email: req.user.email,
          division: req.user.division,
        }],
        submittedAt: registration.createdAt,
        confirmedAt: registration.createdAt,
        supersededByEntry: registration.supersededByEntry || null,
        closingDisplay: registration.event ? formatKarachiDisplay(registration.event.closing) : '',
        eventDate: registration.event ? registration.event.eventDate || null : null,
        eventStartTime: registration.event ? registration.event.eventStartTime || null : null,
        eventEndTime: registration.event ? registration.event.eventEndTime || null : null,
        venue: registration.event ? registration.event.venue || '' : '',
        registeredAt: formatKarachiDisplay(registration.createdAt),
      })),
    ].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
    const teams = await listParticipantTeams(req.user._id);

    res.json({
      identity: req.user.toSafeJSON(),
      personalInfo: {
        name: req.user.name,
        email: req.user.email,
        university: req.user.university,
        division: req.user.division,
        role: req.user.role,
      },
      festival: {
        title: festival.title,
        firstDate: festival.firstDate,
        festivalDates: festivalDates(festival.firstDate),
        clock: clock.toISOString(),
        clockDisplay: formatKarachiDisplay(clock),
      },
      openEvents,
      myRegistrations,
      allowance: {
        limit: 5,
        confirmed: confirmedCount,
        remaining: Math.max(0, 5 - confirmedCount),
      },
      teams: teams.teams,
      invitations: teams.invitations,
      notifications,
      unreadCount,
    });
  } catch (err) {
    next(err);
  }
}

/** Participant profile: only name and university may change. */
async function updateMyProfile(req, res, next) {
  try {
    const body = req.body || {};
    const allowedFields = new Set(['name', 'university']);
    const attemptedProtectedFields = Object.keys(body).filter((key) => !allowedFields.has(key));
    if (attemptedProtectedFields.length) {
      throw new HttpError(400, `Only Name and University may be changed in My Profile. Not allowed: ${attemptedProtectedFields.join(', ')}.`);
    }
    const { name, university } = body;
    if (name !== undefined) {
      if (!String(name).trim()) throw new HttpError(400, 'Name cannot be blank.');
      req.user.name = String(name).trim();
    }
    if (university !== undefined) {
      if (!String(university).trim()) throw new HttpError(400, 'University cannot be blank.');
      req.user.university = String(university).trim();
    }
    // Email, academic division, password and role are deliberately ignored:
    // participants may not change them through the profile form.
    await req.user.save();
    res.json({ user: req.user.toSafeJSON(), message: 'Profile saved.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createUser,
  listUsers,
  listJudges,
  participantDashboard,
  updateMyProfile,
};
