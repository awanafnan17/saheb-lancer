/**
 * Winston Logger with Sensitive Field Redaction
 * 
 * Production-grade logging with automatic redaction of sensitive fields
 * like passwords, tokens, and secrets before they reach any log transport.
 * 
 * Transports:
 * - Development: colorized console (all levels)
 * - Production: error.log (errors only), combined.log (all), console (info+)
 * 
 * SECURITY NOTE:
 * - Recursively redacts sensitive fields from ALL logged objects
 * - Fields redacted: password, passwordHash, deviceSecret, tokenHash,
 *   refreshToken, authorization, cookie
 * - Log files should be rotated and access-controlled on the server
 */

const winston = require('winston');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || './logs';

// Fields that must NEVER appear in logs in cleartext
const SENSITIVE_FIELDS = new Set([
  'password',
  'passwordhash',
  'devicesecret',
  'tokenhash',
  'refreshtoken',
  'authorization',
  'cookie',
  'newpassword',
  'currentpassword',
  'token',
  'accesstoken',
  'paymentsecret',
  'otp',
  'enrollmenttoken',
  'simidentifier',
  'privatekey',
  'apikey',
  'secret',
  'key',
]);

/**
 * Recursively redact sensitive fields from an object.
 * Creates a deep copy - original object is never modified.
 */
const redactSensitive = (obj, depth = 0) => {
  if (depth > 10) return '[MAX_DEPTH]';
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => redactSensitive(item, depth + 1));
  }

  const redacted = {};
  for (const key of Object.keys(obj)) {
    if (SENSITIVE_FIELDS.has(key.toLowerCase())) {
      redacted[key] = '[REDACTED]';
    } else if (typeof obj[key] === 'object' && obj[key] !== null) {
      redacted[key] = redactSensitive(obj[key], depth + 1);
    } else {
      redacted[key] = obj[key];
    }
  }
  return redacted;
};

// Custom format: redact before printing
const redactFormat = winston.format((info) => {
  if (info.metadata && typeof info.metadata === 'object') {
    info.metadata = redactSensitive(info.metadata);
  }
  return info;
});

// Base format shared across all transports
const baseFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  winston.format.errors({ stack: true }),
  redactFormat(),
  winston.format.metadata({
    fillExcept: ['message', 'level', 'timestamp', 'stack'],
  })
);

// Development: colorized console
const devFormat = winston.format.combine(
  baseFormat,
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, metadata, stack }) => {
    const meta = metadata && Object.keys(metadata).length
      ? ` ${JSON.stringify(metadata)}`
      : '';
    const stackTrace = stack ? `\n${stack}` : '';
    return `${timestamp} ${level}: ${message}${meta}${stackTrace}`;
  })
);

// Production: structured JSON
const prodFormat = winston.format.combine(
  baseFormat,
  winston.format.json()
);

const createLogger = () => {
  const isDev = process.env.NODE_ENV !== 'production';

  const transports = [];

  if (isDev) {
    // Development: all levels to colorized console
    transports.push(
      new winston.transports.Console({
        level: process.env.LOG_LEVEL || 'debug',
        format: devFormat,
      })
    );
  } else {
    // Production: structured JSON to files + console
    transports.push(
      new winston.transports.File({
        filename: path.join(LOG_DIR, 'error.log'),
        level: 'error',
        format: prodFormat,
        maxsize: 10 * 1024 * 1024, // 10MB
        maxFiles: 5,
      }),
      new winston.transports.File({
        filename: path.join(LOG_DIR, 'combined.log'),
        level: process.env.LOG_LEVEL || 'info',
        format: prodFormat,
        maxsize: 10 * 1024 * 1024,
        maxFiles: 10,
      }),
      new winston.transports.Console({
        level: 'info',
        format: prodFormat,
      })
    );
  }

  return winston.createLogger({
    levels: winston.config.npm.levels,
    transports,
    // Never crash on logging failures
    exitOnError: false,
  });
};

const logger = createLogger();

// Export the redact utility so other modules can use it (e.g. audit service)
logger.redactSensitive = redactSensitive;

module.exports = logger;
