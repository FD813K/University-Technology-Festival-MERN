const { createHash } = require('node:crypto');
const IdempotencyRecord = require('../models/IdempotencyRecord');
const { HttpError } = require('../middleware/auth');

function hashRequest(request) {
  const serialized = JSON.stringify(request);
  if (serialized === undefined) {
    throw new TypeError('An idempotent request payload is required.');
  }
  return createHash('sha256').update(serialized).digest('hex');
}

async function executeIdempotent({
  key,
  operation,
  request,
  run,
  session,
  matchesLegacyResponse,
}) {
  if (!key) return run();
  const requestHash = hashRequest(request);
  const existing = await IdempotencyRecord.findOne({ key }).session(session);
  if (existing) {
    if (existing.operation !== operation) {
      throw new HttpError(409, 'This idempotency key was already used for another operation.');
    }
    if (!existing.requestHash) {
      if (!matchesLegacyResponse || !matchesLegacyResponse(existing.response, request)) {
        throw new HttpError(409, 'This idempotency key predates request validation and cannot be safely replayed.');
      }
      return existing.response;
    }
    if (existing.requestHash !== requestHash) {
      throw new HttpError(409, 'This idempotency key was already used for a different request.');
    }
    return existing.response;
  }

  const response = await run();
  await IdempotencyRecord.create([{ key, operation, requestHash, response }], { session });
  return response;
}

module.exports = { executeIdempotent, hashRequest };
