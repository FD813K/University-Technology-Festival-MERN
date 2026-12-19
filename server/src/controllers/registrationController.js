const { submitEntry } = require('../services/registrationService');

async function registerForEvent(req, res, next) {
  try {
    const result = await submitEntry({
      eventCode: req.params.code,
      participant: req.user,
      teamId: (req.body || {}).teamId,
    });
    const confirmed = result.status === 'confirmed';
    const message = confirmed
      ? `Registration confirmed for ${result.event.title}.`
      : `You are on the waiting list for ${result.event.title}.`;
    res.status(result.duplicate ? 200 : 201).json({
      message,
      duplicate: result.duplicate,
      status: result.status,
      registeredCount: result.registeredCount,
      vacancies: result.vacancies,
      queueSize: result.queueSize,
      entryId: result.entry._id,
      registeredAt: result.registeredAt,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { registerForEvent };
