const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventEntry = require('../models/EventEntry');
const EntryAttendance = require('../models/EntryAttendance');
const JudgeAssignment = require('../models/JudgeAssignment');
const EventAllocation = require('../models/EventAllocation');
const Evaluation = require('../models/Evaluation');
const RankingVersion = require('../models/RankingVersion');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { HttpError } = require('../middleware/auth');
const { requireFestival, withFestivalTransaction } = require('./festivalService');
const { recordAudit } = require('./auditService');
const { qualifyHeadcount, displayScore } = require('../utils/task3Rules');
const { executeIdempotent } = require('./idempotencyService');

function validateScores(scores) {
  const keys = ['design', 'execution', 'impact'];
  for (const key of keys) {
    if (!Number.isInteger(scores?.[key]) || scores[key] < 0 || scores[key] > 100) {
      throw new HttpError(400, `${key} must be a whole score from 0 through 100.`);
    }
  }
  return keys.reduce((result, key) => ({ ...result, [key]: scores[key] }), {});
}

function validateDraftScores(scores) {
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)) {
    throw new HttpError(400, 'Draft scores must be an object.');
  }
  const result = {};
  for (const key of ['design', 'execution', 'impact']) {
    if (Object.prototype.hasOwnProperty.call(scores, key)) {
      const value = scores[key];
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        throw new HttpError(400, `${key} must be a whole score from 0 through 100.`);
      }
      result[key] = value;
    }
  }
  return result;
}

function sameScores(current, submitted) {
  return Boolean(current) &&
    current.design === submitted.design &&
    current.execution === submitted.execution &&
    current.impact === submitted.impact;
}

async function assignJudges({ eventId, user, judgeIds }) {
  if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  if (!Array.isArray(judgeIds) || judgeIds.length !== 3 ||
    judgeIds.some((id) => !mongoose.isValidObjectId(id)) ||
    new Set(judgeIds.map(String)).size !== 3) {
    throw new HttpError(400, 'Select exactly three distinct judges.');
  }
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    if (event.format !== 'Competition' || event.scheduleStatus !== 'scheduled') {
      throw new HttpError(409, 'Judges can be assigned only to scheduled competitions.');
    }
    const allocation = await EventAllocation.findOne({
      event: event._id,
      status: 'scheduled',
    }).session(session);
    if (!allocation || !(allocation.start instanceof Date) || !(allocation.end instanceof Date) ||
      Number.isNaN(allocation.start.getTime()) || Number.isNaN(allocation.end.getTime()) ||
      allocation.start.getTime() >= allocation.end.getTime()) {
      throw new HttpError(409, 'Judges can be assigned only to a competition with a valid active session.');
    }
    if (event.attendanceOpenedAt) throw new HttpError(409, 'Judge assignments cannot change after attendance opens.');
    const existing = await JudgeAssignment.find({ event: event._id }).session(session);
    if (existing.some((assignment) => assignment.fixedAt)) {
      throw new HttpError(409, 'Judge assignments are fixed after the first evaluation.');
    }
    const judges = await User.find({ _id: { $in: judgeIds }, role: 'judge' }).session(session);
    if (judges.length !== 3) throw new HttpError(400, 'Every selected account must be a judge.');
    const existingJudgeIds = existing.map((assignment) => String(assignment.judge)).sort();
    const requestedJudgeIds = judgeIds.map(String).sort();
    if (existingJudgeIds.length === 3 &&
      existingJudgeIds.every((id, index) => id === requestedJudgeIds[index])) {
      return { event, judgeIds, duplicate: true };
    }
    const otherAssignments = await JudgeAssignment.find({
      event: { $ne: event._id },
      judge: { $in: judgeIds },
    }).session(session).lean();
    const otherEventIds = [...new Set(otherAssignments.map((assignment) => String(assignment.event)))];
    const conflictingAllocations = otherEventIds.length
      ? await EventAllocation.find({
        event: { $in: otherEventIds },
        status: 'scheduled',
        start: { $lt: allocation.end },
        end: { $gt: allocation.start },
      }).session(session).lean()
      : [];
    if (conflictingAllocations.length) {
      const events = await Event.find({
        _id: { $in: conflictingAllocations.map((item) => item.event) },
      }).select('code').session(session).lean();
      const eventCodes = new Map(events.map((item) => [String(item._id), item.code]));
      const conflictingJudgeIds = new Set(
        otherAssignments
          .filter((assignment) => conflictingAllocations.some(
            (item) => String(item.event) === String(assignment.event)
          ))
          .map((assignment) => String(assignment.judge))
      );
      const conflicts = conflictingAllocations.map((item) => ({
        type: 'judge',
        eventCode: eventCodes.get(String(item.event)) || 'Unknown',
        judgeIds: judgeIds.filter((id) => conflictingJudgeIds.has(String(id))),
        start: item.start,
        end: item.end,
      }));
      const error = new HttpError(409, 'One or more selected judges have a conflicting scheduled session.');
      error.conflicts = conflicts;
      throw error;
    }
    await JudgeAssignment.deleteMany({ event: event._id }, { session });
    await JudgeAssignment.insertMany(judgeIds.map((judge) => ({
      event: event._id,
      judge,
    })), { session, ordered: true });
    await recordAudit({
      event: event._id,
      action: 'judges_assigned',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'Event',
      entityId: event._id,
      after: { judgeIds },
      session,
    });
    return { event, judgeIds };
  });
}

