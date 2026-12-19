const mongoose = require('mongoose');

const idempotencySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    operation: { type: String, required: true },
    requestHash: { type: String },
    response: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('IdempotencyRecord', idempotencySchema);
