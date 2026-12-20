const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const RankingVersion = require('../models/RankingVersion');
const Appeal = require('../models/Appeal');
const Notification = require('../models/Notification');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { recordAudit } = require('./auditService');
const { displayScore } = require('../utils/task3Rules');

async function submitAppeal({ eventCode, entryId, user, criterion, grounds }) {
  if (!mongoose.isValidObjectId(entryId)) throw new HttpError(400, 'Entry identifier is invalid.');
  if (!['design', 'execution', 'impact'].includes(criterion)) {
    throw new HttpError(400, 'Criterion must be design, execution or impact.');
  }
  const written = String(grounds || '').trim();
  if (!written) throw new HttpError(400, 'Written appeal grounds are required.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ code: String(eventCode || '').toUpperCase(), published: true }).session(session);
    if (!event) throw new HttpError(404, 'Event not found.');
    const entry = await EventEntry.findById(entryId).session(session);
    if (!entry || String(entry.event) !== String(event._id)) throw new HttpError(404, 'Entry not found.');
    if (String(entry.captain) !== String(user._id)) {
      throw new HttpError(403, 'Only the recorded captain of a ranked team may appeal.');
    }
    const first = await RankingVersion.findOne({ event: event._id }).sort({ version: 1 }).session(session);
    if (!first) throw new HttpError(409, 'Results have not been published.');
    const deadline = new Date(first.publishedAt.getTime() + 24 * 60 * 60 * 1000);
    if (festival.clock.getTime() >= deadline.getTime()) {
      throw new HttpError(409, 'The 24-festival-hour appeal window has closed.');
    }
    const current = await RankingVersion.findOne({ event: event._id }).sort({ version: -1 }).session(session);
    const ranked = current.rankings.find((item) => String(item.entryId) === String(entry._id));
    if (!ranked || !ranked.qualified) throw new HttpError(409, 'Only ranked teams may appeal.');
    const existing = await Appeal.findOne({
      event: event._id,
      entry: entry._id,
    }).session(session);
    if (existing) return { appeal: existing, duplicate: true };
    const [appeal] = await Appeal.create([{
      event: event._id,
      entry: entry._id,
      rankingVersion: current.version,
      criterion,
      grounds: written,
    }], { session });
    await recordAudit({
      event: event._id,
      action: 'appeal_submitted',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Appeal',
      entityId: appeal._id,
      after: appeal.toObject(),
      session,
    });
    return { appeal, duplicate: false };
  });
}

function rerank(rankings) {
  rankings
    .filter((item) => item.qualified)
    .sort((a, b) =>
      b.total - a.total ||
      b.impact - a.impact ||
      new Date(a.submittedAt) - new Date(b.submittedAt)
    )
    .forEach((item, index) => {
      item.rank = index + 1;
    });
  return rankings;
}

