/**
 * Token Controller - Wallet API Handlers
 *
 * Exposes the current user's balance, their transaction history,
 * and the token transfer endpoint. Every handler reads the acting
 * user from req.user (populated by requireAuth) - it never accepts
 * a sender/user id from the client.
 *
 * SECURITY NOTE:
 * - A user can only inspect their OWN balance and history; the
 *   identity is pulled from the JWT, never from query/body
 * - Transfer sender is always req.user._id - clients cannot spoof
 * - Self-transfer is blocked by both the validator and the service
 */

const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const TokenService = require('../services/token.service');
const TokenWallet = require('../models/TokenWallet.model');
const TokenTransaction = require('../models/TokenTransaction.model');

/**
 * GET /api/v1/tokens/balance
 * Returns { balance } for the authenticated user. If no wallet exists yet,
 * returns { balance: 0 } - never an error.
 */
const getBalance = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const wallet = await TokenWallet.findOne({ userId }).lean();

    return responseHandler.success(res, {
      message: 'Balance retrieved successfully',
      data: {
        balance: wallet ? wallet.balance : 0,
        userId,
        updatedAt: wallet ? wallet.updatedAt : null,
      },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/v1/tokens/transactions
 * Returns up to 100 most-recent transactions where the user is sender
 * or receiver. Empty array when none exist.
 */
const listTransactions = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const items = await TokenTransaction.find({
      $or: [{ sender: userId }, { receiver: userId }],
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('sender', 'fullName role')
      .populate('receiver', 'fullName role')
      .lean();

    const mappedItems = items.map(tx => ({
      ...tx,
      from: tx.sender,
      to: tx.receiver,
    }));

    return responseHandler.success(res, {
      message: 'Transactions retrieved successfully',
      data: mappedItems,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/v1/tokens/transfer
 */
const transfer = asyncCatch(async (req, res) => {
  const { receiverId, amount, note } = req.body;

  const transaction = await TokenService.transferTokens({
    senderId: req.user._id,
    receiverId,
    amount,
    note,
  });

  return responseHandler.success(res, {
    message: 'Transfer completed successfully',
    statusCode: 201,
    data: { transaction },
  });
});

/**
 * POST /api/v1/tokens/allocate-license
 */
const allocateLicense = asyncCatch(async (req, res) => {
  const { customerName, customerId, emiAmount, emiDueDate } = req.body;

  const result = await TokenService.allocateLicenseToken({
    agentId: req.user._id,
    customerName,
    customerId,
    emiAmount,
    emiDueDate,
  });

  return responseHandler.success(res, {
    message: 'License allocated successfully',
    statusCode: 201,
    data: result,
  });
});

module.exports = {
  getBalance,
  listTransactions,
  transfer,
  allocateLicense,
};
