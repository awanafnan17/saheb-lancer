/**
 * Payment Controller
 *
 * Handles payment CRUD, stats, and Razorpay integration.
 * Agents can only access their own payments and devices.
 * Admins/superadmins can access everything.
 *
 * Security:
 * - All endpoints require valid JWT
 * - Agent scope is enforced (own payments only)
 * - Razorpay signature verification uses HMAC SHA256
 * - Never trusts client for payment confirmation
 */

const crypto = require('crypto');
const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const Payment = require('../models/Payment.model');
const Device = require('../models/Device.model');
const TokenWallet = require('../models/TokenWallet.model');
const TokenTransaction = require('../models/TokenTransaction.model');
const Token = require('../models/Token.model');
const AuditService = require('../services/audit.service');
const { TOKEN_PACKAGES } = require('../config/tokenPackages');
const PaymentGatewayService = require('../services/paymentGateway.service');
const mongoose = require('mongoose');
const logger = require('../utils/logger');

/**
 * GET /api/v1/payments
 * List payments. Admin sees all, agent sees own.
 */
const listPayments = asyncCatch(async (req, res) => {
  const { page = 1, limit = 20, status, deviceId, startDate, endDate } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { isDeleted: false };

  // Scope: agents see only their own payments
  if (req.user.role === 'agent') {
    filter.agentId = req.user._id;
  } else if (req.user.role !== 'superadmin' && req.scopedUserIds) {
    filter.agentId = { $in: req.scopedUserIds };
  }

  if (status) filter.status = status;
  if (deviceId) filter.deviceId = deviceId;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('deviceId', 'deviceId imei customerName deviceModel')
      .populate('agentId', 'fullName email')
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return responseHandler.success(res, {
    message: 'Payments retrieved successfully',
    data: payments,
    meta: {
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.max(1, Math.ceil(total / parseInt(limit))),
      },
    },
  });
});

/**
 * POST /api/v1/payments
 * Record a new payment.
 */
const createPayment = asyncCatch(async (req, res) => {
  const { deviceId, amount, paymentMethod, note, receiptNumber } = req.body;

  // Verify device exists
  const device = await Device.findById(deviceId).lean();
  if (!device) {
    return responseHandler.error(res, {
      message: 'Device not found',
      statusCode: 404,
      errorCode: 'DEVICE_NOT_FOUND',
    });
  }

  // Scope check: ensure the assigned agent of the device is within the caller's hierarchy branch
  const { isInScope } = require('../middleware/scope.middleware');
  if (req.user.role !== 'superadmin') {
    if (!device.assignedAgent || !isInScope(device.assignedAgent, req.scopedUserIds)) {
      return responseHandler.error(res, {
        message: 'Access denied. Device assigned agent is outside your hierarchy branch.',
        statusCode: 403,
        errorCode: 'AUTH_OUTSIDE_SCOPE',
      });
    }
  }

  // Agents can only record payments for devices assigned to them
  if (req.user.role === 'agent') {
    if (device.assignedAgent.toString() !== req.user._id.toString()) {
      return responseHandler.error(res, {
        message: 'You can only record payments for your own devices',
        statusCode: 403,
        errorCode: 'AUTH_OUTSIDE_SCOPE',
      });
    }
  }

  // Check receipt number uniqueness for this agent
  if (receiptNumber && receiptNumber.trim()) {
    const existing = await Payment.findOne({
      agentId: req.user._id,
      receiptNumber: receiptNumber.trim(),
      isDeleted: false,
    }).lean();
    if (existing) {
      return responseHandler.error(res, {
        message: 'A payment with this receipt number already exists',
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
      });
    }
  }

  // Set status based on payment method
  const paymentStatus = (paymentMethod === 'cash' || paymentMethod === 'bank_transfer')
    ? 'completed'
    : 'pending';

  const payment = await Payment.create({
    deviceId,
    agentId: req.user._id,
    amount,
    paymentMethod,
    status: paymentStatus,
    note: note || undefined,
    receiptNumber: receiptNumber || undefined,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'PAYMENT_CREATED',
    targetType: 'payment',
    targetId: payment._id,
    req,
    success: true,
    metadata: { amount, paymentMethod, deviceId },
  });

  logger.info('Payment recorded', {
    paymentId: payment._id,
    agentId: req.user._id,
    deviceId,
    amount,
    method: paymentMethod,
  });

  // Populate for response
  const populated = await Payment.findById(payment._id)
    .populate('deviceId', 'deviceId imei customerName deviceModel')
    .populate('agentId', 'fullName email')
    .lean();

  return responseHandler.success(res, {
    message: 'Payment recorded successfully',
    data: populated,
    statusCode: 201,
  });
});

