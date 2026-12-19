const mongoose = require('mongoose');

const assignmentSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    judge: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fixedAt: { type: Date },
  },
  { timestamps: true }
);

assignmentSchema.index({ event: 1, judge: 1 }, { unique: true });
assignmentSchema.index({ event: 1 });

module.exports = mongoose.model('JudgeAssignment', assignmentSchema);
