/**
 * User Routes - User Management Endpoints
 * 
 * POST   /api/v1/users              - Create user (hierarchy-restricted)
 * GET    /api/v1/users              - List users (scope-enforced)
 * GET    /api/v1/users/:id          - Get user by ID (scope-enforced)
 * PATCH  /api/v1/users/:id          - Update user (scope-enforced)
 * PATCH  /api/v1/users/:id/toggle-status - Toggle active status
 * 
 * SECURITY NOTE:
 * - All routes require authentication + scope enforcement
 * - User creation is restricted by the caller's role
 * - Scope middleware ensures users only see their descendants
 */

const { Router } = require('express');
const userController = require('../controllers/user.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireMinRole } = require('../middleware/rbac.middleware');
const { enforceScope } = require('../middleware/scope.middleware');
const validate = require('../middleware/validate.middleware');
const {
  createUserValidator,
  updateUserValidator,
  getUserByIdValidator,
  listUsersValidator,
  toggleStatusValidator,
} = require('../validators/user.validator');

const router = Router();

// All user routes require authentication and scope
router.use(requireAuth, enforceScope);

// POST / - Create user (distributor+ can create)
router.post(
  '/',
  requireMinRole('distributor'),
  createUserValidator,
  validate,
  userController.createUser
);

// GET / - List users in scope
router.get(
  '/',
  listUsersValidator,
  validate,
  userController.listUsers
);

// GET /:id - Get user by ID
router.get(
  '/:id',
  getUserByIdValidator,
  validate,
  userController.getUser
);

// PATCH /:id - Update user
router.patch(
  '/:id',
  updateUserValidator,
  validate,
  userController.updateUser
);

// PATCH /:id/toggle-status - Toggle active/inactive
router.patch(
  '/:id/toggle-status',
  toggleStatusValidator,
  validate,
  userController.toggleStatus
);

// DELETE /:id - Soft-delete user
router.delete(
  '/:id',
  getUserByIdValidator,
  validate,
  userController.deleteUser
);

module.exports = router;
