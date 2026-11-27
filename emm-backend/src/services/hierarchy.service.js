/**
 * Hierarchy Service - MLM Tree Traversal
 * 
 * Manages the 4-level hierarchy tree traversal using MongoDB $graphLookup.
 * Provides a cached getDescendantIds function that returns all downstream
 * user IDs for a given user.
 * 
 * Cache strategy: Simple in-memory Map with 60-second TTL per userId.
 * This is adequate for M1 - Redis can replace this later if needed.
 * 
 * SECURITY NOTE:
 * - This is the foundation of data isolation between hierarchy branches
 * - Cache invalidation is critical when users are moved/deleted
 * - $graphLookup is used for efficiency over recursive JavaScript queries
 */

const mongoose = require('mongoose');
const User = require('../models/User.model');
const TokenWallet = require('../models/TokenWallet.model');
const logger = require('../utils/logger');

// Simple in-memory cache: { userId: { ids: [...], expiresAt: timestamp } }
const cache = new Map();
const CACHE_TTL_MS = 60 * 1000; // 60 seconds

/**
 * Get all descendant user IDs for a given user.
 * Results are cached in memory for 60 seconds to reduce DB load.
 * 
 * @param {ObjectId|string} userId - The root user ID
 * @returns {Promise<ObjectId[]>} Array of descendant IDs (including self)
 */
const getDescendantIds = async (userId) => {
  const cacheKey = userId.toString();

  // Check cache first
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.ids;
  }

  try {
    // Use the static method on the User model (uses $graphLookup)
    const ids = await User.findInHierarchy(userId);

    // Cache the result
    cache.set(cacheKey, {
      ids,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return ids;
  } catch (error) {
    logger.error('Failed to get descendant IDs', {
      userId: cacheKey,
      error: error.message,
    });
    // On failure, return at least the user's own ID for safety
    // This prevents a hierarchy lookup failure from granting access to nothing
    const mongoose = require('mongoose');
    return [new mongoose.Types.ObjectId(userId)];
  }
};

/**
 * Walk UP the hierarchy from a user to find their ancestors.
 * Used to find Agent → Distributor → SuperDistributor chain.
 * 
 * @param {ObjectId|string} userId - Starting user
 * @returns {Promise<Object>} Map of { role: userId } for each ancestor
 */
const getAncestors = async (userId) => {
  const ancestors = {};
  let currentUser = await User.findById(userId).lean();

  // Walk up the parentId chain, max 10 levels (safety guard)
  let depth = 0;
  while (currentUser && currentUser.parentId && depth < 10) {
    const parent = await User.findById(currentUser.parentId).lean();
    if (!parent) break;

    ancestors[parent.role] = parent._id;
    currentUser = parent;
    depth++;
  }

  return ancestors;
};

/**
 * Invalidate the cache for a specific user.
 * Call this when a user is created, deleted, or moved.
 */
const invalidateCache = (userId) => {
  if (userId) {
    cache.delete(userId.toString());
  }
};

/**
 * Clear the entire cache.
 */
const clearCache = () => {
  cache.clear();
};

/**
 * Build a nested hierarchy tree rooted at the given user, annotated with
 * each user's token balance. Balance visibility rules:
 *   - superadmin viewer → all balances visible
 *   - other viewers     → own balance + direct children's balances;
 *                         everything deeper returns balance: null
 *
 * Data fetching is done in exactly three round trips regardless of tree
 * size: one to load the root, one $graphLookup for the full subtree, and
 * one batched TokenWallet.find - no N+1 per node.
 *
 * @param {ObjectId|string} rootUserId - The user at the top of the tree
 * @param {string} viewerRole - The viewer's role (for visibility rules)
 * @returns {Promise<Object|null>} Nested {id, fullName, role, balance, children}
 */
const getHierarchyTree = async (rootUserId, viewerRole) => {
  const rootObjectId = new mongoose.Types.ObjectId(rootUserId);

  const [rootUser, subtree] = await Promise.all([
    User.findById(rootObjectId)
      .select('_id fullName role parentId')
      .lean(),
    User.aggregate([
      { $match: { _id: rootObjectId, isDeleted: { $ne: true } } },
      {
        $graphLookup: {
          from: 'users',
          startWith: '$_id',
          connectFromField: '_id',
          connectToField: 'parentId',
          as: 'descendants',
          restrictSearchWithMatch: { isDeleted: false },
        },
      },
      {
        $project: {
          descendants: {
            $map: {
              input: '$descendants',
              as: 'd',
              in: {
                _id: '$$d._id',
                fullName: '$$d.fullName',
                role: '$$d.role',
                parentId: '$$d.parentId',
              },
            },
          },
        },
      },
    ]),
  ]);

  if (!rootUser) return null;

  const descendants = (subtree[0] && subtree[0].descendants) || [];
  const allUserIds = [rootUser._id, ...descendants.map((d) => d._id)];

  const wallets = await TokenWallet.find({ userId: { $in: allUserIds } })
    .select('userId balance')
    .lean();
  const balanceByUserId = new Map(
    wallets.map((w) => [w.userId.toString(), w.balance])
  );

  const childrenByParentId = new Map();
  for (const user of descendants) {
    const parentKey = user.parentId.toString();
    if (!childrenByParentId.has(parentKey)) {
      childrenByParentId.set(parentKey, []);
    }
    childrenByParentId.get(parentKey).push(user);
  }

  const isSuperAdmin = viewerRole === 'superadmin';

  const buildNode = (user, depth) => {
    const canSeeBalance = isSuperAdmin || depth <= 1;
    const rawBalance = balanceByUserId.get(user._id.toString()) ?? 0;
    const childUsers = childrenByParentId.get(user._id.toString()) || [];

    return {
      id: user._id,
      fullName: user.fullName,
      role: user.role,
      balance: canSeeBalance ? rawBalance : null,
      children: childUsers.map((child) => buildNode(child, depth + 1)),
    };
  };

  return buildNode(rootUser, 0);
};

module.exports = {
  getDescendantIds,
  getAncestors,
  getHierarchyTree,
  invalidateCache,
  clearCache,
};
