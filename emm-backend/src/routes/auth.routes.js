/**
 * Auth Routes - Authentication Endpoints
 * 
 * POST /api/v1/auth/register    - SuperAdmin creates users
 * POST /api/v1/auth/login       - All roles
 * POST /api/v1/auth/refresh     - Refresh access token
 * POST /api/v1/auth/logout      - Revoke refresh token
 * POST /api/v1/auth/change-password - Change password
 * 
 * SECURITY NOTE:
 * - Auth routes use stricter rate limiting (5 req/15min)
 * - Register requires authentication + superadmin role
 * - Login is public but rate-limited
 */

const { Router } = require('express');
const authController = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const { authLimiter } = require('../middleware/rateLimit.middleware');
const validate = require('../middleware/validate.middleware');
const {
  registerValidator,
  loginValidator,
  changePasswordValidator,
} = require('../validators/auth.validator');

const router = Router();

// POST /register - SuperAdmin only
router.post(
  '/register',
  requireAuth,
  requireRole('superadmin'),
  registerValidator,
  validate,
  authController.register
);

// POST /login - Public (rate-limited)
router.post(
  '/login',
  authLimiter,
  loginValidator,
  validate,
  authController.login
);

// POST /refresh - Public (uses cookie)
router.post(
  '/refresh',
  authLimiter,
  authController.refresh
);

// POST /logout - Optionally authenticated
router.post(
  '/logout',
  authController.logout
);

// POST /change-password - Authenticated users only
router.post(
  '/change-password',
  requireAuth,
  changePasswordValidator,
  validate,
  authController.changePassword
);

module.exports = router;
