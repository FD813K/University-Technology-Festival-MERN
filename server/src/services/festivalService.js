const { randomUUID } = require('crypto');
const Festival = require('../models/Festival');
const { HttpError } = require('../middleware/auth');
const { addDaysToDateStr } = require('../utils/time');

/** Loads or atomically creates the singleton festival document. */
async function getFestival() {
  try {
    return await Festival.findOneAndUpdate(
      { singleton: 'festival' },
      { $setOnInsert: { singleton: 'festival' } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    // A concurrent first request may win the unique singleton insert.
    if (error && error.code === 11000) {
      const existing = await Festival.findOne({ singleton: 'festival' });
      if (existing) return existing;
    }
    throw error;
  }
}

/** Returns the configured festival or rejects with a clear reason. */
async function requireFestival() {
  const festival = await getFestival();
  if (!festival.title || !festival.firstDate || !festival.clock) {
    throw new HttpError(400, 'The festival is not configured yet. An administrator must set the festival title, first date and initial festival clock.');
  }
  return festival;
}

/**
 * Serializes operations that must observe one consistent festival clock and
 * published-event set. The lease is stored in MongoDB, so it also coordinates
 * separate Node processes. Expiry recovers automatically after a crashed process.
 */
async function withFestivalMutationLock(operation, leaseMs = 120000) {
  await getFestival();
  const lockId = randomUUID();
  const now = new Date();
  const lock = await Festival.findOneAndUpdate(
    {
      singleton: 'festival',
      $or: [
        { mutationLockExpiresAt: { $exists: false } },
        { mutationLockExpiresAt: null },
        { mutationLockExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        mutationLockId: lockId,
        mutationLockExpiresAt: new Date(now.getTime() + leaseMs),
      },
    },
    { returnDocument: 'after' }
  );

  if (!lock) {
    throw new HttpError(409, 'Another festival update is in progress. Please retry this action.');
  }

  try {
    return await operation();
  } finally {
    try {
      await Festival.updateOne(
        { singleton: 'festival', mutationLockId: lockId },
        { $unset: { mutationLockId: 1, mutationLockExpiresAt: 1 } }
      );
    } catch (releaseError) {
      // The lease expires automatically; never mask the operation's real result
      // simply because best-effort lock cleanup was temporarily unavailable.
      console.error('Could not release festival mutation lock; it will expire:', releaseError);
    }
  }
}

function festivalDates(firstDate) {
  return [firstDate, addDaysToDateStr(firstDate, 1), addDaysToDateStr(firstDate, 2)];
}

module.exports = { getFestival, requireFestival, festivalDates, withFestivalMutationLock };
