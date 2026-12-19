const mongoose = require('mongoose');

const allocationSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue', required: true },
    day: { type: String, required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    version: { type: Number, required: true, default: 1 },
    status: { type: String, enum: ['scheduled', 'canceled'], default: 'scheduled' },
  },
  { timestamps: true }
);

allocationSchema.index({ event: 1, status: 1 });
allocationSchema.index({ venue: 1, status: 1, start: 1, end: 1 });

module.exports = mongoose.model('EventAllocation', allocationSchema);
