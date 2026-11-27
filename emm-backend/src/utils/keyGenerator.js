/**
 * Key Generator Utility
 * 
 * Generates cryptographically secure random strings for device secrets
 * and other security-sensitive values.
 * 
 * SECURITY NOTE:
 * - Uses crypto.randomBytes which draws from the OS CSPRNG
 * - Never use Math.random() for security-sensitive values
 * - Generated secrets are meant to be hashed before storage
 */

const crypto = require('crypto');

/**
 * Generate a cryptographically secure random hex string
 * @param {number} byteLength - Number of random bytes (output is 2x hex chars)
 * @returns {string} Hex-encoded random string
 */
const generateSecret = (byteLength = 32) => {
  return crypto.randomBytes(byteLength).toString('hex');
};

/**
 * Generate a temporary password that meets strength requirements
 * @returns {string} A random password with uppercase, lowercase, number, special char
 */
const generateTempPassword = () => {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '0123456789';
  const special = '!@#$%^&*';
  const all = upper + lower + digits + special;

  // Ensure at least one of each required character class
  let password = '';
  password += upper[crypto.randomInt(upper.length)];
  password += lower[crypto.randomInt(lower.length)];
  password += digits[crypto.randomInt(digits.length)];
  password += special[crypto.randomInt(special.length)];

  // Fill remaining characters (total length: 12)
  for (let i = 0; i < 8; i++) {
    password += all[crypto.randomInt(all.length)];
  }

  // Shuffle the password using Fisher-Yates
  const arr = password.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  return arr.join('');
};

module.exports = { generateSecret, generateTempPassword };
