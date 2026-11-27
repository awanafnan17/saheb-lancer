/**
 * Global Error Handler Middleware
 * 
 * Catches all errors that pass through next(error) and formats them
 * into a consistent response structure. Distinguishes between:
 * - Operational errors (expected): send specific error to client
 * - Programmer errors (bugs): log full stack, send generic 500
 * 
 * Handles Mongoose-specific errors (validation, cast, duplicate key)
 * and JWT errors with appropriate status codes and messages.
 * 
 * SECURITY NOTE:
 * - Stack traces are NEVER sent to the client in production
 * - Programmer errors always return generic "Internal Server Error"
 * - Mongoose and JWT errors are mapped to safe, readable responses
 */

const logger = require('../utils/logger');
const responseHandler = require('../utils/responseHandler');
const { ERROR_CODES } = require('../utils/AppError');

/**
 * Handle Mongoose ValidationError (schema validation failures)
 */
const handleMongooseValidationError = (err) => {
  const fields = Object.keys(err.errors).map((field) => ({
    field,
    message: err.errors[field].message,
  }));

  return {
    statusCode: 400,
    message: 'Validation failed',
    errorCode: ERROR_CODES.VALIDATION_ERROR,
    validationErrors: fields,
  };
};

/**
 * Handle Mongoose CastError (invalid ObjectId format, etc.)
 */
const handleMongooseCastError = (err) => ({
  statusCode: 400,
  message: `Invalid ${err.path}: ${err.value}`,
  errorCode: ERROR_CODES.VALIDATION_ERROR,
});

/**
 * Handle MongoDB duplicate key errors (code 11000)
 */
const handleDuplicateKeyError = (err) => {
  const field = Object.keys(err.keyValue || {})[0] || 'field';
  return {
    statusCode: 409,
    message: `A record with this ${field} already exists`,
    errorCode: ERROR_CODES.USER_ALREADY_EXISTS,
  };
};

/**
 * Handle JWT errors (expired, malformed, etc.)
 */
const handleJWTError = () => ({
  statusCode: 401,
  message: 'Invalid token. Please log in again.',
  errorCode: ERROR_CODES.AUTH_TOKEN_INVALID,
});

const handleJWTExpiredError = () => ({
  statusCode: 401,
  message: 'Your token has expired. Please log in again.',
  errorCode: ERROR_CODES.AUTH_TOKEN_EXPIRED,
});

/**
 * Global error handler - MUST be the last middleware in the stack
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Default values
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errorCode = err.errorCode || 'INTERNAL_SERVER_ERROR';
  let validationErrors = err.validationErrors || undefined;

  // Log the error with request context
  const logContext = {
    statusCode,
    errorCode,
    requestId: req.requestId,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userId: req.user ? req.user._id : undefined,
  };

  // UAT enrollment rejection debugging (Issue 400 debug)
  if (req.originalUrl && req.originalUrl.includes('/devices/enroll') && statusCode === 400) {
    const bodyKeys = req.body ? Object.keys(req.body) : [];
    const hasToken = (req.body && (req.body.enrollmentToken || req.body.enrollment_token)) ? 'Yes' : 'No';
    const errFields = validationErrors ? validationErrors.map(e => e.field || e.param) : [];
    const errMsgs = validationErrors ? validationErrors.map(e => e.message || e.msg) : [];
    console.warn(`[UAT ENROLL 400 DEBUG] Keys: [${bodyKeys.join(', ')}] | Token Present: ${hasToken} | Error Fields: [${errFields.join(', ')}] | Error Messages: [${errMsgs.join(', ')}] | Rejection Reason: ${message}`);
  }

  // Handle specific error types
  if (err.name === 'ValidationError' && err.errors) {
    // Mongoose validation error
    const formatted = handleMongooseValidationError(err);
    statusCode = formatted.statusCode;
    message = formatted.message;
    errorCode = formatted.errorCode;
    validationErrors = formatted.validationErrors;
  } else if (err.name === 'CastError') {
    const formatted = handleMongooseCastError(err);
    statusCode = formatted.statusCode;
    message = formatted.message;
    errorCode = formatted.errorCode;
  } else if (err.code === 11000) {
    const formatted = handleDuplicateKeyError(err);
    statusCode = formatted.statusCode;
    message = formatted.message;
    errorCode = formatted.errorCode;
  } else if (err.name === 'JsonWebTokenError') {
    const formatted = handleJWTError();
    statusCode = formatted.statusCode;
    message = formatted.message;
    errorCode = formatted.errorCode;
  } else if (err.name === 'TokenExpiredError') {
    const formatted = handleJWTExpiredError();
    statusCode = formatted.statusCode;
    message = formatted.message;
    errorCode = formatted.errorCode;
  }

  // Log based on severity
  if (statusCode >= 500) {
    // Programmer error - log full stack
    logger.error('Unhandled error', { ...logContext, stack: err.stack });
  } else if (statusCode >= 400) {
    // Client error - log as warning
    logger.warn('Client error', { ...logContext, message });
  }

  // In production, NEVER expose internal error details for 500s
  if (statusCode >= 500 && process.env.NODE_ENV === 'production') {
    message = 'An unexpected error occurred. Please try again later.';
    errorCode = 'INTERNAL_SERVER_ERROR';
  }

  // Build response
  const responsePayload = {
    message,
    statusCode,
    errorCode,
  };

  if (validationErrors) {
    responsePayload.meta = { validationErrors };
  }

  return responseHandler.error(res, responsePayload);
};

module.exports = errorHandler;
