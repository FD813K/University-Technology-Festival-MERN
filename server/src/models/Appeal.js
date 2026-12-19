const mongoose = require('mongoose');

const appealSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    rankingVersion: { type: Number, required: true },
    criterion: { type: String, enum: ['design', 'execution', 'impact'], required: true },
    grounds: { type: String, required: true, trim: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
    reason: { type: String, trim: true },
    ruledAt: { type: Date },
    ruledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    certifiedScore: { type: Number, min: 0, max: 100, validate: Number.isInteger },
  },
  { timestamps: true }
);

appealSchema.index({ event: 1, entry: 1 }, { unique: true });

module.exports = mongoose.model('Appeal', appealSchema);
