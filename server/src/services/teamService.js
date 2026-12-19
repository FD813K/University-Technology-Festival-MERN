const mongoose = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const CompetitionTeam = require('../models/CompetitionTeam');
const TeamMembership = require('../models/TeamMembership');
const EventEntry = require('../models/EventEntry');
const EventRegistration = require('../models/EventRegistration');
const Invitation = require('../models/Invitation');
const Notification = require('../models/Notification');
const { eventState } = require('../utils/states');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { processDueClosings, processDueClosingsInSession } = require('./closingService');
const { entrantKey } = require('./registrationService');

async function mutateForEvent(operation) {
  const before = await requireFestival();
  await processDueClosings(before.clock);
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    await processDueClosingsInSession(festival.clock, session);
    return operation(session, festival);
  });
}

async function openCompetition(eventCode, session, clock) {
  const code = String(eventCode || '').trim().toUpperCase();
  const event = await Event.findOne({ code, published: true }).session(session);
  if (!event) throw new HttpError(404, `No published event found with code ${code}.`);
  if (event.format !== 'Competition') throw new HttpError(400, 'Teams are available only for competitions.');
  if (eventState(event, clock) !== 'Open') throw new HttpError(409, `Team activity is available only while registration is open. This event is ${eventState(event, clock)}.`);
  return event;
}

async function expireParticipantInvitations(eventId, participantId, at, session) {
  await Invitation.updateMany(
    {
      event: eventId,
      status: 'pending',
      $or: [{ sender: participantId }, { recipient: participantId }],
    },
    { $set: { status: 'expired', decidedAt: at } },
    { session }
  );
}

async function activeEntryOrLegacy(eventId, participantId, session) {
  const entry = await EventEntry.exists({
    event: eventId,
    active: true,
    archivedAt: null,
    'members.participant': participantId,
  }).session(session);
  const legacy = await EventRegistration.exists({
    event: eventId,
    participant: participantId,
    supersededByEntry: null,
    legacyStatus: { $ne: 'withdrawn' },
    archivedAt: null,
  }).session(session);
  return Boolean(entry || legacy);
}

async function createTeam({ eventCode, user, name }) {
  return mutateForEvent(async (session, festival) => {
    const event = await openCompetition(eventCode, session, festival.clock);
    const teamName = String(name || '').trim();
    if (!teamName) throw new HttpError(400, 'Team name is required.');
    if (teamName.length > 80) throw new HttpError(400, 'Team name must be 80 characters or fewer.');

    const participant = await User.findById(user._id).session(session);
    if (!participant || participant.role !== 'participant') throw new HttpError(403, 'Only a registered participant may form a team.');
    const existingMembership = await TeamMembership.exists({
      event: event._id,
      participant: participant._id,
      active: true,
    }).session(session);
    const activeEntry = await activeEntryOrLegacy(event._id, participant._id, session);
    if (existingMembership) throw new HttpError(409, 'You already belong to a team for this competition.');
    if (activeEntry) throw new HttpError(409, 'You already have an active entry for this competition.');

    const member = {
      participant: participant._id,
      name: participant.name,
      email: participant.email,
      division: participant.division,
      joinedAt: festival.clock,
    };
    const [team] = await CompetitionTeam.create([{
      event: event._id,
      eventCode: event.code,
      eventTitleSnapshot: event.title,
      name: teamName,
      captain: participant._id,
      members: [member],
    }], { session });
    await TeamMembership.create([{
      event: event._id,
      team: team._id,
      participant: participant._id,
      active: true,
      joinedAt: member.joinedAt,
    }], { session });
    await expireParticipantInvitations(event._id, participant._id, member.joinedAt, session);
    return team;
  });
}

async function inviteParticipant({ eventCode, teamId, user, email }) {
  return mutateForEvent(async (session, festival) => {
    const event = await openCompetition(eventCode, session, festival.clock);
    if (!mongoose.isValidObjectId(teamId)) throw new HttpError(400, 'Team identifier is invalid.');
    const team = await CompetitionTeam.findOne({
      _id: teamId,
      event: event._id,
      captain: user._id,
    }).session(session);
    if (!team) throw new HttpError(403, 'Only the team captain may invite participants.');
    if (team.lockedByEntry) throw new HttpError(409, 'The team roster is locked while its entry is active.');
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) throw new HttpError(400, 'Invitee email is required.');
    const recipient = await User.findOne({ email: normalizedEmail, role: 'participant' }).session(session);
    if (!recipient) throw new HttpError(404, 'No registered participant account has that email address.');
    if (recipient._id.equals(user._id)) throw new HttpError(400, 'A captain cannot invite themself.');

    const existing = await Invitation.findOne({
      team: team._id,
      recipient: recipient._id,
      status: 'pending',
    }).session(session);
    if (existing) return { invitation: existing, duplicate: true };

    const existingMembership = await TeamMembership.exists({
      event: event._id,
      participant: recipient._id,
      active: true,
    }).session(session);
    if (existingMembership) throw new HttpError(409, 'This participant already belongs to a team for the competition.');
    const now = festival.clock;
    const [invitation] = await Invitation.create([{
      event: event._id,
      eventCode: event.code,
      eventTitleSnapshot: event.title,
      team: team._id,
      sender: user._id,
      recipient: recipient._id,
      status: 'pending',
    }], { session });
    await Notification.create([{
      recipient: recipient._id,
      event: event._id,
      eventCode: event.code,
      team: team._id,
      kind: 'invitation_received',
      message: `${user.name} invited you to join ${team.name} for ${event.code}.`,
      dedupeKey: `invitation:${invitation._id}:received`,
      occurredAt: now,
    }], { session });
    return { invitation, duplicate: false };
  });
}