async function teamQualification(entry, event, session) {
  const attendance = await EntryAttendance.find({
    event: event._id,
    entry: entry._id,
  }).session(session).lean();
  const present = new Set(attendance.filter((item) => item.decision === 'present').map((item) => String(item.participant)));
  const captainPresent = present.has(String(entry.captain));
  const required = qualifyHeadcount(entry.members.length);
  const qualified = captainPresent && present.size >= required;
  return {
    qualified,
    presentCount: present.size,
    requiredCount: required,
    reason: qualified ? null : `Qualification requires the captain and at least ${required} present roster members.`,
  };
}

async function saveDraft({ eventId, entryId, user, scores }) {
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(entryId)) {
    throw new HttpError(400, 'Event or entry identifier is invalid.');
  }
  const validated = validateDraftScores(scores);
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const assignment = await JudgeAssignment.findOne({ event: eventId, judge: user._id }).session(session);
    if (!assignment) throw new HttpError(403, 'This competition is not assigned to you.');
    const event = await Event.findById(eventId).session(session);
    if (!event || event.format !== 'Competition' || !event.attendanceFinalizedAt) {
      throw new HttpError(409, 'Drafts require a competition with finalized attendance.');
    }
    if (await RankingVersion.exists({ event: event._id }).session(session)) {
      throw new HttpError(409, 'Published results are locked.');
    }
    const entry = await EventEntry.findOne({
      _id: entryId,
      event: event._id,
      status: 'confirmed',
      active: true,
    }).session(session);
    if (!entry) throw new HttpError(404, 'Eligible team entry not found.');
    const qualification = await teamQualification(entry, event, session);
    if (!qualification.qualified) throw new HttpError(409, qualification.reason);
    let evaluation = await Evaluation.findOne({ event: event._id, entry: entry._id, judge: user._id }).session(session);
    if (!evaluation) {
      [evaluation] = await Evaluation.create([{ event: event._id, entry: entry._id, judge: user._id }], { session });
    }
    evaluation.draft = { ...validated, author: user._id, submittedAt: festival.clock };
    await evaluation.save({ session });
    return { evaluation, duplicate: false };
  });
}

