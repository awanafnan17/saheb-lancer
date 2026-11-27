/**
 * Socket.io Configuration - Real-time Communication Foundation
 * 
 * Sets up WebSocket namespaces for device control and admin monitoring.
 * Authentication is enforced on connection - unauthenticated clients
 * are immediately disconnected.
 * 
 * Namespaces:
 * - /device: Android app connections (device auth via deviceId + secret)
 * - /admin: Web panel connections (JWT auth)
 * 
 * SECURITY NOTE:
 * - Each namespace has its own authentication middleware
 * - Devices authenticate with deviceId + deviceSecret (not user JWT)
 * - Admin users authenticate with valid JWT access token
 */

const { Server } = require('socket.io');
const bcrypt = require('bcrypt');
const { verifyAccessToken } = require('./jwt');
const Device = require('../models/Device.model');
const logger = require('../utils/logger');

let io = null;

/**
 * Initialize Socket.io and attach to the HTTP server.
 * Must be called after Express app is ready.
 * 
 * @param {http.Server} httpServer
 * @returns {Server} Socket.io server instance
 */
const initSocket = (httpServer) => {
  const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS
    ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    : [];

  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    // Ping timeout and interval for connection health
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // ----- DEVICE NAMESPACE -----
  const deviceNs = io.of('/device');

  deviceNs.use(async (socket, next) => {
    try {
      const { deviceId, deviceSecret } = socket.handshake.auth;

      if (!deviceId || !deviceSecret) {
        return next(new Error('Device credentials required'));
      }

      // Find device and include the hashed secret for comparison
      const device = await Device.findOne({
        deviceId,
        isDeleted: false,
        isEnrolled: true,
      }).select('+deviceSecret');

      if (!device) {
        return next(new Error('Device not found or not enrolled'));
      }

      // Constant-time comparison via bcrypt
      const isValid = await bcrypt.compare(deviceSecret, device.deviceSecret);
      if (!isValid) {
        return next(new Error('Invalid device credentials'));
      }

      // Attach device info to socket for use in event handlers
      socket.deviceId = device.deviceId;
      socket.deviceDbId = device._id;
      next();
    } catch (err) {
      logger.error('Device socket auth error', { error: err.message });
      next(new Error('Authentication failed'));
    }
  });

  deviceNs.on('connection', (socket) => {
    logger.info('Device connected via WebSocket', { deviceId: socket.deviceId });

    // Join device-specific room
    socket.join(`device:${socket.deviceId}`);

    // Acknowledge connection with current lock status
    Device.findOne({ deviceId: socket.deviceId })
      .select('lockStatus')
      .lean()
      .then((device) => {
        socket.emit('connected', {
          lockStatus: device ? device.lockStatus : 'unknown',
        });
      })
      .catch((err) => {
        logger.error('Error fetching device status on connect', { error: err.message });
      });

    socket.on('disconnect', (reason) => {
      logger.info('Device disconnected', {
        deviceId: socket.deviceId,
        reason,
      });
    });
  });

  // ----- ADMIN NAMESPACE -----
  const adminNs = io.of('/admin');

  adminNs.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;

      if (!token) {
        return next(new Error('Access token required'));
      }

      const decoded = verifyAccessToken(token);
      socket.userId = decoded.sub;
      socket.userRole = decoded.role;
      next();
    } catch (err) {
      logger.error('Admin socket auth error', { error: err.message });
      next(new Error('Invalid or expired token'));
    }
  });

  adminNs.on('connection', (socket) => {
    logger.info('Admin connected via WebSocket', {
      userId: socket.userId,
      role: socket.userRole,
    });

    // Join role-based rooms
    if (socket.userRole === 'superadmin') {
      socket.join('admin:global');
    }
    // All users join their personal admin room
    socket.join(`admin:${socket.userId}`);

    socket.on('disconnect', (reason) => {
      logger.info('Admin disconnected', {
        userId: socket.userId,
        reason,
      });
    });
  });

  logger.info('Socket.io initialized with /device and /admin namespaces');
  return io;
};

/**
 * Get the Socket.io server instance.
 * Returns null if not yet initialized.
 */
const getIO = () => io;

module.exports = { initSocket, getIO };
