/**
 * Device Model - Enrolled Android Device Management
 * 
 * Represents a financed Android device enrolled in the platform.
 * Tracks lock status, SIM changes, location, heartbeat, and 
 * assigned hierarchy (Agent → Distributor → SuperDistributor).
 * 
 * The deviceSecret is a bcrypt-hashed credential that the Android app
 * uses to authenticate heartbeat and status requests.
 * 
 * SECURITY NOTE:
 * - deviceSecret has select:false - returned ONCE at enrollment only
 * - IMEI uniqueness prevents duplicate device enrollment
 * - Location data and SIM tracking for security monitoring
 */

const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema(
  {
    // Hardware fingerprint - UUID v4 generated at enrollment
    deviceId: {
      type: String,
      required: [true, 'Device ID is required'],
      unique: true,
      trim: true,
    },
    // Primary IMEI
    imei: {
      type: String,
      required: [true, 'IMEI is required'],
      unique: true,
      trim: true,
      match: [/^\d{15}$/, 'IMEI must be exactly 15 digits'],
    },
    // Secondary IMEI for dual SIM devices
    imei2: {
      type: String,
      trim: true,
      match: [/^\d{15}$/, 'IMEI2 must be exactly 15 digits'],
    },
    deviceModel: {
      type: String,
      required: [true, 'Device model is required'],
      trim: true,
    },
    androidVersion: {
      type: String,
      trim: true,
    },
    manufacturer: {
      type: String,
      trim: true,
    },
    // ----- HIERARCHY ASSIGNMENT -----
    assignedAgent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned agent is required'],
    },
    assignedDistributor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned distributor is required'],
    },
    assignedSuperDistributor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned super distributor is required'],
    },
    // ----- LOCK STATE -----
    lockStatus: {
      type: String,
      enum: {
        values: ['unlocked', 'locked', 'grace_period', 'warning'],
        message: '{VALUE} is not a valid lock status',
      },
      default: 'unlocked',
    },
    lockReason: {
      type: String,
      trim: true,
    },
    lockedAt: {
      type: Date,
    },
    lockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // ----- HEARTBEAT & LOCATION -----
    lastHeartbeatAt: {
      type: Date,
    },
    lastKnownIp: {
      type: String,
    },
    lastKnownLocation: {
      lat: { type: Number },
      lng: { type: Number },
      accuracy: { type: Number },
      timestamp: { type: Date },
    },
    // ----- SIM TRACKING -----
    simSlot1: {
      type: String,
      trim: true,
    },
    simSlot2: {
      type: String,
      trim: true,
    },
    simChangeDetected: {
      type: Boolean,
      default: false,
    },
    simChangedAt: {
      type: Date,
    },
    // How many days offline before auto-lock kicks in
    offlineLockThresholdDays: {
      type: Number,
      default: 3,
      min: [1, 'Offline lock threshold must be at least 1 day'],
    },
    // ----- TELEMETRY & STATE RECONCILIATION -----
    batteryLevel: {
      type: Number,
    },
    desiredLockState: {
      type: String,
      enum: {
        values: ['unlocked', 'locked', 'grace_period', 'warning', 'wiped'],
        message: '{VALUE} is not a valid desired lock state',
      },
      default: 'unlocked',
    },
    reportedLockState: {
      type: String,
      enum: {
        values: ['unlocked', 'locked', 'grace_period', 'warning', 'wiped'],
        message: '{VALUE} is not a valid reported lock state',
      },
      default: 'unlocked',
    },
    lastCommandStatus: {
      type: String,
      enum: {
        values: ['none', 'issued', 'acknowledged', 'failed', 'expired', 'cancelled'],
        message: '{VALUE} is not a valid last command status',
      },
      default: 'none',
    },
    lastIssuedRevision: {
      type: Number,
      default: 0,
    },
    lastAppliedRevision: {
      type: Number,
      default: 0,
    },
    lastAcknowledgedRevision: {
      type: Number,
      default: 0,
    },
    // ----- PENDING COMMAND (picked up by next heartbeat) -----
    pendingCommand: {
      type: {
        action:    { type: String, enum: ['LOCK', 'UNLOCK', 'WIPE'], required: true },
        reason:    { type: String },
        issuedBy:  { type: String },
        commandId: { type: String, required: true },
        revision:  { type: Number },
        createdAt: { type: Date, default: Date.now },
      },
      default: null,
    },
    // ----- ENROLLMENT -----
    isEnrolled: {
      type: Boolean,
      default: false,
    },
    enrolledAt: {
      type: Date,
    },
    // The token consumed for this enrollment
    tokenUsed: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Token',
    },
    // Hashed device secret - NEVER returned in queries
    deviceSecret: {
      type: String,
      select: false,
    },
    // ----- CUSTOMER INFORMATION -----
    customerName: {
      type: String,
      trim: true,
    },
    customerId: {
      type: String, // Aadhar / government ID number
      trim: true,
    },
    emiAmount: {
      type: Number,
      min: [0, 'EMI amount cannot be negative'],
    },
    emiDueDate: {
      type: Date,
    },
    // ----- SOFT DELETE -----
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'devices',
  }
);

// ===== INDEXES =====
// deviceId and imei unique indexes are created by unique:true on the schema fields
// Fast lookup: "all locked devices for this agent"
deviceSchema.index({ assignedAgent: 1, lockStatus: 1 });
// Identify stale devices that haven't sent heartbeats
deviceSchema.index({ lastHeartbeatAt: 1 });

// ===== QUERY MIDDLEWARE =====
// Exclude soft-deleted devices from normal queries
deviceSchema.pre(/^find/, function () {
  if (!this.getOptions().includeSoftDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

const Device = mongoose.model('Device', deviceSchema);

const commandHistorySchema = new mongoose.Schema(
  {
    commandId: {
      type: String,
      required: [true, 'Command ID is required'],
      unique: true,
      trim: true,
    },
    deviceId: {
      type: String,
      required: [true, 'Device ID is required'],
      trim: true,
      index: true,
    },
    action: {
      type: String,
      required: [true, 'Action is required'],
      enum: {
        values: ['LOCK', 'UNLOCK', 'WIPE'],
        message: '{VALUE} is not a valid command action',
      },
    },
    status: {
      type: String,
      enum: {
        values: ['issued', 'acknowledged', 'cancelled', 'expired'],
        message: '{VALUE} is not a valid command status',
      },
      default: 'issued',
    },
    revision: {
      type: Number,
    },
    issuedAt: {
      type: Date,
      default: Date.now,
    },
    acknowledgedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    collection: 'command_histories',
  }
);

// Indexes
commandHistorySchema.index({ deviceId: 1, status: 1 });

mongoose.model('CommandHistory', commandHistorySchema);

module.exports = Device;

