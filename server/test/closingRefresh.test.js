const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const TeamMembership = require('../src/models/TeamMembership');
const Invitation = require('../src/models/Invitation');
const EventEntry = require('../src/models/EventEntry');
const Notification = require('../src/models/Notification');
const festivalService = require('../src/services/festivalService');
const closingService = require('../src/services/closingService');

function emptyQuery() {
  return {
    populate() { return this; },
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    lean: async () => [],
  };
}

test('team reads process festival closings before querying invitations and memberships', async () => {
  const originals = {
    requireFestival: festivalService.requireFestival,
    processDueClosings: closingService.processDueClosings,
    membershipFind: TeamMembership.find,
    invitationFind: Invitation.find,
    entryFind: EventEntry.find,
    teamService: require.cache[require.resolve('../src/services/teamService')],
  };
  const clock = new Date('2026-12-19T10:00:00Z');
  const calls = [];

  try {
    festivalService.requireFestival = async () => {
      calls.push('festival');
      return { clock };
    };
    closingService.processDueClosings = async (through) => {
      calls.push(['close', through]);
    };
    TeamMembership.find = () => {
      calls.push('memberships');
      return emptyQuery();
    };
    Invitation.find = () => {
      calls.push('invitations');
      return emptyQuery();
    };
    EventEntry.find = () => {
      calls.push('entries');
      return emptyQuery();
    };

    delete require.cache[require.resolve('../src/services/teamService')];
    const { listParticipantTeams } = require('../src/services/teamService');
    await listParticipantTeams(new mongoose.Types.ObjectId());

    assert.deepEqual(calls, [
      'festival',
      ['close', clock],
      'memberships',
      'invitations',
      'entries',
    ]);
  } finally {
    festivalService.requireFestival = originals.requireFestival;
    closingService.processDueClosings = originals.processDueClosings;
    TeamMembership.find = originals.membershipFind;
    Invitation.find = originals.invitationFind;
    EventEntry.find = originals.entryFind;
    delete require.cache[require.resolve('../src/services/teamService')];
    if (originals.teamService) {
      require.cache[require.resolve('../src/services/teamService')] = originals.teamService;
    }
  }
});

test('notification reads process festival closings before loading notices and unread counts', async () => {
  const controllerPath = require.resolve('../src/controllers/notificationController');
  const originals = {
    requireFestival: festivalService.requireFestival,
    processDueClosings: closingService.processDueClosings,
    notificationFind: Notification.find,
    notificationCount: Notification.countDocuments,
    controller: require.cache[controllerPath],
  };
  const clock = new Date('2026-12-19T10:00:00Z');
  const calls = [];

  try {
    festivalService.requireFestival = async () => {
      calls.push('festival');
      return { clock };
    };
    closingService.processDueClosings = async (through) => {
      calls.push(['close', through]);
    };
    Notification.find = () => {
      calls.push('notifications');
      return emptyQuery();
    };
    Notification.countDocuments = async () => {
      calls.push('unread-count');
      return 0;
    };

    delete require.cache[controllerPath];
    const { listMine } = require(controllerPath);
    await new Promise((resolve, reject) => {
      listMine(
        { user: { _id: new mongoose.Types.ObjectId() } },
        { json: resolve },
        reject
      ).catch(reject);
    });

    assert.deepEqual(calls.slice(0, 3), ['festival', ['close', clock], 'notifications']);
    assert.equal(calls.includes('unread-count'), true);
  } finally {
    festivalService.requireFestival = originals.requireFestival;
    closingService.processDueClosings = originals.processDueClosings;
    Notification.find = originals.notificationFind;
    Notification.countDocuments = originals.notificationCount;
    delete require.cache[controllerPath];
    if (originals.controller) require.cache[controllerPath] = originals.controller;
  }
});
