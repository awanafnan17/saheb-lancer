/**
 * Hierarchy Routes - Downstream Tree Endpoint
 *
 * GET /api/v1/hierarchy - nested tree rooted at the current user
 *
 * SECURITY NOTE:
 * - requireAuth is the only middleware needed here: the root of the
 *   returned tree is always req.user._id, so there is no parameter
 *   that could be abused to read another branch
 */

const { Router } = require('express');
const hierarchyController = require('../controllers/hierarchy.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = Router();

router.use(requireAuth);

// Flat list - superadmin sees all users; other roles see self + direct children.
router.get('/', hierarchyController.listHierarchy);

// Legacy nested-tree endpoint preserved for backwards compatibility.
router.get('/tree', hierarchyController.getHierarchy);

module.exports = router;
