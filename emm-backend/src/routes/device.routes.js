/**
 * Device Routes - Device Management Endpoints
 * 
 * POST   /api/v1/devices/enroll             - Enroll device (Agent only)
 * GET    /api/v1/devices                     - List devices (scope-enforced)
 * GET    /api/v1/devices/:deviceId           - Get device detail
 * POST   /api/v1/devices/:deviceId/lock      - Lock device (Distributor+)
 * POST   /api/v1/devices/:deviceId/unlock    - Unlock device (Agent+)
 * POST   /api/v1/devices/:deviceId/heartbeat - Device heartbeat (device auth)
 * GET    /api/v1/devices/:deviceId/status    - Device status (device auth)
 * 
 * SECURITY NOTE:
 * - Heartbeat and status use device authentication (not user JWT)
 * - Device heartbeat is rate-limited to 1 req/5min per deviceId
 * - Lock requires Distributor role or above
 */

const { Router } = require('express');
const deviceController = require('../controllers/device.controller');
const { requireAuth, authenticateDevice } = require('../middleware/auth.middleware');
const { requireRole, requireMinRole } = require('../middleware/rbac.middleware');
const { enforceScope } = require('../middleware/scope.middleware');
const { deviceLimiter, enrollLimiter } = require('../middleware/rateLimit.middleware');
const validate = require('../middleware/validate.middleware');
const {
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
} = require('../validators/device.validator');

const router = Router();

// ===== UNAUTHENTICATED ROUTES =====

// POST /self-enroll - Device self-enrollment (no JWT required)
router.post(
  '/self-enroll',
  selfEnrollValidator,
  validate,
  deviceController.selfEnroll
);

const normalizeEnrollment = (req, res, next) => {
  if (req.body) {
    if (req.body.enrollment_token && !req.body.enrollmentToken) {
      req.body.enrollmentToken = req.body.enrollment_token;
    }
    if (req.body.tenant_id && !req.body.tenantId) {
      req.body.tenantId = req.body.tenant_id;
    }
  }
  next();
};

// POST /enroll - Device-side enrollment by Token Code (unauthenticated, rate-limited)
router.post(
  '/enroll',
  enrollLimiter,
  normalizeEnrollment,
  enrollDeviceValidator,
  validate,
  deviceController.enrollDevice
);

// ===== USER-AUTHENTICATED ROUTES =====

// GET / - List devices (scope-enforced)
router.get(
  '/',
  requireAuth,
  enforceScope,
  listDevicesValidator,
  validate,
  deviceController.listDevices
);

// GET /stats - Aggregate counts (scope-enforced).
// MUST be declared before '/:deviceId' so Express does not match "stats" as a param.
router.get(
  '/stats',
  requireAuth,
  enforceScope,
  deviceController.getStats
);

// ===== SPECIFIC PARAM ROUTES (must come before generic '/:deviceId') =====

// POST /:deviceId/lock - Distributor and above (not Agent)
router.post(
  '/:deviceId/lock',
  requireAuth,
  enforceScope,
  requireMinRole('distributor'),
  lockDeviceValidator,
  validate,
  deviceController.lockDevice
);

// POST /:deviceId/unlock - Agent and above
router.post(
  '/:deviceId/unlock',
  requireAuth,
  enforceScope,
  requireMinRole('agent'),
  unlockDeviceValidator,
  validate,
  deviceController.unlockDevice
);

// POST /:deviceId/wipe - Superadmin only
router.post(
  '/:deviceId/wipe',
  requireAuth,
  enforceScope,
  requireRole('superadmin'),
  wipeDeviceValidator,
  validate,
  deviceController.wipeDevice
);

// ===== DEVICE-AUTHENTICATED ROUTES =====

// POST /:deviceId/heartbeat - Device auth only
router.post(
  '/:deviceId/heartbeat',
  deviceLimiter,
  authenticateDevice,
  heartbeatValidator,
  validate,
  deviceController.heartbeat
);

// GET /:deviceId/status - Device auth only
router.get(
  '/:deviceId/status',
  authenticateDevice,
  deviceStatusValidator,
  validate,
  deviceController.deviceStatus
);

// POST /:deviceId/commands/:commandId/ack - Device auth only
router.post(
  '/:deviceId/commands/:commandId/ack',
  authenticateDevice,
  acknowledgeCommandValidator,
  validate,
  deviceController.acknowledgeCommand
);

// ===== GENERIC PARAM ROUTE (must come last) =====

// GET /:deviceId - Get device detail (scope-enforced)
router.get(
  '/:deviceId',
  requireAuth,
  enforceScope,
  getDeviceValidator,
  validate,
  deviceController.getDevice
);

module.exports = router;
