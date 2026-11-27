/**
 * Token Validators - Input Validation for Wallet Endpoints
 *
 * Uses express-validator to sanitize and constrain query and body
 * payloads. The validate middleware strips any unlisted body fields
 * so mass-assignment attacks cannot set unexpected properties.
 *
 * SECURITY NOTE:
 * - receiverId must be a valid Mongo ObjectId
 * - amount is coerced to an integer and bounded to a safe upper limit
 * - note is trimmed and escaped to defuse stored XSS in admin views
 */

const { body, query } = require('express-validator');

const MAX_TRANSFER_AMOUNT = 1_000_000;

const listTransactionsValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100')
    .toInt(),
];

const transferValidator = [
  body('receiverId')
    .exists()
    .withMessage('receiverId is required')
    .bail()
    .isMongoId()
    .withMessage('receiverId must be a valid user id'),

  body('amount')
    .exists()
    .withMessage('amount is required')
    .bail()
    .isInt({ min: 1, max: MAX_TRANSFER_AMOUNT })
    .withMessage(`amount must be an integer between 1 and ${MAX_TRANSFER_AMOUNT}`)
    .toInt(),

  body('note')
    .optional()
    .isString()
    .trim()
    .escape()
    .isLength({ max: 500 })
    .withMessage('note cannot exceed 500 characters'),
];

const allocateLicenseValidator = [
  body('customerName')
    .exists()
    .withMessage('customerName is required')
    .bail()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('customerName cannot be empty')
    .isLength({ max: 100 })
    .withMessage('customerName cannot exceed 100 characters'),

  body('customerId')
    .exists()
    .withMessage('customerId is required')
    .bail()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('customerId cannot be empty')
    .isLength({ max: 100 })
    .withMessage('customerId cannot exceed 100 characters'),

  body('emiAmount')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('emiAmount must be a strictly positive number')
    .toFloat(),

  body('emiDueDate')
    .optional()
    .isISO8601()
    .withMessage('emiDueDate must be a valid ISO 8601 date'),
];

module.exports = {
  listTransactionsValidator,
  transferValidator,
  allocateLicenseValidator,
};