async function ruleAppeal({ appealId, user, decision, reason, certifiedScore }) {
  if (!mongoose.isValidObjectId(appealId)) throw new HttpError(400, 'Appeal identifier is invalid.');
  if (!['accept', 'reject'].includes(decision)) throw new HttpError(400, 'Appeal decision must be accept or reject.');
  if (!String(reason || '').trim()) throw new HttpError(400, 'A ruling reason is required.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const appeal = await Appeal.findById(appealId).session(session);
    if (!appeal) throw new HttpError(404, 'Appeal not found.');
    if (appeal.status !== 'pending') return { appeal, duplicate: true };
    const event = await Event.findById(appeal.event).session(session);
    if (!event) throw new HttpError(404, 'Event not found.');
    const current = await RankingVersion.findOne({ event: event._id }).sort({ version: -1 }).session(session);
    if (!current) throw new HttpError(409, 'No current ranking exists.');
    const target = current.rankings.find((item) => String(item.entryId) === String(appeal.entry));
    if (!target || !target.qualified) throw new HttpError(409, 'The appealed team is no longer ranked.');
    const before = appeal.toObject();
    appeal.reason = String(reason).trim();
    appeal.ruledAt = festival.clock;
    appeal.ruledBy = user._id;
    appeal.status = decision === 'accept' ? 'accepted' : 'rejected';

    if (decision === 'accept') {
      const score = Number(certifiedScore);
      if (!Number.isInteger(score) || score < 0 || score > 100) {
        throw new HttpError(400, 'Certified score must be a whole score from 0 through 100.');
      }
      if (score === target[appeal.criterion]) {
        throw new HttpError(400, 'Accepted appeals require a different certified score.');
      }
      target[appeal.criterion] = score;
      target.total =
        target.design * 0.2 +
        target.execution * 0.35 +
        target.impact * 0.45;
      target.display = {
        design: displayScore(target.design),
        execution: displayScore(target.execution),
        impact: displayScore(target.impact),
        total: displayScore(target.total),
      };
      appeal.certifiedScore = score;
      const previous = current.rankings.map((item) => ({
        entryId: item.entryId,
        rank: item.rank,
        display: item.display,
      }));
      rerank(current.rankings);
      const [ranking] = await RankingVersion.create([{
        event: event._id,
        version: current.version + 1,
        publishedAt: festival.clock,
        publishedBy: user._id,
        rankings: current.rankings,
      }], { session });
      const changed = current.rankings.filter((item) => {
        const old = previous.find((value) => String(value.entryId) === String(item.entryId));
        return !old ||
          old.rank !== item.rank ||
          JSON.stringify(old.display) !== JSON.stringify(item.display);
      });
      const notices = [];
      const entry = await EventEntry.findById(appeal.entry).session(session);
      for (const member of entry.members) {
        notices.push({
          recipient: member.participant,
          event: event._id,
          eventCode: event.code,
          entry: entry._id,
          kind: 'appeal_ruling',
          message: `Your appeal for ${event.code} was accepted and a new ranking was published.`,
          dedupeKey: `appeal:${appeal._id}:${member.participant}`,
          occurredAt: festival.clock,
        });
      }
      for (const item of changed) {
        const changedEntry = await EventEntry.findById(item.entryId).session(session);
        for (const member of changedEntry.members) {
          if (!notices.some((notice) => String(notice.recipient) === String(member.participant))) {
            notices.push({
              recipient: member.participant,
              event: event._id,
              eventCode: event.code,
              entry: changedEntry._id,
              kind: 'ranking_changed',
              message: `Your rank or displayed score changed after an appeal for ${event.code}.`,
              dedupeKey: `ranking:${ranking._id}:${member.participant}`,
              occurredAt: festival.clock,
            });
          }
        }
      }
      if (notices.length) await Notification.insertMany(notices, { session, ordered: true });
      await appeal.save({ session });
      await recordAudit({
        event: event._id,
        action: 'appeal_accepted',
        actor: user,
        actorRole: user.role,
        festivalTime: festival.clock,
        entityType: 'Appeal',
        entityId: appeal._id,
        before,
        after: appeal.toObject(),
        session,
      });
      return { appeal, ranking, duplicate: false };
    }

    await appeal.save({ session });
    const entry = await EventEntry.findById(appeal.entry).session(session);
    if (!entry) throw new HttpError(404, 'Appealed team entry not found.');
    await Notification.create([{
      recipient: entry.captain,
      event: event._id,
      eventCode: event.code,
      entry: entry._id,
      kind: 'appeal_ruling',
      message: `Your appeal for ${event.code} was rejected. Reason: ${appeal.reason}`,
      dedupeKey: `appeal-rejected:${appeal._id}:${entry.captain}`,
      occurredAt: festival.clock,
    }], { session });
    await recordAudit({
      event: event._id,
      action: 'appeal_rejected',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Appeal',
      entityId: appeal._id,
      before,
      after: appeal.toObject(),
      session,
    });
    return { appeal, duplicate: false };
  });
}

async function pendingAppeals() {
  return Appeal.find({ status: 'pending' })
    .populate('event', 'code title')
    .populate('entry', 'eventCode captainName members')
    .sort({ createdAt: 1 })
    .lean();
}

module.exports = { submitAppeal, ruleAppeal, pendingAppeals };
