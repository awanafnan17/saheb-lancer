/**
 * Auth Middleware - JWT + Device Authentication
 * 
 * Two authentication strategies:
 * 1. requireAuth: Validates JWT access token from Authorization header
 * 2. authenticateDevice: Validates device credentials (deviceId + secret)
 * 
 * Device auth uses "Device <deviceId>:<secret>" format in Authorization header,
 * completely separate from user JWT authentication.
 * 
 * SECURITY NOTE:
 * - JWT verification uses RS256 public key (asymmetric)
 * - Device authentication uses bcrypt for constant-time secret comparison
 * - Expired/invalid tokens always return 401, never with detail about why
 */

const bcrypt = require('bcrypt');
const { verifyAccessToken } = require('../config/jwt');
const User = require('../models/User.model');
const Device = require('../models/Device.model');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const asyncCatch = require('../utils/asyncCatch');

/**
 * JWT Authentication Middleware
 * Validates the Bearer token from the Authorization header.
 * Attaches the full user document to req.user (without passwordHash).
 */
const requireAuth = asyncCatch(async (req, res, next) => {
  // Extract token from Authorization header
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(
      'Authentication required. Please provide a valid access token.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    throw new AppError(
      'Authentication required. Malformed authorization header.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Verify token signature and expiry
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AppError(
        'Access token has expired. Please refresh your session.',
        401,
        ERROR_CODES.AUTH_TOKEN_EXPIRED
      );
    }
    throw new AppError(
      'Invalid access token.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Fetch the user from database (latest state, not stale token data)
  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new AppError(
      'User associated with this token no longer exists.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account has been deactivated. Contact your administrator.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Attach user to request for downstream use
  req.user = user;
  req.sessionId = decoded.sessionId;
  next();
});

/**
 * Device Authentication Middleware
 * Validates "Device <deviceId>:<secret>" from Authorization header.
 * Attaches the device document to req.device.
 * 
 * This is completely separate from user JWT auth - devices don't use JWTs.
 */
const authenticateDevice = asyncCatch(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Device ')) {
    throw new AppError(
      'Device authentication required.',
      401,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  const credentials = authHeader.slice(7); // Remove "Device " prefix
  const separatorIndex = credentials.indexOf(':');
  if (separatorIndex === -1) {
    throw new AppError(
      'Malformed device credentials.',
      401,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  const deviceId = credentials.slice(0, separatorIndex);
  const rawSecret = credentials.slice(separatorIndex + 1);

  if (!deviceId || !rawSecret) {
    throw new AppError(
      'Device ID and secret are required.',
      401,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  // Find the device and include the hashed secret for comparison
  const device = await Device.findOne({
    deviceId,
    isEnrolled: true,
    isDeleted: false,
  }).select('+deviceSecret');

  if (!device || !device.deviceSecret) {
    // Use same error message whether device exists or not (prevent enumeration)
    throw new AppError(
      'Invalid device credentials.',
      401,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  // Constant-time comparison via bcrypt
  const isValid = await bcrypt.compare(rawSecret, device.deviceSecret);
  if (!isValid) {
    throw new AppError(
      'Invalid device credentials.',
      401,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  // Load a fresh copy WITHOUT the secret selected for downstream use.
  // We must NOT set deviceSecret=undefined on the auth'd document because
  // Mongoose would mark the field as modified, and any subsequent save()
  // (e.g., in processHeartbeat) would wipe the secret from the DB.
  const cleanDevice = await Device.findById(device._id);
  req.device = cleanDevice;
  next();
});

module.exports = { requireAuth, authenticateDevice };
