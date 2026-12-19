/**
 * Seed script — creates a fully configured demo festival:
 *   - 1 administrator, 2 organizers, 3 judges, 2 participants
 *   - festival configuration with the clock set to 09:00 on the seed date;
 *     the first festival date is ten calendar days after the seed date
 *   - 10 events (8 published across both formats and all three public states, plus 2 drafts)
 *
 * Run:  npm run seed   (from the server folder, or `npm run seed` at the root)
 * The real wall clock is used here ONLY to pick sensible demo dates.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { randomBytes } = require('crypto');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Event = require('../models/Event');
const Festival = require('../models/Festival');
const EventRegistration = require('../models/EventRegistration');
const EventEntry = require('../models/EventEntry');
const EntryMember = require('../models/EntryMember');
const CompetitionTeam = require('../models/CompetitionTeam');
const TeamMembership = require('../models/TeamMembership');
const Invitation = require('../models/Invitation');
const Venue = require('../models/Venue');
const EventAllocation = require('../models/EventAllocation');
const EntryInvoice = require('../models/EntryInvoice');
const PaymentSubmission = require('../models/PaymentSubmission');
const RefundInstallment = require('../models/RefundInstallment');
const EntryAttendance = require('../models/EntryAttendance');
const JudgeAssignment = require('../models/JudgeAssignment');
const Evaluation = require('../models/Evaluation');
const RankingVersion = require('../models/RankingVersion');
const Appeal = require('../models/Appeal');
const AuditLog = require('../models/AuditLog');
const IdempotencyRecord = require('../models/IdempotencyRecord');
const { todayKarachi, addDaysToDateStr, karachiToInstant } = require('../utils/time');

const SEED_TODAY = todayKarachi();
const FIRST_DATE = addDaysToDateStr(SEED_TODAY, 10); // festival starts in 10 days
const CLOCK = karachiToInstant(`${SEED_TODAY}T09:00`); // ≥ 7 days before the festival
const TITLE = `University Technology Festival ${SEED_TODAY.slice(0, 4)}`;

const USERS = [
  { name: 'Ayesha Khan', email: 'admin@techfest.edu', role: 'admin', passwordEnv: 'SEED_ADMIN_PASSWORD' },
  { name: 'Bilal Ahmed', email: 'organizer1@techfest.edu', role: 'organizer', passwordEnv: 'SEED_ORGANIZER1_PASSWORD' },
  { name: 'Sara Malik', email: 'organizer2@techfest.edu', role: 'organizer', passwordEnv: 'SEED_ORGANIZER2_PASSWORD' },
  { name: 'Dr. Hamza Raza', email: 'judge@techfest.edu', role: 'judge', passwordEnv: 'SEED_JUDGE_PASSWORD' },
  { name: 'Judge Two', email: 'judge2@techfest.edu', role: 'judge', passwordEnv: 'SEED_JUDGE2_PASSWORD' },
  { name: 'Judge Three', email: 'judge3@techfest.edu', role: 'judge', passwordEnv: 'SEED_JUDGE3_PASSWORD' },
  {
    name: 'Ali Raza',
    email: 'participant1@techfest.edu',
    role: 'participant',
    passwordEnv: 'SEED_PARTICIPANT1_PASSWORD',
    university: 'NED University of Engineering and Technology',
    division: 'A',
  },
  {
    name: 'Fatima Noor',
    email: 'participant2@techfest.edu',
    role: 'participant',
    passwordEnv: 'SEED_PARTICIPANT2_PASSWORD',
    university: 'Institute of Business Administration, Karachi',
    division: 'B',
  },
];

// Demo event windows cover varied dates and states.
// Fee-1000 competitions: windows never put more than two open at one instant.
function days(n) {
  return addDaysToDateStr(SEED_TODAY, n);
}

const EVENTS = [
  // ── Closed ────────────────────────────────────────────────────────────
  { code: 'AI101', title: 'Intro to Machine Learning', format: 'Workshop', capacity: 20, fee: 1500,
    opening: `${days(-7)}T09:00`, closing: `${days(-5)}T17:00`, organizerEmail: 'organizer1@techfest.edu', published: true },
  { code: 'CP202', title: 'Inter-University Coding Cup', format: 'Competition', capacity: 24, fee: 1000,
    opening: `${days(-6)}T10:00`, closing: `${days(-4)}T18:00`, organizerEmail: 'organizer2@techfest.edu', published: true },
  { code: 'WB303', title: 'Full-Stack Web Bootcamp', format: 'Workshop', capacity: 16, fee: 2500,
    opening: `${days(-5)}T09:00`, closing: `${days(-3)}T16:00`, organizerEmail: 'organizer1@techfest.edu', published: true },
  // ── Open (clock is 09:00 today) ───────────────────────────────────────
  { code: 'ROB404', title: 'Robotics Line-Follower Race', format: 'Competition', capacity: 12, fee: 1000,
    opening: `${days(-1)}T08:00`, closing: `${days(3)}T23:00`, organizerEmail: 'organizer2@techfest.edu', published: true },
  { code: 'UI505', title: 'UI/UX Design Sprint', format: 'Workshop', capacity: 18, fee: 2000,
    opening: `${days(0)}T08:00`, closing: `${days(4)}T12:00`, organizerEmail: 'organizer1@techfest.edu', published: true },
  { code: 'CP606', title: 'Capture the Flag Cybersecurity', format: 'Competition', capacity: 24, fee: 1000,
    opening: `${days(0)}T09:00`, closing: `${days(2)}T18:00`, organizerEmail: 'organizer2@techfest.edu', published: true },
  // ── Upcoming ──────────────────────────────────────────────────────────
  { code: 'CL707', title: 'Cloud & DevOps Essentials', format: 'Workshop', capacity: 20, fee: 800,
    opening: `${days(2)}T09:00`, closing: `${days(6)}T17:00`, organizerEmail: 'organizer1@techfest.edu', published: true },
  { code: 'GD808', title: 'Game Development Jam', format: 'Competition', capacity: 10, fee: 1000,
    opening: `${days(4)}T09:00`, closing: `${days(7)}T20:00`, organizerEmail: 'organizer2@techfest.edu', published: true },
  // ── Drafts ────────────────────────────────────────────────────────────
  { code: 'AI909', title: 'Advanced Deep Learning Lab', format: 'Workshop', capacity: 12, fee: 3000,
    opening: `${days(3)}T09:00`, closing: `${days(7)}T17:00`, organizerEmail: 'organizer1@techfest.edu', published: false },
  { code: 'CP010', title: 'Startup Pitch Battle', format: 'Competition', capacity: 16, fee: 500,
    opening: `${days(5)}T10:00`, closing: `${days(8)}T19:00`, organizerEmail: 'organizer2@techfest.edu', published: false },
];

async function seed() {
  const [userCount, eventCount, festivalCount] = await Promise.all([
    User.countDocuments(),
    Event.countDocuments(),
    Festival.countDocuments(),
  ]);
  const hasExistingData = userCount + eventCount + festivalCount > 0;
  const resetRequested = process.argv.includes('--reset') || process.env.SEED_RESET === '1';
  if (hasExistingData && !resetRequested) {
    throw new Error('The database is not empty. Seeding will not delete existing data. Use --reset only when you intentionally want to erase all users, events and festival configuration.');
  }
  if (hasExistingData && resetRequested) {
    const archivedAt = new Date();
    const events = await Event.find({}, 'code title format fee');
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
        }
      );
      await EventEntry.updateMany(
        { event: event._id },
        { $set: { active: false, archivedAt } }
      );
      await EntryMember.updateMany(
        { event: event._id, active: true },
        { $set: { active: false, deactivatedAt: archivedAt } }
      );
      await CompetitionTeam.updateMany(
        { event: event._id },
        { $set: { lockedByEntry: null } }
      );
      await TeamMembership.updateMany(
        { event: event._id, active: true },
        { $set: { active: false, leftAt: archivedAt } }
      );
      await Invitation.updateMany(
        { event: event._id, status: 'pending' },
        { $set: { status: 'expired', decidedAt: archivedAt } }
      );
    }
    await EventRegistration.updateMany(
      { archivedAt: null },
      { $set: { archivedAt } }
    );
    await Promise.all([
      User.deleteMany({}),
      Event.deleteMany({}),
      Festival.deleteMany({}),
      Venue.deleteMany({}),
      EventAllocation.deleteMany({}),
      EntryInvoice.deleteMany({}),
      PaymentSubmission.deleteMany({}),
      RefundInstallment.deleteMany({}),
      EntryAttendance.deleteMany({}),
      JudgeAssignment.deleteMany({}),
      Evaluation.deleteMany({}),
      RankingVersion.deleteMany({}),
      Appeal.deleteMany({}),
      AuditLog.deleteMany({}),
      IdempotencyRecord.deleteMany({}),
    ]);
  }

  const credentials = new Map();
  const configuredPasswords = new Set();
  for (const user of USERS) {
    const configured = process.env[user.passwordEnv];
    if (process.env.NODE_ENV === 'production' && (!configured || configured.length < 12)) {
      throw new Error(`Set ${user.passwordEnv} to a unique password of at least 12 characters before production seeding.`);
    }
    if (process.env.NODE_ENV === 'production' && configuredPasswords.has(configured)) {
      throw new Error(`Every production seed password must be unique; ${user.passwordEnv} duplicates another account password.`);
    }
    if (configured) configuredPasswords.add(configured);
    credentials.set(user.email, configured || randomBytes(18).toString('base64url'));
  }

  const hashCache = new Map();
  const hashOf = async (pw) => {
    if (!hashCache.has(pw)) hashCache.set(pw, await bcrypt.hash(pw, 10));
    return hashCache.get(pw);
  };

  const createdUsers = {};
  for (const u of USERS) {
    const user = await User.create({
      name: u.name,
      email: u.email,
      passwordHash: await hashOf(credentials.get(u.email)),
      role: u.role,
      university: u.university || '',
      division: u.division,
    });
    createdUsers[u.email] = user;
  }

  // Events are already published, so per the operating rules ("the first
  // publication permanently locks the festival dates") the seeded festival
  // is in the locked state — exactly as the API would leave it.
  await Festival.create({
    singleton: 'festival',
    title: TITLE,
    firstDate: FIRST_DATE,
    clock: CLOCK,
    datesLocked: true,
  });

  const venues = [
    { code: 'HALL1', name: 'Main Hall', seats: 100 },
    { code: 'LAB1', name: 'Technology Lab', seats: 100 },
    { code: 'STUDIO1', name: 'Design Studio', seats: 100 },
  ];
  const createdVenues = {};
  for (const venue of venues) {
    const created = await Venue.create(venue);
    createdVenues[venue.code] = created;
  }

  for (const [index, e] of EVENTS.entries()) {
    const timeSlot = 9 + Math.floor(index / 3);
    const eventDate = addDaysToDateStr(FIRST_DATE, index % 3);
    const eventStartTime = `${String(timeSlot).padStart(2, '0')}:00`;
    const eventEndTime = `${String(timeSlot + 1).padStart(2, '0')}:00`;
    const venueCode = index % 2 === 0 ? 'HALL1' : 'LAB1';
    const event = await Event.create({
      code: e.code,
      title: e.title,
      description:
        e.format === 'Workshop'
          ? `A hands-on ${e.title} workshop led by industry mentors. One entry represents one workshop attendee. Capacity is limited to ${e.capacity} attendees.`
          : `An exciting ${e.title} competition. One entry represents one competition team. Capacity is limited to ${e.capacity} teams.`,
      format: e.format,
      capacity: e.capacity,
      fee: e.fee,
      opening: karachiToInstant(e.opening),
      closing: karachiToInstant(e.closing),
      eventDate,
      eventStartTime,
      eventEndTime,
      venue: e.published ? createdVenues[venueCode].name : '',
      venueId: e.published ? createdVenues[venueCode]._id : undefined,
      scheduleStatus: e.published ? 'scheduled' : 'unscheduled',
      scheduleVersion: e.published ? 1 : 0,
      scheduledDay: e.published ? eventDate : undefined,
      scheduledStart: e.published ? karachiToInstant(`${eventDate}T${eventStartTime}`) : undefined,
      scheduledEnd: e.published ? karachiToInstant(`${eventDate}T${eventEndTime}`) : undefined,
      organizer: createdUsers[e.organizerEmail]._id,
      published: e.published,
    });
    if (e.published) {
      await EventAllocation.create({
        event: event._id,
        venue: createdVenues[venueCode]._id,
        day: eventDate,
        start: event.scheduledStart,
        end: event.scheduledEnd,
        version: 1,
      });
    }
  }

  console.log('Seed complete.');
  console.log(`Festival: "${TITLE}"  firstDate=${FIRST_DATE}  clock=${CLOCK.toISOString()} (09:00 on seed date; 9 days 15 hours before first-date midnight)`);
  console.log('\nSeeded accounts:');
  for (const user of USERS) console.log(`  ${user.role.padEnd(11)} ${user.email}`);
  if (process.env.NODE_ENV === 'production') {
    console.log('Passwords were read from the configured SEED_* environment variables and were not printed.');
  } else {
    console.log('\nGenerated one-time local test passwords (store them privately):');
    for (const user of USERS) console.log(`  ${user.email} / ${credentials.get(user.email)}`);
  }
  console.log(`\nEvents: ${EVENTS.length} (${EVENTS.filter((e) => e.published).length} published, ${EVENTS.filter((e) => !e.published).length} drafts)`);
  return { users: USERS.map(({ passwordEnv, ...user }) => user), firstDate: FIRST_DATE };
}

module.exports = seed;

// CLI entry point: `node src/seed/seed.js` (expects an existing connection)
if (require.main === module) {
  if (!process.env.MONGO_URI) {
    console.error(
      'Standalone seeding requires a persistent MONGO_URI. ' +
      'An embedded in-memory database is destroyed when this seed process exits. ' +
      'For an ephemeral one-process demo, set AUTO_SEED=1 in server/.env and run npm run dev.'
    );
    process.exit(1);
  }

  connectDB()
    .then(seed)
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      try {
        await mongoose.disconnect();
      } catch {
        // Ignore cleanup errors after a failed seed.
      }
      process.exit(1);
    });
}
