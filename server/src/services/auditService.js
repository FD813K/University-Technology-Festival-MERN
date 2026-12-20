const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const Event = require('../models/Event');
const User = require('../models/User');
const { HttpError } = require('../middleware/auth');

const SECRET_FIELD = /password|token|jwt|secret|credential|connectionstring|databaseuri|uri|passwordhash/i;

function safeAuditValue(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(safeAuditValue);
  if (typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_FIELD.test(key))
      .map(([key, item]) => [key, safeAuditValue(item)])
  );
}

function serializeAuditRecord(record) {
  return {
    id: record._id,
    eventCode: record.event?.code || record.eventCode || null,
    eventTitle: record.event?.title || null,
    action: record.action,
    actor: record.actorRole === 'System'
      ? 'System'
      : record.actor?.name || record.actorName || 'Unknown',
    actorRole: record.actorRole,
    festivalTime: record.festivalTime,
    entityType: record.entityType,
    entityId: record.entityId,
    before: safeAuditValue(record.before),
    after: safeAuditValue(record.after),
    createdAt: record.createdAt,
  };
}

function parsePageNumber(value, fallback, maximum) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new HttpError(400, 'Audit pagination values are invalid.');
  }
  return parsed;
}

async function listAudit({
  event,
  action,
  actor,
  from,
  to,
  page: requestedPage,
  limit: requestedLimit,
} = {}) {
  const page = parsePageNumber(requestedPage, 1, 1000000);
  const limit = parsePageNumber(requestedLimit, 25, 100);
  const filter = {};
  if (event) {
    const value = String(event).trim();
    if (!value) throw new HttpError(400, 'Event filter cannot be blank.');
    if (mongoose.isValidObjectId(value)) {
      filter.event = value;
    } else {
      const code = value.toUpperCase();
      const found = await Event.findOne({ code }).select('_id').lean();
      filter.$and = [{
        $or: [
          { eventCode: code },
          ...(found ? [{ event: found._id }] : []),
        ],
      }];
    }
  }
  if (action) {
    const value = String(action).trim();
    if (!value || value.length > 100) throw new HttpError(400, 'Action filter is invalid.');
    filter.action = value;
  }
  if (actor) {
    const value = String(actor).trim();
    if (!value || value.length > 120) throw new HttpError(400, 'Actor filter is invalid.');
    if (value.toLowerCase() === 'system') {
      filter.actorRole = 'System';
    } else if (mongoose.isValidObjectId(value)) {
      filter.actor = value;
    } else {
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const users = await User.find({
        $or: [
          { name: { $regex: escaped, $options: 'i' } },
          { email: { $regex: escaped, $options: 'i' } },
        ],
      }).select('_id').lean();
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { actor: { $in: users.map((user) => user._id) } },
            { actorName: { $regex: escaped, $options: 'i' } },
          ],
        },
      ];
    }
  }
  if (from || to) {
    const range = {};
    if (from) {
      const start = new Date(from);
      if (Number.isNaN(start.getTime())) throw new HttpError(400, 'Festival-time start filter is invalid.');
      range.$gte = start;
    }
    if (to) {
      const end = new Date(to);
      if (Number.isNaN(end.getTime())) throw new HttpError(400, 'Festival-time end filter is invalid.');
      range.$lte = end;
    }
    if (range.$gte && range.$lte && range.$gte > range.$lte) {
      throw new HttpError(400, 'Festival-time start must not be after the end.');
    }
    filter.festivalTime = range;
  }

  const [records, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('event', 'code title')
      .populate('actor', 'name')
      .sort({ festivalTime: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return {
    auditRecords: records.map(serializeAuditRecord),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

async function getAuditRecord(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Audit record identifier is invalid.');
  const record = await AuditLog.findById(id)
    .populate('event', 'code title')
    .populate('actor', 'name')
    .lean();
  if (!record) throw new HttpError(404, 'Audit record not found.');
  return serializeAuditRecord(record);
}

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
  const eventId = event && event._id ? event._id : event;
  const eventCode = event && event.code
    ? event.code
    : eventId
      ? (await Event.findById(eventId).select('code').session(session))?.code
      : undefined;
  const actorId = actor && actor._id ? actor._id : actor;
  const actorName = actor && actor.name
    ? actor.name
    : actorId
      ? (await User.findById(actorId).select('name').session(session))?.name
      : undefined;
  await AuditLog.create([{
    event: eventId,
    eventCode,
    action,
    actor: actorId,
    actorName,
    actorRole: actorRole || (actor && actor.role) || 'System',
    festivalTime,
    entityType,
    entityId,
    before: safeAuditValue(before),
    after: safeAuditValue(after),
  }], { session });
}

module.exports = {
  recordAudit,
  listAudit,
  getAuditRecord,
  safeAuditValue,
  serializeAuditRecord,
};
