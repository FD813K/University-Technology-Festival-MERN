const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema(
  {
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'EventEntry', required: true, unique: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    eventCode: { type: String, required: true },
    originalFee: { type: Number, required: true, min: 0 },
    originalConfirmationAt: { type: Date, required: true },
    discountPercent: { type: Number, enum: [0, 10], required: true },
    charge: { type: Number, required: true, min: 0 },
    verifiedAmount: { type: Number, required: true, default: 0, min: 0 },
    balance: { type: Number, required: true, default: 0, min: 0 },
    status: { type: String, enum: ['pending', 'settled'], default: 'pending' },
    refundEntitlement: { type: Number, required: true, default: 0, min: 0 },
    refundPaid: { type: Number, required: true, default: 0, min: 0 },
    canceledAt: { type: Date },
  },
  { timestamps: true }
);

invoiceSchema.index({ event: 1, status: 1 });

module.exports = mongoose.model('EntryInvoice', invoiceSchema);
