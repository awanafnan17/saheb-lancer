/**
 * Auth Service - Authentication Business Logic
 * 
 * Handles all authentication operations: login, registration,
 * refresh token management, and password changes.
 * 
 * The service layer contains all business logic - controllers are
 * thin wrappers that call services and format responses.
 * 
 * SECURITY NOTE:
 * - Passwords hashed with bcrypt cost factor 12
 * - Account lockout after 5 failed attempts (30-minute cooldown)
 * - Lockout checked BEFORE password comparison (timing attack prevention)
 * - Refresh tokens stored as bcrypt hashes, rotated on every use
 * - Reuse detection: if a revoked token is presented, ALL tokens revoked
 */

const bcrypt = require('bcrypt');
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User.model');
const RefreshToken = require('../models/RefreshToken.model');
const { signAccessToken } = require('../config/jwt');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const logger = require('../utils/logger');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
const REFRESH_TOKEN_EXPIRY = process.env.REFRESH_TOKEN_EXPIRY || '7d';
const MAX_LOGIN_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS, 10) || 5;
const LOCK_DURATION_MINUTES = parseInt(process.env.ACCOUNT_LOCK_DURATION_MINUTES, 10) || 30;

/**
 * Parse duration string like '7d', '24h', '30m' into milliseconds.
 */
const parseDuration = (str) => {
  const match = str.match(/^(\d+)([dhm])$/);
  if (!match) return 7 * 24 * 60 * 60 * 1000; // default 7 days
  const value = parseInt(match[1], 10);
  const unit = match[2];
  switch (unit) {
    case 'd': return value * 24 * 60 * 60 * 1000;
    case 'h': return value * 60 * 60 * 1000;
    case 'm': return value * 60 * 1000;
    default: return 7 * 24 * 60 * 60 * 1000;
  }
};

/**
 * Register a new user.
 * Only SuperAdmin can call this to create SuperDistributor accounts.
 * Other roles create users via user.service.js.
 */
const register = async ({ fullName, email, phone, password, role, createdBy }) => {
  // Check for existing user
  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(
      'A user with this email already exists.',
      409,
      ERROR_CODES.USER_ALREADY_EXISTS
    );
  }

  // Hash password
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = await User.create({
    fullName,
    email,
    phone,
    passwordHash,
    role,
    parentId: createdBy,
    createdBy,
  });

  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
  };
};

/**
 * Authenticate a user with email and password.
 * Returns access token and creates a refresh token.
 */
const login = async ({ email, password, ip, userAgent }) => {
  // Fetch user with passwordHash field included
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    // Run dummy comparison to mitigate timing attacks (user enumeration)
    await bcrypt.compare(password, '$2b$12$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUV');
    throw new AppError(
      'Invalid email or password.',
      401,
      ERROR_CODES.AUTH_INVALID_CREDENTIALS
    );
  }

  // Check account lockout BEFORE comparing passwords (timing attack prevention)
  if (user.isAccountLocked) {
    const remainingMs = user.lockUntil - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
    throw new AppError(
      `Account is locked. Try again in ${remainingMin} minutes.`,
      423,
      ERROR_CODES.AUTH_ACCOUNT_LOCKED
    );
  }

  // Compare password (constant time via bcrypt)
  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

  // If the cooldown lockout period has expired, reset attempts first
  const hasLockExpired = user.lockUntil && user.lockUntil <= Date.now();

  if (!isPasswordValid) {
    if (hasLockExpired) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
    }

    // Increment failed login attempts
    user.failedLoginAttempts += 1;

    // Lock account after MAX_LOGIN_ATTEMPTS failures
    if (user.failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000);
      logger.warn('Account locked due to too many failed login attempts', {
        userId: user._id,
        email: user.email,
      });
    }

    await user.save();

    throw new AppError(
      'Invalid email or password.',
      401,
      ERROR_CODES.AUTH_INVALID_CREDENTIALS
    );
  }

  // Check if account is active after password verification to prevent enumeration of inactive accounts
  if (!user.isActive) {
    throw new AppError(
      'Invalid email or password.',
      401,
      ERROR_CODES.AUTH_INVALID_CREDENTIALS
    );
  }

  // Successful login - reset lockout state
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  user.lastLoginIp = ip;
  await user.save();

  // Generate session ID for this token
  const sessionId = crypto.randomUUID();

  // Sign access token (15 min expiry)
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    sessionId,
  });

  // Generate and store refresh token
  const refreshTokenData = await createRefreshToken(user._id, ip, userAgent);

  return {
    accessToken,
    refreshToken: refreshTokenData.rawToken,
    user: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
    },
  };
};