async function decideInvitation({ invitationId, user, decision }) {
  if (!mongoose.isValidObjectId(invitationId)) throw new HttpError(400, 'Invitation identifier is invalid.');
  return mutateForEvent(async (session, festival) => {
    const invitation = await Invitation.findById(invitationId).session(session);
    if (!invitation) throw new HttpError(404, 'Invitation not found.');
    let team = null;
    if (decision === 'revoke') {
      team = await CompetitionTeam.findById(invitation.team).session(session);
      if (!team) throw new HttpError(409, 'The invited team no longer exists.');
      if (!team.captain.equals(user._id)) {
        throw new HttpError(403, 'Only the current team captain may revoke an outstanding invitation.');
      }
    } else if (!invitation.recipient.equals(user._id)) {
      throw new HttpError(403, 'Only the invited participant may accept or decline this invitation.');
    }
    if (invitation.status !== 'pending') {
      return { invitation, duplicate: true };
    }
    const event = await Event.findById(invitation.event).session(session);
    if (!event || !event.published || eventState(event, festival.clock) !== 'Open') {
      throw new HttpError(409, 'This invitation can no longer be changed because registration is closed.');
    }
    if (!team) team = await CompetitionTeam.findById(invitation.team).session(session);
    if (!team) throw new HttpError(409, 'The invited team no longer exists.');
    if (team.lockedByEntry) throw new HttpError(409, 'The team roster is locked while its entry is active.');

    const now = festival.clock;
    if (decision === 'revoke') {
      invitation.status = 'revoked';
      invitation.decidedAt = now;
      await invitation.save({ session });
      await Notification.create([{
        recipient: invitation.recipient,
        event: event._id,
        eventCode: event.code,
        team: team._id,
        kind: 'invitation_revoked',
        message: `Your invitation to join ${team.name} for ${event.code} was revoked.`,
        dedupeKey: `invitation:${invitation._id}:revoked`,
        occurredAt: now,
      }], { session });
      return { invitation, duplicate: false };
    }

    if (decision === 'decline') {
      invitation.status = 'declined';
      invitation.decidedAt = now;
      await invitation.save({ session });
      await Notification.create([{
        recipient: invitation.sender,
        event: event._id,
        eventCode: event.code,
        team: team._id,
        kind: 'invitation_declined',
        message: `${user.name} declined the invitation to join ${team.name} for ${event.code}.`,
        dedupeKey: `invitation:${invitation._id}:declined`,
        occurredAt: now,
      }], { session });
      return { invitation, duplicate: false };
    }

    if (decision !== 'accept') throw new HttpError(400, 'Invitation decision must be accept, decline or revoke.');
    if (team.members.length >= 4) throw new HttpError(409, 'The team already has the maximum of 4 accepted members.');
    const recipient = await User.findById(user._id).session(session);
    if (!recipient || recipient.role !== 'participant') throw new HttpError(403, 'Only a registered participant may accept an invitation.');
    const membership = await TeamMembership.exists({
      event: event._id,
      participant: recipient._id,
      active: true,
    }).session(session);
    const activeEntry = await activeEntryOrLegacy(event._id, recipient._id, session);
    if (membership) throw new HttpError(409, 'You already belong to a team for this competition.');
    if (activeEntry) throw new HttpError(409, 'You already have an active entry for this competition.');

    const joinedAt = now;
    team.members.push({
      participant: recipient._id,
      name: recipient.name,
      email: recipient.email,
      division: recipient.division,
      joinedAt,
    });
    await team.save({ session });
    await TeamMembership.create([{
      event: event._id,
      team: team._id,
      participant: recipient._id,
      active: true,
      joinedAt,
    }], { session });
    invitation.status = 'accepted';
    invitation.decidedAt = now;
    await invitation.save({ session });
    await expireParticipantInvitations(event._id, recipient._id, now, session);
    await Notification.create([{
      recipient: invitation.sender,
      event: event._id,
      eventCode: event.code,
      team: team._id,
      kind: 'invitation_accepted',
      message: `${recipient.name} accepted the invitation to join ${team.name} for ${event.code}.`,
      dedupeKey: `invitation:${invitation._id}:accepted`,
      occurredAt: now,
    }], { session });
    return { invitation, duplicate: false };
  });
}

