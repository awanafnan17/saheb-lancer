/**
 * RefreshToken Model - Secure Token Storage
 * 
 * Stores bcrypt-hashed refresh tokens with automatic TTL expiration.
 * Raw refresh tokens are NEVER stored - only their hashes.
 * 
 * Token rotation: on each refresh, the old token is revoked and a new one
 * is issued. If a revoked token is reused (theft detection), ALL tokens
 * for that user are revoked immediately.
 * 
 * SECURITY NOTE:
 * - Tokens stored as bcrypt hashes (cost 10) - not reversible
 * - TTL index auto-deletes expired tokens from MongoDB
 * - Reuse detection triggers full session invalidation for the user
 */

const mongoose = require('mongoose');

const refreshTokenSchema = new mongoose.Schema(
  {
    // bcrypt hash of the actual refresh token
    tokenHash: {
      type: String,
      required: [true, 'Token hash is required'],
    },
    // The user this token belongs to
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
    },
    // Revoked tokens are kept for reuse detection
    isRevoked: {
      type: Boolean,
      default: false,
    },
    // When this token expires (TTL index will clean it up)
    expiresAt: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },
    // Audit trail: where was this token issued from
    ipAddress: {
      type: String,
    },
    userAgent: {
      type: String,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'refresh_tokens',
  }
);

// ===== INDEXES =====
// TTL index: MongoDB automatically removes documents after expiresAt
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Efficiently query tokens by user and revocation status
refreshTokenSchema.index({ userId: 1, isRevoked: 1 });

const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);

module.exports = RefreshToken;
