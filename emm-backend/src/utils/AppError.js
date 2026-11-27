/**
 * AppError - Custom operational error class
 * 
 * Extends native Error to distinguish operational errors (expected, like
 * invalid input or forbidden access) from programmer errors (bugs).
 * 
 * The global error handler uses isOperational to decide whether to send 
 * the error message to the client or a generic "Internal Server Error".
 * 
 * SECURITY NOTE:
 * - Only operational errors expose messages to the client
 * - Programmer errors always return generic 500 in production
 * - errorCode is machine-readable for client-side error handling
 */

// Machine-readable error codes for client consumption
const ERROR_CODES = {
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_INSUFFICIENT_ROLE: 'AUTH_INSUFFICIENT_ROLE',
  AUTH_OUTSIDE_SCOPE: 'AUTH_OUTSIDE_SCOPE',
  DEVICE_NOT_FOUND: 'DEVICE_NOT_FOUND',
  DEVICE_ALREADY_ENROLLED: 'DEVICE_ALREADY_ENROLLED',
  DEVICE_AUTH_FAILED: 'DEVICE_AUTH_FAILED',
  TOKEN_INSUFFICIENT: 'TOKEN_INSUFFICIENT',
  TOKEN_NOT_FOUND: 'TOKEN_NOT_FOUND',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USER_ALREADY_EXISTS: 'USER_ALREADY_EXISTS',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
};

class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message
   * @param {number} statusCode - HTTP status code
   * @param {string} errorCode - Machine-readable error code from ERROR_CODES
   */
  constructor(message, statusCode, errorCode) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isOperational = true;
    // Capture the stack trace, excluding the constructor call
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { AppError, ERROR_CODES };
