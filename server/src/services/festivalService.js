const { randomUUID } = require('crypto');
const Festival = require('../models/Festival');
const FestivalMutationLock = require('../models/FestivalMutationLock');
const { HttpError } = require('../middleware/auth');
const { addDaysToDateStr } = require('../utils/time');

/** Loads or atomically creates the singleton festival document. */
async function getFestival(session) {
  try {
    return await Festival.findOneAndUpdate(
      { singleton: 'festival' },
      { $setOnInsert: { singleton: 'festival' } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session }
    );
  } catch (error) {
    // A concurrent first request may win the unique singleton insert.
    if (error && error.code === 11000) {
      const existing = await Festival.findOne({ singleton: 'festival' }).session(session || null);
      if (existing) return existing;
    }
    throw error;
  }
}

/** Returns the configured festival or rejects with a clear reason. */
async function requireFestival(session) {
  const festival = await getFestival(session);
  if (!festival.title || !festival.firstDate || !festival.clock) {
    throw new HttpError(400, 'The festival is not configured yet. An administrator must set the festival title, first date and initial festival clock.');
  }
  return festival;
}

const MUTATION_LOCK_KEY = 'festival';
const DEFAULT_LEASE_MS = 120000;

async function ensureMutationLock() {
  try {
    await FestivalMutationLock.findOneAndUpdate(
      { key: MUTATION_LOCK_KEY },
      { $setOnInsert: { key: MUTATION_LOCK_KEY, fence: 0 } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (!error || error.code !== 11000) throw error;
  }
}

async function acquireMutationLock(leaseMs, waitMs) {
  await getFestival();
  await ensureMutationLock();
  const lockId = randomUUID();
  const deadline = Date.now() + waitMs;
  let delayMs = 20;
  while (Date.now() <= deadline) {
    const now = new Date();
    try {
      const lock = await FestivalMutationLock.findOneAndUpdate(
        {
          key: MUTATION_LOCK_KEY,
          $or: [
            { owner: { $exists: false } },
            { owner: null },
            { expiresAt: { $lte: now } },
          ],
        },
        {
          $set: { owner: lockId, expiresAt: new Date(now.getTime() + leaseMs) },
          $inc: { fence: 1 },
        },
        { returnDocument: 'after' }
      );
      if (lock) return { owner: lockId, fence: lock.fence, leaseMs };
    } catch (error) {
      if (!error || error.code !== 11000) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(delayMs * 2, 250);
  }

  throw new HttpError(409, 'Another festival update is in progress. Please retry this action.');
}

function startLeaseHeartbeat(lock) {
  let heartbeatError = null;
  let pending = Promise.resolve();
  const interval = setInterval(() => {
    pending = pending.then(async () => {
      if (heartbeatError) return;
      const now = new Date();
      const result = await FestivalMutationLock.updateOne(
        {
          key: MUTATION_LOCK_KEY,
          owner: lock.owner,
          fence: lock.fence,
          expiresAt: { $gt: now },
        },
        { $set: { expiresAt: new Date(now.getTime() + lock.leaseMs) } }
      );
      if (result.matchedCount !== 1) {
        heartbeatError = new Error('Festival mutation lease was lost.');
      }
    }).catch((error) => {
      heartbeatError = error;
    });
  }, Math.max(100, Math.floor(lock.leaseMs / 3)));
  if (typeof interval.unref === 'function') interval.unref();
  return {
    async stop() {
      clearInterval(interval);
      await pending;
      if (heartbeatError) throw heartbeatError;
    },
  };
}

async function releaseMutationLock(lock, session) {
  const result = await FestivalMutationLock.updateOne(
    { key: MUTATION_LOCK_KEY, owner: lock.owner, fence: lock.fence },
    { $unset: { owner: 1, expiresAt: 1 } },
    session ? { session } : undefined
  );
  if (result.matchedCount !== 1) {
    throw new Error('Festival mutation lease is no longer owned by this operation.');
  }
}

/**
 * Database-backed lease shared by all application instances. Heartbeats keep
 * long operations leased; the fencing token prevents an expired owner from
 * releasing a newer owner's lock.
 */
async function withFestivalMutationLock(operation, leaseMs = DEFAULT_LEASE_MS) {
  const lock = await acquireMutationLock(leaseMs, 30000);
  const heartbeat = startLeaseHeartbeat(lock);
  let operationFailed = false;
  try {
    return await operation();
  } catch (error) {
    operationFailed = true;
    throw error;
  } finally {
    let heartbeatFailure = null;
    try {
      await heartbeat.stop();
    } catch (heartbeatError) {
      console.error('Festival mutation lease heartbeat failed:', heartbeatError);
      heartbeatFailure = heartbeatError;
    }
    try {
      await releaseMutationLock(lock);
    } catch (releaseError) {
      console.error('Could not release festival mutation lock; it will expire:', releaseError);
    }
    if (heartbeatFailure && !operationFailed) throw heartbeatFailure;
  }
}

/**
 * Runs a serializable application mutation in a MongoDB transaction while
 * holding the shared lease. The lease release is part of the transaction, so
 * another instance cannot enter between the data commit and lock release.
 */
async function withFestivalTransaction(operation, leaseMs = DEFAULT_LEASE_MS) {
  const lock = await acquireMutationLock(leaseMs, 30000);
  let heartbeat = startLeaseHeartbeat(lock);
  let heartbeatStopped = false;
  const session = await Festival.startSession();
  let committed = false;
  try {
    let value;
    await session.withTransaction(async () => {
      if (heartbeatStopped) {
        heartbeat = startLeaseHeartbeat(lock);
        heartbeatStopped = false;
      }
      value = await operation(session);
      await heartbeat.stop();
      heartbeatStopped = true;
      await releaseMutationLock(lock, session);
    }, {
      readPreference: 'primary',
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
    committed = true;
    return value;
  } finally {
    try {
      await heartbeat.stop();
    } catch (heartbeatError) {
      if (!committed) console.error('Festival mutation lease heartbeat failed:', heartbeatError);
    }
    if (!committed) {
      try {
        await releaseMutationLock(lock);
      } catch (releaseError) {
        console.error('Could not release festival mutation lock; it will expire:', releaseError);
      }
    }
    await session.endSession();
  }
}

function festivalDates(firstDate) {
  return [firstDate, addDaysToDateStr(firstDate, 1), addDaysToDateStr(firstDate, 2)];
}

module.exports = {
  getFestival,
  requireFestival,
  festivalDates,
  withFestivalMutationLock,
  withFestivalTransaction,
};