/**
 * GET /api/v1/payments/device/:deviceId
 * Get payment history for a specific device.
 */
const getDevicePayments = asyncCatch(async (req, res) => {
  const { deviceId } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  // Verify device exists
  const device = await Device.findById(deviceId).lean();
  if (!device) {
    return responseHandler.error(res, {
      message: 'Device not found',
      statusCode: 404,
      errorCode: 'DEVICE_NOT_FOUND',
    });
  }

  // Scope check for agents
  if (req.user.role === 'agent') {
    if (device.assignedAgent.toString() !== req.user._id.toString()) {
      return responseHandler.error(res, {
        message: 'Access denied',
        statusCode: 403,
        errorCode: 'AUTH_OUTSIDE_SCOPE',
      });
    }
  }

  const filter = { deviceId, isDeleted: false };

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('agentId', 'fullName email')
      .lean(),
    Payment.countDocuments(filter),
  ]);

  // Calculate total amount paid
  const totalPaid = await Payment.aggregate([
    { $match: { deviceId: new mongoose.Types.ObjectId(deviceId), status: 'completed', isDeleted: false } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);

  return responseHandler.success(res, {
    message: 'Device payments retrieved successfully',
    data: {
      payments,
      totalPaid: totalPaid.length > 0 ? totalPaid[0].total : 0,
    },
    meta: {
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.max(1, Math.ceil(total / parseInt(limit))),
      },
    },
  });
});

/**
 * GET /api/v1/payments/stats
 * Get payment statistics for the current user.
 */
