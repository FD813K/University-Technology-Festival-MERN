const mongoose = require('mongoose');

const refundSchema = new mongoose.Schema(
  {
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'EntryInvoice', required: true },
    transactionId: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, trim: true },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

refundSchema.index({ transactionId: 1 }, { unique: true });
refundSchema.index({ entry: 1, createdAt: 1 });

module.exports = mongoose.model('RefundInstallment', refundSchema);