async function submitEvaluation({ eventId, entryId, user, scores, idempotencyKey }) {
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(entryId)) {
    throw new HttpError(400, 'Event or entry identifier is invalid.');
  }
  const validated = validateScores(scores);
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const assignment = await JudgeAssignment.findOne({ event: eventId, judge: user._id }).session(session);
    if (!assignment) throw new HttpError(403, 'This competition is not assigned to you.');
    const event = await Event.findById(eventId).session(session);
    if (!event || event.format !== 'Competition' || !event.attendanceFinalizedAt) {
      throw new HttpError(409, 'Scores require a competition with finalized attendance.');
    }
    const entry = await EventEntry.findOne({
      _id: entryId,
      event: event._id,
      status: 'confirmed',
      active: true,
    }).session(session);
    if (!entry) throw new HttpError(404, 'Eligible team entry not found.');
    const qualification = await teamQualification(entry, event, session);
    if (!qualification.qualified) throw new HttpError(409, qualification.reason);
    return executeIdempotent({
      key: idempotencyKey,
      operation: 'judge_evaluation_submit',
      request: {
        eventId: String(event._id),
        entryId: String(entry._id),
        judgeId: String(user._id),
        scores: validated,
      },
      session,
      run: async () => {
        if (await RankingVersion.exists({ event: event._id }).session(session)) {
          throw new HttpError(409, 'Published results are locked.');
        }
        let evaluation = await Evaluation.findOne({ event: event._id, entry: entry._id, judge: user._id }).session(session);
        if (!evaluation) {
          [evaluation] = await Evaluation.create([{ event: event._id, entry: entry._id, judge: user._id }], { session });
        }
        if (sameScores(evaluation.current, validated)) {
          return { evaluation, duplicate: true };
        }
        const version = { ...validated, author: user._id, submittedAt: festival.clock };
        evaluation.current = version;
        evaluation.versions.push(version);
        evaluation.draft = undefined;
        await evaluation.save({ session });
        await JudgeAssignment.updateMany(
          { event: event._id, fixedAt: null },
          { $set: { fixedAt: festival.clock } },
          { session }
        );
        await recordAudit({
          event: event._id,
          action: 'evaluation_submitted',
          actor: user,
          actorRole: user.role,
          festivalTime: festival.clock,
          entityType: 'Evaluation',
          entityId: evaluation._id,
          after: version,
          session,
        });
        return { evaluation, duplicate: false };
      },
    });
  });
}

async function listJudgeCompetitions(userId) {
  const assignments = await JudgeAssignment.find({ judge: userId })
    .populate('event')
    .sort({ createdAt: 1 })
    .lean();
  const result = [];
  for (const assignment of assignments) {
    if (!assignment.event) continue;
    const entries = await EventEntry.find({
      event: assignment.event._id,
      status: 'confirmed',
      active: true,
    }).populate('team', 'name').lean();
    const teams = [];
    for (const entry of entries) {
      const qualification = await teamQualification(entry, assignment.event);
      const evaluation = await Evaluation.findOne({
        event: assignment.event._id,
        entry: entry._id,
        judge: userId,
      }).lean();
      teams.push({
        entryId: entry._id,
        teamName: entry.team?.name || 'Team',
        captainName: entry.captainName,
        members: entry.members,
        qualification,
        draft: evaluation?.draft || null,
        current: evaluation?.current || null,
      });
    }
    result.push({ event: assignment.event, fixedAt: assignment.fixedAt, teams });
  }
  return result;
}

function average(scores, key) {
  return scores.reduce((sum, score) => sum + score[key], 0) / scores.length;
}

function compareRankings(a, b, createdAtByEntryId) {
  const scoreOrder = b.total - a.total || b.impact - a.impact;
  if (scoreOrder) return scoreOrder;
  const festivalTimeOrder = new Date(a.submittedAt) - new Date(b.submittedAt);
  if (festivalTimeOrder) return festivalTimeOrder;
  const createdAtA = createdAtByEntryId.get(String(a.entryId));
  const createdAtB = createdAtByEntryId.get(String(b.entryId));
  return new Date(createdAtA || a.submittedAt) - new Date(createdAtB || b.submittedAt) ||
    String(a.entryId).localeCompare(String(b.entryId));
}

