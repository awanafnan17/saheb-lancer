/**
 * responseHandler - Standardized API response utility
 * 
 * Ensures EVERY API response follows the same JSON structure.
 * Controllers must NEVER use res.json() directly - always go through this.
 * 
 * Success format:
 * { success: true, message, data, meta: { timestamp, requestId } }
 * 
 * Error format:
 * { success: false, message, errorCode, meta: { timestamp, requestId } }
 * 
 * SECURITY NOTE:
 * - Consistent response structure prevents information leakage
 * - requestId enables trace correlation across logs
 * - No internal implementation details are ever exposed
 */

const success = (res, { message = 'Success', data = null, statusCode = 200, meta = {} } = {}) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: res.req.requestId || 'unknown',
      ...meta,
    },
  });
};

const error = (res, { message = 'An error occurred', statusCode = 500, errorCode = 'UNKNOWN_ERROR', meta = {} } = {}) => {
  return res.status(statusCode).json({
    success: false,
    message,
    errorCode,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: res.req.requestId || 'unknown',
      ...meta,
    },
  });
};

module.exports = { success, error };