const getPaymentStats = asyncCatch(async (req, res) => {
  const agentFilter = {};
  if (req.user.role === 'agent') {
    agentFilter.agentId = req.user._id;
  } else if (req.user.role !== 'superadmin' && req.scopedUserIds) {
    agentFilter.agentId = { $in: req.scopedUserIds };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [totalResult, todayResult, monthResult, pendingCount, completedCount] = await Promise.all([
    Payment.aggregate([
      { $match: { ...agentFilter, status: 'completed', isDeleted: false } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...agentFilter,
          status: 'completed',
          isDeleted: false,
          createdAt: { $gte: todayStart },
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      {
        $match: {
          ...agentFilter,
          status: 'completed',
          isDeleted: false,
          createdAt: { $gte: monthStart },
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Payment.countDocuments({ ...agentFilter, status: 'pending', isDeleted: false }),
    Payment.countDocuments({ ...agentFilter, status: 'completed', isDeleted: false }),
  ]);

  return responseHandler.success(res, {
    message: 'Payment stats retrieved successfully',
    data: {
      totalCollected: totalResult.length > 0 ? totalResult[0].total : 0,
      todayCollected: todayResult.length > 0 ? todayResult[0].total : 0,
      thisMonthCollected: monthResult.length > 0 ? monthResult[0].total : 0,
      pendingCount,
      completedCount,
    },
  });
});

/**
 * Calculate the expected token quantity from paid amount in INR based on pricing tiers.
 * Tiers:
 * >= 100 tokens: 7 INR/token (min 700 INR)
 * 50-99 tokens: 8 INR/token (400-792 INR)
 * 10-49 tokens: 9 INR/token (90-441 INR)
 * 1-9 tokens: 10 INR/token (10-90 INR)
 */
const calculateTokensFromAmount = (amountInInr) => {
  if (!Number.isFinite(amountInInr) || amountInInr <= 0) return 0;
  
  if (amountInInr >= 700 && amountInInr % 7 === 0) {
    const qty = amountInInr / 7;
    if (qty >= 100) return qty;
  }
  
  if (amountInInr >= 400 && amountInInr <= 792 && amountInInr % 8 === 0) {
    const qty = amountInInr / 8;
    if (qty >= 50 && qty <= 99) return qty;
  }
  
  if (amountInInr >= 90 && amountInInr <= 441 && amountInInr % 9 === 0) {
    const qty = amountInInr / 9;
    if (qty >= 10 && qty <= 49) return qty;
  }
  
  if (amountInInr >= 10 && amountInInr <= 90 && amountInInr % 10 === 0) {
    const qty = amountInInr / 10;
    if (qty >= 1 && qty <= 9) return qty;
  }
  
  return 0;
};

const createRazorpayOrder = asyncCatch(async (req, res) => {
  const { packageId } = req.body;

  if (!packageId) {
    return responseHandler.error(res, {
      message: 'Package ID is required',
      statusCode: 400,
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const pkg = TOKEN_PACKAGES[packageId];
  if (!pkg) {
    return responseHandler.error(res, {
      message: 'Invalid Package ID',
      statusCode: 400,
      errorCode: 'INVALID_PACKAGE_ID',
    });
  }

  const tokenAmount = pkg.tokens;
  const totalAmount = pkg.totalAmount;
  const amountInPaise = totalAmount * 100;

  try {
    const order = await PaymentGatewayService.createOrder({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `token_${req.user._id}_${Date.now()}`,
      notes: {
        agentId: req.user._id.toString(),
        packageId,
        tokenAmount: tokenAmount.toString(),
      },
    });

    // Record the pending payment order
    await Payment.create({
      agentId: req.user._id,
      amount: totalAmount,
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: order.id,
      packageId,
    });

    logger.info('Razorpay order created', {
      orderId: order.id,
      agentId: req.user._id,
      tokenAmount,
      amount: totalAmount,
    });

    const keyId = process.env.RAZORPAY_KEY_ID;
    return responseHandler.success(res, {
      message: 'Razorpay order created successfully',
      data: {
        orderId: order.id,
        amount: amountInPaise,
        currency: 'INR',
        keyId: keyId,
        tokenAmount,
        pricePerToken: pkg.pricePerToken,
        totalAmount,
      },
      statusCode: 201,
    });
  } catch (err) {
    logger.error('Razorpay order creation failed', {
      error: err.message,
      agentId: req.user._id,
    });

    return responseHandler.error(res, {
      message: 'Failed to create payment order: ' + err.message,
      statusCode: 500,
      errorCode: 'RAZORPAY_ORDER_FAILED',
    });
  }
});

/**
 * POST /api/v1/payments/razorpay/verify
 * Verify Razorpay payment and credit tokens.
 * Uses HMAC SHA256: HMAC(orderId + "|" + paymentId, secret)
 */
const verifyRazorpayPayment = asyncCatch(async (req, res) => {
  const { orderId, paymentId, signature } = req.body;

  // 1. Verify signature
  let isSignatureValid = false;
  try {
    isSignatureValid = PaymentGatewayService.verifySignature({ orderId, paymentId, signature });
  } catch (err) {
    logger.error('Signature verification function failed', { error: err.message });
  }

  if (!isSignatureValid) {
    logger.warn('Razorpay signature verification failed', {
      agentId: req.user._id,
      orderId,
      paymentId,
    });

    AuditService.log({
      performedBy: req.user._id,
      action: 'RAZORPAY_VERIFY_FAILED',
      targetType: 'token',
      req,
      success: false,
      metadata: { orderId, paymentId, reason: 'Invalid signature' },
    });

    return responseHandler.error(res, {
      message: 'Payment verification failed. Invalid signature.',
      statusCode: 400,
      errorCode: 'RAZORPAY_SIGNATURE_INVALID',
    });
  }

  // 2. Fetch expected order details from DB
  const pendingPayment = await Payment.findOne({
    razorpayOrderId: orderId,
    isDeleted: false,
  });

  if (!pendingPayment) {
    return responseHandler.error(res, {
      message: 'Payment order not found.',
      statusCode: 400,
      errorCode: 'PAYMENT_ORDER_NOT_FOUND',
    });
  }

  // Idempotency check for already completed order
  if (pendingPayment.status === 'completed') {
    // Check BOLA: must belong to the same agent!
    if (pendingPayment.agentId.toString() !== req.user._id.toString()) {
      return responseHandler.error(res, {
        message: 'Access denied. Payment belongs to another agent.',
        statusCode: 403,
        errorCode: 'AUTH_INSUFFICIENT_ROLE',
      });
    }
    
    // Resolve token quantity from package configs or calculation
    let calculatedTokens = 0;
    if (pendingPayment.packageId && TOKEN_PACKAGES[pendingPayment.packageId]) {
      calculatedTokens = TOKEN_PACKAGES[pendingPayment.packageId].tokens;
    } else {
      calculatedTokens = calculateTokensFromAmount(pendingPayment.amount);
    }
    
    logger.info('Razorpay payment already processed (idempotent path)', {
      orderId,
      paymentId,
    });
    return responseHandler.success(res, {
      message: 'Payment already processed and verified.',
      data: {
        tokenAmount: calculatedTokens,
        alreadyProcessed: true,
        orderId,
        paymentId,
      },
    });
  }

  // BOLA check: ensure pending payment belongs to the calling agent
  if (pendingPayment.agentId.toString() !== req.user._id.toString()) {
    return responseHandler.error(res, {
      message: 'Access denied. Payment order belongs to another agent.',
      statusCode: 403,
      errorCode: 'AUTH_OUTSIDE_SCOPE',
    });
  }

  // 3. Fetch Order & Payment from gateway service
  let orderDetails, paymentDetails;
  try {
    orderDetails = await PaymentGatewayService.fetchOrder(orderId);
    paymentDetails = await PaymentGatewayService.fetchPayment(paymentId);
  } catch (err) {
    logger.error('Razorpay order fetch failed', { error: err.message, orderId });
    return responseHandler.error(res, {
      message: 'Failed to retrieve details from payment gateway.',
      statusCode: 400,
      errorCode: 'RAZORPAY_FETCH_FAILED',
    });
  }

  // 4. Verify gateway values against local expectations
  if (orderDetails.currency !== 'INR' || paymentDetails.currency !== 'INR') {
    return responseHandler.error(res, {
      message: 'Invalid payment currency. Only INR is supported.',
      statusCode: 400,
      errorCode: 'RAZORPAY_INVALID_CURRENCY',
    });
  }

  const orderAmount = orderDetails.amount / 100;
  const paymentAmount = paymentDetails.amount / 100;

  if (orderAmount !== pendingPayment.amount || paymentAmount !== pendingPayment.amount) {
    return responseHandler.error(res, {
      message: 'Payment verification failed. Amount mismatch.',
      statusCode: 400,
      errorCode: 'PAYMENT_AMOUNT_MISMATCH',
    });
  }

  // Verify payment status is strictly captured
  if (paymentDetails.status !== 'captured') {
    return responseHandler.error(res, {
      message: `Payment verification failed. Status is ${paymentDetails.status}.`,
      statusCode: 400,
      errorCode: 'PAYMENT_STATUS_INVALID',
    });
  }

  let serverCalculatedTokens = 0;
  if (pendingPayment.packageId && TOKEN_PACKAGES[pendingPayment.packageId]) {
    serverCalculatedTokens = TOKEN_PACKAGES[pendingPayment.packageId].tokens;
  } else {
    serverCalculatedTokens = calculateTokensFromAmount(pendingPayment.amount);
  }

  if (serverCalculatedTokens <= 0) {
    return responseHandler.error(res, {
      message: 'Invalid payment amount. No matching pricing tier found.',
      statusCode: 400,
      errorCode: 'INVALID_PAYMENT_AMOUNT',
    });
  }

  // 5. Execute atomic database changes in a transaction session
  const session = await mongoose.startSession();
  let newBalance = 0;

  try {
    await session.withTransaction(async () => {
      // Transition pending to completed atomically
      const paymentRecord = await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId, status: 'pending' },
        {
          $set: {
            status: 'completed',
            razorpayPaymentId: paymentId,
            razorpaySignature: signature,
          }
        },
        { new: true, session }
      );

      if (!paymentRecord) {
        throw new Error('Payment already completed or concurrent update occurred.');
      }

      // Credit wallet balance
      const wallet = await TokenWallet.findOneAndUpdate(
        { userId: req.user._id },
        {
          $inc: { balance: serverCalculatedTokens },
          $setOnInsert: { userId: req.user._id },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true, session }
      );
      newBalance = wallet.balance;

      // Mint individual Token documents for licensing alignment
      const tokensToCreate = [];
      for (let i = 0; i < serverCalculatedTokens; i++) {
        tokensToCreate.push({
          tokenCode: crypto.randomUUID(),
          issuedTo: req.user._id,
          issuedBy: req.user._id,
          status: 'available',
          purchasePrice: pendingPayment.amount / serverCalculatedTokens,
        });
      }
      await Token.create(tokensToCreate, { session, ordered: true });

      // Create transaction log record
      await TokenTransaction.create(
        [
          {
            sender: null,
            receiver: req.user._id,
            amount: serverCalculatedTokens,
            note: `Razorpay purchase (Order: ${orderId})`,
            type: 'SYSTEM_ALLOCATION',
          },
        ],
        { session, ordered: true }
      );
    });
  } catch (err) {
    if (err.code === 11000) {
      logger.warn('Duplicate payment signature / replay blocked at DB constraint level', {
        orderId,
        paymentId,
      });
      return responseHandler.error(res, {
        message: 'Payment has already been processed.',
        statusCode: 409,
        errorCode: 'PAYMENT_ALREADY_PROCESSED',
      });
    }

    if (err.message.includes('Transaction numbers are only allowed') || err.code === 20 || err.message.includes('replica set')) {
      logger.error('MongoDB standalone node detected. Transactions are unsupported.', {
        error: err.message,
      });
      return responseHandler.error(res, {
        message: 'Database transactions are not supported by the current MongoDB deployment. A replica set is required for payment and token transactions.',
        statusCode: 500,
        errorCode: 'MONGODB_TRANSACTION_UNSUPPORTED',
      });
    }

    throw err;
  } finally {
    await session.endSession();
  }

  logger.info('Razorpay payment verified and tokens credited', {
    agentId: req.user._id,
    orderId,
    paymentId,
    tokenAmount: serverCalculatedTokens,
    newBalance,
  });

  AuditService.log({
    performedBy: req.user._id,
    action: 'RAZORPAY_PURCHASE_SUCCESS',
    targetType: 'token',
    req,
    success: true,
    metadata: { orderId, paymentId, tokenAmount: serverCalculatedTokens, newBalance },
  });

  return responseHandler.success(res, {
    message: 'Payment verified and tokens credited successfully',
    data: {
      tokenAmount: serverCalculatedTokens,
      newBalance,
      orderId,
      paymentId,
    },
  });
});

module.exports = {
  listPayments,
  createPayment,
  getDevicePayments,
  getPaymentStats,
  createRazorpayOrder,
  verifyRazorpayPayment,
};
