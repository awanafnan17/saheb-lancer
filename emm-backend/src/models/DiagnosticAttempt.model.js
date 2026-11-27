const mongoose = require('mongoose');

const diagnosticAttemptSchema = new mongoose.Schema(
  {
    attemptId: {
      type: String,
      required: [true, 'Attempt ID is required'],
      unique: true,
      trim: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration time is required'],
    },
    status: {
      type: String,
      enum: ['active', 'closed'],
      default: 'active',
    },
    expectedVersionCode: {
      type: Number,
      default: 14,
    },
    maxEvents: {
      type: Number,
      default: 50,
    },
    eventCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
    collection: 'diagnostic_attempts',
  }
);

// TTL index to clean up attempts automatically
diagnosticAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Immutability block for updates/deletes except modifying status and eventCount
diagnosticAttemptSchema.pre('updateOne', function (next) {
  const update = this.getUpdate();
  if (update && update.$inc && update.$inc.eventCount !== undefined) {
    return next();
  }
  if (update && update.$set && update.$set.status !== undefined) {
    return next();
  }
  if (update && update.$set && update.$set.eventCount !== undefined) {
    return next();
  }
  next(new Error('Modifications to diagnostic attempts are restricted.'));
});

diagnosticAttemptSchema.pre('findOneAndUpdate', function (next) {
  const update = this.getUpdate();
  if (update && update.$inc && update.$inc.eventCount !== undefined) {
    return next();
  }
  if (update && update.$set && update.$set.status !== undefined) {
    return next();
  }
  if (update && update.$set && update.$set.eventCount !== undefined) {
    return next();
  }
  next(new Error('Modifications to diagnostic attempts are restricted.'));
});

const DiagnosticAttempt = mongoose.model('DiagnosticAttempt', diagnosticAttemptSchema);

module.exports = DiagnosticAttempt;
