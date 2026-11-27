/**
 * Settings Controller - System Settings API Handlers
 *
 * Handles retrieving and saving global configuration parameters.
 * Save requests require SuperAdmin role privileges.
 */

const Settings = require('../models/Settings.model');
const responseHandler = require('../utils/responseHandler');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const asyncCatch = require('../utils/asyncCatch');

/**
 * GET /api/v1/settings
 * Loads all system settings with default fallbacks.
 */
const getSettings = asyncCatch(async (req, res) => {
  const allSettings = await Settings.find({});
  const data = {
    systemName: 'Saheb SecureLock Command',
    timezone: 'Asia/Karachi',
    sessionTimeout: '4hr',
    'notifications.deviceOffline': true,
    'notifications.deviceLocked': true,
    'notifications.deviceUnlocked': false,
    'notifications.newEnrollment': true,
    'notifications.simChange': true,
  };

  for (const doc of allSettings) {
    data[doc.key] = doc.value;
  }

  return responseHandler.success(res, {
    message: 'Settings retrieved successfully',
    data,
  });
});

/**
 * POST /api/v1/settings
 * Saves system settings (SuperAdmin role required).
 */
const updateSettings = asyncCatch(async (req, res) => {
  if (req.user.role !== 'superadmin') {
    throw new AppError(
      'You are not authorized to update system settings.',
      403,
      ERROR_CODES.AUTH_INSUFFICIENT_ROLE
    );
  }

  const updates = req.body;
  const allowedKeys = [
    'systemName',
    'timezone',
    'sessionTimeout',
    'notifications.deviceOffline',
    'notifications.deviceLocked',
    'notifications.deviceUnlocked',
    'notifications.newEnrollment',
    'notifications.simChange',
  ];

  for (const key of Object.keys(updates)) {
    if (allowedKeys.includes(key)) {
      await Settings.findOneAndUpdate(
        { key },
        { value: updates[key] },
        { upsert: true, new: true }
      );
    }
  }

  return responseHandler.success(res, {
    message: 'Settings updated successfully',
  });
});

module.exports = {
  getSettings,
  updateSettings,
};