/**
 * Create a new refresh token for a user.
 * Returns the raw token (sent to client) and stores the hash.
 */
const createRefreshToken = async (userId, ip, userAgent) => {
  // Generate cryptographically random 64-byte hex token
  const rawToken = crypto.randomBytes(64).toString('hex');

  // Hash with bcrypt cost 10 before storing
  const tokenHash = await bcrypt.hash(rawToken, 10);

  const expiresAt = new Date(Date.now() + parseDuration(REFRESH_TOKEN_EXPIRY));

  await RefreshToken.create({
    tokenHash,
    userId,
    expiresAt,
    ipAddress: ip,
    userAgent,
  });

  return { rawToken, expiresAt };
};

/**
 * Refresh an access token using a refresh token.
 * Implements token rotation with reuse detection.
 */
const refreshAccessToken = async ({ rawRefreshToken, ip, userAgent }) => {
  if (!rawRefreshToken) {
    throw new AppError(
      'Refresh token is required.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Find all non-expired refresh tokens
  const refreshTokens = await RefreshToken.find({
    expiresAt: { $gt: new Date() },
  });

  // Find the matching token by comparing bcrypt hashes
  let matchedToken = null;
  for (const rt of refreshTokens) {
    const isMatch = await bcrypt.compare(rawRefreshToken, rt.tokenHash);
    if (isMatch) {
      matchedToken = rt;
      break;
    }
  }

  if (!matchedToken) {
    throw new AppError(
      'Invalid refresh token.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // REUSE DETECTION: if this token was already revoked, someone is reusing it
  if (matchedToken.isRevoked) {
    // SECURITY: Revoke ALL refresh tokens for this user (potential theft)
    await RefreshToken.updateMany(
      { userId: matchedToken.userId },
      { isRevoked: true }
    );

    logger.warn('Refresh token reuse detected - all sessions revoked', {
      userId: matchedToken.userId,
    });

    throw new AppError(
      'Suspicious activity detected. All sessions have been revoked. Please log in again.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Rotate: revoke the old token
  matchedToken.isRevoked = true;
  await matchedToken.save();

  // Verify the user still exists and is active
  const user = await User.findById(matchedToken.userId);
  if (!user || !user.isActive) {
    throw new AppError(
      'User account no longer active.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // Issue new access token
  const sessionId = crypto.randomUUID();
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    sessionId,
  });

  // Issue new refresh token
  const newRefreshTokenData = await createRefreshToken(user._id, ip, userAgent);

  return {
    accessToken,
    refreshToken: newRefreshTokenData.rawToken,
    user: {
      id: user._id,
      fullName: user.fullName,
      role: user.role,
    },
  };
};

/**
 * Logout: revoke the current refresh token.
 */
const logout = async (rawRefreshToken) => {
  if (!rawRefreshToken) return;

  const refreshTokens = await RefreshToken.find({
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  });

  for (const rt of refreshTokens) {
    const isMatch = await bcrypt.compare(rawRefreshToken, rt.tokenHash);
    if (isMatch) {
      rt.isRevoked = true;
      await rt.save();
      return;
    }
  }
};

/**
 * Change password for an authenticated user.
 * Revokes ALL existing refresh tokens (forced re-login on all devices).
 */
const changePassword = async ({ userId, currentPassword, newPassword }) => {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  // Verify current password
  const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isValid) {
    throw new AppError(
      'Current password is incorrect.',
      401,
      ERROR_CODES.AUTH_INVALID_CREDENTIALS
    );
  }

  // Hash and save new password
  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await user.save();

  // Revoke ALL refresh tokens for this user (force re-login everywhere)
  await RefreshToken.updateMany(
    { userId },
    { isRevoked: true }
  );

  return true;
};

module.exports = {
  register,
  login,
  refreshAccessToken,
  logout,
  changePassword,
};
