const AuditLog = require('../models/AuditLog');

async function recordAudit({
  event,
  action,
  actor,
  actorRole,
  festivalTime,
  entityType,
  entityId,
  before,
  after,
  session,
}) {
  await AuditLog.create([{
    event,
    action,
    actor: actor && actor._id ? actor._id : actor,
    actorRole: actorRole || (actor && actor.role) || 'System',
    festivalTime,
    entityType,
    entityId,
    before,
    after,
  }], { session });
}

module.exports = { recordAudit };
