/**
 * asyncCatch - Express async error wrapper
 * 
 * Wraps async route handlers to automatically catch rejected promises
 * and forward them to Express's error handling middleware.
 * 
 * Without this, unhandled promise rejections in controllers would crash
 * the process or be silently swallowed.
 * 
 * SECURITY NOTE:
 * - Ensures all async errors reach the centralized error handler
 * - Prevents unhandled promise rejections from crashing PM2 workers
 * - Every async controller/middleware MUST be wrapped with this
 */

const asyncCatch = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

module.exports = asyncCatch;
