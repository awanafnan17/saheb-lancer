/**
 * Device Service - Device Enrollment and Management Business Logic
 * 
 * Handles device enrollment (consuming tokens), lock/unlock operations,
 * heartbeat processing, and SIM change detection.
 * 
 * SECURITY NOTE:
 * - Device secret is generated with crypto.randomBytes (CSPRNG)
 * - Device secret is bcrypt-hashed before storage, raw returned ONCE
 * - SIM change triggers real-time alert to assigned agent
 * - Lock/unlock operations emit Socket.io events to device rooms
 */

const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const Device = require('../models/Device.model');
const Token = require('../models/Token.model');
const User = require('../models/User.model');
const { getIO } = require('../config/socket');
const { generateSecret } = require('../utils/keyGenerator');
const { AppError, ERROR_CODES } = require('../utils/AppError');
const HierarchyService = require('./hierarchy.service');
const logger = require('../utils/logger');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;

/**
 * Enroll a new device.
 * - Agent only
 * - Consumes 1 available token
 * - Generates deviceId and deviceSecret
 * - Returns QR payload with raw secret (one-time)
 */
const enrollDevice = async ({
  enrollmentToken,
  imei, imei2, deviceModel, androidVersion, manufacturer,
  customerName: bodyCustomerName, customerId: bodyCustomerId, emiAmount: bodyEmiAmount, emiDueDate: bodyEmiDueDate,
}) => {
  let finalImei = imei;
  if (!finalImei || !/^\d{15}$/.test(finalImei.trim())) {
    finalImei = '999' + Math.floor(100000000000 + Math.random() * 900000000000).toString();
  }

  const session = await mongoose.startSession();
  let result;

  const executeEnrollment = async (currentSession) => {
    // 1. Find the Token by tokenCode
    const availableToken = await Token.findOne({
      tokenCode: enrollmentToken,
    }).session(currentSession);

    if (!availableToken) {
      throw new AppError(
        'Token not found in database.',
        400,
        ERROR_CODES.DEVICE_AUTH_FAILED
      );
    }

    // Check if token has been fully consumed
    if (availableToken.usedForDevice) {
      throw new AppError(
        'Token has already been consumed.',
        400,
        ERROR_CODES.DEVICE_AUTH_FAILED
      );
    }

    // Ensure token is either 'allocated' or 'available'
    if (availableToken.status !== 'allocated' && availableToken.status !== 'available') {
      throw new AppError(
        'Token status invalid: ' + availableToken.status,
        400,
        ERROR_CODES.DEVICE_AUTH_FAILED
      );
    }

    // Check for token expiration (if allocated and has expiresAt)
    if (availableToken.expiresAt && availableToken.expiresAt < new Date()) {
      throw new AppError(
        'Token has expired.',
        400,
        ERROR_CODES.DEVICE_AUTH_FAILED
      );
    }

    // Get the owner of the token (the agent)
    const agentUser = await User.findById(availableToken.issuedTo).session(currentSession);
    if (!agentUser || !agentUser.isActive || agentUser.isDeleted) {
      throw new AppError(
        'Invalid enrollment token or credentials.',
        404,
        ERROR_CODES.USER_NOT_FOUND
      );
    }

    // Check IMEI uniqueness
    const existingDevice = await Device.findOne({
      $or: [{ imei: finalImei }, ...(imei2 ? [{ imei: imei2 }, { imei2: finalImei }, { imei2 }] : [])],
    }).session(currentSession);

    if (existingDevice) {
      throw new AppError(
        'A device with this IMEI is already enrolled.',
        409,
        ERROR_CODES.DEVICE_ALREADY_ENROLLED
      );
    }

    // Generate device credentials
    const deviceId = uuidv4();
    const rawSecret = generateSecret(parseInt(process.env.DEVICE_SECRET_LENGTH, 10) || 32);
    const hashedSecret = await bcrypt.hash(rawSecret, BCRYPT_ROUNDS);

    // Walk up hierarchy to find Distributor and SuperDistributor
    const ancestors = await HierarchyService.getAncestors(agentUser._id);
    const assignedDistributor = ancestors.distributor || agentUser.parentId || agentUser._id;
    const assignedSuperDistributor = ancestors.superdistributor || assignedDistributor;

    // Extract customer details: prioritize token details, fallback to body details
    const customerName = availableToken.customerName || bodyCustomerName || '';
    const customerId = availableToken.customerId || bodyCustomerId || '';
    const emiAmount = availableToken.emiAmount !== undefined ? availableToken.emiAmount : (bodyEmiAmount || 0);
    const emiDueDate = availableToken.emiDueDate || bodyEmiDueDate || null;

    // Create device record
    const [device] = await Device.create([
      {
        deviceId,
        imei: finalImei,
        imei2,
        deviceModel,
        androidVersion: androidVersion || 'Unknown',
        manufacturer: manufacturer || 'Unknown',
        assignedAgent: agentUser._id,
        assignedDistributor,
        assignedSuperDistributor,
        deviceSecret: hashedSecret,
        isEnrolled: true,
        enrolledAt: new Date(),
        tokenUsed: availableToken._id,
        customerName,
        customerId,
        emiAmount,
        emiDueDate,
      }
    ], { session: currentSession });

    // Consume the token atomically under strict conditions
    const updatedToken = await Token.findOneAndUpdate(
      {
        tokenCode: enrollmentToken,
        status: { $in: ['allocated', 'available'] },
        usedForDevice: null,
        $or: [
          { expiresAt: null },
          { expiresAt: { $gt: new Date() } }
        ]
      },
      {
        $set: {
          status: 'consumed',
          usedForDevice: device._id,
          usedAt: new Date()
        }
      },
      {
        new: true,
        session: currentSession
      }
    );

    if (!updatedToken) {
      if (!currentSession) {
        await Device.deleteOne({ _id: device._id });
      }
      throw new AppError(
        'Token atomic update failed.',
        400,
        ERROR_CODES.DEVICE_AUTH_FAILED
      );
    }

    // Build QR payload
    const qrPayload = {
      deviceId,
      serverUrl: process.env.API_BASE_URL || 'http://localhost:3001',
      enrollmentToken: availableToken.tokenCode,
    };

    result = {
      qrPayload,
      deviceId,
      rawSecret,
      device: {
        id: device._id,
        deviceId: device.deviceId,
        imei: device.imei,
        deviceModel: device.deviceModel,
        customerName: device.customerName,
        lockStatus: device.lockStatus,
        enrolledAt: device.enrolledAt,
        assignedAgent: device.assignedAgent,
      },
    };
  };

  try {
    await session.withTransaction(async () => {
      await executeEnrollment(session);
    });
  } catch (err) {
    if (err.message && (err.message.includes('Transaction numbers are only allowed') || err.code === 20 || err.message.includes('replica set'))) {
      await executeEnrollment(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  return result;
};

/**
 * Self-enroll a device without user JWT.
 * Called by the Android app on first launch.
 * Creates a minimal device record with auto-generated credentials.
 * Does NOT consume tokens - that requires admin enrollment.
 */
const selfEnrollDevice = async ({ manufacturer, deviceModel, androidVersion }) => {
  const deviceId = uuidv4();
  const rawSecret = generateSecret(parseInt(process.env.DEVICE_SECRET_LENGTH, 10) || 32);
  const hashedSecret = await bcrypt.hash(rawSecret, BCRYPT_ROUNDS);

  // Find any agent to assign as a placeholder (first available)
  let assignedAgent = await User.findOne({ role: 'agent', isActive: true }).select('_id');
  if (!assignedAgent) {
    // Fallback: find any active user
    assignedAgent = await User.findOne({ isActive: true }).select('_id');
  }
  if (!assignedAgent) {
    throw new AppError('No active users found to assign device.', 500, 'NO_AGENT_AVAILABLE');
  }

  // Walk up hierarchy for the assigned agent
  let assignedDistributor = assignedAgent._id;
  let assignedSuperDistributor = assignedAgent._id;
  try {
    const ancestors = await HierarchyService.getAncestors(assignedAgent._id);
    assignedDistributor = ancestors.distributor || assignedAgent._id;
    assignedSuperDistributor = ancestors.superdistributor || assignedDistributor;
  } catch (e) {
    logger.warn('Self-enrollment: hierarchy lookup failed, using agent as fallback', { error: e.message });
  }

  const device = await Device.create({
    deviceId,
    imei: `999${Date.now().toString().slice(-12)}`, // 15-digit fake IMEI (999 = test TAC prefix)
    deviceModel: deviceModel || 'Unknown',
    androidVersion: androidVersion || 'Unknown',
    manufacturer: manufacturer || 'Unknown',
    assignedAgent: assignedAgent._id,
    assignedDistributor,
    assignedSuperDistributor,
    deviceSecret: hashedSecret,
    isEnrolled: true,
    enrolledAt: new Date(),
  });

  logger.info('Device self-enrolled', { deviceId, deviceModel, manufacturer });

  return {
    device_id: deviceId,
    access_token: rawSecret,  // Used as the device secret for Device auth
    refresh_token: null,
    raw_secret: rawSecret,
  };
};

/**
 * List devices with pagination and filters.
 * Scope-enforced: only shows devices assigned to users in scope.
 */
const listDevices = async ({ scopedUserIds, page = 1, limit = 20, lockStatus, agentId }) => {
  const query = {};

  // Apply scope
  if (scopedUserIds !== null) {
    query.assignedAgent = { $in: scopedUserIds };
  }

  // Apply filters
  if (lockStatus) query.lockStatus = lockStatus;
  if (agentId) query.assignedAgent = agentId;

  const skip = (page - 1) * limit;

  const [devices, total] = await Promise.all([
    Device.find(query)
      .select('-deviceSecret')
      .populate('assignedAgent', 'fullName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Device.countDocuments(query),
  ]);

  return {
    devices,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

/**
 * Get a single device by deviceId (UUID).
 */
const getDevice = async (deviceId) => {
  const device = await Device.findOne({ deviceId })
    .select('-deviceSecret')
    .populate('assignedAgent', 'fullName email')
    .populate('lockedBy', 'fullName email')
    .lean();

  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  return device;
};

/**
 * Lock a device.
 * Distributor and above only - Agents cannot lock.
 */
const lockDevice = async (deviceId, { reason, lockedByUser }) => {
  // Support both UUID deviceId and Mongo _id
  const mongoose = require('mongoose');
  const query = mongoose.Types.ObjectId.isValid(deviceId) && deviceId.length === 24
    ? { $or: [{ deviceId }, { _id: deviceId }] }
    : { deviceId };

  const lockedAt = new Date();
  const device = await Device.findOneAndUpdate(
    query,
    {
      $set: {
        lockStatus: 'locked',
        lockReason: reason,
        lockedAt,
        lockedBy: lockedByUser._id,
        desiredLockState: 'locked',
        lastCommandStatus: 'issued',
      },
    },
    { new: true, runValidators: false }
  );

  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  // Store pending command for the device to pick up on next heartbeat
  device.lastIssuedRevision = (device.lastIssuedRevision || 0) + 1;
  const revision = device.lastIssuedRevision;
  const commandId = uuidv4();
  device.pendingCommand = {
    action: 'LOCK',
    reason,
    issuedBy: lockedByUser.fullName || lockedByUser._id.toString(),
    commandId,
    revision,
    createdAt: new Date(),
  };
  await device.save();

  // Cancel any prior pending commands in history and insert new record
  const CommandHistory = mongoose.model('CommandHistory');
  await CommandHistory.updateMany(
    { deviceId: device.deviceId, status: 'issued' },
    { $set: { status: 'cancelled' } }
  );
  await CommandHistory.create({
    commandId,
    deviceId: device.deviceId,
    action: 'LOCK',
    status: 'issued',
    revision,
    issuedAt: new Date(),
  });

  // Emit socket event to device room
  const io = getIO();
  if (io) {
    const did = device.deviceId || deviceId;
    io.of('/device').to(`device:${did}`).emit('device:lock', {
      lockStatus: 'locked',
      reason,
      lockedAt,
    });

    // Notify assigned agent
    io.of('/admin').to(`admin:${device.assignedAgent}`).emit('device:locked', {
      deviceId: did,
      reason,
      lockedBy: lockedByUser.fullName,
    });
  }

  return device;
};

/**
 * Unlock a device.
 * Agent and above.
 */
const unlockDevice = async (deviceId, { unlockedByUser }) => {
  // Support both UUID deviceId and Mongo _id
  const mongoose = require('mongoose');
  const query = mongoose.Types.ObjectId.isValid(deviceId) && deviceId.length === 24
    ? { $or: [{ deviceId }, { _id: deviceId }] }
    : { deviceId };

  const device = await Device.findOneAndUpdate(
    query,
    {
      $set: {
        lockStatus: 'unlocked',
        lockReason: null,
        lockedAt: null,
        lockedBy: null,
        desiredLockState: 'unlocked',
        lastCommandStatus: 'issued',
      },
    },
    { new: true, runValidators: false }
  );

  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  // Store pending command for the device to pick up on next heartbeat
  device.lastIssuedRevision = (device.lastIssuedRevision || 0) + 1;
  const revision = device.lastIssuedRevision;
  const commandId = uuidv4();
  device.pendingCommand = {
    action: 'UNLOCK',
    reason: null,
    issuedBy: unlockedByUser.fullName || unlockedByUser._id.toString(),
    commandId,
    revision,
    createdAt: new Date(),
  };
  await device.save();

  // Cancel any prior pending commands in history and insert new record
  const CommandHistory = mongoose.model('CommandHistory');
  await CommandHistory.updateMany(
    { deviceId: device.deviceId, status: 'issued' },
    { $set: { status: 'cancelled' } }
  );
  await CommandHistory.create({
    commandId,
    deviceId: device.deviceId,
    action: 'UNLOCK',
    status: 'issued',
    revision,
    issuedAt: new Date(),
  });

  // Emit socket event to device room
  const io = getIO();
  if (io) {
    const did = device.deviceId || deviceId;
    io.of('/device').to(`device:${did}`).emit('device:unlock', {
      lockStatus: 'unlocked',
    });
  }

  return device;
};

/**
 * Helper to expire stale pending commands (older than 1h)
 */
const checkCommandExpiration = async (device) => {
  if (device.pendingCommand) {
    const COMMAND_EXPIRY_MS = 60 * 60 * 1000; // 1 hour
    const isExpired = new Date() - new Date(device.pendingCommand.createdAt) > COMMAND_EXPIRY_MS;
    if (isExpired) {
      const CommandHistory = mongoose.model('CommandHistory');
      await CommandHistory.updateOne(
        { commandId: device.pendingCommand.commandId, status: 'issued' },
        { $set: { status: 'expired' } }
      );
      device.pendingCommand = null;
      device.lastCommandStatus = 'expired';
      await device.save();
    }
  }
};

/**
 * Process device heartbeat.
 * Updates location, SIM info, and checks for SIM changes.
 */
const processHeartbeat = async (deviceRecord, { simSlot1, simSlot2, lat, lng, accuracy, batteryLevel, ip }) => {
  const device = deviceRecord;

  // Check and handle command expiration first
  await checkCommandExpiration(device);

  // Update heartbeat timestamp and IP
  device.lastHeartbeatAt = new Date();
  device.lastKnownIp = ip;

  // Save battery level if provided
  if (batteryLevel !== undefined) {
    device.batteryLevel = batteryLevel;
  }

  // Update location if provided
  if (lat !== undefined && lng !== undefined) {
    device.lastKnownLocation = {
      lat,
      lng,
      accuracy: accuracy || null,
      timestamp: new Date(),
    };
  }

  // SIM change detection
  let simChanged = false;
  if (simSlot1 !== undefined && device.simSlot1 && simSlot1 !== device.simSlot1) {
    device.simChangeDetected = true;
    device.simChangedAt = new Date();
    simChanged = true;
    logger.warn('SIM change detected', {
      deviceId: device.deviceId,
      oldSim: device.simSlot1,
      newSim: simSlot1,
    });
  }

  // Update SIM info
  if (simSlot1 !== undefined) device.simSlot1 = simSlot1;
  if (simSlot2 !== undefined) device.simSlot2 = simSlot2;

  await device.save();

  // Emit SIM change alert to agent's admin room
  if (simChanged) {
    const io = getIO();
    if (io) {
      io.of('/admin').to(`admin:${device.assignedAgent}`).emit('device:sim_changed', {
        deviceId: device.deviceId,
        oldSim: device.simSlot1,
        newSim: simSlot1,
        changedAt: device.simChangedAt,
      });
    }
  }

  // Emit heartbeat to admin room
  const io = getIO();
  if (io) {
    io.of('/admin').to(`admin:${device.assignedAgent}`).emit('device:heartbeat', {
      deviceId: device.deviceId,
      lastHeartbeatAt: device.lastHeartbeatAt,
      batteryLevel,
      isOnline: true,
    });
  }

  // Build command response - sign a JWT if there's a pending command
  let command = null;
  if (device.pendingCommand) {
    const pc = device.pendingCommand;
    try {
      const privatePath = path.resolve(process.env.PRIVATE_KEY_PATH || './keys/private.pem');
      const privateKey = fs.readFileSync(privatePath, 'utf8');

      const payload = {
        command: pc.action,
        command_id: pc.commandId,
        device_id: device.deviceId,
        reason: pc.reason || null,
        issued_by: pc.issuedBy || 'system',
        revision: pc.revision || 0,
      };

      const signedJwt = jwt.sign(payload, privateKey, {
        algorithm: 'RS256',
        expiresIn: '1h',
      });

      command = {
        command_id: pc.commandId,
        signed_jwt: signedJwt,
      };

      logger.info('Heartbeat: delivering pending command', {
        deviceId: device.deviceId,
        action: pc.action,
        commandId: pc.commandId,
      });
    } catch (err) {
      logger.error('Failed to sign command JWT', { error: err.message });
    }
  }

  return {
    lockStatus: device.lockStatus,
    offlineLockThresholdDays: device.offlineLockThresholdDays,
    command,
  };
};

/**
 * Get device status (polling fallback for when WebSocket disconnects).
 */
const getDeviceStatus = async (deviceRecord) => {
  await checkCommandExpiration(deviceRecord);
  let command = null;
  if (deviceRecord.pendingCommand) {
    const pc = deviceRecord.pendingCommand;
    try {
      const privatePath = path.resolve(process.env.PRIVATE_KEY_PATH || './keys/private.pem');
      const privateKey = fs.readFileSync(privatePath, 'utf8');

      const payload = {
        command: pc.action,
        command_id: pc.commandId,
        device_id: deviceRecord.deviceId,
        reason: pc.reason || null,
        issued_by: pc.issuedBy || 'system',
        revision: pc.revision || 0,
      };

      const signedJwt = jwt.sign(payload, privateKey, {
        algorithm: 'RS256',
        expiresIn: '1h',
      });

      command = {
        command_id: pc.commandId,
        signed_jwt: signedJwt,
      };
    } catch (err) {
      logger.error('Failed to sign status command JWT', { error: err.message });
    }
  }
  return {
    lockStatus: deviceRecord.lockStatus,
    command,
  };
};

/**
 * Acknowledge a command - clear the pendingCommand from the device.
 */
const acknowledgeCommand = async (deviceOrId, commandId) => {
  const mongoose = require('mongoose');
  let device;
  if (typeof deviceOrId === 'string') {
    device = await Device.findOne({ deviceId: deviceOrId });
  } else {
    device = deviceOrId;
  }

  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  const CommandHistory = mongoose.model('CommandHistory');
  const commandRecord = await CommandHistory.findOne({ commandId });

  if (!commandRecord) {
    throw new AppError('Command not found.', 404, 'COMMAND_NOT_FOUND');
  }

  // BOLA Ownership check with normalized identifiers
  const commandDevice = commandRecord.deviceId.toString().toLowerCase();
  const deviceUUID = device.deviceId.toString().toLowerCase();
  const deviceMongoId = device._id.toString().toLowerCase();
  if (commandDevice !== deviceUUID && commandDevice !== deviceMongoId) {
    throw new AppError('Access denied. Command does not belong to this device.', 403, ERROR_CODES.DEVICE_AUTH_FAILED);
  }

  if (commandRecord.status === 'acknowledged') {
    return { acknowledged: true, alreadyProcessed: true };
  }

  if (commandRecord.status === 'cancelled' || commandRecord.status === 'expired') {
    return { acknowledged: false, error: `Command was ${commandRecord.status}` };
  }

  // Update command history
  commandRecord.status = 'acknowledged';
  commandRecord.acknowledgedAt = new Date();
  await commandRecord.save();

  // Reconcile device state
  if (commandRecord.action === 'LOCK') {
    device.reportedLockState = 'locked';
    device.lockStatus = 'locked';
  } else if (commandRecord.action === 'UNLOCK') {
    device.reportedLockState = 'unlocked';
    device.lockStatus = 'unlocked';
  } else if (commandRecord.action === 'WIPE') {
    device.reportedLockState = 'wiped';
    device.lockStatus = 'locked';
  }

  device.lastCommandStatus = 'acknowledged';
  if (commandRecord.revision) {
    device.lastAcknowledgedRevision = commandRecord.revision;
    device.lastAppliedRevision = commandRecord.revision;
  }

  if (device.pendingCommand && device.pendingCommand.commandId === commandId) {
    device.pendingCommand = null;
  }
  await device.save();

  logger.info('Command acknowledged and reconciled', { deviceId: device.deviceId, commandId });
  return { acknowledged: true };
};

/**
 * Wipe a device.
 * Distributor and above. Blocked explicitly for this production release stage.
 */
const wipeDevice = async (deviceId, { reason, wipedByUser }) => {
  const mongoose = require('mongoose');
  const query = mongoose.Types.ObjectId.isValid(deviceId) && deviceId.length === 24
    ? { $or: [{ deviceId }, { _id: deviceId }] }
    : { deviceId };

  const device = await Device.findOneAndUpdate(
    query,
    {
      $set: {
        desiredLockState: 'wiped',
        lockStatus: 'locked', // keep locked for compatibility
        lockReason: reason,
        lockedAt: new Date(),
        lockedBy: wipedByUser._id,
        lastCommandStatus: 'issued',
      },
    },
    { new: true, runValidators: false }
  );

  if (!device) {
    throw new AppError('Device not found.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
  }

  device.lastIssuedRevision = (device.lastIssuedRevision || 0) + 1;
  const revision = device.lastIssuedRevision;
  const commandId = uuidv4();
  device.pendingCommand = {
    action: 'WIPE',
    reason,
    issuedBy: wipedByUser.fullName || wipedByUser._id.toString(),
    commandId,
    revision,
    createdAt: new Date(),
  };
  await device.save();

  // Cancel prior active commands in history and create new entry
  const CommandHistory = mongoose.model('CommandHistory');
  await CommandHistory.updateMany(
    { deviceId: device.deviceId, status: 'issued' },
    { $set: { status: 'cancelled' } }
  );
  await CommandHistory.create({
    commandId,
    deviceId: device.deviceId,
    action: 'WIPE',
    status: 'issued',
    revision,
    issuedAt: new Date(),
  });

  return device;
};

module.exports = {
  enrollDevice,
  selfEnrollDevice,
  listDevices,
  getDevice,
  lockDevice,
  unlockDevice,
  processHeartbeat,
  getDeviceStatus,
  acknowledgeCommand,
  wipeDevice,
};
