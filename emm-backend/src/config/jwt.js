/**
 * JWT Configuration - RS256 Asymmetric Key Authentication
 * 
 * Loads RSA key pair from filesystem and provides sign/verify functions.
 * Uses RS256 (RSA + SHA-256) instead of HS256 to allow public key
 * distribution without exposing the signing key.
 * 
 * SECURITY NOTE:
 * - RS256 means only the server with the private key can sign tokens
 * - Public key can be shared safely for token verification
 * - Access tokens expire in 15 minutes to limit exposure window
 */

const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

let privateKey = null;
let publicKey = null;

const ALGORITHM = 'RS256';
const ACCESS_TOKEN_EXPIRY = process.env.ACCESS_TOKEN_EXPIRY || '15m';

/**
 * Load RSA keys from filesystem on first use.
 * Fails fast if keys are missing - the app cannot function without them.
 */
const loadKeys = () => {
  if (privateKey && publicKey) return;

  const privatePath = path.resolve(process.env.PRIVATE_KEY_PATH || './keys/private.pem');
  const publicPath = path.resolve(process.env.PUBLIC_KEY_PATH || './keys/public.pem');

  try {
    privateKey = fs.readFileSync(privatePath, 'utf8');
    publicKey = fs.readFileSync(publicPath, 'utf8');
    logger.info('JWT RSA keys loaded successfully');
  } catch (error) {
    logger.error('Failed to load JWT RSA keys. Run: npm run generate-keys', {
      error: error.message,
    });
    throw new Error('JWT keys not found. Run: npm run generate-keys');
  }
};

/**
 * Sign an access token with the private key.
 * Payload should contain ONLY: sub (userId), role, sessionId
 * 
 * @param {{ sub: string, role: string, sessionId: string }} payload
 * @returns {string} Signed JWT
 */
const signAccessToken = (payload) => {
  loadKeys();
  return jwt.sign(payload, privateKey, {
    algorithm: ALGORITHM,
    expiresIn: ACCESS_TOKEN_EXPIRY,
    issuer: 'emm-backend',
    audience: 'emm-client',
  });
};

/**
 * Verify and decode an access token with the public key.
 * 
 * @param {string} token - JWT access token
 * @returns {object} Decoded payload
 * @throws {JsonWebTokenError|TokenExpiredError}
 */
const verifyAccessToken = (token) => {
  loadKeys();
  return jwt.verify(token, publicKey, {
    algorithms: [ALGORITHM],
    issuer: 'emm-backend',
    audience: 'emm-client',
  });
};

/**
 * Get the public key for external verification or Socket.io auth
 */
const getPublicKey = () => {
  loadKeys();
  return publicKey;
};

/**
 * Explicitly validate that signing keys are present and valid.
 * Throws an Error if they cannot be loaded.
 */
const validateSigningKeys = () => {
  privateKey = null;
  publicKey = null;
  loadKeys();
};

module.exports = {
  signAccessToken,
  verifyAccessToken,
  getPublicKey,
  validateSigningKeys,
  ALGORITHM,
  ACCESS_TOKEN_EXPIRY,
};
