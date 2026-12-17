const mongoose = require('mongoose');

const festivalRecoveryAuditSchema = new mongoose.Schema(
  {
    operation: {
      type: String,
      enum: ['clock_reset', 'first_date_reset', 'festival_reset'],
      required: true,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    adminName: { type: String, required: true, trim: true },
    adminEmail: { type: String, required: true, trim: true, lowercase: true },
    previousValue: { type: mongoose.Schema.Types.Mixed, required: true },
    newValue: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

festivalRecoveryAuditSchema.index({ createdAt: -1 });

module.exports = mongoose.model('FestivalRecoveryAudit', festivalRecoveryAuditSchema);