async function leaveTeam({ teamId, user }) {
  if (!mongoose.isValidObjectId(teamId)) throw new HttpError(400, 'Team identifier is invalid.');
  return mutateForEvent(async (session, festival) => {
    const membership = await TeamMembership.findOne({
      team: teamId,
      participant: user._id,
      active: true,
    }).session(session);
    if (!membership) throw new HttpError(404, 'Active team membership not found.');
    const event = await Event.findById(membership.event).session(session);
    const team = await CompetitionTeam.findById(teamId).session(session);
    if (!event || !team || !event.published || eventState(event, festival.clock) !== 'Open') {
      throw new HttpError(409, 'Team membership may change only while competition registration is open.');
    }
    if (team.lockedByEntry) throw new HttpError(409, 'The roster is locked while the team has an active entry.');
    if (team.captain.equals(user._id)) throw new HttpError(409, 'Transfer captaincy before leaving the team.');

    const now = festival.clock;
    membership.active = false;
    membership.leftAt = now;
    await membership.save({ session });
    team.members = team.members.filter((member) => !member.participant.equals(user._id));
    await team.save({ session });
    return { team, leftAt: now };
  });
}

async function transferCaptain({ teamId, user, participantId }) {
  if (!mongoose.isValidObjectId(teamId) || !mongoose.isValidObjectId(participantId)) {
    throw new HttpError(400, 'Team or participant identifier is invalid.');
  }
  return mutateForEvent(async (session, festival) => {
    const team = await CompetitionTeam.findOne({
      _id: teamId,
      captain: user._id,
    }).session(session);
    if (!team) throw new HttpError(403, 'Only the current captain may transfer team leadership.');
    if (team.lockedByEntry) throw new HttpError(409, 'The roster is locked while the team has an active entry.');
    const event = await Event.findById(team.event).session(session);
    if (!event || !event.published || eventState(event, festival.clock) !== 'Open') {
      throw new HttpError(409, 'Team leadership may change only while competition registration is open.');
    }
    const member = team.members.find((item) => item.participant.equals(participantId));
    if (!member) throw new HttpError(404, 'The new captain must be an accepted team member.');
    team.captain = member.participant;
    await team.save({ session });
    return team;
  });
}

async function listParticipantTeams(userId) {
  const festival = await requireFestival();
  await processDueClosings(festival.clock);

  const memberships = await TeamMembership.find({ participant: userId })
    .populate({ path: 'team', populate: { path: 'event', select: 'code title closing published' } })
    .sort({ updatedAt: -1 })
    .lean();
  const invitations = await Invitation.find({
    $or: [{ sender: userId }, { recipient: userId }],
  })
    .populate('sender', 'name email')
    .populate('recipient', 'name email')
    .populate('team', 'name')
    .populate('event', 'code title')
    .sort({ createdAt: -1 })
    .lean();
  const teamIds = memberships.map((membership) => membership.team?._id).filter(Boolean);
  const activeEntries = await EventEntry.find({
    team: { $in: teamIds },
    active: true,
  }).select('team status').lean();
  const entryStatusByTeam = new Map(activeEntries.map((entry) => [String(entry.team), entry.status]));
  return {
    teams: memberships.map((membership) => ({
      id: membership.team?._id,
      name: membership.team?.name,
      event: membership.team?.event || {
        code: membership.team?.eventCode,
        title: membership.team?.eventTitleSnapshot,
      },
      captain: membership.team?.captain,
      members: membership.team?.members || [],
      locked: Boolean(membership.team?.lockedByEntry),
      active: membership.active,
      isCaptain: Boolean(membership.team?.captain && String(membership.team.captain) === String(userId)),
      entryStatus: membership.team && entryStatusByTeam.get(String(membership.team._id)) || null,
    })).filter((team) => team.id),
    invitations: invitations.map((invitation) => ({
      id: invitation._id,
      status: invitation.status,
      createdAt: invitation.createdAt,
      decidedAt: invitation.decidedAt,
      event: invitation.event,
      eventCode: invitation.eventCode,
      eventTitle: invitation.eventTitleSnapshot,
      team: invitation.team,
      sender: invitation.sender,
      recipient: invitation.recipient,
      direction: String(invitation.recipient?._id) === String(userId) ? 'received' : 'sent',
    })),
  };
}

module.exports = {
  createTeam,
  inviteParticipant,
  decideInvitation,
  leaveTeam,
  transferCaptain,
  listParticipantTeams,
};
