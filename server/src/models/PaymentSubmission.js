const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'EntryInvoice', required: true },
    reference: { type: String, required: true, trim: true },
    normalizedReference: { type: String, required: true, trim: true, lowercase: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
    reason: { type: String, trim: true },
    decidedAt: { type: Date },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

paymentSchema.index({ normalizedReference: 1 }, { unique: true });
paymentSchema.index(
  { entry: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

module.exports = mongoose.model('PaymentSubmission', paymentSchema);
