const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const CompetitionTeam = require('../src/models/CompetitionTeam');
const Invitation = require('../src/models/Invitation');
const festivalService = require('../src/services/festivalService');
const closingService = require('../src/services/closingService');

test('only the current captain can retry revoking a resolved invitation', async () => {
  const originals = {
    invitationFindById: Invitation.findById,
    teamFindById: CompetitionTeam.findById,
    requireFestival: festivalService.requireFestival,
    withFestivalTransaction: festivalService.withFestivalTransaction,
    processDueClosings: closingService.processDueClosings,
    processDueClosingsInSession: closingService.processDueClosingsInSession,
    teamService: require.cache[require.resolve('../src/services/teamService')],
  };
  const captainId = new mongoose.Types.ObjectId();
  const otherUserId = new mongoose.Types.ObjectId();
  const invitation = {
    _id: new mongoose.Types.ObjectId(),
    team: new mongoose.Types.ObjectId(),
    recipient: new mongoose.Types.ObjectId(),
    status: 'accepted',
  };
  const team = { captain: captainId };

  try {
    Invitation.findById = () => ({ session: async () => invitation });
    CompetitionTeam.findById = () => ({ session: async () => team });
    festivalService.requireFestival = async () => ({ clock: new Date() });
    festivalService.withFestivalTransaction = async (operation) => operation({});
    closingService.processDueClosings = async () => 0;
    closingService.processDueClosingsInSession = async () => 0;
    delete require.cache[require.resolve('../src/services/teamService')];
    const { decideInvitation } = require('../src/services/teamService');

    await assert.rejects(
      decideInvitation({
        invitationId: String(invitation._id),
        user: { _id: otherUserId },
        decision: 'revoke',
      }),
      (error) => error.status === 403
    );
    assert.deepEqual(
      await decideInvitation({
        invitationId: String(invitation._id),
        user: { _id: captainId },
        decision: 'revoke',
      }),
      { invitation, duplicate: true }
    );
  } finally {
    Invitation.findById = originals.invitationFindById;
    CompetitionTeam.findById = originals.teamFindById;
    festivalService.requireFestival = originals.requireFestival;
    festivalService.withFestivalTransaction = originals.withFestivalTransaction;
    closingService.processDueClosings = originals.processDueClosings;
    closingService.processDueClosingsInSession = originals.processDueClosingsInSession;
    delete require.cache[require.resolve('../src/services/teamService')];
    if (originals.teamService) require.cache[require.resolve('../src/services/teamService')] = originals.teamService;
  }
});
