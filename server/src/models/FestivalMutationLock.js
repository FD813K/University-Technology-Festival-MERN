const mongoose = require('mongoose');

const festivalMutationLockSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'festival' },
    owner: { type: String },
    expiresAt: { type: Date },
    fence: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('FestivalMutationLock', festivalMutationLockSchema);
