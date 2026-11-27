/**
 * Token Routes - Wallet & Transfer Endpoints
 *
 * GET  /api/v1/tokens/balance       - current user's balance
 * GET  /api/v1/tokens/transactions  - paginated transaction history
 * POST /api/v1/tokens/transfer      - transfer tokens to another user
 *
 * SECURITY NOTE:
 * - All routes require a valid JWT (requireAuth)
 * - The acting user is always req.user - never taken from the payload
 * - Transfer body is validated before reaching the controller
 */

const { Router } = require('express');
const tokenController = require('../controllers/token.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const validate = require('../middleware/validate.middleware');
const {
  listTransactionsValidator,
  transferValidator,
  allocateLicenseValidator,
} = require('../validators/token.validator');

const router = Router();

router.use(requireAuth);

router.get('/balance', tokenController.getBalance);

router.get(
  '/transactions',
  listTransactionsValidator,
  validate,
  tokenController.listTransactions
);

router.post(
  '/transfer',
  transferValidator,
  validate,
  tokenController.transfer
);

router.post(
  '/allocate-license',
  allocateLicenseValidator,
  validate,
  tokenController.allocateLicense
);

module.exports = router;
