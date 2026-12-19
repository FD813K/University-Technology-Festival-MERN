const mongoose = require('mongoose');
const { isValidKarachiDate } = require('../utils/time');

const FORMATS = ['Workshop', 'Competition'];
const EVENT_TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const eventSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Event code is required.'],
      unique: true,
      immutable: true,
      trim: true,
      match: [/^[A-Z0-9]+$/, 'Event codes may contain only uppercase English letters and digits.'],
    },
    title: {
      type: String,
      required: [true, 'Title is required.'],
      trim: true,
      validate: {
        validator: (v) => v.trim().length > 0,
        message: 'Title cannot be blank.',
      },
    },
    description: {
      type: String,
      required: [true, 'Description is required.'],
      trim: true,
      validate: {
        validator: (v) => v.trim().length > 0,
        message: 'Description cannot be blank.',
      },
    },
    format: {
      type: String,
      enum: { values: FORMATS, message: 'Format must be Workshop or Competition.' },
      required: true,
    },
    capacity: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: 'Capacity must be a whole number.',
      },
      min: [1, 'Capacity must be at least 1.'],
      max: [24, 'Capacity must be at most 24.'],
    },
    fee: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: 'Entry fee must be a whole number of rupees.',
      },
      min: [0, 'Entry fee must be at least PKR 0.'],
      max: [5500, 'Entry fee must be at most PKR 5,500.'],
    },
    opening: {
      type: Date,
      required: true,
      validate: { validator: (value) => value instanceof Date && value.getSeconds() === 0 && value.getMilliseconds() === 0, message: 'Opening time must have one-minute precision.' },
    },
    closing: {
      type: Date,
      required: true,
      validate: { validator: (value) => value instanceof Date && value.getSeconds() === 0 && value.getMilliseconds() === 0, message: 'Closing time must have one-minute precision.' },
    },
    eventDate: {
      type: String,
      trim: true,
      validate: { validator: (value) => value === undefined || Boolean(isValidKarachiDate(value)), message: 'Event date must be a valid calendar date (YYYY-MM-DD, Pakistan time).' },
    },
    eventStartTime: {
      type: String,
      trim: true,
      validate: { validator: (value) => value === undefined || EVENT_TIME_RE.test(value), message: 'Event start time must be valid Pakistan time with one-minute precision (HH:mm).' },
    },
    eventEndTime: {
      type: String,
      trim: true,
      validate: { validator: (value) => value === undefined || EVENT_TIME_RE.test(value), message: 'Event end time must be valid Pakistan time with one-minute precision (HH:mm).' },
    },
    venue: { type: String, trim: true },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Each event must have an owner.'],
    },
    published: { type: Boolean, default: false },
    nextQueueSequence: { type: Number, default: 0, min: 0 },
    closingProcessedAt: { type: Date },
  },
  { timestamps: true }
);

eventSchema.pre('validate', function () {
  if (this.opening && this.closing && this.opening.getTime() >= this.closing.getTime()) {
    this.invalidate('closing', 'Opening time must precede closing time.');
  }
  if (
    this.eventStartTime &&
    this.eventEndTime &&
    EVENT_TIME_RE.test(this.eventStartTime) &&
    EVENT_TIME_RE.test(this.eventEndTime) &&
    this.eventStartTime >= this.eventEndTime
  ) {
    this.invalidate('eventEndTime', 'Event start time must precede event end time.');
  }
});

module.exports = mongoose.model('Event', eventSchema);
module.exports.FORMATS = FORMATS;
