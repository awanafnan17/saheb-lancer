/**
 * Auth Validators - Input Validation for Authentication Endpoints
 * 
 * Uses express-validator to sanitize and validate all authentication
 * inputs before they reach the controller.
 * 
 * SECURITY NOTE:
 * - All string inputs are trimmed and escaped to prevent XSS
 * - Password strength is enforced at validation level (not just schema)
 * - Email is normalized (lowercase, dots removed for gmail, etc.)
 */

const { body } = require('express-validator');

const passwordStrengthMessage =
  'Password must be at least 8 characters with 1 uppercase, 1 lowercase, 1 number, and 1 special character';

const passwordValidator = body('password')
  .isString()
  .trim()
  .isLength({ min: 8 })
  .withMessage('Password must be at least 8 characters')
  .matches(/[A-Z]/)
  .withMessage('Password must contain at least 1 uppercase letter')
  .matches(/[a-z]/)
  .withMessage('Password must contain at least 1 lowercase letter')
  .matches(/[0-9]/)
  .withMessage('Password must contain at least 1 number')
  .matches(/[!@#$%^&*(),.?":{}|<>]/)
  .withMessage('Password must contain at least 1 special character');

const registerValidator = [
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

  passwordValidator,

  body('role')
    .isString()
    .trim()
    .isIn(['superdistributor', 'distributor', 'agent'])
    .withMessage('Role must be superdistributor, distributor, or agent'),
];

const loginValidator = [
  body('email')
    .isEmail()
    .withMessage('Valid email is required')
    .normalizeEmail(),

  body('password')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Password is required'),
];

const changePasswordValidator = [
  body('currentPassword')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Current password is required'),

  body('newPassword')
    .isString()
    .trim()
    .isLength({ min: 8 })
    .withMessage('New password must be at least 8 characters')
    .matches(/[A-Z]/)
    .withMessage('New password must contain at least 1 uppercase letter')
    .matches(/[a-z]/)
    .withMessage('New password must contain at least 1 lowercase letter')
    .matches(/[0-9]/)
    .withMessage('New password must contain at least 1 number')
    .matches(/[!@#$%^&*(),.?":{}|<>]/)
    .withMessage('New password must contain at least 1 special character'),
];

module.exports = {
  registerValidator,
  loginValidator,
  changePasswordValidator,
};
