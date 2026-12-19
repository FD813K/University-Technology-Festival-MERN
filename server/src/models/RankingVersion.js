const mongoose = require('mongoose');

const rankingSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    version: { type: Number, required: true },
    publishedAt: { type: Date, required: true },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rankings: { type: [mongoose.Schema.Types.Mixed], required: true },
    immutable: { type: Boolean, default: true },
  },
  { timestamps: true }
);

rankingSchema.index({ event: 1, version: 1 }, { unique: true });

module.exports = mongoose.model('RankingVersion', rankingSchema);
