/**
 * Settings Routes - System Configuration Endpoints
 *
 * GET  /api/v1/settings  - Retrieve current settings
 * POST /api/v1/settings  - Save settings (SuperAdmin role required)
 */

const { Router } = require('express');
const settingsController = require('../controllers/settings.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireMinRole } = require('../middleware/rbac.middleware');
const validate = require('../middleware/validate.middleware');
const { updateSettingsValidator } = require('../validators/settings.validator');

const router = Router();

router.use(requireAuth);

router.get('/', settingsController.getSettings);
router.post(
  '/',
  requireMinRole('superadmin'),
  updateSettingsValidator,
  validate,
  settingsController.updateSettings
);

module.exports = router;
