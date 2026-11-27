/**
 * Token Model - Device License Token System
 * 
 * Tokens are the currency of the platform:
 * - SuperAdmin mints tokens (zero cost)
 * - Tokens flow down the hierarchy via purchases
 * - 1 Token = 1 Device License
 * - Token is consumed when an Agent enrolls a device
 * 
 * Each token has a complete transfer history for audit trails.
 * 
 * SECURITY NOTE:
 * - tokenCode is a UUID v4 - not guessable
 * - Transfer history is append-only (no modification of past entries)
 * - Compound index on issuedTo + status for fast "available tokens" queries
 */

const mongoose = require('mongoose');

const transferHistorySchema = new mongoose.Schema(
  {
    from: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    to: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const tokenSchema = new mongoose.Schema(
  {
    // UUID v4 - unique identifier for this token
    tokenCode: {
      type: String,
      required: [true, 'Token code is required'],
      unique: true,
      trim: true,
    },
    // Current owner of this token
    issuedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // Who originally created or transferred this token
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // Complete chain of custody
    transferHistory: [transferHistorySchema],
    // Set when token is used to enroll a device
    usedForDevice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
    },
    status: {
      type: String,
      enum: {
        values: ['available', 'allocated', 'used', 'consumed', 'expired', 'revoked'],
        message: '{VALUE} is not a valid token status',
      },
      default: 'available',
    },
    customerName: {
      type: String,
      trim: true,
    },
    customerId: {
      type: String,
      trim: true,
    },
    emiAmount: {
      type: Number,
      min: [0, 'EMI amount cannot be negative'],
    },
    emiDueDate: {
      type: Date,
    },
    // Optional: for yearly subscription model
    expiresAt: {
      type: Date,
    },
    // When the token was consumed for a device enrollment
    usedAt: {
      type: Date,
    },
    // What the current holder paid for this token
    purchasePrice: {
      type: Number,
      min: [0, 'Purchase price cannot be negative'],
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'tokens',
  }
);

// ===== INDEXES =====
// tokenCode unique index is created by unique:true on the schema field
// Fast lookup: "how many available tokens does this user have?"
tokenSchema.index({ issuedTo: 1, status: 1 });
// Filter by status across the system
tokenSchema.index({ status: 1 });

const Token = mongoose.model('Token', tokenSchema);

module.exports = Token;
