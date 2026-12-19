const IdempotencyRecord = require('../models/IdempotencyRecord');
const { HttpError } = require('../middleware/auth');

async function executeIdempotent({ key, operation, run, session }) {
  if (!key) return run();
  const existing = await IdempotencyRecord.findOne({ key }).session(session);
  if (existing) {
    if (existing.operation !== operation) {
      throw new HttpError(409, 'This idempotency key was already used for another operation.');
    }
    return existing.response;
  }

  const response = await run();
  await IdempotencyRecord.create([{ key, operation, response }], { session });
  return response;
}

module.exports = { executeIdempotent };
