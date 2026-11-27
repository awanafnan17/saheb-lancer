/**
 * RBAC Middleware - Role-Based Access Control
 * 
 * Two access control strategies:
 * 1. requireRole(...roles) - Exact role match (user must have one of listed roles)
 * 2. requireMinRole(minRole) - Hierarchical check (user's level >= minimum)
 * 
 * Role hierarchy (highest to lowest):
 *   superadmin (4) → superdistributor (3) → distributor (2) → agent (1)
 * 
 * SECURITY NOTE:
 * - Role is checked from the fresh database user object (req.user), not token payload
 * - Hierarchy levels are defined as a constant to prevent manipulation
 * - Insufficient role always returns 403, revealing minimum required role
 */

const { AppError, ERROR_CODES } = require('../utils/AppError');

// Numeric hierarchy levels - higher = more privileged
const ROLE_HIERARCHY = {
  superadmin: 4,
  superdistributor: 3,
  distributor: 2,
  agent: 1,
};

/**
 * Check if user has one of the explicitly listed roles.
 * 
 * Usage: requireRole('superadmin', 'superdistributor')
 * 
 * @param {...string} roles - Allowed roles
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return next(
        new AppError(
          'Authentication required.',
          401,
          ERROR_CODES.AUTH_TOKEN_INVALID
        )
      );
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Required role(s): ${roles.join(', ')}`,
          403,
          ERROR_CODES.AUTH_INSUFFICIENT_ROLE
        )
      );
    }

    next();
  };
};

/**
 * Check if user's role level meets the minimum requirement.
 * 
 * Usage: requireMinRole('distributor') - allows distributor (+), 
 *        superdistributor, superadmin
 * 
 * @param {string} minRole - Minimum required role
 */
const requireMinRole = (minRole) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return next(
        new AppError(
          'Authentication required.',
          401,
          ERROR_CODES.AUTH_TOKEN_INVALID
        )
      );
    }

    const userLevel = ROLE_HIERARCHY[req.user.role];
    const requiredLevel = ROLE_HIERARCHY[minRole];

    if (userLevel === undefined || requiredLevel === undefined) {
      return next(
        new AppError(
          'Invalid role configuration.',
          500,
          'INTERNAL_SERVER_ERROR'
        )
      );
    }

    if (userLevel < requiredLevel) {
      return next(
        new AppError(
          `Access denied. Minimum role required: ${minRole}`,
          403,
          ERROR_CODES.AUTH_INSUFFICIENT_ROLE
        )
      );
    }

    next();
  };
};

module.exports = { requireRole, requireMinRole, ROLE_HIERARCHY };
