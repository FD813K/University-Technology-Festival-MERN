const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EntryInvoice = require('../models/EntryInvoice');
const PaymentSubmission = require('../models/PaymentSubmission');
const RefundInstallment = require('../models/RefundInstallment');
const User = require('../models/User');
const { HttpError } = require('../middleware/auth');

async function reports({ organizerId, eventId }) {
  if (organizerId && !mongoose.isValidObjectId(organizerId)) throw new HttpError(400, 'Organizer identifier is invalid.');
  if (eventId && !mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  if (organizerId) {
    const organizer = await User.findById(organizerId).select('role').lean();
    if (!organizer || organizer.role !== 'organizer') {
      throw new HttpError(400, 'Organizer filter must identify an organizer account.');
    }
  }
  if (eventId && !await Event.exists({ _id: eventId })) {
    throw new HttpError(404, 'Event filter does not identify an event.');
  }
  const eventQuery = {};
  if (organizerId) eventQuery.organizer = organizerId;
  if (eventId) eventQuery._id = eventId;
  const events = await Event.find(eventQuery).lean();
  const eventIds = events.map((event) => event._id);
  const entries = await EventEntry.find({ event: { $in: eventIds } }).lean();
  const invoices = await EntryInvoice.find({ event: { $in: eventIds } }).lean();
  const payments = await PaymentSubmission.find({
    invoice: { $in: invoices.map((invoice) => invoice._id) },
  }).lean();
  const refunds = await RefundInstallment.find({
    invoice: { $in: invoices.map((invoice) => invoice._id) },
  }).lean();
  const rows = events.map((event) => {
    const eventEntries = entries.filter((entry) => String(entry.event) === String(event._id));
    const eventInvoices = invoices.filter((invoice) => String(invoice.event) === String(event._id));
    const eventPayments = payments.filter((payment) =>
      eventInvoices.some((invoice) => String(invoice._id) === String(payment.invoice))
    );
    const eventRefunds = refunds.filter((refund) =>
      eventInvoices.some((invoice) => String(invoice._id) === String(refund.invoice))
    );
    const statusCounts = eventEntries.reduce((counts, entry) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
      return counts;
    }, {});
    const verifiedReceipts = eventInvoices.reduce((sum, invoice) => sum + invoice.verifiedAmount, 0);
    const refundsPaid = eventRefunds.reduce((sum, refund) => sum + refund.amount, 0);
    const refundsOutstanding = eventInvoices.reduce(
      (sum, invoice) => sum + Math.max(0, invoice.refundEntitlement - invoice.refundPaid),
      0
    );
    return {
      event: {
        id: event._id,
        code: event.code,
        title: event.title,
        organizer: event.organizer,
      },
      entryCounts: statusCounts,
      verifiedReceipts,
      refundsPaid,
      refundsOutstanding,
      netCashRetained: verifiedReceipts - refundsPaid,
      verifiedPaymentCount: eventPayments.filter((payment) => payment.status === 'verified').length,
    };
  });
  return rows;
}

async function adminHistory({ entryId, reference }) {
  if (!entryId && !reference) throw new HttpError(400, 'Provide an entry ID or payment reference.');
  let entry;
  let invoice;
  if (entryId) {
    if (!mongoose.isValidObjectId(entryId)) throw new HttpError(400, 'Entry identifier is invalid.');
    entry = await EventEntry.findById(entryId).lean();
    if (!entry) throw new HttpError(404, 'Entry not found.');
    invoice = await EntryInvoice.findOne({ entry: entry._id }).lean();
  } else {
    const normalized = String(reference).trim().toLowerCase();
    const payment = await PaymentSubmission.findOne({ normalizedReference: normalized }).lean();
    if (!payment) throw new HttpError(404, 'Payment reference not found.');
    entry = await EventEntry.findById(payment.entry).lean();
    invoice = await EntryInvoice.findById(payment.invoice).lean();
  }
  if (!invoice) throw new HttpError(404, 'Invoice not found.');
  const payments = await PaymentSubmission.find({ invoice: invoice._id }).sort({ createdAt: 1 }).lean();
  const refunds = await RefundInstallment.find({ invoice: invoice._id }).sort({ createdAt: 1 }).lean();
  return { entry, invoice, payments, refunds };
}

module.exports = { reports, adminHistory };
