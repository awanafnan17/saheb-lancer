/**
 * Payment Routes
 *
 * GET  /api/v1/payments               - List payments
 * POST /api/v1/payments               - Create payment
 * GET  /api/v1/payments/stats          - Payment stats
 * GET  /api/v1/payments/device/:deviceId - Device payments
 * POST /api/v1/payments/razorpay/order   - Create Razorpay order
 * POST /api/v1/payments/razorpay/verify  - Verify Razorpay payment
 *
 * Security:
 * - All routes require valid JWT via requireAuth
 * - Razorpay routes have additional rate limiting
 * - Agent scope enforced in controllers
 */

const { Router } = require('express');
const paymentController = require('../controllers/payment.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { enforceScope } = require('../middleware/scope.middleware');
const validate = require('../middleware/validate.middleware');
const {
  createPaymentValidator,
  razorpayOrderValidator,
  razorpayVerifyValidator,
  listPaymentsValidator,
  devicePaymentsValidator,
} = require('../validators/payment.validator');
const rateLimit = require('express-rate-limit');

const router = Router();

// All payment routes require authentication
router.use(requireAuth);

// Rate limiter for Razorpay endpoints (10 per minute per user)
const razorpayLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.user._id.toString(),
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
    errorCode: 'RATE_LIMIT_EXCEEDED',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiter for payment creation (10 per minute per user)
const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.user._id.toString(),
  message: {
    success: false,
    message: 'Too many payment requests. Please try again later.',
    errorCode: 'RATE_LIMIT_EXCEEDED',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// GET /payments - list payments
router.get(
  '/',
  enforceScope,
  listPaymentsValidator,
  validate,
  paymentController.listPayments
);

// GET /payments/stats - payment stats (must come before /:id routes)
router.get(
  '/stats',
  enforceScope,
  paymentController.getPaymentStats
);

// POST /payments - create payment
router.post(
  '/',
  paymentLimiter,
  enforceScope,
  createPaymentValidator,
  validate,
  paymentController.createPayment
);

// GET /payments/device/:deviceId - device payment history
router.get(
  '/device/:deviceId',
  devicePaymentsValidator,
  validate,
  paymentController.getDevicePayments
);

// POST /payments/razorpay/order - create Razorpay order
router.post(
  '/razorpay/order',
  razorpayLimiter,
  razorpayOrderValidator,
  validate,
  paymentController.createRazorpayOrder
);

// POST /payments/razorpay/verify - verify Razorpay payment
router.post(
  '/razorpay/verify',
  razorpayLimiter,
  razorpayVerifyValidator,
  validate,
  paymentController.verifyRazorpayPayment
);

module.exports = router;
