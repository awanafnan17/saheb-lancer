const mongoose = require('mongoose');

const provisioningDiagnosticSchema = new mongoose.Schema(
  {
    attemptId: {
      type: String,
      required: [true, 'Attempt ID is required'],
      trim: true,
      index: true,
    },
    stage: {
      type: String,
      required: [true, 'Stage is required'],
      trim: true,
      index: true,
    },
    appVersion: {
      type: Number,
      required: [true, 'App version is required'],
    },
    sdkInt: {
      type: Number,
      required: [true, 'SDK version is required'],
    },
    clientTimestamp: {
      type: Date,
      required: [true, 'Client timestamp is required'],
    },
    receivedAt: {
      type: Date,
      default: Date.now,
    },
    sourceIpHash: {
      type: String,
      required: [true, 'IP hash is required'],
    },
  },
  {
    timestamps: false,
    collection: 'provisioning_diagnostics',
  }
);

// TTL Index for temporary diagnostic retention (configurable by environment, defaulting to 14 days)
const retentionDays = parseInt(process.env.DIAG_RETENTION_DAYS, 10) || 14;
const expireAfterSeconds = retentionDays * 24 * 60 * 60;
provisioningDiagnosticSchema.index({ receivedAt: 1 }, { expireAfterSeconds });

// Immutability checks (Mongoose hooks)
provisioningDiagnosticSchema.post('save', function (doc) {
  if (doc && typeof doc.toObject === 'function') {
    Object.freeze(doc.toObject());
  }
});

provisioningDiagnosticSchema.pre('updateOne', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

provisioningDiagnosticSchema.pre('updateMany', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

provisioningDiagnosticSchema.pre('findOneAndUpdate', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

provisioningDiagnosticSchema.pre('findOneAndDelete', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

provisioningDiagnosticSchema.pre('deleteOne', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

provisioningDiagnosticSchema.pre('deleteMany', function () {
  throw new Error('Provisioning diagnostics are immutable.');
});

const ProvisioningDiagnostic = mongoose.model('ProvisioningDiagnostic', provisioningDiagnosticSchema);

module.exports = ProvisioningDiagnostic;
