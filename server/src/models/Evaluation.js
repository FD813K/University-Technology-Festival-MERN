const mongoose = require('mongoose');

const scoreSchema = new mongoose.Schema(
  {
    design: { type: Number, required: true, min: 0, max: 100, validate: Number.isInteger },
    execution: { type: Number, required: true, min: 0, max: 100, validate: Number.isInteger },
    impact: { type: Number, required: true, min: 0, max: 100, validate: Number.isInteger },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    submittedAt: { type: Date, required: true },
  },
  { _id: false }
);

const draftScoreSchema = new mongoose.Schema(
  {
    design: { type: Number, min: 0, max: 100, validate: Number.isInteger },
    execution: { type: Number, min: 0, max: 100, validate: Number.isInteger },
    impact: { type: Number, min: 0, max: 100, validate: Number.isInteger },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    submittedAt: { type: Date, required: true },
  },
  { _id: false }
);

const evaluationSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    judge: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    draft: { type: draftScoreSchema },
    current: { type: scoreSchema },
    versions: { type: [scoreSchema], default: [] },
  },
  { timestamps: true }
);

evaluationSchema.index({ event: 1, entry: 1, judge: 1 }, { unique: true });

module.exports = mongoose.model('Evaluation', evaluationSchema);
