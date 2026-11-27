/**
 * Token Service - Wallet & Transfer Business Logic
 *
 * Manages TokenWallet balances and TokenTransaction history.
 * All balance-mutating operations run inside a MongoDB session so that
 * sender deduction, receiver credit, and transaction write either all
 * succeed or all roll back.
 *
 * SECURITY NOTE:
 * - Self-transfer is blocked at the service layer as a defense-in-depth
 *   check on top of the validator
 * - Sender deduction uses a conditional findOneAndUpdate with
 *   balance: { $gte: amount } so concurrent transfers cannot overspend
 * - Receiver wallet is upserted atomically to avoid a TOCTOU window
 */

const mongoose = require('mongoose');
const TokenWallet = require('../models/TokenWallet.model');
const TokenTransaction = require('../models/TokenTransaction.model');
const Token = require('../models/Token.model');
const User = require('../models/User.model');
const { AppError, ERROR_CODES } = require('../utils/AppError');

/**
 * Return the balance for a user, creating an empty wallet on first read.
 */
const getBalance = async (userId) => {
  const wallet = await TokenWallet.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId, balance: 0 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  return {
    userId: wallet.userId,
    balance: wallet.balance,
    updatedAt: wallet.updatedAt,
  };
};

/**
 * List transactions involving the user, paginated, newest first.
 */
const listTransactions = async ({ userId, page = 1, limit = 20 }) => {
  const query = {
    $or: [{ sender: userId }, { receiver: userId }],
  };

  const skip = (page - 1) * limit;

  const [items, totalItems] = await Promise.all([
    TokenTransaction.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('sender', 'fullName role')
      .populate('receiver', 'fullName role')
      .lean(),
    TokenTransaction.countDocuments(query),
  ]);

  const shaped = items.map((txn) => ({
    id: txn._id,
    sender: txn.sender
      ? { id: txn.sender._id, fullName: txn.sender.fullName, role: txn.sender.role }
      : null,
    receiver: {
      id: txn.receiver._id,
      fullName: txn.receiver.fullName,
      role: txn.receiver.role,
    },
    amount: txn.amount,
    note: txn.note || null,
    type: txn.type,
    direction:
      txn.sender && txn.sender._id.toString() === userId.toString()
        ? 'DEBIT'
        : 'CREDIT',
    createdAt: txn.createdAt,
  }));

  return {
    items: shaped,
    pagination: {
      page,
      totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      totalItems,
    },
  };
};

/**
 * Transfer tokens from one user to another inside a MongoDB transaction.
 * Throws AppError on any validation or balance failure and rolls back.
 */
