/**
 * Device Controller - Device Management API Handlers
 * 
 * Handles device enrollment, lock/unlock, heartbeat, and status endpoints.
 * 
 * Two authentication modes:
 * - User JWT: enrollment, lock/unlock, list/get device
 * - Device Auth: heartbeat, status (uses deviceId + secret)
 * 
 * SECURITY NOTE:
 * - rawSecret is returned in enrollment response ONCE, never again
 * - Device heartbeat uses separate auth (not user JWT)
 * - All state-changing operations emit Socket.io events
 */

const mongoose = require('mongoose');
const asyncCatch = require('../utils/asyncCatch');
const responseHandler = require('../utils/responseHandler');
const DeviceService = require('../services/device.service');
const AuditService = require('../services/audit.service');
const logger = require('../utils/logger');
const { isInScope } = require('../middleware/scope.middleware');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const Device = require('../models/Device.model');

/**
 * Resolve a device from the :deviceId route param.
 * Accepts either the schema's `deviceId` UUID or the Mongo `_id`.
 * Returns null when neither lookup matches.
 */
const findDeviceByParam = async (param) => {
  if (!param || param === 'undefined' || param.trim() === '') {
    throw new AppError('Device ID must be a valid UUID or Mongo ID', 400, 'VALIDATION_ERROR');
  }
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(param);
  const isMongoId = /^[0-9a-fA-F]{24}$/.test(param);
  if (!isUUID && !isMongoId) {
    throw new AppError('Device ID must be a valid UUID or Mongo ID', 400, 'VALIDATION_ERROR');
  }

  let device = await Device.findOne({ deviceId: param });
  if (!device && mongoose.Types.ObjectId.isValid(param)) {
    device = await Device.findById(param);
  }
  return device;
};

// A device is "online" if its last heartbeat is within this window.
// Heartbeat interval default is 5 min - allow 2× before calling it offline.
const ONLINE_WINDOW_MS =
  (parseInt(process.env.DEVICE_HEARTBEAT_INTERVAL_MS, 10) || 5 * 60 * 1000) * 2;

/**
 * POST /api/v1/devices/enroll
 * Agent enrolls a new device (consumes 1 token).
 */
const enrollDevice = asyncCatch(async (req, res) => {
  const {
    enrollmentToken,
    imei, imei2, deviceModel, androidVersion, manufacturer,
    customerName, customerId, emiAmount, emiDueDate,
  } = req.body;

  let result;
  try {
    result = await DeviceService.enrollDevice({
      enrollmentToken,
      imei,
      imei2,
      deviceModel,
      androidVersion,
      manufacturer,
      customerName,
      customerId,
      emiAmount,
      emiDueDate,
    });
  } catch (err) {
    logger.error('Enrollment controller failed', { error: err.message, stack: err.stack });
    if (err.statusCode === 409) {
      throw err;
    }
    throw new AppError(
      'Invalid enrollment token or credentials.',
      400,
      'ENROLLMENT_FAILED'
    );
  }

  // Audit log
  AuditService.log({
    performedBy: result.device.assignedAgent || null,
    action: 'DEVICE_ENROLLED',
    targetType: 'device',
    targetId: result.device.id,
    req,
    success: true,
    metadata: {
      deviceId: result.deviceId,
      imei,
      customerName: result.device.customerName,
    },
  });

  // Remap to matching keys for Android/test compatibility.
  const formattedData = {
    device_id: result.deviceId,
    deviceId: result.deviceId,
    access_token: result.rawSecret,
    accessToken: result.rawSecret,
    refresh_token: null,
    refreshToken: null,
    raw_secret: result.rawSecret,
    rawSecret: result.rawSecret,
  };

  return responseHandler.success(res, {
    message: 'Device enrolled successfully',
    data: formattedData,
    statusCode: 201,
  });
});

/**
 * GET /api/v1/devices
 * List devices within scope with pagination and filters.
 */
