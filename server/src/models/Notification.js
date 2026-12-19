const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event' },
    eventCode: { type: String },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'CompetitionTeam' },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry' },
    kind: { type: String, required: true },
    message: { type: String, required: true },
    dedupeKey: { type: String, required: true, unique: true },
    occurredAt: { type: Date, required: true, default: Date.now },
    readAt: { type: Date },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, occurredAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
