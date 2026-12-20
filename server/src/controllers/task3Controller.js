const scheduleService = require('../services/scheduleService');
const paymentService = require('../services/paymentService');
const attendanceService = require('../services/attendanceService');
const judgingService = require('../services/judgingService');
const appealService = require('../services/appealService');
const cancellationService = require('../services/cancellationService');
const reportService = require('../services/reportService');
const auditService = require('../services/auditService');

function asyncHandler(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  };
}

const listVenues = asyncHandler(async (_req, res) => {
  res.json({ venues: await scheduleService.listVenues() });
});

const createVenue = asyncHandler(async (req, res) => {
  const venue = await scheduleService.createVenue({
    user: req.user,
    code: req.body.code,
    name: req.body.name,
    seats: req.body.seats,
  });
  res.status(201).json({ venue });
});

const updateVenue = asyncHandler(async (req, res) => {
  const venue = await scheduleService.updateVenue({
    user: req.user,
    venueId: req.params.id,
    code: req.body.code,
    name: req.body.name,
    seats: req.body.seats,
  });
  res.json({ venue });
});

const allocateEvent = asyncHandler(async (req, res) => {
  const result = await scheduleService.allocateEvent({
    eventId: req.params.id,
    user: req.user,
    venueId: req.body.venueId,
    day: req.body.day,
    start: req.body.start,
    end: req.body.end,
    expectedVersion: Number(req.body.expectedVersion),
    idempotencyKey: req.get('Idempotency-Key'),
  });
  res.json(result);
});

const participantStatements = asyncHandler(async (req, res) => {
  res.json({ statements: await paymentService.participantStatements(req.user._id) });
});

const submitPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.submitPayment({
    entryId: req.params.entryId,
    user: req.user,
    reference: req.body.reference,
    idempotencyKey: req.get('Idempotency-Key'),
  });
  res.status(result.duplicate ? 200 : 201).json(result);
});

const verifyPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.decidePayment({
    paymentId: req.params.id,
    user: req.user,
    decision: 'verify',
  });
  res.json(result);
});

const rejectPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.decidePayment({
    paymentId: req.params.id,
    user: req.user,
    decision: 'reject',
    reason: req.body.reason,
  });
  res.json(result);
});

const settleRefund = asyncHandler(async (req, res) => {
  const result = await paymentService.settleRefund({
    entryId: req.params.entryId,
    user: req.user,
    transactionId: req.body.transactionId,
    amount: req.body.amount,
    reason: req.body.reason,
  });
  res.status(201).json(result);
});

const openAttendance = asyncHandler(async (req, res) => {
  res.json(await attendanceService.openAttendance({ eventId: req.params.id, user: req.user }));
});

const markAttendance = asyncHandler(async (req, res) => {
  res.json(await attendanceService.markAttendance({
    eventId: req.params.id,
    entryId: req.params.entryId,
    participantId: req.params.participantId,
    decision: req.body.decision,
    user: req.user,
  }));
});

const finalizeAttendance = asyncHandler(async (req, res) => {
  res.json(await attendanceService.finalizeAttendance({ eventId: req.params.id, user: req.user }));
});

const assignJudges = asyncHandler(async (req, res) => {
  res.json(await judgingService.assignJudges({
    eventId: req.params.id,
    user: req.user,
    judgeIds: req.body.judgeIds,
  }));
});

const judgeCompetitions = asyncHandler(async (req, res) => {
  res.json({ competitions: await judgingService.listJudgeCompetitions(req.user._id) });
});

const saveDraft = asyncHandler(async (req, res) => {
  res.json(await judgingService.saveDraft({
    eventId: req.params.eventId,
    entryId: req.params.entryId,
    user: req.user,
    scores: req.body,
  }));
});

const submitEvaluation = asyncHandler(async (req, res) => {
  res.json(await judgingService.submitEvaluation({
    eventId: req.params.eventId,
    entryId: req.params.entryId,
    user: req.user,
    scores: req.body,
    idempotencyKey: req.get('Idempotency-Key'),
  }));
});

const publishResults = asyncHandler(async (req, res) => {
  res.json(await judgingService.publishResults({ eventId: req.params.id, user: req.user }));
});

const submitAppeal = asyncHandler(async (req, res) => {
  const result = await appealService.submitAppeal({
    eventCode: req.params.code,
    entryId: req.params.entryId,
    user: req.user,
    criterion: req.body.criterion,
    grounds: req.body.grounds,
  });
  res.status(result.duplicate ? 200 : 201).json(result);
});

const ruleAppeal = asyncHandler(async (req, res) => {
  const result = await appealService.ruleAppeal({
    appealId: req.params.id,
    user: req.user,
    decision: req.params.decision,
    reason: req.body.reason,
    certifiedScore: req.body.certifiedScore,
  });
  res.json(result);
});

const cancelEvent = asyncHandler(async (req, res) => {
  res.json(await cancellationService.cancelEvent({
    eventId: req.params.id,
    user: req.user,
    reason: req.body.reason,
  }));
});

const reports = asyncHandler(async (req, res) => {
  res.json({ reports: await reportService.reports({
    organizerId: req.query.organizerId,
    eventId: req.query.eventId,
  }) });
});

const pendingPayments = asyncHandler(async (_req, res) => {
  res.json({ payments: await paymentService.pendingPayments() });
});

const pendingAppeals = asyncHandler(async (_req, res) => {
  res.json({ appeals: await appealService.pendingAppeals() });
});

const history = asyncHandler(async (req, res) => {
  res.json(await reportService.adminHistory({
    entryId: req.query.entryId,
    reference: req.query.reference,
  }));
});

const auditRecords = asyncHandler(async (req, res) => {
  res.json(await auditService.listAudit(req.query));
});

const auditRecord = asyncHandler(async (req, res) => {
  res.json({ auditRecord: await auditService.getAuditRecord(req.params.id) });
});

const publicResults = asyncHandler(async (req, res) => {
  res.json(await judgingService.getResults(req.params.code, req.params.version));
});

module.exports = {
  listVenues,
  createVenue,
  updateVenue,
  allocateEvent,
  participantStatements,
  submitPayment,
  verifyPayment,
  rejectPayment,
  settleRefund,
  openAttendance,
  markAttendance,
  finalizeAttendance,
  assignJudges,
  judgeCompetitions,
  saveDraft,
  submitEvaluation,
  publishResults,
  submitAppeal,
  ruleAppeal,
  cancelEvent,
  reports,
  pendingPayments,
  pendingAppeals,
  history,
  auditRecords,
  auditRecord,
  publicResults,
};
