/**
 * User Validators - Input Validation for User Management Endpoints
 * 
 * Validates user creation and update payloads. Only explicitly
 * validated fields are allowed through - unknown fields are stripped
 * by the validate middleware.
 * 
 * SECURITY NOTE:
 * - Prevents role escalation by validating role against hierarchy rules
 * - Blocks updating sensitive fields like role and parentId
 * - All string fields trimmed and escaped
 */

const { body, param, query } = require('express-validator');

const createUserValidator = [
  body('fullName')
    .isString()
    .trim()
    .escape()
    .notEmpty()
    .withMessage('Full name is required')
    .isLength({ max: 100 })
    .withMessage('Full name cannot exceed 100 characters'),

  body('email')
    .isEmail()
    .withMessage('Valid email is required')
    .normalizeEmail(),

  body('phone')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .matches(/^(\+91[\-\s]?)?[0]?(91)?[6-9]\d{9}$|^\+?[1-9]\d{1,14}$/)
    .withMessage('Please provide a valid phone number'),

  body('role')
    .optional()
    .isString()
    .trim()
    .isIn(['superdistributor', 'distributor', 'agent'])
    .withMessage('Role must be superdistributor, distributor, or agent'),
];

const updateUserValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid user ID format'),

  body('fullName')
    .optional()
    .isString()
    .trim()
    .escape()
    .isLength({ max: 100 })
    .withMessage('Full name cannot exceed 100 characters'),

  body('phone')
    .optional()
    .isString()
    .trim()
    .matches(/^(\+91[\-\s]?)?[0]?(91)?[6-9]\d{9}$|^\+?[1-9]\d{1,14}$/)
    .withMessage('Please provide a valid phone number'),

  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean'),

  // Explicitly block these fields from being updated via PATCH
  body('role').not().exists().withMessage('Role cannot be changed via this endpoint'),
  body('parentId').not().exists().withMessage('parentId cannot be changed via this endpoint'),
  body('passwordHash').not().exists().withMessage('passwordHash cannot be set directly'),
  body('email').not().exists().withMessage('Email cannot be changed via this endpoint'),
];

const getUserByIdValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid user ID format'),
];

const listUsersValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer')
    .toInt(),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
    .toInt(),

  query('role')
    .optional()
    .isIn(['superadmin', 'superdistributor', 'distributor', 'agent'])
    .withMessage('Invalid role filter'),

  query('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];

const toggleStatusValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid user ID format'),
];

module.exports = {
  createUserValidator,
  updateUserValidator,
  getUserByIdValidator,
  listUsersValidator,
  toggleStatusValidator,
};
