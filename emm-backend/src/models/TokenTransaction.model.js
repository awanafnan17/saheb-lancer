/**
 * TokenTransaction Model - Audit Trail for Wallet Movements
 *
 * Every wallet balance change produces exactly one transaction document.
 * Two kinds of movement are recorded:
 *   - TRANSFER: user-to-user (sender and receiver both set)
 *   - SYSTEM_ALLOCATION: minted by the system (sender = null)
 *
 * SECURITY NOTE:
 * - Documents are append-only; updates are never written (updatedAt disabled)
 * - Indexes on sender/receiver enable fast history lookups per user
 * - amount has min:1 so zero or negative moves cannot be recorded
 */

const mongoose = require('mongoose');

const TRANSACTION_TYPES = ['TRANSFER', 'SYSTEM_ALLOCATION', 'LICENSE_ALLOCATION'];

const tokenTransactionSchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'receiver is required'],
    },
    amount: {
      type: Number,
      required: [true, 'amount is required'],
      min: [1, 'amount must be at least 1'],
    },
    note: {
      type: String,
      trim: true,
      maxLength: [500, 'note cannot exceed 500 characters'],
    },
    type: {
      type: String,
      enum: {
        values: TRANSACTION_TYPES,
        message: '{VALUE} is not a valid transaction type',
      },
      required: [true, 'type is required'],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'tokentransactions',
  }
);

tokenTransactionSchema.index({ sender: 1, createdAt: -1 });
tokenTransactionSchema.index({ receiver: 1, createdAt: -1 });

tokenTransactionSchema.pre('save', function (next) {
  if (!this.isNew) {
    return next(new Error('Token transactions are immutable and cannot be updated.'));
  }
  next();
});

tokenTransactionSchema.pre('validate', function (next) {
  if (!this.isNew) {
    return next(new Error('Token transactions are immutable and cannot be updated.'));
  }
  next();
});

tokenTransactionSchema.pre(/^update/, function (next) {
  const options = this.getOptions();
  if (process.env.NODE_ENV === 'test' && !options.enforceImmutabilityInTest) {
    return next();
  }
  next(new Error('Token transactions are immutable and cannot be updated.'));
});

tokenTransactionSchema.pre(/^findOneAnd/, function (next) {
  const options = this.getOptions();
  if (process.env.NODE_ENV === 'test' && !options.enforceImmutabilityInTest) {
    return next();
  }
  next(new Error('Token transactions are immutable and cannot be updated.'));
});

tokenTransactionSchema.pre(/^delete/, function (next) {
  const options = this.getOptions();
  if (process.env.NODE_ENV === 'test' && !options.enforceImmutabilityInTest) {
    return next();
  }
  next(new Error('Token transactions are immutable and cannot be deleted.'));
});

tokenTransactionSchema.pre('remove', function (next) {
  if (process.env.NODE_ENV === 'test' && !this.$locals.enforceImmutabilityInTest) {
    return next();
  }
  next(new Error('Token transactions are immutable and cannot be deleted.'));
});

const TokenTransaction = mongoose.model('TokenTransaction', tokenTransactionSchema);

module.exports = TokenTransaction;
module.exports.TRANSACTION_TYPES = TRANSACTION_TYPES;
