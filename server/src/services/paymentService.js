const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EntryInvoice = require('../models/EntryInvoice');
const PaymentSubmission = require('../models/PaymentSubmission');
const RefundInstallment = require('../models/RefundInstallment');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { executeIdempotent } = require('./idempotencyService');
const { recordAudit } = require('./auditService');
const { chargeForFee } = require('../utils/task3Rules');

async function ensureInvoice(entry, event, session) {
  if (!entry || entry.status !== 'confirmed') return null;
  const existing = await EntryInvoice.findOne({ entry: entry._id }).session(session);
  if (existing) return existing;
  const confirmationAt = entry.confirmedAt;
  const originalFee = entry.eventFeeSnapshot;
  if (!Number.isInteger(originalFee) || !confirmationAt ||
    !(confirmationAt instanceof Date) || Number.isNaN(confirmationAt.getTime())) {
    throw new HttpError(409, 'Cannot create an invoice: the entry is missing its original fee or confirmation-time snapshot.');
  }
  const { discountPercent, charge } = chargeForFee(
    originalFee,
    confirmationAt,
    event.opening,
    event.closing
  );
  const [invoice] = await EntryInvoice.create([{
    entry: entry._id,
    event: event._id,
    eventCode: event.code,
    originalFee,
    originalConfirmationAt: confirmationAt,
    discountPercent,
    charge,
    verifiedAmount: charge === 0 ? 0 : 0,
    balance: charge,
    status: charge === 0 ? 'settled' : 'pending',
  }], { session });
  return invoice;
}

async function submitPayment({ entryId, user, reference, idempotencyKey }) {
  if (!mongoose.isValidObjectId(entryId)) throw new HttpError(400, 'Entry identifier is invalid.');
  const normalizedReference = String(reference || '').trim().toLowerCase();
  if (!normalizedReference) throw new HttpError(400, 'A payment reference is required.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const entry = await EventEntry.findById(entryId).session(session);
    if (!entry) throw new HttpError(404, 'Entry not found.');
    const allowed = entry.kind === 'workshop'
      ? String(entry.participant) === String(user._id)
      : String(entry.captain) === String(user._id);
    if (!allowed) throw new HttpError(403, 'Only the workshop entrant or recorded team captain may submit payment.');
    const event = await Event.findById(entry.event).session(session);
    if (!event) throw new HttpError(404, 'Event not found.');
    const invoice = await ensureInvoice(entry, event, session);
    if (!invoice) throw new HttpError(409, 'Only confirmed entries have invoices.');

    return executeIdempotent({
      key: idempotencyKey,
      operation: 'payment_submit',
      request: {
        entryId: String(entry._id),
        participantId: String(user._id),
        normalizedReference,
      },
      matchesLegacyResponse: (response) => {
        if (response && response.payment) {
          return String(response.payment.entry) === String(entry._id) &&
            response.payment.normalizedReference === normalizedReference;
        }
        return Boolean(response && response.duplicate === true && response.invoice) &&
          String(response.invoice.entry) === String(entry._id);
      },
      session,
      run: async () => {
        if (invoice.status === 'settled') {
          return { invoice, duplicate: true, payment: null };
        }
        if (invoice.balance <= 0) {
          invoice.status = 'settled';
          await invoice.save({ session });
          return { invoice, duplicate: true, payment: null };
        }
        const pending = await PaymentSubmission.findOne({
          entry: entry._id,
          status: 'pending',
        }).session(session);
        if (pending) throw new HttpError(409, 'Only one payment submission may be pending per entry.');
        const existingReference = await PaymentSubmission.findOne({
          normalizedReference,
        }).session(session);
        if (existingReference) {
          throw new HttpError(409, 'This payment reference has already been used.');
        }
        const [payment] = await PaymentSubmission.create([{
          entry: entry._id,
          invoice: invoice._id,
          reference: String(reference).trim(),
          normalizedReference,
          amount: invoice.balance,
        }], { session });
        await recordAudit({
          event: event._id,
          action: 'payment_submitted',
          actor: user,
          actorRole: user.role,
          festivalTime: festival.clock,
          entityType: 'PaymentSubmission',
          entityId: payment._id,
          after: payment.toObject(),
          session,
        });
        return { invoice, duplicate: false, payment };
      },
    });
  });
}

