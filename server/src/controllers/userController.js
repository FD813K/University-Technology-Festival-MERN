const bcrypt = require('bcrypt');
const User = require('../models/User');
const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const { requireFestival, festivalDates } = require('../services/festivalService');
const { eventState } = require('../utils/states');
const { formatKarachiDisplay } = require('../utils/time');
const { HttpError } = require('../middleware/auth');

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

/** Participant dashboard: identity, personal info, open events, festival info. */
async function participantDashboard(req, res, next) {
  try {
    const festival = await requireFestival();
    const clock = festival.clock;
    const registrations = await EventRegistration.find({ participant: req.user._id })
      .populate('event')
      .sort({ createdAt: -1 })
      .lean();
    const registeredEventCodes = new Set(
      registrations.filter((registration) => registration.event).map((registration) => registration.event.code)
    );
    const published = await Event.find({ published: true }).populate('organizer', 'name').lean();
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
        isRegistered: registeredEventCodes.has(e.code),
        closing: e.closing.toISOString(),
        closingDisplay: formatKarachiDisplay(e.closing),
        eventDate: e.eventDate || null,
        eventStartTime: e.eventStartTime || null,
        eventEndTime: e.eventEndTime || null,
        venue: e.venue || '',
      }));
    const myRegistrations = registrations
      .filter((registration) => registration.event)
      .map((registration) => ({
        code: registration.event.code,
        title: registration.event.title,
        format: registration.event.format,
        fee: registration.event.fee,
        state: eventState(registration.event, clock),
        closingDisplay: formatKarachiDisplay(registration.event.closing),
        eventDate: registration.event.eventDate || null,
        eventStartTime: registration.event.eventStartTime || null,
        eventEndTime: registration.event.eventEndTime || null,
        venue: registration.event.venue || '',
        registeredAt: formatKarachiDisplay(registration.createdAt),
      }));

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
  participantDashboard,
  updateMyProfile,
};
