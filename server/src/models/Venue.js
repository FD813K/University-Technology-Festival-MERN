const mongoose = require('mongoose');

const venueSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]+$/, 'Venue code may contain only uppercase letters and digits.'],
    },
    name: { type: String, required: true, trim: true },
    seats: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { timestamps: true }
);

venueSchema.index({ code: 1 }, { unique: true });
venueSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('Venue', venueSchema);
