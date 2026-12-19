const mongoose = require('mongoose');

const invitationSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    eventCode: { type: String, required: true },
    eventTitleSnapshot: { type: String, required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'CompetitionTeam', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'revoked', 'expired'],
      required: true,
      default: 'pending',
    },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

invitationSchema.index(
  { team: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
invitationSchema.index({ recipient: 1, event: 1, status: 1 });
invitationSchema.index({ sender: 1, event: 1, status: 1 });

module.exports = mongoose.model('Invitation', invitationSchema);
