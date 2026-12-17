const mongoose = require('mongoose');

/**
 * Singleton festival configuration document.
 *  - title:       festival title set by the administrator
 *  - firstDate:   first festival day, "YYYY-MM-DD" in Asia/Karachi
 *  - clock:       the stored festival clock (UTC instant, minute precision);
 *                 the single source of truth for all event-state calculations
 *  - datesLocked: set on the FIRST event publication; standard application
 *                 paths keep dates fixed, with recovery overrides limited to
 *                 explicit development/testing controls
 */
const festivalSchema = new mongoose.Schema(
  {
    singleton: { type: String, default: 'festival', unique: true },
    title: { type: String, trim: true, default: '' },
    firstDate: { type: String, default: '' }, // YYYY-MM-DD (Karachi)
    clock: { type: Date }, // minute precision
    datesLocked: { type: Boolean, default: false },
    // Database-backed lease serializes event publication, schedule edits and clock changes.
    mutationLockId: { type: String, select: false },
    mutationLockExpiresAt: { type: Date, select: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Festival', festivalSchema);
