const mongoose = require('mongoose');

const DIVISIONS = ['A', 'B', 'C'];
// Kept so existing applicant records remain readable; no API creates or approves this role.
const ROLES = ['participant', 'organizer_pending', 'organizer', 'judge', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required.'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      unique: true,
      // uniqueness is enforced after trimming + lowercasing (see pre-validate hook)
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email address is invalid.'],
    },
    tokenVersion: { type: Number, default: 0, select: false },
    passwordHash: {
      type: String,
      required: true,
      select: false, // never exposed by queries by default
    },
    role: {
      type: String,
      enum: ROLES,
      required: true,
      default: 'participant',
    },
    // Participants only (required for participants, optional otherwise)
    university: {
      type: String,
      trim: true,
      default: '',
    },
    division: {
      type: String,
      enum: { values: DIVISIONS, message: 'Academic division must be A, B or C.' },
      required: function () {
        return this.role === 'participant';
      },
    },
  },
  { timestamps: true }
);

userSchema.pre('validate', function () {
  if (typeof this.email === 'string') {
    // enforce uniqueness semantics: trim + ignore case (stored lowercase)
    this.email = this.email.trim().toLowerCase();
  }
});

userSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    university: this.university,
    division: this.division,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
module.exports.DIVISIONS = DIVISIONS;
module.exports.ROLES = ROLES;
