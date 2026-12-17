const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const { requireFestival, withFestivalMutationLock } = require('../services/festivalService');
const { registrationError } = require('../utils/registrationRules');
const { HttpError } = require('../middleware/auth');

async function registerForEvent(req, res, next) {
  try {
    const result = await withFestivalMutationLock(async () => {
      const festival = await requireFestival();
      const code = String(req.params.code || '').trim().toUpperCase();
      const event = await Event.findOne({ code, published: true });
      if (!event) throw new HttpError(404, `No event found with code ${code}.`);

      const existing = await EventRegistration.exists({
        event: event._id,
        participant: req.user._id,
      });
      if (existing) throw new HttpError(409, 'You are already registered for this event.');

      const registrationCount = await EventRegistration.countDocuments({ event: event._id });
      const problem = registrationError(event, festival.clock, registrationCount);
      if (problem) throw new HttpError(409, problem);

      const registration = await EventRegistration.create({
        event: event._id,
        participant: req.user._id,
      });

      return { event, registration, registrationCount: registrationCount + 1 };
    });

    res.status(201).json({
      message: `Registration confirmed for ${result.event.title}.`,
      registeredCount: result.registrationCount,
      registeredAt: result.registration.createdAt,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return next(new HttpError(409, 'You are already registered for this event.'));
    }
    return next(err);
  }
}

module.exports = { registerForEvent };
