/**
 * Settings Validators - Input Validation for System Settings Endpoints
 *
 * Uses express-validator to sanitize and constrain settings request bodies.
 */

const { body } = require('express-validator');

const updateSettingsValidator = [
  body('systemName')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('System name must be between 1 and 100 characters'),
  body('timezone')
    .optional()
    .isString()
    .trim()
    .isIn(['Asia/Karachi', 'UTC', 'Asia/Dubai', 'Asia/Kolkata', 'America/New_York', 'Europe/London'])
    .withMessage('Invalid timezone'),
  body('sessionTimeout')
    .optional()
    .isString()
    .trim()
    .isIn(['30m', '1hr', '4hr', '8hr'])
    .withMessage('Invalid session timeout duration'),
  body('["notifications.deviceOffline"]')
    .optional()
    .isBoolean()
    .withMessage('deviceOffline notification preference must be a boolean'),
  body('["notifications.deviceLocked"]')
    .optional()
    .isBoolean()
    .withMessage('deviceLocked notification preference must be a boolean'),
  body('["notifications.deviceUnlocked"]')
    .optional()
    .isBoolean()
    .withMessage('deviceUnlocked notification preference must be a boolean'),
  body('["notifications.newEnrollment"]')
    .optional()
    .isBoolean()
    .withMessage('newEnrollment notification preference must be a boolean'),
  body('["notifications.simChange"]')
    .optional()
    .isBoolean()
    .withMessage('simChange notification preference must be a boolean'),
];

module.exports = {
  updateSettingsValidator,
};
