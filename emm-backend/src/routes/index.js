/**
 * Route Index - Central Route Registry
 * 
 * Mounts all API route groups under /api/v1 prefix.
 * Also provides a health check endpoint at /api/v1/health.
 * 
 * SECURITY NOTE:
 * - All routes are versioned under /api/v1 for future API versioning
 * - Health check returns minimal info (no internal system details)
 * - 404 handler provides consistent error format for unknown routes
 */

const { Router } = require('express');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const deviceRoutes = require('./device.routes');
const tokenRoutes = require('./token.routes');
const hierarchyRoutes = require('./hierarchy.routes');
const paymentRoutes = require('./payment.routes');
const settingsRoutes = require('./settings.routes');
const responseHandler = require('../utils/responseHandler');

const router = Router();

const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const {
  diagnosticsGlobalLimiter,
  diagnosticsIpLimiter,
  diagnosticsAttemptLimiter
} = require('../middleware/rateLimit.middleware');
const DiagnosticAttempt = require('../models/DiagnosticAttempt.model');
const ProvisioningDiagnostic = require('../models/ProvisioningDiagnostic.model');

// Whitelist of stages
const stageWhitelist = new Set([
  "APP_ON_CREATE",
  "GET_MODE_STARTED",
  "GET_MODE_RESULT_OK",
  "GET_MODE_RESULT_CANCELED",
  "GET_MODE_EXCEPTION",
  "ADMIN_RECEIVER_STARTED",
  "ADMIN_ENABLED",
  "PROFILE_PROVISIONING_COMPLETE",
  "DEVICE_OWNER_CHANGED",
  "DEVICE_OWNER_TRUE",
  "DEVICE_OWNER_FALSE",
  "COMPLIANCE_STARTED",
  "COMPLIANCE_DEVICE_OWNER_TRUE",
  "COMPLIANCE_DEVICE_OWNER_FALSE",
  "COMPLIANCE_RESULT_OK",
  "COMPLIANCE_RESULT_CANCELED",
  "COMPLIANCE_EXCEPTION",
  "PROVISIONING_SUCCESS_STARTED",
  "PROVISIONING_SUCCESS_DEVICE_OWNER_TRUE",
  "PROVISIONING_SUCCESS_DEVICE_OWNER_FALSE",
  "PROVISIONING_SUCCESS_FINISHED"
]);

// IP Hashing secret validation in production
if (process.env.NODE_ENV === 'production' && !process.env.DIAGNOSTICS_IP_HASH_SECRET) {
  console.error('CRITICAL ERROR: DIAGNOSTICS_IP_HASH_SECRET is missing in production!');
  process.exit(1);
}

// Health check
router.get('/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  const dbStatus = dbState === 1 ? 'connected' : 'disconnected';

  // Verify command signing key presence (Issue 10G-006 / 10G-009)
  const privateKeyPath = path.resolve(process.env.PRIVATE_KEY_PATH || './keys/private.pem');
  const hasPrivateKey = fs.existsSync(privateKeyPath);

  const isHealthy = dbState === 1 && hasPrivateKey;

  const payload = {
    message: isHealthy ? 'EMM Backend is healthy' : 'EMM Backend is degraded',
    data: {
      status: isHealthy ? 'healthy' : 'unhealthy',
      uptime: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      database: dbStatus,
      signingKeys: hasPrivateKey ? 'configured' : 'missing',
      build: 'uat-enroll-rate-bypass-v2',
    },
  };

  if (isHealthy) {
    return responseHandler.success(res, payload);
  } else {
    res.status(503);
    return responseHandler.error(res, {
      message: payload.message,
      statusCode: 503,
      errorCode: 'SERVICE_DEGRADED',
      meta: payload.data,
    });
  }
});

// Mount route groups
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/devices', deviceRoutes);
router.use('/tokens', tokenRoutes);
router.use('/hierarchy', hierarchyRoutes);
router.use('/payments', paymentRoutes);
router.use('/settings', settingsRoutes);

// POST /provisioning-diagnostics - Public endpoint returning 204
router.post(
  '/provisioning-diagnostics',
  express.json({ limit: '1kb' }), // Small request body limit
  diagnosticsGlobalLimiter,
  diagnosticsIpLimiter,
  diagnosticsAttemptLimiter,
  async (req, res) => {
    try {
      const { attemptId, stage, versionCode, sdkInt, timestamp } = req.body;

      // 1. Validate payload fields format
      if (!attemptId || typeof attemptId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(attemptId)) {
        return res.status(204).end();
      }
      if (!stage || !stageWhitelist.has(stage)) {
        return res.status(204).end();
      }
      if (typeof versionCode !== 'number' || typeof sdkInt !== 'number') {
        return res.status(204).end();
      }
      if (!timestamp || typeof timestamp !== 'string') {
        return res.status(204).end();
      }
      // Check if timestamp is a valid ISO string
      try {
        new Date(timestamp).toISOString();
      } catch (e) {
        return res.status(204).end();
      }

      // 2. Safely and atomically validate and increment eventCount in registry to prevent race conditions
      const now = new Date();
      const attempt = await DiagnosticAttempt.findOneAndUpdate(
        {
          attemptId,
          status: 'active',
          expiresAt: { $gt: now },
          expectedVersionCode: versionCode,
          $expr: { $lt: ['$eventCount', '$maxEvents'] }
        },
        {
          $inc: { eventCount: 1 }
        },
        {
          new: true
        }
      );

      if (!attempt) {
        return res.status(204).end();
      }

      // 4. Hash source IP using HMAC-SHA256
      const secret = process.env.DIAGNOSTICS_IP_HASH_SECRET || 'dev_fallback_secret_only';
      const sourceIpHash = crypto
        .createHmac('sha256', secret)
        .update(req.ip || req.connection.remoteAddress || '')
        .digest('hex');

      // 5. Store authoritative event in database
      const diag = new ProvisioningDiagnostic({
        attemptId,
        stage,
        appVersion: versionCode,
        sdkInt,
        clientTimestamp: new Date(timestamp),
        sourceIpHash
      });
      await diag.save();

      // Return HTTP 204
      return res.status(204).end();
    } catch (error) {
      // In case of any database/validation crash, ensure we return 204 to never fail the client
      console.error('Provisioning diagnostics endpoint failed:', error);
      return res.status(204).end();
    }
  }
);

// 404 handler for unknown API routes
router.all('*', (req, res) => {
  return responseHandler.error(res, {
    message: `Route ${req.method} ${req.originalUrl} not found`,
    statusCode: 404,
    errorCode: 'ROUTE_NOT_FOUND',
  });
});

module.exports = router;
