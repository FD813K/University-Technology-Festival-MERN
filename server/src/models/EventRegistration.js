const mongoose = require('mongoose');

const eventRegistrationSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    participant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    supersededByEntry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EventEntry',
      default: null,
    },
    legacyStatus: {
      type: String,
      enum: ['confirmed', 'withdrawn'],
      default: 'confirmed',
    },
    withdrawnAt: { type: Date },
    withdrawalReason: { type: String, trim: true },
    eventCodeSnapshot: { type: String },
    eventTitleSnapshot: { type: String },
    eventFormatSnapshot: { type: String, enum: ['Workshop', 'Competition'] },
    eventFeeSnapshot: { type: Number },
    archivedAt: { type: Date },
  },
  { timestamps: true }
);

eventRegistrationSchema.index({ event: 1, participant: 1 }, { unique: true });

module.exports = mongoose.model('EventRegistration', eventRegistrationSchema);
