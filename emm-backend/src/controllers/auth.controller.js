/**
 * Auth Controller - Authentication API Handlers
 * 
 * Thin controller layer that delegates all business logic to AuthService.
 * Handles request/response formatting and audit logging.
 * 
 * SECURITY NOTE:
 * - Controllers contain NO business logic - services do
 * - Every action writes to the audit log
 * - Refresh token is sent as httpOnly secure cookie, never in response body
 */

const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const AuthService = require('../services/auth.service');
const AuditService = require('../services/audit.service');

// Cookie options for refresh token
const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: '/api/v1/auth',
  domain: process.env.COOKIE_DOMAIN || undefined,
});

/**
 * POST /api/v1/auth/register
 * SuperAdmin creates a new SuperDistributor account.
 */
const register = asyncCatch(async (req, res) => {
  const { fullName, email, phone, password, role } = req.body;

  const result = await AuthService.register({
    fullName,
    email,
    phone,
    password,
    role,
    createdBy: req.user._id,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'USER_REGISTERED',
    targetType: 'user',
    targetId: result.id,
    req,
    success: true,
    metadata: { email, role },
  });

  return responseHandler.success(res, {
    message: 'User registered successfully',
    data: result,
    statusCode: 201,
  });
});

/**
 * POST /api/v1/auth/login
 * Authenticate with email and password.
 */
const login = asyncCatch(async (req, res) => {
  const { email, password } = req.body;

  try {
    const result = await AuthService.login({
      email,
      password,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });

    // Set refresh token as httpOnly cookie
    res.cookie('refreshToken', result.refreshToken, getRefreshCookieOptions());

    // Audit log
    AuditService.log({
      performedBy: result.user.id,
      action: 'USER_LOGIN_SUCCESS',
      targetType: 'user',
      targetId: result.user.id,
      req,
      success: true,
    });

    return responseHandler.success(res, {
      message: 'Login successful',
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (error) {
    // Log failed login attempt
    AuditService.log({
      action: 'USER_LOGIN_FAILED',
      targetType: 'user',
      req,
      success: false,
      metadata: { email },
    });
    throw error;
  }
});

/**
 * POST /api/v1/auth/refresh
 * Refresh the access token using the refresh token cookie.
 */
const refresh = asyncCatch(async (req, res) => {
  const rawRefreshToken = req.cookies.refreshToken;

  const result = await AuthService.refreshAccessToken({
    rawRefreshToken,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  // Set new refresh token cookie (rotation)
  res.cookie('refreshToken', result.refreshToken, getRefreshCookieOptions());

  // Audit log
  AuditService.log({
    performedBy: result.user.id,
    action: 'TOKEN_REFRESHED',
    targetType: 'user',
    targetId: result.user.id,
    req,
    success: true,
  });

  return responseHandler.success(res, {
    message: 'Token refreshed successfully',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

/**
 * POST /api/v1/auth/logout
 * Revoke the refresh token and clear the cookie.
 */
const logout = asyncCatch(async (req, res) => {
  const rawRefreshToken = req.cookies.refreshToken;

  await AuthService.logout(rawRefreshToken);

  // Clear the cookie
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'strict',
    path: '/api/v1/auth',
  });

  // Audit log
  AuditService.log({
    performedBy: req.user ? req.user._id : null,
    action: 'USER_LOGOUT',
    targetType: 'user',
    req,
    success: true,
  });

  return responseHandler.success(res, {
    message: 'Logged out successfully',
  });
});

/**
 * POST /api/v1/auth/change-password
 * Change password for the authenticated user.
 */
const changePassword = asyncCatch(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  await AuthService.changePassword({
    userId: req.user._id,
    currentPassword,
    newPassword,
  });

  // Clear the cookie (force re-login)
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'strict',
    path: '/api/v1/auth',
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'PASSWORD_CHANGED',
    targetType: 'user',
    targetId: req.user._id,
    req,
    success: true,
  });

  return responseHandler.success(res, {
    message: 'Password changed successfully. Please log in again with your new password.',
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  changePassword,
};