async function decidePayment({ paymentId, user, decision, reason }) {
  if (!mongoose.isValidObjectId(paymentId)) throw new HttpError(400, 'Payment identifier is invalid.');
  if (!['verify', 'reject'].includes(decision)) throw new HttpError(400, 'Payment decision must be verify or reject.');
  if (decision === 'reject' && !String(reason || '').trim()) {
    throw new HttpError(400, 'A rejection reason is required.');
  }
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const payment = await PaymentSubmission.findById(paymentId).session(session);
    if (!payment) throw new HttpError(404, 'Payment submission not found.');
    if (payment.status !== 'pending') return { payment, duplicate: true };
    const invoice = await EntryInvoice.findById(payment.invoice).session(session);
    if (!invoice) throw new HttpError(404, 'Invoice not found.');
    if (invoice.status === 'settled') {
      throw new HttpError(409, 'A settled invoice cannot accept further payments.');
    }
    const now = festival.clock;
    const before = payment.toObject();
    payment.status = decision === 'verify' ? 'verified' : 'rejected';
    payment.reason = decision === 'reject' ? String(reason || '').trim() : undefined;
    payment.decidedAt = now;
    payment.decidedBy = user._id;
    await payment.save({ session });

    if (decision === 'verify') {
      invoice.verifiedAmount = payment.amount;
      invoice.balance = Math.max(0, invoice.charge - invoice.verifiedAmount);
      invoice.status = invoice.balance === 0 ? 'settled' : 'pending';
      await invoice.save({ session });
    }
    await recordAudit({
      event: invoice.event,
      action: `payment_${payment.status}`,
      actor: user,
      actorRole: user.role,
      festivalTime: now,
      entityType: 'PaymentSubmission',
      entityId: payment._id,
      before,
      after: payment.toObject(),
      session,
    });
    return { payment, invoice, duplicate: false };
  });
}

async function participantStatements(userId) {
  const entries = await EventEntry.find({
    active: { $in: [true, false] },
    'members.participant': userId,
  }).sort({ submittedAt: -1 }).lean();
  const invoices = await EntryInvoice.find({
    entry: { $in: entries.map((entry) => entry._id) },
  }).lean();
  const payments = await PaymentSubmission.find({
    invoice: { $in: invoices.map((invoice) => invoice._id) },
  }).sort({ createdAt: 1 }).lean();
  const refunds = await RefundInstallment.find({
    invoice: { $in: invoices.map((invoice) => invoice._id) },
  }).sort({ createdAt: 1 }).lean();
  const invoiceByEntry = new Map(invoices.map((invoice) => [String(invoice.entry), invoice]));
  return entries.map((entry) => {
    const invoice = invoiceByEntry.get(String(entry._id));
    return {
      entry,
      invoice,
      financialDataMissing: entry.status === 'confirmed' && !invoice,
      payments: payments.filter((payment) => String(payment.invoice) === String(invoice?._id)),
      refunds: refunds.filter((refund) => String(refund.invoice) === String(invoice?._id)),
    };
  });
}

async function pendingPayments() {
  return PaymentSubmission.find({ status: 'pending' })
    .populate('entry', 'eventCode status members captain')
    .populate('invoice', 'charge balance')
    .sort({ createdAt: 1 })
    .lean();
}

async function settleRefund({ entryId, user, transactionId, amount, reason }) {
  if (!mongoose.isValidObjectId(entryId)) throw new HttpError(400, 'Entry identifier is invalid.');
  const normalizedTx = String(transactionId || '').trim();
  if (!normalizedTx) throw new HttpError(400, 'A distinct transaction ID is required.');
  const value = Number(amount);
  if (!Number.isInteger(value) || value <= 0) throw new HttpError(400, 'Refund amount must be a positive whole rupee.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const invoice = await EntryInvoice.findOne({ entry: entryId }).session(session);
    if (!invoice) throw new HttpError(404, 'Invoice not found.');
    const outstanding = invoice.refundEntitlement - invoice.refundPaid;
    if (value > outstanding) throw new HttpError(400, 'Refund installment exceeds the unpaid entitlement.');
    const existingTx = await RefundInstallment.findOne({ transactionId: normalizedTx }).session(session);
    if (existingTx) throw new HttpError(409, 'This transaction ID has already been used.');
    const [refund] = await RefundInstallment.create([{
      entry: entryId,
      invoice: invoice._id,
      transactionId: normalizedTx,
      amount: value,
      reason: String(reason || '').trim(),
      settledBy: user._id,
    }], { session });
    invoice.refundPaid += value;
    await invoice.save({ session });
    await recordAudit({
      event: invoice.event,
      action: 'refund_settled',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'RefundInstallment',
      entityId: refund._id,
      after: refund.toObject(),
      session,
    });
    return { invoice, refund };
  });
}

module.exports = {
  ensureInvoice,
  submitPayment,
  decidePayment,
  participantStatements,
  pendingPayments,
  settleRefund,
};
