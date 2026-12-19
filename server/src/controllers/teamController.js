const teamService = require('../services/teamService');

async function create(req, res, next) {
  try {
    const team = await teamService.createTeam({
      eventCode: req.params.code,
      user: req.user,
      name: (req.body || {}).name,
    });
    res.status(201).json({ team, message: 'Team created.' });
  } catch (error) {
    next(error);
  }
}

async function invite(req, res, next) {
  try {
    const result = await teamService.inviteParticipant({
      eventCode: req.params.code,
      teamId: req.params.teamId,
      user: req.user,
      email: (req.body || {}).email,
    });
    res.status(result.duplicate ? 200 : 201).json({
      invitation: result.invitation,
      duplicate: result.duplicate,
      message: result.duplicate ? 'This invitation is already pending.' : 'Invitation sent.',
    });
  } catch (error) {
    next(error);
  }
}

async function decide(req, res, next) {
  try {
    const result = await teamService.decideInvitation({
      invitationId: req.params.id,
      user: req.user,
      decision: req.params.decision,
    });
    res.json({
      invitation: result.invitation,
      duplicate: result.duplicate,
      message: result.duplicate ? 'This invitation has already been processed.' : 'Invitation updated.',
    });
  } catch (error) {
    next(error);
  }
}

async function leave(req, res, next) {
  try {
    const result = await teamService.leaveTeam({ teamId: req.params.id, user: req.user });
    res.json({ team: result.team, message: 'You left the team.' });
  } catch (error) {
    next(error);
  }
}

async function transferCaptain(req, res, next) {
  try {
    const team = await teamService.transferCaptain({
      teamId: req.params.id,
      user: req.user,
      participantId: (req.body || {}).participantId,
    });
    res.json({ team, message: 'Team leadership transferred.' });
  } catch (error) {
    next(error);
  }
}

async function listMine(req, res, next) {
  try {
    res.json(await teamService.listParticipantTeams(req.user._id));
  } catch (error) {
    next(error);
  }
}

module.exports = { create, invite, decide, leave, transferCaptain, listMine };
