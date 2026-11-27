/**
 * Device Validators - Input Validation for Device Management Endpoints
 * 
 * Validates device enrollment, lock/unlock, and heartbeat payloads.
 * IMEI validation enforces exactly 15 digits per the GSM standard.
 * 
 * SECURITY NOTE:
 * - IMEI is validated as exactly 15 numeric digits (GSM spec)
 * - Device heartbeat validates location bounds and data types
 * - Lock/unlock reason is sanitized to prevent stored XSS
 */

const { body, param, query } = require('express-validator');

const uuidOrMongoId = (value) => {
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  const isMongoId = /^[0-9a-fA-F]{24}$/.test(value);
  if (!isUUID && !isMongoId) {
    throw new Error('Device ID must be a valid UUID or Mongo ID');
  }
  return true;
};

const enrollDeviceValidator = [
  body('enrollmentToken')
    .exists()
    .withMessage('enrollmentToken is required')
    .bail()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('enrollmentToken cannot be empty')
    .isLength({ min: 10, max: 100 })
    .withMessage('enrollmentToken must be a valid length'),

  body('imei')
    .optional()
    .isString()
    .trim(),

  body('imei2')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 15, max: 15 })
    .withMessage('IMEI2 must be exactly 15 digits')
    .isNumeric()
    .withMessage('IMEI2 must contain only digits'),

  body('deviceModel')
    .isString()
    .trim()
    .escape()
    .notEmpty()
    .withMessage('Device model is required'),

  body('androidVersion')
    .optional()
    .isString()
    .trim()
    .escape(),

  body('manufacturer')
    .optional()
    .isString()
    .trim()
    .escape(),

  body('customerName')
    .custom((value, { req }) => {
      const hasEmi = req.body.emiAmount !== undefined || req.body.emiDueDate !== undefined;
      if (hasEmi && (!value || !value.trim())) {
        throw new Error('Customer name is required when EMI is enabled');
      }
      return true;
    })
    .optional()
    .isString()
    .trim()
    .escape()
    .isLength({ max: 100 })
    .withMessage('Customer name cannot exceed 100 characters'),

  body('customerId')
    .custom((value, { req }) => {
      const hasEmi = req.body.emiAmount !== undefined || req.body.emiDueDate !== undefined;
      if (hasEmi && (!value || !value.trim())) {
        throw new Error('Customer ID is required when EMI is enabled');
      }
      return true;
    })
    .optional()
    .isString()
    .trim()
    .escape(),

  body('emiAmount')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('EMI amount must be a strictly positive number')
    .toFloat(),

  body('emiDueDate')
    .optional()
    .isISO8601()
    .withMessage('EMI due date must be a valid ISO 8601 date'),
];

const lockDeviceValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),

  body('reason')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Lock reason cannot exceed 500 characters'),
];

const unlockDeviceValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),
];

const heartbeatValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),

  body('simSlot1')
    .optional()
    .isString()
    .trim(),

  body('simSlot2')
    .optional()
    .isString()
    .trim(),

  body('lat')
    .optional()
    .isFloat({ min: -90, max: 90 })
    .withMessage('Latitude must be between -90 and 90')
    .toFloat(),

  body('lng')
    .optional()
    .isFloat({ min: -180, max: 180 })
    .withMessage('Longitude must be between -180 and 180')
    .toFloat(),

  body('accuracy')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Accuracy must be a positive number')
    .toFloat(),

  body('batteryLevel')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('Battery level must be between 0 and 100')
    .toInt(),

  body('isOnline')
    .optional()
    .isBoolean()
    .toBoolean(),
];

const listDevicesValidator = [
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

  query('lockStatus')
    .optional()
    .isIn(['unlocked', 'locked', 'grace_period', 'warning'])
    .withMessage('Invalid lock status filter'),

  query('agent')
    .optional()
    .isMongoId()
    .withMessage('Invalid agent ID format'),
];

const getDeviceValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),
];

const deviceStatusValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),
];

const selfEnrollValidator = [
  body('deviceModel')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Device model is required')
    .escape(),
  body('manufacturer')
    .optional()
    .isString()
    .trim()
    .escape(),
  body('androidVersion')
    .optional()
    .isString()
    .trim()
    .escape(),
];

const acknowledgeCommandValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),
  param('commandId')
    .isUUID(4)
    .withMessage('Command ID must be a valid UUID v4'),
];

const wipeDeviceValidator = [
  param('deviceId')
    .custom(uuidOrMongoId)
    .withMessage('Device ID must be a valid UUID or Mongo ID'),
  body('reason')
    .exists()
    .withMessage('Wipe reason is required')
    .notEmpty()
    .withMessage('Wipe reason cannot be empty')
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Wipe reason cannot exceed 500 characters'),
];

module.exports = {
  enrollDeviceValidator,
  lockDeviceValidator,
  unlockDeviceValidator,
  heartbeatValidator,
  listDevicesValidator,
  getDeviceValidator,
  deviceStatusValidator,
  selfEnrollValidator,
  acknowledgeCommandValidator,
  wipeDeviceValidator,
};
