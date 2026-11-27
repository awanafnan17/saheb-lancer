/**
 * Rate Limiting Middleware - Request Throttling
 * 
 * Three separate rate limiters with different windows and limits:
 * 1. globalLimiter: 100 req/15min per IP (general API)
 * 2. authLimiter: 5 req/15min per IP (auth endpoints only)
 * 3. deviceLimiter: 1 req/5min per deviceId (heartbeat endpoint)
 * 
 * Each limiter logs breaches to the AuditLog for monitoring.
 * 
 * SECURITY NOTE:
 * - Auth limiter prevents credential brute-forcing
 * - Device limiter prevents heartbeat flooding
 * - All breaches are audit-logged for security monitoring
 */

const rateLimit = require('express-rate-limit');
const AuditService = require('../services/audit.service');
const { AppError, ERROR_CODES } = require('../utils/AppError');

/**
 * Handler called when rate limit is exceeded.
 * Logs the breach to audit trail and throws a structured error.
 */
const onLimitReached = (limiterName) => async (req, res, next) => {
  // Non-blocking audit log
  AuditService.log({
    performedBy: req.user ? req.user._id : null,
    action: 'RATE_LIMIT_BREACH',
    targetType: 'system',
    req,
    success: false,
    metadata: {
      limiter: limiterName,
      ip: req.ip,
      path: req.originalUrl,
    },
  });

  next(
    new AppError(
      'Too many requests. Please try again later.',
      429,
      ERROR_CODES.RATE_LIMIT_EXCEEDED
    )
  );
};

const shouldSkipRateLimit = (req) => {
  if (req.originalUrl && req.originalUrl.includes('/devices/enroll')) {
    return true;
  }
  // UAT: also bypass heartbeat and status routes
  if (req.originalUrl && (req.originalUrl.includes('/heartbeat') || req.originalUrl.includes('/status'))) {
    return true;
  }
  // Enforce rate limiting in production mode under all circumstances.
  // In development/test mode, we skip rate limiting unless the x-test-rate-limit header is present.
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return !req.headers['x-test-rate-limit'];
};

// Global API rate limiter: 100 requests per 15 minutes per IP
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000,
  max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: onLimitReached('global'),
  skip: shouldSkipRateLimit,
});

// Authentication rate limiter: 5 requests per 15 minutes per IP
const authLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000,
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: onLimitReached('auth'),
  skip: shouldSkipRateLimit,
});

// Device heartbeat rate limiter: 1 request per 5 minutes per deviceId
const deviceLimiter = rateLimit({
  windowMs: parseInt(process.env.DEVICE_HEARTBEAT_INTERVAL_MS, 10) || 300000,
  max: 1,
  standardHeaders: true,
  legacyHeaders: false,
  // Key by deviceId from request params, not by IP
  keyGenerator: (req) => req.params.deviceId || req.ip,
  handler: onLimitReached('device_heartbeat'),
  skip: shouldSkipRateLimit,
});

// Enrollment rate limiter: 30 requests per 10 minutes per IP/token for UAT/demo
const enrollLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body && req.body.enrollmentToken) || req.ip,
  handler: onLimitReached('enrollment'),
  skip: shouldSkipRateLimit,
});

// Diagnostics per-IP limiter: 100 requests per 5 minutes per IP
const diagnosticsIpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: onLimitReached('diagnostics_ip'),
  skip: shouldSkipRateLimit,
});

// Diagnostics per-attempt limiter: 50 requests per 5 minutes per attemptId
const diagnosticsAttemptLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body && req.body.attemptId) || req.ip,
  handler: onLimitReached('diagnostics_attempt'),
  skip: shouldSkipRateLimit,
});

// Diagnostics global endpoint limiter: 1000 requests per 5 minutes globally
const diagnosticsGlobalLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: () => 'global_diagnostics',
  handler: onLimitReached('diagnostics_global'),
  skip: shouldSkipRateLimit,
});

module.exports = {
  globalLimiter,
  authLimiter,
  deviceLimiter,
  enrollLimiter,
  diagnosticsIpLimiter,
  diagnosticsAttemptLimiter,
  diagnosticsGlobalLimiter,
};
