const mongoose = require('mongoose');
const { HttpError } = require('../middleware/auth');
const { withFestivalMutationLock } = require('./festivalService');

// Recovery exceptions exist only for development/testing; production clock and date-lock rules stay strict.
function isFestivalRecoveryEnabled() {
  return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
}

function assertFestivalRecoveryEnabled() {
  if (!isFestivalRecoveryEnabled()) {
    throw new HttpError(404, 'Not found.');
  }
}

async function withFestivalRecoveryTransaction(operation) {
  assertFestivalRecoveryEnabled();
  const session = await mongoose.startSession();
  try {
    return await withFestivalMutationLock(() =>
      session.withTransaction(() => operation(session))
    );
  } finally {
    await session.endSession();
  }
}

module.exports = {
  isFestivalRecoveryEnabled,
  assertFestivalRecoveryEnabled,
  withFestivalRecoveryTransaction,
};
