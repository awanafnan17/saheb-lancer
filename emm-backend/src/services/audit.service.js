/**
 * Audit Service - Immutable Event Logging
 * 
 * Called from EVERY controller action to record who did what, when,
 * and from where. This is the backbone of compliance and forensic
 * analysis.
 * 
 * CRITICAL: This service NEVER throws. Audit logging failures are
 * swallowed and logged to console. Audit must never break the main flow.
 * 
 * SECURITY NOTE:
 * - Strips sensitive fields (password, secrets, tokens) before saving
 * - Never throws - failures are logged to console, not propagated
 * - Append-only - no updates or deletes via the model
 */

const AuditLog = require('../models/AuditLog.model');
const logger = require('../utils/logger');

// Fields to strip from metadata before saving to audit log
const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'devicesecret',
  'tokenhash',
  'refreshtoken',
  'authorization',
  'cookie',
  'newpassword',
  'currentpassword',
]);

/**
 * Recursively strip sensitive keys from an object.
 * Returns a sanitized deep copy - original is never modified.
 */
const sanitizeMetadata = (obj, depth = 0) => {
  if (depth > 10) return '[MAX_DEPTH]';
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeMetadata(item, depth + 1));
  }

  const sanitized = {};
  for (const key of Object.keys(obj)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof obj[key] === 'object' && obj[key] !== null) {
      sanitized[key] = sanitizeMetadata(obj[key], depth + 1);
    } else {
      sanitized[key] = obj[key];
    }
  }
  return sanitized;
};

/**
 * Log an audit event.
 * 
 * @param {Object} params
 * @param {ObjectId|null} params.performedBy - User who performed the action
 * @param {ObjectId|null} params.performedByDevice - Device that performed the action
 * @param {string} params.action - Machine-readable action (e.g., 'USER_LOGIN')
 * @param {string} params.targetType - 'user', 'device', 'token', or 'system'
 * @param {ObjectId|null} params.targetId - The target entity ID
 * @param {Object|null} params.req - Express request object (for IP/UA extraction)
 * @param {boolean} params.success - Whether the action succeeded
 * @param {Object|null} params.metadata - Additional context (auto-sanitized)
 */
const log = async ({
  performedBy = null,
  performedByDevice = null,
  action,
  targetType = 'system',
  targetId = null,
  req = null,
  success = true,
  metadata = null,
} = {}) => {
  try {
    const auditEntry = {
      performedBy,
      performedByDevice,
      action,
      targetType,
      targetId,
      success,
      ipAddress: req ? (req.ip || req.connection?.remoteAddress) : null,
      userAgent: req ? req.get('user-agent') : null,
      metadata: metadata ? sanitizeMetadata(metadata) : null,
    };

    await AuditLog.create(auditEntry);
  } catch (error) {
    // NEVER throw from audit - log to console and move on
    logger.error('Audit logging failed (non-fatal)', {
      action,
      error: error.message,
    });
  }
};

module.exports = { log, sanitizeMetadata };
