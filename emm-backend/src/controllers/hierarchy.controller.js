/**
 * Hierarchy Controller - Nested Tree API Handler
 *
 * Returns the downstream hierarchy rooted at the calling user, with
 * each node carrying a (possibly masked) token balance. The viewer's
 * role drives balance visibility; the viewer id is always taken from
 * req.user so a client cannot read another branch's tree.
 *
 * SECURITY NOTE:
 * - Root of the returned tree is always req.user._id - the endpoint
 *   does not accept a userId input
 * - Balance masking is applied inside the service based on req.user.role
 */

const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const HierarchyService = require('../services/hierarchy.service');
const User = require('../models/User.model');
const TokenWallet = require('../models/TokenWallet.model');

/**
 * GET /api/v1/hierarchy
 * superadmin → all users in the system.
 * other roles → self + direct children (parentId === req.user._id).
 * Returns a flat array of { id, name, role, balance }.
 * Balance is pulled from TokenWallet; 0 when no wallet exists.
 */
const listHierarchy = async (req, res, next) => {
  try {
    const { _id: viewerId, role } = req.user;

    const userQuery =
      role === 'superadmin'
        ? {}
        : { $or: [{ _id: viewerId }, { parentId: viewerId }] };

    const users = await User.find(userQuery)
      .select('_id fullName role')
      .lean();

    if (users.length === 0) {
      return responseHandler.success(res, {
        message: 'Hierarchy retrieved successfully',
        data: [],
      });
    }

    const userIds = users.map((u) => u._id);
    const wallets = await TokenWallet.find({ userId: { $in: userIds } })
      .select('userId balance')
      .lean();

    const balanceByUserId = new Map(
      wallets.map((w) => [w.userId.toString(), w.balance])
    );

    const data = users.map((u) => ({
      id: u._id,
      name: u.fullName,
      role: u.role,
      balance: balanceByUserId.get(u._id.toString()) ?? 0,
    }));

    return responseHandler.success(res, {
      message: 'Hierarchy retrieved successfully',
      data,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/v1/hierarchy/tree
 * Preserved legacy endpoint - returns the nested tree with balance masking.
 */
const getHierarchy = asyncCatch(async (req, res) => {
  const tree = await HierarchyService.getHierarchyTree(
    req.user._id,
    req.user.role
  );

  return responseHandler.success(res, {
    message: 'Hierarchy retrieved successfully',
    data: tree,
  });
});

module.exports = {
  listHierarchy,
  getHierarchy,
};
