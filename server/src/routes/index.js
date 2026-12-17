const express = require('express');
const { requireAuth, requireRole, optionalAuth } = require('../middleware/auth');
const authController = require('../controllers/authController');
const publicController = require('../controllers/publicController');
const eventController = require('../controllers/eventController');
const festivalController = require('../controllers/festivalController');
const userController = require('../controllers/userController');
const registrationController = require('../controllers/registrationController');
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

// ── Participant ───────────────────────────────────────────────────────────
router.get('/participant/dashboard', requireAuth, requireRole('participant'), userController.participantDashboard);
router.put('/participant/profile', requireAuth, requireRole('participant'), userController.updateMyProfile);
router.post('/participant/events/:code/register', requireAuth, requireRole('participant'), registrationController.registerForEvent);

// ── Organizer ─────────────────────────────────────────────────────────────
router.get('/organizer/events', requireAuth, requireRole('organizer'), eventController.listMine);
router.post('/organizer/events', requireAuth, requireRole('organizer'), eventController.create);
router.put('/organizer/events/:id', requireAuth, requireRole('organizer'), eventController.update);
router.delete('/organizer/events/:id', requireAuth, requireRole('organizer'), eventController.remove);
router.post('/organizer/events/:id/publish', requireAuth, requireRole('organizer'), eventController.publish);
router.post('/organizer/events/:id/unpublish', requireAuth, requireRole('organizer'), eventController.unpublish);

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

module.exports = router;
