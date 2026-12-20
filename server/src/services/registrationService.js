const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const CompetitionTeam = require('../models/CompetitionTeam');
const TeamMembership = require('../models/TeamMembership');
const EntryMember = require('../models/EntryMember');
const Invitation = require('../models/Invitation');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { eventState } = require('../utils/states');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { processDueClosings, processDueClosingsInSession } = require('./closingService');
const { ensureInvoice } = require('./paymentService');
const { entryScheduleConflicts } = require('./scheduleService');
const {
  countConfirmedForEvent,
  countWaitingForEvent,
  countConfirmedForParticipant,
  settleEventClaims,
} = require('./entryService');

function entrantKey(kind, id) {
  return `${kind}:${id}`;
}

function chooseRegistrationStatus({ occupancy, capacity, conflicts, allowanceExceeded }) {
  if (occupancy >= capacity) return 'waiting';
  if (conflicts.length) {
    const error = new HttpError(409, 'The available place conflicts with a confirmed session.');
    error.conflicts = conflicts;
    throw error;
  }
  if (allowanceExceeded) {
    throw new HttpError(409, 'A team member has reached the limit of 5 confirmed festival entries.');
  }
  return 'confirmed';
}

async function findExisting(event, participantId, teamId) {
  if (event.format === 'Competition') {
    if (!teamId) return null;
    return EventEntry.findOne({
      event: event._id,
      entrantKey: entrantKey('team', teamId),
      active: true,
    });
  }
  const entry = await EventEntry.findOne({
    event: event._id,
    entrantKey: entrantKey('workshop', participantId),
    active: true,
  });
  if (entry) return entry;
  return EventRegistration.findOne({
    event: event._id,
    participant: participantId,
    supersededByEntry: null,
    legacyStatus: { $ne: 'withdrawn' },
    archivedAt: null,
  });
}

async function existingResponse(event, entry, duplicate, session) {
  const registeredCount = await countConfirmedForEvent(event._id, session);
  const queueSize = await countWaitingForEvent(event._id, session);
  return {
    event,
    entry,
    duplicate,
    status: entry.status || 'confirmed',
    registeredCount,
    vacancies: Math.max(0, event.capacity - registeredCount),
    queueSize,
    registeredAt: entry.submittedAt || entry.createdAt,
  };
}

