const mongoose = require('mongoose');

const teamMembershipSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'CompetitionTeam', required: true },
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    active: { type: Boolean, required: true, default: true },
    joinedAt: { type: Date, required: true, default: Date.now },
    leftAt: { type: Date },
  },
  { timestamps: true }
);

teamMembershipSchema.index(
  { event: 1, participant: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);
teamMembershipSchema.index({ team: 1, active: 1 });

module.exports = mongoose.model('TeamMembership', teamMembershipSchema);
