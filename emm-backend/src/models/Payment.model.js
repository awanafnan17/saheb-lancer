/**
 * Payment Model
 *
 * Tracks customer payments recorded by agents for financed devices.
 * Each payment links to a device and the recording agent.
 *
 * Payment methods: cash, razorpay, bank_transfer
 * Status flow: pending -> completed or failed
 */

const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    deviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      required: false,
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Agent ID is required'],
    },
    customerId: {
      type: String,
      trim: true,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [1, 'Payment amount must be at least 1'],
    },
    paymentMethod: {
      type: String,
      required: [true, 'Payment method is required'],
      enum: {
        values: ['cash', 'razorpay', 'bank_transfer'],
        message: '{VALUE} is not a valid payment method',
      },
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'completed', 'failed'],
        message: '{VALUE} is not a valid payment status',
      },
      default: 'pending',
    },
    note: {
      type: String,
      trim: true,
      maxLength: [500, 'Note cannot exceed 500 characters'],
    },
    receiptNumber: {
      type: String,
      trim: true,
    },
    packageId: {
      type: String,
      trim: true,
    },
    razorpayOrderId: {
      type: String,
      trim: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
    },
    razorpaySignature: {
      type: String,
      trim: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'payments',
  }
);

// Indexes for fast lookups
paymentSchema.index({ deviceId: 1, createdAt: -1 });
paymentSchema.index({ agentId: 1, createdAt: -1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ createdAt: -1 });
// Compound unique: receiptNumber must be unique per agent (when provided)
paymentSchema.index(
  { agentId: 1, receiptNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      receiptNumber: { $type: 'string', $gt: '' },
    },
  }
);

// Sparse unique indexes for Razorpay to prevent double credit / replays
paymentSchema.index(
  { razorpayOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      razorpayOrderId: { $type: 'string', $gt: '' },
    },
  }
);

paymentSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      razorpayPaymentId: { $type: 'string', $gt: '' },
    },
  }
);

// Exclude soft-deleted payments from normal queries
paymentSchema.pre(/^find/, function () {
  if (!this.getOptions().includeSoftDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;
