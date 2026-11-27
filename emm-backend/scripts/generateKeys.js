/**
 * RSA Key Pair Generator for JWT RS256 Authentication
 * 
 * Generates a 2048-bit RSA key pair for signing and verifying JWTs.
 * Keys are saved to the /keys directory and are NEVER committed to git.
 * 
 * Usage: node scripts/generateKeys.js
 * 
 * SECURITY NOTE:
 * - 2048-bit RSA provides adequate security for JWT signing
 * - Private key must be protected with filesystem permissions (chmod 600)
 * - This script will NOT overwrite existing keys to prevent accidental rotation
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEYS_DIR = path.join(__dirname, '..', 'keys');
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, 'private.pem');
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, 'public.pem');

function generateKeys() {
  // Ensure keys directory exists
  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true });
    console.log('[KEY-GEN] Created keys/ directory');
  }

  // Safety check: do not overwrite existing keys
  if (fs.existsSync(PRIVATE_KEY_PATH) || fs.existsSync(PUBLIC_KEY_PATH)) {
    console.warn('[KEY-GEN] ⚠️  Keys already exist. Delete them manually before regenerating.');
    console.warn(`[KEY-GEN]   Private: ${PRIVATE_KEY_PATH}`);
    console.warn(`[KEY-GEN]   Public:  ${PUBLIC_KEY_PATH}`);
    process.exit(1);
  }

  console.log('[KEY-GEN] Generating 2048-bit RSA key pair...');

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });

  // Write keys to filesystem
  fs.writeFileSync(PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });
  fs.writeFileSync(PUBLIC_KEY_PATH, publicKey, { mode: 0o644 });

  console.log('[KEY-GEN] ✅ RSA key pair generated successfully');
  console.log(`[KEY-GEN]   Private key: ${PRIVATE_KEY_PATH} (chmod 600)`);
  console.log(`[KEY-GEN]   Public key:  ${PUBLIC_KEY_PATH} (chmod 644)`);
  console.log('[KEY-GEN] ⚠️  NEVER commit these keys to version control!');
}

generateKeys();