const listDevices = asyncCatch(async (req, res) => {
  const { page, limit, lockStatus, agent } = req.query;

  const result = await DeviceService.listDevices({
    scopedUserIds: req.scopedUserIds,
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 20,
    lockStatus,
    agentId: agent,
  });

  return responseHandler.success(res, {
    message: 'Devices retrieved successfully',
    data: result.devices,
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/devices/:deviceId
 * Get full device detail (scope enforced).
 */
const getDevice = asyncCatch(async (req, res) => {
  const { deviceId } = req.params;

  const device = await DeviceService.getDevice(deviceId);

  // Scope check: ensure the device's agent is in the caller's scope
  if (!isInScope(device.assignedAgent._id || device.assignedAgent, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This device is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  return responseHandler.success(res, {
    message: 'Device retrieved successfully',
    data: device,
  });
});

/**
 * POST /api/v1/devices/:deviceId/lock
 * Lock a device (Distributor and above only).
 */
const lockDevice = asyncCatch(async (req, res) => {
  const param = req.params.deviceId;
  const reason = req.body.reason || 'Locked by admin';

  // Accept either the schema deviceId (UUID) or the Mongo _id.
  const device = await findDeviceByParam(param);
  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  if (!isInScope(device.assignedAgent._id || device.assignedAgent, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This device is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const deviceId = device.deviceId;
  const lockedDevice = await DeviceService.lockDevice(deviceId, {
    reason,
    lockedByUser: req.user,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'DEVICE_LOCKED',
    targetType: 'device',
    targetId: lockedDevice._id,
    req,
    success: true,
    metadata: { deviceId, reason },
  });

  return responseHandler.success(res, {
    message: 'Device locked successfully',
    data: {
      deviceId: lockedDevice.deviceId,
      lockStatus: lockedDevice.lockStatus,
      lockReason: lockedDevice.lockReason,
      lockedAt: lockedDevice.lockedAt,
    },
  });
});

/**
 * POST /api/v1/devices/:deviceId/unlock
 * Unlock a device (Agent and above).
 */
const unlockDevice = asyncCatch(async (req, res) => {
  const param = req.params.deviceId;

  // Accept either the schema deviceId (UUID) or the Mongo _id.
  const device = await findDeviceByParam(param);
  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  if (!isInScope(device.assignedAgent._id || device.assignedAgent, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This device is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const deviceId = device.deviceId;
  const unlockedDevice = await DeviceService.unlockDevice(deviceId, {
    unlockedByUser: req.user,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'DEVICE_UNLOCKED',
    targetType: 'device',
    targetId: unlockedDevice._id,
    req,
    success: true,
    metadata: { deviceId },
  });

  return responseHandler.success(res, {
    message: 'Device unlocked successfully',
    data: {
      deviceId: unlockedDevice.deviceId,
      lockStatus: unlockedDevice.lockStatus,
    },
  });
});

/**
 * POST /api/v1/devices/:deviceId/heartbeat
 * Device-auth only - processes heartbeat from Android app.
 */
const heartbeat = asyncCatch(async (req, res) => {
  const { simSlot1, simSlot2, lat, lng, accuracy, batteryLevel } = req.body;

  const result = await DeviceService.processHeartbeat(req.device, {
    simSlot1,
    simSlot2,
    lat,
    lng,
    accuracy,
    batteryLevel,
    ip: req.ip,
  });

  // Audit log (device-initiated)
  AuditService.log({
    performedByDevice: req.device._id,
    action: 'DEVICE_HEARTBEAT',
    targetType: 'device',
    targetId: req.device._id,
    req,
    success: true,
    metadata: { batteryLevel, isOnline: true },
  });

  return responseHandler.success(res, {
    message: 'Heartbeat received',
    data: result,
  });
});

/**
 * GET /api/v1/devices/:deviceId/status
 * Device-auth only - polling fallback for lock status.
 */
const deviceStatus = asyncCatch(async (req, res) => {
  const result = await DeviceService.getDeviceStatus(req.device);

  return responseHandler.success(res, {
    message: 'Device status retrieved',
    data: result,
  });
});

/**
 * POST /api/v1/devices/self-enroll
 * Device self-enrollment (no user JWT required).
 * Called by Android app on first launch.
 */
const selfEnroll = asyncCatch(async (req, res) => {
  if (process.env.ALLOW_SELF_ENROLLMENT !== 'true') {
    throw new AppError(
      'Self-enrollment is disabled.',
      403,
      'SELF_ENROLLMENT_DISABLED'
    );
  }

  const { manufacturer, deviceModel, androidVersion } = req.body;

  const result = await DeviceService.selfEnrollDevice({
    manufacturer,
    deviceModel,
    androidVersion,
  });

  const formattedData = {
    device_id: result.device_id || result.deviceId,
    deviceId: result.device_id || result.deviceId,
    access_token: result.access_token || result.rawSecret,
    accessToken: result.access_token || result.rawSecret,
    refresh_token: null,
    refreshToken: null,
    raw_secret: result.raw_secret || result.rawSecret,
    rawSecret: result.raw_secret || result.rawSecret,
  };

  return responseHandler.success(res, {
    message: 'Device enrolled successfully',
    data: formattedData,
    statusCode: 201,
  });
});

/**
 * POST /api/v1/devices/:deviceId/commands/:commandId/ack
 * Device acknowledges a command was executed.
 */
const acknowledgeCommand = asyncCatch(async (req, res) => {
  const { deviceId, commandId } = req.params;

  // Enforce BOLA: route deviceId must match the authenticated device
  if (req.device.deviceId !== deviceId) {
    throw new AppError(
      'Access denied. Device ID mismatch.',
      403,
      ERROR_CODES.DEVICE_AUTH_FAILED
    );
  }

  const result = await DeviceService.acknowledgeCommand(req.device, commandId);

  return responseHandler.success(res, {
    message: 'Command acknowledged',
    data: result,
  });
});

/**
 * POST /api/v1/devices/:deviceId/wipe
 * Wipe a device (Distributor and above only).
 * Blocked explicitly with a safe response.
 */
const wipeDevice = asyncCatch(async (req, res) => {
  const param = req.params.deviceId;
  const reason = req.body.reason || 'Wiped by admin';

  const device = await findDeviceByParam(param);
  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  if (!isInScope(device.assignedAgent._id || device.assignedAgent, req.scopedUserIds)) {
    throw new AppError(
      'Access denied. This device is not in your hierarchy.',
      403,
      ERROR_CODES.AUTH_OUTSIDE_SCOPE
    );
  }

  const deviceId = device.deviceId;
  const wipedDevice = await DeviceService.wipeDevice(deviceId, {
    reason,
    wipedByUser: req.user,
  });

  // Audit log
  AuditService.log({
    performedBy: req.user._id,
    action: 'DEVICE_WIPED',
    targetType: 'device',
    targetId: wipedDevice._id,
    req,
    success: true,
    metadata: { deviceId, reason },
  });

  return responseHandler.success(res, {
    message: 'Device wipe command issued successfully',
    data: {
      deviceId: wipedDevice.deviceId,
      lockStatus: wipedDevice.lockStatus,
      lockReason: wipedDevice.lockReason,
    },
  });
});

/**
 * GET /api/v1/devices/stats
 * Returns aggregate device counts scoped to the caller's hierarchy.
 * When no devices exist, every count is 0 (never a 404).
 */
const getStats = async (req, res, next) => {
  try {
    // enforceScope sets scopedUserIds to null for superadmin (bypass), else
    // to an array of accessible user IDs. Treat "undefined" as superadmin
    // would be unsafe - only null is the documented bypass.
    const scopeFilter =
      req.scopedUserIds === null
        ? {}
        : { assignedAgent: { $in: req.scopedUserIds || [] } };

    const onlineCutoff = new Date(Date.now() - ONLINE_WINDOW_MS);

    const [total, locked, unlocked, online] = await Promise.all([
      Device.countDocuments(scopeFilter),
      Device.countDocuments({ ...scopeFilter, lockStatus: 'locked' }),
      Device.countDocuments({ ...scopeFilter, lockStatus: 'unlocked' }),
      Device.countDocuments({
        ...scopeFilter,
        lastHeartbeatAt: { $gte: onlineCutoff },
      }),
    ]);

    const offline = Math.max(0, total - online);

    return responseHandler.success(res, {
      message: 'Device stats retrieved successfully',
      data: { total, online, offline, locked, unlocked },
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  enrollDevice,
  selfEnroll,
  listDevices,
  getDevice,
  lockDevice,
  unlockDevice,
  heartbeat,
  deviceStatus,
  acknowledgeCommand,
  wipeDevice,
  getStats,
};
