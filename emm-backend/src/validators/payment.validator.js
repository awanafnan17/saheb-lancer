/**
 * Payment Validator
 *
 * Input validation for payment endpoints using express-validator.
 * Validates payment creation, Razorpay order, and verification requests.
 */

const { body, param, query } = require('express-validator');

const createPaymentValidator = [
  body('deviceId')
    .notEmpty()
    .withMessage('Device ID is required')
    .isMongoId()
    .withMessage('Device ID must be a valid ID'),
  body('amount')
    .notEmpty()
    .withMessage('Amount is required')
    .isFloat({ min: 1 })
    .withMessage('Amount must be a positive number (min 1)'),
  body('paymentMethod')
    .notEmpty()
    .withMessage('Payment method is required')
    .isIn(['cash', 'razorpay', 'bank_transfer'])
    .withMessage('Payment method must be cash, razorpay, or bank_transfer'),
  body('note')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Note cannot exceed 500 characters'),
  body('receiptNumber')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Receipt number cannot exceed 100 characters'),
];

const razorpayOrderValidator = [
  body('packageId')
    .notEmpty()
    .withMessage('Package ID is required')
    .isString()
    .trim()
    .isIn(['package_small', 'package_medium', 'package_large', 'package_custom_90'])
    .withMessage('Invalid Package ID'),
  body('currency')
    .optional()
    .isString()
    .isIn(['INR'])
    .withMessage('Currency must be INR'),
];

const razorpayVerifyValidator = [
  body('orderId')
    .notEmpty()
    .withMessage('Order ID is required')
    .trim(),
  body('paymentId')
    .notEmpty()
    .withMessage('Payment ID is required')
    .trim(),
  body('signature')
    .notEmpty()
    .withMessage('Signature is required')
    .trim(),
  body('currency')
    .optional()
    .isString()
    .isIn(['INR'])
    .withMessage('Currency must be INR'),
];

const listPaymentsValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
  query('status')
    .optional()
    .isIn(['pending', 'completed', 'failed'])
    .withMessage('Status must be pending, completed, or failed'),
  query('deviceId')
    .optional()
    .isMongoId()
    .withMessage('Device ID must be a valid ID'),
];

const devicePaymentsValidator = [
  param('deviceId')
    .notEmpty()
    .withMessage('Device ID is required')
    .isMongoId()
    .withMessage('Device ID must be a valid ID'),
];

module.exports = {
  createPaymentValidator,
  razorpayOrderValidator,
  razorpayVerifyValidator,
  listPaymentsValidator,
  devicePaymentsValidator,
};
