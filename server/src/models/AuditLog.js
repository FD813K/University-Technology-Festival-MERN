const mongoose = require('mongoose');

const auditSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event' },
    eventCode: { type: String },
    action: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String },
    actorRole: { type: String, required: true },
    festivalTime: { type: Date, required: true },
    entityType: { type: String, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId },
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

auditSchema.index({ event: 1, action: 1, createdAt: -1 });
auditSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditSchema.index({ festivalTime: -1, _id: -1 });
auditSchema.index({ actor: 1, festivalTime: -1 });

auditSchema.pre('save', function () {
  if (!this.isNew) throw new Error('Audit records are immutable.');
});

for (const operation of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  auditSchema.pre(operation, function () {
    throw new Error('Audit records are immutable.');
  });
}

module.exports = mongoose.model('AuditLog', auditSchema);
