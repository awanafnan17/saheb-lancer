/**
 * User Service - User Management Business Logic
 * 
 * Handles user CRUD within the MLM hierarchy:
 * - SuperAdmin creates SuperDistributors
 * - SuperDistributor creates Distributors
 * - Distributor creates Agents
 * - Agent cannot create users
 * 
 * SECURITY NOTE:
 * - Role creation rules enforce hierarchy - cannot create peers or superiors
 * - Temp password is generated and returned once, never stored in cleartext
 * - passwordHash is NEVER included in query results
 */

const bcrypt = require('bcrypt');
const User = require('../models/User.model');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const { generateTempPassword } = require('../utils/keyGenerator');
const HierarchyService = require('./hierarchy.service');
const logger = require('../utils/logger');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;

// Defines which roles each role is allowed to create
const CREATION_RULES = {
  superadmin: 'superdistributor',
  superdistributor: 'distributor',
  distributor: 'agent',
  agent: null, // Agents cannot create users
};

/**
 * Create a new user in the hierarchy.
 * The new user's role is determined by the creator's role.
 */
const createUser = async ({ fullName, email, phone, creatorUser }) => {
  const allowedRole = CREATION_RULES[creatorUser.role];

  if (!allowedRole) {
    throw new AppError(
      'You are not authorized to create users.',
      403,
      ERROR_CODES.AUTH_INSUFFICIENT_ROLE
    );
  }

  // Check if user already exists
  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(
      'A user with this email already exists.',
      409,
      ERROR_CODES.USER_ALREADY_EXISTS
    );
  }

  // Generate temp password
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);

  const user = await User.create({
    fullName,
    email,
    phone,
    passwordHash,
    role: allowedRole,
    parentId: creatorUser._id,
    createdBy: creatorUser._id,
  });

  // Invalidate hierarchy cache for the creator
  HierarchyService.invalidateCache(creatorUser._id);

  return {
    user: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    },
    tempPassword, // Returned ONCE - client must display this
  };
};

/**
 * Get a paginated list of users within scope.
 */
const listUsers = async ({ scopedUserIds, page = 1, limit = 20, role, isActive }) => {
  const query = {};

  // Apply scope: if not superadmin, restrict to descendant IDs
  if (scopedUserIds !== null) {
    query._id = { $in: scopedUserIds };
  }

  // Apply filters
  if (role) query.role = role;
  if (typeof isActive === 'boolean') query.isActive = isActive;

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(query)
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(query),
  ]);

  return {
    users,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

/**
 * Get a single user by ID (scope enforced by controller).
 */
const getUserById = async (userId) => {
  const user = await User.findById(userId).select('-passwordHash').lean();

  if (!user) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  return user;
};

/**
 * Update allowed fields for a user.
 * Only fullName, phone, and isActive can be updated via this endpoint.
 */
const updateUser = async (userId, updates) => {
  // Whitelist of allowed fields
  const allowed = {};
  if (updates.fullName !== undefined) allowed.fullName = updates.fullName;
  if (updates.phone !== undefined) allowed.phone = updates.phone;
  if (updates.isActive !== undefined) allowed.isActive = updates.isActive;

  if (Object.keys(allowed).length === 0) {
    throw new AppError(
      'No valid fields to update.',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: allowed },
    { new: true, runValidators: true }
  ).select('-passwordHash');

  if (!user) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  return user;
};

/**
 * Toggle active status for a user.
 * Cannot deactivate yourself.
 */
const toggleUserStatus = async (userId, requestingUserId) => {
  if (userId.toString() === requestingUserId.toString()) {
    throw new AppError(
      'You cannot deactivate your own account.',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  const user = await User.findById(userId).select('-passwordHash');
  if (!user) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  user.isActive = !user.isActive;
  await user.save();

  return {
    user,
    action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
  };
};

/**
 * Get a single user by ID, including soft-deleted ones.
 */
const getUserIncludingDeleted = async (userId) => {
  return await User.findById(userId).setOptions({ includeSoftDeleted: true }).lean();
};

/**
 * Soft-delete a user.
 * Cannot delete yourself.
 */
const deleteUser = async (userId, requestingUserId) => {
  if (userId.toString() === requestingUserId.toString()) {
    throw new AppError(
      'You cannot delete your own account.',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  const user = await User.findById(userId).setOptions({ includeSoftDeleted: true });
  if (!user) {
    throw new AppError('User not found.', 404, ERROR_CODES.USER_NOT_FOUND);
  }

  // If already deleted, return successfully (idempotent)
  if (user.isDeleted) {
    return user;
  }

  user.isDeleted = true;
  user.isActive = false;
  await user.save();

  // Invalidate hierarchy caches
  if (user.parentId) {
    HierarchyService.invalidateCache(user.parentId);
  }
  HierarchyService.invalidateCache(userId);

  return user;
};

module.exports = {
  createUser,
  listUsers,
  getUserById,
  updateUser,
  toggleUserStatus,
  getUserIncludingDeleted,
  deleteUser,
  CREATION_RULES,
};
