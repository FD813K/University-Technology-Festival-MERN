const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { HttpError } = require('../middleware/auth');
const { requireFestival } = require('../services/festivalService');
const { processDueClosings } = require('../services/closingService');

async function listMine(req, res, next) {
  try {
    const festival = await requireFestival();
    await processDueClosings(festival.clock);

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: req.user._id }).sort({ occurredAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ recipient: req.user._id, readAt: null }),
    ]);
    res.json({ notifications, unreadCount });
  } catch (error) {
    next(error);
  }
}

async function markRead(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Notification identifier is invalid.');
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!notification) {
      const existing = await Notification.exists({ _id: req.params.id, recipient: req.user._id });
      if (!existing) throw new HttpError(404, 'Notification not found.');
    }
    res.json({ message: 'Notification marked as read.' });
  } catch (error) {
    next(error);
  }
}

async function markAllRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({ message: 'Notifications marked as read.', updated: result.modifiedCount });
  } catch (error) {
    next(error);
  }
}

module.exports = { listMine, markRead, markAllRead };
