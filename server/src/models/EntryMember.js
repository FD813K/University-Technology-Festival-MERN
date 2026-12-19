const mongoose = require('mongoose');

const entryMemberSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    active: { type: Boolean, required: true, default: true },
    deactivatedAt: { type: Date },
  },
  { timestamps: true }
);

entryMemberSchema.index(
  { event: 1, participant: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);
entryMemberSchema.index({ entry: 1, active: 1 });

module.exports = mongoose.model('EntryMember', entryMemberSchema);
