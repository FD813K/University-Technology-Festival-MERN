const mongoose = require('mongoose');

const legacyRegistrationMigrationAuditSchema = new mongoose.Schema(
  {
    registration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EventRegistration',
      required: true,
      unique: true,
    },
    treatment: {
      type: String,
      enum: ['preserve_legacy', 'withdraw_legacy', 'supersede_with_team_entry'],
      required: true,
    },
    approvedBy: { type: String, required: true, trim: true },
    approvedAt: { type: Date, required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry' },
    reason: { type: String, trim: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LegacyRegistrationMigrationAudit', legacyRegistrationMigrationAuditSchema);