async function submitEntry({ eventCode, participant, teamId }) {
  const festival = await requireFestival();
  await processDueClosings(festival.clock);

  const code = String(eventCode || '').trim().toUpperCase();
  const event = await Event.findOne({ code });
  if (!event) throw new HttpError(404, `No event found with code ${code}.`);

  let team = null;
  if (event.format === 'Competition') {
    if (!teamId || !mongoose.isValidObjectId(teamId)) {
      throw new HttpError(400, 'Choose a competition team before submitting the entry.');
    }
    team = await CompetitionTeam.findOne({
      _id: teamId,
      event: event._id,
      captain: participant._id,
    });
    if (!team) throw new HttpError(403, 'Only the captain of a team for this competition may submit its entry.');
  }

  const existing = await findExisting(event, participant._id, team && team._id);
  if (existing) return existingResponse(event, existing, true);

  try {
    return await withFestivalTransaction(async (session) => {
      const currentFestival = await requireFestival(session);
      await processDueClosingsInSession(currentFestival.clock, session);

      const currentEvent = await Event.findOne({ _id: event._id }).session(session);
      if (!currentEvent) throw new HttpError(404, `No event found with code ${code}.`);

      const repeated = await findExisting(currentEvent, participant._id, team && team._id);
      if (repeated) {
        return existingResponse(currentEvent, repeated, true, session);
      }

      if (!currentEvent.published) {
        throw new HttpError(404, `No event found with code ${code}.`);
      }
      if (eventState(currentEvent, currentFestival.clock) !== 'Open') {
        throw new HttpError(409, `Registration is only available while an event is open. This event is ${eventState(currentEvent, currentFestival.clock)}.`);
      }

      let roster;
      let selectedTeam = null;
      if (currentEvent.format === 'Workshop') {
        const member = await User.findById(participant._id).session(session);
        if (!member || member.role !== 'participant') {
          throw new HttpError(403, 'Only a registered participant may enter this workshop.');
        }
        roster = [{
          participant: member._id,
          name: member.name,
          email: member.email,
          division: member.division,
        }];
      } else {
        selectedTeam = await CompetitionTeam.findOne({
          _id: team._id,
          event: currentEvent._id,
          captain: participant._id,
        }).session(session);
        if (!selectedTeam) {
          throw new HttpError(403, 'Only the captain of this competition team may submit its entry.');
        }
        if (selectedTeam.lockedByEntry) {
          throw new HttpError(409, 'This team already has an active entry for the competition.');
        }
        if (selectedTeam.members.length < 2 || selectedTeam.members.length > 4) {
          throw new HttpError(400, 'A competition entry must contain 2 to 4 accepted team members.');
        }
        const memberIds = selectedTeam.members.map((member) => member.participant);
        if (new Set(memberIds.map(String)).size !== memberIds.length) {
          throw new HttpError(400, 'A team roster cannot contain the same participant more than once.');
        }
        const memberships = await TeamMembership.find({
          event: currentEvent._id,
          team: selectedTeam._id,
          participant: { $in: memberIds },
          active: true,
        }).session(session);
        if (memberships.length !== memberIds.length) {
          throw new HttpError(409, 'The team roster contains an inactive or inconsistent membership.');
        }
        const users = await User.find({ _id: { $in: memberIds }, role: 'participant' }).session(session);
        if (users.length !== memberIds.length) {
          throw new HttpError(409, 'Every team member must have a registered participant account.');
        }
        const usersById = new Map(users.map((user) => [String(user._id), user]));
        roster = memberIds.map((id) => {
          const member = usersById.get(String(id));
          return {
            participant: member._id,
            name: member.name,
            email: member.email,
            division: member.division,
          };
        });
        if (!roster.some((member) => String(member.participant) === String(selectedTeam.captain))) {
          throw new HttpError(409, 'The captain must be an accepted member of the team roster.');
        }
      }

      const key = currentEvent.format === 'Workshop'
        ? entrantKey('workshop', participant._id)
        : entrantKey('team', selectedTeam._id);
      const alreadyActive = await EventEntry.findOne({
        event: currentEvent._id,
        entrantKey: key,
        active: true,
      }).session(session);
      if (alreadyActive) return existingResponse(currentEvent, alreadyActive, true, session);

      for (const member of roster) {
        const activeMember = await EntryMember.exists({
          event: currentEvent._id,
          participant: member.participant,
          active: true,
        }).session(session);
        const legacyRegistration = await EventRegistration.exists({
          event: currentEvent._id,
          participant: member.participant,
          supersededByEntry: null,
          legacyStatus: { $ne: 'withdrawn' },
          archivedAt: null,
        }).session(session);
        if (activeMember || legacyRegistration) {
          throw new HttpError(409, `${member.name} already has an active entry for this event.`);
        }
      }

      await settleEventClaims(currentEvent, session);
      const occupancy = await countConfirmedForEvent(currentEvent._id, session);
      const conflicts = await entryScheduleConflicts(currentEvent, roster, session);
      let allowanceExceeded = false;
      if (occupancy < currentEvent.capacity) {
        for (const member of roster) {
          if (await countConfirmedForParticipant(member.participant, session) >= 5) {
            allowanceExceeded = true;
            break;
          }
        }
      }
      const status = chooseRegistrationStatus({
        occupancy,
        capacity: currentEvent.capacity,
        conflicts,
        allowanceExceeded,
      });
      const confirmed = status === 'confirmed';

      const submittedAt = currentFestival.clock;
      let queueSequence;
      if (!confirmed) {
        const eventWithNextSequence = await Event.findOneAndUpdate(
          { _id: currentEvent._id },
          { $inc: { nextQueueSequence: 1 } },
          { new: true, session }
        );
        queueSequence = eventWithNextSequence.nextQueueSequence;
      }

      const captain = roster.find((member) => String(member.participant) === String(
        selectedTeam ? selectedTeam.captain : participant._id
      ));
      const [entry] = await EventEntry.create([{
        event: currentEvent._id,
        eventCode: currentEvent.code,
        eventTitleSnapshot: currentEvent.title,
        eventFormatSnapshot: currentEvent.format,
        eventFeeSnapshot: currentEvent.fee,
        kind: currentEvent.format === 'Workshop' ? 'workshop' : 'team',
        participant: currentEvent.format === 'Workshop' ? participant._id : undefined,
        team: selectedTeam ? selectedTeam._id : undefined,
        entrantKey: key,
        captain: captain.participant,
        captainName: captain.name,
        division: captain.division,
        members: roster,
        status: confirmed ? 'confirmed' : 'waiting',
        active: true,
        queueSequence,
        submittedAt,
        confirmedAt: confirmed ? submittedAt : undefined,
      }], { session });

      await EntryMember.insertMany(
        roster.map((member) => ({
          event: currentEvent._id,
          entry: entry._id,
          participant: member.participant,
          active: true,
        })),
        { session, ordered: true }
      );

      if (entry.status === 'confirmed') {
        await ensureInvoice(entry, currentEvent, session);
      }

      if (selectedTeam) {
        selectedTeam.lockedByEntry = entry._id;
        await selectedTeam.save({ session });
        await Invitation.updateMany(
          { team: selectedTeam._id, status: 'pending' },
          { $set: { status: 'expired', decidedAt: submittedAt } },
          { session }
        );
      }

      const statusMessage = confirmed
        ? `Your entry for ${currentEvent.code} is confirmed.`
        : `Your entry for ${currentEvent.code} is on the waiting list.`;
      const notices = roster.map((member) => ({
        recipient: member.participant,
        event: currentEvent._id,
        eventCode: currentEvent.code,
        team: selectedTeam && selectedTeam._id,
        entry: entry._id,
        kind: confirmed ? 'entry_confirmed' : 'entry_waiting',
        message: statusMessage,
        dedupeKey: `submission:${entry._id}:${member.participant}`,
        occurredAt: submittedAt,
      }));
      await Notification.insertMany(notices, { session, ordered: true });

      const registeredCount = await countConfirmedForEvent(currentEvent._id, session);
      const queueSize = await countWaitingForEvent(currentEvent._id, session);
      return {
        event: currentEvent,
        entry,
        duplicate: false,
        status: entry.status,
        registeredCount,
        vacancies: Math.max(0, currentEvent.capacity - registeredCount),
        queueSize,
        registeredAt: entry.submittedAt,
      };
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const repeated = await findExisting(event, participant._id, team && team._id);
      if (repeated) return existingResponse(event, repeated, true);
      throw new HttpError(409, 'A participant already has an active entry for this event.');
    }
    throw error;
  }
}

module.exports = { submitEntry, findExisting, entrantKey, chooseRegistrationStatus };