async function calculateRanking(event, session) {
  const entries = await EventEntry.find({
    event: event._id,
    status: 'confirmed',
    active: true,
  }).populate('team', 'name').session(session).lean();
  const createdAtByEntryId = new Map(entries.map((entry) => [
    String(entry._id),
    entry.createdAt,
  ]));
  const rankings = [];
  for (const entry of entries) {
    const qualification = await teamQualification(entry, event, session);
    if (!qualification.qualified) {
      rankings.push({
        entryId: entry._id,
        teamName: entry.team?.name || 'Team',
        captainName: entry.captainName,
        members: entry.members,
        eligible: false,
        qualified: false,
        reason: qualification.reason,
      });
      continue;
    }
    const evaluations = await Evaluation.find({
      event: event._id,
      entry: entry._id,
      current: { $exists: true },
    }).session(session).lean();
    if (evaluations.length !== 3) {
      rankings.push({
        entryId: entry._id,
        teamName: entry.team?.name || 'Team',
        eligible: true,
        qualified: false,
        reason: 'Three submitted evaluations are required.',
      });
      continue;
    }
    const scores = evaluations.map((evaluation) => evaluation.current);
    const design = average(scores, 'design');
    const execution = average(scores, 'execution');
    const impact = average(scores, 'impact');
    const total = design * 0.2 + execution * 0.35 + impact * 0.45;
    rankings.push({
      entryId: entry._id,
      teamName: entry.team?.name || 'Team',
      captainName: entry.captainName,
      members: entry.members,
      eligible: true,
      qualified: true,
      design,
      execution,
      impact,
      total,
      display: {
        design: displayScore(design),
        execution: displayScore(execution),
        impact: displayScore(impact),
        total: displayScore(total),
      },
      submittedAt: entry.submittedAt,
    });
  }
  rankings
    .filter((ranking) => ranking.qualified)
    .sort((a, b) => compareRankings(a, b, createdAtByEntryId))
    .forEach((ranking, index) => {
      ranking.rank = index + 1;
    });
  return rankings;
}

async function publishResults({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, 'Event identifier is invalid.');
  return withFestivalTransaction(async (session) => {
    const festival = await requireFestival(session);
    const event = await Event.findOne({ _id: eventId, organizer: user._id }).session(session);
    if (!event) throw new HttpError(404, 'Event not found or you do not own it.');
    if (event.format !== 'Competition') throw new HttpError(400, 'Only competitions publish rankings.');
    if (!event.attendanceFinalizedAt) throw new HttpError(409, 'Attendance must be final before publication.');
    const existing = await RankingVersion.findOne({ event: event._id }).sort({ version: -1 }).session(session);
    if (existing) return { ranking: existing, duplicate: true };
    const rankings = await calculateRanking(event, session);
    const qualified = rankings.filter((ranking) => ranking.qualified);
    if (!qualified.length) throw new HttpError(409, 'At least one team must qualify.');
    if (rankings.filter((ranking) => ranking.eligible).some((ranking) => !ranking.rank)) {
      throw new HttpError(409, 'Every eligible team must have three submitted evaluations.');
    }
    const [ranking] = await RankingVersion.create([{
      event: event._id,
      version: 1,
      publishedAt: festival.clock,
      publishedBy: user._id,
      rankings,
    }], { session });
    const notices = [];
    for (const item of qualified) {
      const entry = await EventEntry.findById(item.entryId).populate('team', 'name').session(session);
      for (const member of entry.members) {
        notices.push({
          recipient: member.participant,
          event: event._id,
          eventCode: event.code,
          entry: entry._id,
          kind: 'results_published',
          message: `Results for ${event.code} were published.`,
          dedupeKey: `results:${event._id}:1:${member.participant}`,
          occurredAt: festival.clock,
        });
      }
    }
    if (notices.length) await Notification.insertMany(notices, { session, ordered: true });
    await recordAudit({
      event: event._id,
      action: 'results_published',
      actor: user,
      actorRole: user.role,
      festivalTime: festival.clock,
      entityType: 'RankingVersion',
      entityId: ranking._id,
      after: ranking.toObject(),
      session,
    });
    return { ranking, duplicate: false };
  });
}

async function getResults(eventCode, version) {
  const event = await Event.findOne({ code: String(eventCode || '').toUpperCase(), published: true }).lean();
  if (!event) throw new HttpError(404, 'Event not found.');
  const query = { event: event._id };
  if (version) query.version = Number(version);
  const ranking = await RankingVersion.findOne(query).sort({ version: -1 }).lean();
  if (!ranking) throw new HttpError(404, 'No published ranking is available.');
  return { event, ranking };
}

module.exports = {
  assignJudges,
  validateDraftScores,
  saveDraft,
  submitEvaluation,
  listJudgeCompetitions,
  calculateRanking,
  publishResults,
  getResults,
  validateScores,
  sameScores,
  compareRankings,
};
