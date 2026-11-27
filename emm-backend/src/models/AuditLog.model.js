/**
 * AuditLog Model - Immutable Audit Trail
 * 
 * RULES: No updates. No deletes. Append only. Ever.
 * 
 * This collection records every significant action in the system for
 * compliance, debugging, and forensic analysis. Documents are frozen
 * after save to prevent any modification.
 * 
 * SECURITY NOTE:
 * - Documents are frozen after save (Object.freeze) to prevent tampering
 * - No soft delete - audit logs are permanent
 * - Sensitive metadata fields are stripped BEFORE logging (by AuditService)
 */

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    // Who performed the action (null for device-initiated actions)
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    // For device-initiated actions (heartbeats, status checks)
    performedByDevice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      default: null,
    },
    // Machine-readable action identifier (e.g., 'USER_LOGIN', 'DEVICE_LOCKED')
    action: {
      type: String,
      required: [true, 'Audit action is required'],
      uppercase: true,
      trim: true,
      index: true,
    },
    // The type of entity this action targeted
    targetType: {
      type: String,
      enum: ['user', 'device', 'token', 'system'],
    },
    // The ID of the target entity
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
    },
    // Request origin information
    ipAddress: {
      type: String,
    },
    userAgent: {
      type: String,
    },
    // Whether the action succeeded
    success: {
      type: Boolean,
      default: true,
    },
    // Additional context - MUST be sanitized before saving
    metadata: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // No updatedAt - immutable
    collection: 'audit_logs',
  }
);

// ===== INDEXES =====
// Descending time index for chronological querying
auditLogSchema.index({ createdAt: -1 });
// Query by performer + action type (e.g., "all logins by user X")
auditLogSchema.index({ performedBy: 1, action: 1 });

// ===== IMMUTABILITY ENFORCEMENT =====
// After a document is saved, freeze it to prevent any modification
auditLogSchema.post('save', function (doc) {
  if (doc && typeof doc.toObject === 'function') {
    Object.freeze(doc.toObject());
  }
});

// Block all update operations at the schema level
auditLogSchema.pre('updateOne', function () {
  throw new Error('Audit logs are immutable. Updates are forbidden.');
});

auditLogSchema.pre('updateMany', function () {
  throw new Error('Audit logs are immutable. Updates are forbidden.');
});

auditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('Audit logs are immutable. Updates are forbidden.');
});

auditLogSchema.pre('findOneAndDelete', function () {
  throw new Error('Audit logs are immutable. Deletes are forbidden.');
});

auditLogSchema.pre('deleteOne', function () {
  throw new Error('Audit logs are immutable. Deletes are forbidden.');
});

auditLogSchema.pre('deleteMany', function () {
  throw new Error('Audit logs are immutable. Deletes are forbidden.');
});

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
