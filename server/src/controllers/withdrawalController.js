const { withdrawEntry } = require('../services/withdrawalService');

async function withdrawAsParticipant(req, res, next) {
  try {
    const result = await withdrawEntry({
      entryId: req.params.entryId,
      user: req.user,
      reason: (req.body || {}).reason,
    });
    res.json({
      entry: result.entry,
      duplicate: result.duplicate,
      promoted: result.promoted,
      message: result.duplicate ? 'Entry was already inactive.' : 'Entry withdrawn.',
    });
  } catch (error) {
    next(error);
  }
}

async function withdrawAsOrganizer(req, res, next) {
  try {
    const result = await withdrawEntry({
      eventId: req.params.eventId,
      entryId: req.params.entryId,
      user: req.user,
      reason: (req.body || {}).reason,
    });
    res.json({
      entry: result.entry,
      duplicate: result.duplicate,
      promoted: result.promoted,
      message: result.duplicate ? 'Entry was already inactive.' : 'Entry withdrawn.',
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { withdrawAsParticipant, withdrawAsOrganizer };
