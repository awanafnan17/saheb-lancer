/**
 * Scope Middleware - Hierarchical Data Access Control
 * 
 * Ensures every user can only access data within their hierarchy.
 * Uses HierarchyService to find all descendant users, then attaches
 * the ID list to req.scopedUserIds for use in database queries.
 * 
 * All controllers MUST filter queries with { _id: { $in: req.scopedUserIds } }
 * to enforce data isolation between hierarchy branches.
 * 
 * SuperAdmin bypasses scope and sees everything.
 * 
 * SECURITY NOTE:
 * - Scope is enforced at the middleware level, not the database level
 * - SuperAdmin is the only role that bypasses scope restrictions
 * - Every request that operates on users/devices must pass through this
 */

const HierarchyService = require('../services/hierarchy.service');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const asyncCatch = require('../utils/asyncCatch');

/**
 * Attach scoped user IDs to the request.
 * req.scopedUserIds will contain all user IDs the current user can access.
 */
const enforceScope = asyncCatch(async (req, res, next) => {
  if (!req.user) {
    throw new AppError(
      'Authentication required before scope enforcement.',
      401,
      ERROR_CODES.AUTH_TOKEN_INVALID
    );
  }

  // SuperAdmin bypasses scope - they can see everything
  if (req.user.role === 'superadmin') {
    req.scopedUserIds = null; // null signals "no scope restriction"
    req.isSuperAdmin = true;
    return next();
  }

  // Get all descendant user IDs for the current user
  const descendantIds = await HierarchyService.getDescendantIds(req.user._id);
  req.scopedUserIds = descendantIds;
  req.isSuperAdmin = false;
  next();
});

/**
 * Check if a specific target ID is within the current user's scope.
 * Call this in controllers when operating on a specific resource.
 * 
 * @param {ObjectId|string} targetId - The ID to check
 * @param {ObjectId[]|null} scopedUserIds - From req.scopedUserIds
 * @returns {boolean} True if in scope (or superadmin)
 */
const isInScope = (targetId, scopedUserIds) => {
  // null means superadmin - no scope restriction
  if (scopedUserIds === null) return true;

  return scopedUserIds.some(
    (id) => id.toString() === targetId.toString()
  );
};

module.exports = { enforceScope, isInScope };
