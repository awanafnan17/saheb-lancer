/**
 * User Controller - User Management API Handlers
 * 
 * All endpoints are scope-enforced: users can only see/manage
 * users within their hierarchy branch.
 * 
 * SECURITY NOTE:
 * - passwordHash is NEVER returned in any response
 * - Scope middleware runs before every handler
 * - Role creation rules enforced in UserService
 */

const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const UserService = require('../services/user.service');
const AuditService = require('../services/audit.service');
const { isInScope } = require('../middleware/scope.middleware');
const { AppError, ERROR_CODES } = require('../utils/AppError');

/**
 * POST /api/v1/users
 * Create a new user under the current user in the hierarchy.
 */
const createUser = asyncCatch(async (req, res) => {
  const { fullName, email, phone } = req.body;

  const result = await UserService.createUser({
    fullName,
    email,
    phone,
    creatorUser: req.user,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'USER_CREATED',
    targetType: 'user',
    targetId: result.user.id,
    req,
    success: true,
    metadata: { email, role: result.user.role },
  });

  return responseHandler.success(res, {
    message: 'User created successfully',
    data: {
      user: result.user,
      tempPassword: result.tempPassword, // Returned ONCE
    },
    statusCode: 201,
  });
});

/**
 * GET /api/v1/users
 * List users within the caller's scope with pagination and filters.
 */
const listUsers = asyncCatch(async (req, res) => {
  const { page, limit, role, isActive } = req.query;

  const result = await UserService.listUsers({
    scopedUserIds: req.scopedUserIds,
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 20,
    role,
    isActive,
  });

  return responseHandler.success(res, {
    message: 'Users retrieved successfully',
    data: result.users,
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/users/:id
 * Get a single user by ID (scope enforced).
 */
const getUser = asyncCatch(async (req, res) => {
  const { id } = req.params;

  // Scope check
  if (!isInScope(id, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This user is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const user = await UserService.getUserById(id);

  return responseHandler.success(res, {
    message: 'User retrieved successfully',
    data: user,
  });
});

/**
 * PATCH /api/v1/users/:id
 * Update allowed fields for a user.
 */
const updateUser = asyncCatch(async (req, res) => {
  const { id } = req.params;

  // Scope check
  if (!isInScope(id, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This user is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const user = await UserService.updateUser(id, req.body);

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'USER_UPDATED',
    targetType: 'user',
    targetId: user._id,
    req,
    success: true,
    metadata: { updatedFields: Object.keys(req.body) },
  });

  return responseHandler.success(res, {
    message: 'User updated successfully',
    data: user,
  });
});

/**
 * PATCH /api/v1/users/:id/toggle-status
 * Toggle active/inactive status for a user.
 */
const toggleStatus = asyncCatch(async (req, res) => {
  const { id } = req.params;

  // Scope check
  if (!isInScope(id, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This user is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const result = await UserService.toggleUserStatus(id, req.user._id);

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: result.action,
    targetType: 'user',
    targetId: result.user._id,
    req,
    success: true,
  });

  return responseHandler.success(res, {
    message: `User ${result.user.isActive ? 'activated' : 'deactivated'} successfully`,
    data: result.user,
  });
});

/**
 * DELETE /api/v1/users/:id
 * Soft-delete a user (scope-enforced).
 */
const deleteUser = asyncCatch(async (req, res) => {
  const { id } = req.params;

  // Find the target user including soft-deleted ones to perform scope check and maintain idempotence
  const targetUser = await UserService.getUserIncludingDeleted(id);
  if (!targetUser) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  // Scope check
  const parentIdInScope = targetUser.parentId ? isInScope(targetUser.parentId, req.scopedUserIds) : false;
  const isSelf = targetUser._id.toString() === req.user._id.toString();
  const isDescendant = isInScope(targetUser._id, req.scopedUserIds);

  if (!isSelf && !isDescendant && !parentIdInScope && req.user.role !== 'superadmin') {
    throw new AppError(
      'Access denied. This user is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const user = await UserService.deleteUser(id, req.user._id);

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'USER_DELETED',
    targetType: 'user',
    targetId: user._id,
    req,
    success: true,
  });

  return responseHandler.success(res, {
    message: 'User deleted successfully',
    data: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isDeleted: user.isDeleted,
      isActive: user.isActive,
    },
  });
});

module.exports = {
  createUser,
  listUsers,
  getUser,
  updateUser,
  toggleStatus,
  deleteUser,
};
