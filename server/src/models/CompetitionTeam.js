const mongoose = require('mongoose');

const teamMemberSchema = new mongoose.Schema(
  {
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    division: { type: String, enum: ['A', 'B', 'C'], required: true },
    joinedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const competitionTeamSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    eventCode: { type: String, required: true },
    eventTitleSnapshot: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [teamMemberSchema], required: true, validate: [(members) => members.length <= 4, 'A team can have at most 4 members.'] },
    lockedByEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', default: null },
  },
  { timestamps: true }
);

competitionTeamSchema.index({ event: 1, captain: 1 });

module.exports = mongoose.model('CompetitionTeam', competitionTeamSchema);
