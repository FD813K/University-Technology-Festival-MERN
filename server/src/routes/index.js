const express = require('express');
const { requireAuth, requireRole, optionalAuth } = require('../middleware/auth');
const authController = require('../controllers/authController');
const publicController = require('../controllers/publicController');
const eventController = require('../controllers/eventController');
const festivalController = require('../controllers/festivalController');
const userController = require('../controllers/userController');
const registrationController = require('../controllers/registrationController');
const teamController = require('../controllers/teamController');
const notificationController = require('../controllers/notificationController');
const withdrawalController = require('../controllers/withdrawalController');
const task3Controller = require('../controllers/task3Controller');
const festivalRecoveryController = require('../controllers/festivalRecoveryController');
const { isFestivalRecoveryEnabled } = require('../services/festivalRecoveryService');

const router = express.Router();

// ── Public ────────────────────────────────────────────────────────────────
router.post('/auth/register', authController.register);
router.post('/auth/login', authController.login);

// ── Authenticated (any role) ──────────────────────────────────────────────
router.use('/auth', requireAuth);
router.get('/auth/me', authController.me);
router.post('/auth/logout', authController.logout);

// ── Festival & public catalog (visitor-safe; optional auth for Profile ID) ─
router.get('/festival', optionalAuth, publicController.homeSummary);
router.get('/events', publicController.catalog);
router.get('/events/:code', optionalAuth, publicController.eventDetails);
router.get('/events/:code/results', task3Controller.publicResults);
router.get('/events/:code/results/:version', task3Controller.publicResults);

// ── Participant ───────────────────────────────────────────────────────────
router.get('/participant/dashboard', requireAuth, requireRole('participant'), userController.participantDashboard);
router.put('/participant/profile', requireAuth, requireRole('participant'), userController.updateMyProfile);
router.post('/participant/events/:code/register', requireAuth, requireRole('participant'), registrationController.registerForEvent);
router.get('/participant/teams', requireAuth, requireRole('participant'), teamController.listMine);
router.post('/participant/events/:code/teams', requireAuth, requireRole('participant'), teamController.create);
router.post('/participant/events/:code/teams/:teamId/invitations', requireAuth, requireRole('participant'), teamController.invite);
router.post('/participant/invitations/:id/:decision', requireAuth, requireRole('participant'), teamController.decide);
router.delete('/participant/teams/:id/membership', requireAuth, requireRole('participant'), teamController.leave);
router.put('/participant/teams/:id/captain', requireAuth, requireRole('participant'), teamController.transferCaptain);
router.get('/participant/notifications', requireAuth, requireRole('participant'), notificationController.listMine);
router.put('/participant/notifications/:id/read', requireAuth, requireRole('participant'), notificationController.markRead);
router.put('/participant/notifications/read-all', requireAuth, requireRole('participant'), notificationController.markAllRead);
router.post('/participant/entries/:entryId/withdraw', requireAuth, requireRole('participant'), withdrawalController.withdrawAsParticipant);
router.get('/participant/statements', requireAuth, requireRole('participant'), task3Controller.participantStatements);
router.post('/participant/entries/:entryId/payments', requireAuth, requireRole('participant'), task3Controller.submitPayment);
router.post('/participant/events/:code/entries/:entryId/appeal', requireAuth, requireRole('participant'), task3Controller.submitAppeal);