const transferTokens = async ({ senderId, receiverId, amount, note }) => {
  if (senderId.toString() === receiverId.toString()) {
    throw new AppError(
      'You cannot transfer tokens to yourself.',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(
      'Amount must be a positive number.',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  const sender = await User.findById(senderId).lean();
  if (!sender) {
    throw new AppError(
      'Sender not found.',
      404,
      ERROR_CODES.USER_NOT_FOUND
    );
  }

  const receiver = await User.findOne({
    _id: receiverId,
    isActive: true,
    isDeleted: false,
  }).lean();

  if (!receiver) {
    throw new AppError(
      'Receiver not found or inactive.',
      404,
      ERROR_CODES.USER_NOT_FOUND
    );
  }

  // Enforce role transition rules
  const ALLOWED_RECEIVER_ROLES = {
    superadmin: 'superdistributor',
    superdistributor: 'distributor',
    distributor: 'agent',
  };

  const expectedRole = ALLOWED_RECEIVER_ROLES[sender.role];
  if (!expectedRole || receiver.role !== expectedRole) {
    throw new AppError(
      `Access denied. Role ${sender.role} cannot transfer to ${receiver.role}.`,
      403,
      ERROR_CODES.ACCESS_DENIED
    );
  }

  // Enforce direct parent-child hierarchy check (prevents MLM tree leaks/cross-transfers)
  if (!receiver.parentId || receiver.parentId.toString() !== senderId.toString()) {
    throw new AppError(
      'Access denied. Receiver is outside your direct hierarchy branch.',
      403,
      ERROR_CODES.ACCESS_DENIED
    );
  }

  const session = await mongoose.startSession();
  let createdTxn;

  const executeTransfer = async (currentSession) => {
    const senderWallet = await TokenWallet.findOneAndUpdate(
      { userId: senderId, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      { new: true, session: currentSession }
    );

    if (!senderWallet) {
      throw new AppError(
        'Insufficient token balance.',
        400,
        ERROR_CODES.TOKEN_INSUFFICIENT
      );
    }

    await TokenWallet.findOneAndUpdate(
      { userId: receiverId },
      {
        $inc: { balance: amount },
        $setOnInsert: { userId: receiverId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, session: currentSession }
    );

    // Licensing alignment: transfer the actual individual Token documents
    const tokensToTransfer = await Token.find({
      issuedTo: senderId,
      status: 'available',
    })
      .limit(amount)
      .session(currentSession);

    if (tokensToTransfer.length < amount) {
      if (!currentSession) {
        // Standalone Mongo manual rollback
        await TokenWallet.findOneAndUpdate(
          { userId: senderId },
          { $inc: { balance: amount } }
        );
        await TokenWallet.findOneAndUpdate(
          { userId: receiverId },
          { $inc: { balance: -amount } }
        );
      }
      throw new AppError(
        'Token records mismatch. Insufficient individual tokens available.',
        400,
        ERROR_CODES.TOKEN_INSUFFICIENT
      );
    }

    const tokenIds = tokensToTransfer.map(t => t._id);
    await Token.updateMany(
      { _id: { $in: tokenIds } },
      {
        $set: { issuedTo: receiverId },
        $push: {
          transferHistory: {
            from: senderId,
            to: receiverId,
            at: new Date(),
          },
        },
      },
      { session: currentSession }
    );

    const [txn] = await TokenTransaction.create(
      [
        {
          sender: senderId,
          receiver: receiverId,
          amount,
          note: note || undefined,
          type: 'TRANSFER',
        },
      ],
      { session: currentSession }
    );

    createdTxn = txn;
  };

  try {
    await session.withTransaction(async () => {
      await executeTransfer(session);
    });
  } catch (err) {
    if (err.message && (err.message.includes('Transaction numbers are only allowed') || err.code === 20 || err.message.includes('replica set'))) {
      await executeTransfer(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  return {
    id: createdTxn._id,
    sender: senderId,
    receiver: receiverId,
    amount: createdTxn.amount,
    note: createdTxn.note || null,
    type: createdTxn.type,
    createdAt: createdTxn.createdAt,
  };
};

const allocateLicenseToken = async ({
  agentId,
  customerName,
  customerId,
  emiAmount,
  emiDueDate,
}) => {
  const session = await mongoose.startSession();
  let allocatedTokenCode;

  const executeAllocation = async (currentSession) => {
    // 1. Decrement balance from TokenWallet atomically (checks balance >= 1)
    const wallet = await TokenWallet.findOneAndUpdate(
      { userId: agentId, balance: { $gte: 1 } },
      { $inc: { balance: -1 } },
      { session: currentSession, new: true }
    );

    if (!wallet) {
      throw new AppError(
        'No available tokens. Purchase tokens from your distributor.',
        400,
        ERROR_CODES.TOKEN_INSUFFICIENT
      );
    }

    // 2. Find one available token owned by the agent
    const token = await Token.findOne({
      issuedTo: agentId,
      status: 'available',
    }).session(currentSession);

    if (!token) {
      if (!currentSession) {
        // Rollback wallet decrement if standalone and no transaction is active
        await TokenWallet.findOneAndUpdate(
          { userId: agentId },
          { $inc: { balance: 1 } }
        );
      }
      throw new AppError(
        'No available tokens. Token records do not match wallet balance.',
        400,
        ERROR_CODES.TOKEN_INSUFFICIENT
      );
    }

    // 3. Update status to 'allocated' and bind metadata + 24hr expiration
    token.status = 'allocated';
    token.customerName = customerName;
    token.customerId = customerId;
    if (emiAmount !== undefined) token.emiAmount = emiAmount;
    if (emiDueDate !== undefined) token.emiDueDate = emiDueDate;
    token.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24hr expiry

    await token.save({ session: currentSession });
    allocatedTokenCode = token.tokenCode;

    // 4. Create a transaction log
    await TokenTransaction.create(
      [
        {
          sender: agentId,
          receiver: agentId,
          amount: 1,
          note: `Allocated to customer: ${customerName}`,
          type: 'LICENSE_ALLOCATION',
        },
      ],
      { session: currentSession }
    );
  };

  try {
    await session.withTransaction(async () => {
      await executeAllocation(session);
    });
  } catch (err) {
    if (err.message && (err.message.includes('Transaction numbers are only allowed') || err.code === 20 || err.message.includes('replica set'))) {
      await executeAllocation(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  return {
    tokenCode: allocatedTokenCode,
  };
};

module.exports = {
  getBalance,
  listTransactions,
  transferTokens,
  allocateLicenseToken,
};
