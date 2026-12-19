const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    decision: { type: String, enum: ['present', 'absent'], required: true },
    decidedAt: { type: Date, required: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

attendanceSchema.index({ event: 1, entry: 1, participant: 1 }, { unique: true });

module.exports = mongoose.model('EntryAttendance', attendanceSchema);
