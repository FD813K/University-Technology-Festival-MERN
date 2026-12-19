const mongoose = require('mongoose');

const memberSnapshotSchema = new mongoose.Schema(
  {
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    division: { type: String, enum: ['A', 'B', 'C'], required: true },
  },
  { _id: false }
);

const eventEntrySchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    eventCode: { type: String, required: true },
    eventTitleSnapshot: { type: String, required: true },
    eventFormatSnapshot: { type: String, enum: ['Workshop', 'Competition'], required: true },
    eventFeeSnapshot: { type: Number, required: true },
    sourceLegacyRegistration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EventRegistration',
      default: null,
    },
    archivedAt: { type: Date },
    kind: { type: String, enum: ['workshop', 'team'], required: true },
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'CompetitionTeam' },
    entrantKey: { type: String, required: true },
    captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    captainName: { type: String, required: true },
    division: { type: String, enum: ['A', 'B', 'C'], required: true },
    members: { type: [memberSnapshotSchema], required: true },
    status: { type: String, enum: ['confirmed', 'waiting', 'withdrawn', 'expired'], required: true },
    active: { type: Boolean, required: true, default: true },
    queueSequence: { type: Number },
    submittedAt: { type: Date, required: true, default: Date.now },
    confirmedAt: { type: Date },
    withdrawnAt: { type: Date },
    withdrawalReason: { type: String, trim: true },
    canceledAt: { type: Date },
    cancellationReason: { type: String, trim: true },
  },
  { timestamps: true }
);

eventEntrySchema.index(
  { event: 1, entrantKey: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);
eventEntrySchema.index({ event: 1, status: 1, division: 1, queueSequence: 1 });
eventEntrySchema.index({ 'members.participant': 1, status: 1 });

module.exports = mongoose.model('EventEntry', eventEntrySchema);