// ── Organizer ─────────────────────────────────────────────────────────────
router.get('/organizer/events', requireAuth, requireRole('organizer'), eventController.listMine);
router.get('/organizer/judges', requireAuth, requireRole('organizer'), userController.listJudges);
router.get('/organizer/venues', requireAuth, requireRole('organizer'), task3Controller.listVenues);
router.get('/organizer/events/:id/entries', requireAuth, requireRole('organizer'), eventController.listEntries);
router.post('/organizer/events', requireAuth, requireRole('organizer'), eventController.create);
router.put('/organizer/events/:id', requireAuth, requireRole('organizer'), eventController.update);
router.delete('/organizer/events/:id', requireAuth, requireRole('organizer'), eventController.remove);
router.post('/organizer/events/:id/publish', requireAuth, requireRole('organizer'), eventController.publish);
router.post('/organizer/events/:id/unpublish', requireAuth, requireRole('organizer'), eventController.unpublish);
router.post('/organizer/events/:eventId/entries/:entryId/withdraw', requireAuth, requireRole('organizer'), withdrawalController.withdrawAsOrganizer);
router.post('/organizer/events/:id/schedule', requireAuth, requireRole('organizer'), task3Controller.allocateEvent);
router.post('/organizer/events/:id/judges', requireAuth, requireRole('organizer'), task3Controller.assignJudges);
router.post('/organizer/events/:id/open-attendance', requireAuth, requireRole('organizer'), task3Controller.openAttendance);
router.post('/organizer/events/:id/attendance/:entryId/:participantId', requireAuth, requireRole('organizer'), task3Controller.markAttendance);
router.post('/organizer/events/:id/finalize-attendance', requireAuth, requireRole('organizer'), task3Controller.finalizeAttendance);
router.post('/organizer/events/:id/publish-results', requireAuth, requireRole('organizer'), task3Controller.publishResults);

// ── Judge ────────────────────────────────────────────────────────────────
router.get('/judge/competitions', requireAuth, requireRole('judge'), task3Controller.judgeCompetitions);
router.put('/judge/events/:eventId/entries/:entryId/draft', requireAuth, requireRole('judge'), task3Controller.saveDraft);
router.post('/judge/events/:eventId/entries/:entryId/evaluation', requireAuth, requireRole('judge'), task3Controller.submitEvaluation);

// ── Administrator ─────────────────────────────────────────────────────────
router.get('/admin/festival', requireAuth, requireRole('admin'), festivalController.getConfig);
router.put('/admin/festival', requireAuth, requireRole('admin'), festivalController.updateConfig);
router.post('/admin/festival/advance-clock', requireAuth, requireRole('admin'), festivalController.advanceClock);
if (isFestivalRecoveryEnabled()) {
  router.get('/admin/festival/recovery/audit', requireAuth, requireRole('admin'), festivalRecoveryController.listRecoveryAudit);
  router.post('/admin/festival/recovery/clock', requireAuth, requireRole('admin'), festivalRecoveryController.resetClock);
  router.post('/admin/festival/recovery/first-date', requireAuth, requireRole('admin'), festivalRecoveryController.resetFirstDate);
  router.post('/admin/festival/recovery/entire', requireAuth, requireRole('admin'), festivalRecoveryController.resetEntireFestival);
}
router.get('/admin/users', requireAuth, requireRole('admin'), userController.listUsers);
router.post('/admin/users', requireAuth, requireRole('admin'), userController.createUser);
router.get('/admin/venues', requireAuth, requireRole('admin'), task3Controller.listVenues);
router.post('/admin/venues', requireAuth, requireRole('admin'), task3Controller.createVenue);
router.put('/admin/venues/:id', requireAuth, requireRole('admin'), task3Controller.updateVenue);
router.post('/admin/payments/:id/verify', requireAuth, requireRole('admin'), task3Controller.verifyPayment);
router.post('/admin/payments/:id/reject', requireAuth, requireRole('admin'), task3Controller.rejectPayment);
router.post('/admin/entries/:entryId/refunds', requireAuth, requireRole('admin'), task3Controller.settleRefund);
router.post('/admin/events/:id/cancel', requireAuth, requireRole('admin'), task3Controller.cancelEvent);
router.post('/admin/appeals/:id/:decision', requireAuth, requireRole('admin'), task3Controller.ruleAppeal);
router.get('/admin/reports', requireAuth, requireRole('admin'), task3Controller.reports);
router.get('/admin/history', requireAuth, requireRole('admin'), task3Controller.history);
router.get('/admin/payments', requireAuth, requireRole('admin'), task3Controller.pendingPayments);
router.get('/admin/appeals', requireAuth, requireRole('admin'), task3Controller.pendingAppeals);
router.get('/admin/audit', requireAuth, requireRole('admin'), task3Controller.auditRecords);
router.get('/admin/audit/:id', requireAuth, requireRole('admin'), task3Controller.auditRecord);

module.exports = router;
