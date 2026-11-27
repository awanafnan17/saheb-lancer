/**
 * User Model - MLM Hierarchy User Management
 * 
 * Supports the 4-level hierarchy: SuperAdmin → SuperDistributor → 
 * Distributor → Agent. Each user has a parentId linking to their
 * creator/superior in the hierarchy.
 * 
 * Critical security: passwordHash is NEVER returned in queries unless
 * explicitly selected with .select('+passwordHash').
 * 
 * SECURITY NOTE:
 * - passwordHash has select:false - never returned in normal queries
 * - Account lockout after 5 failed login attempts (30 min lockout)
 * - findInHierarchy static method uses $graphLookup for efficient tree traversal
 */

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxLength: [100, 'Full name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [
        /^(\+91[\-\s]?)?[0]?(91)?[6-9]\d{9}$|^\+?[1-9]\d{1,14}$/,
        'Please provide a valid phone number',
      ],
    },
    // NEVER returned in queries unless explicitly selected
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: ['superadmin', 'superdistributor', 'distributor', 'agent'],
        message: '{VALUE} is not a valid role',
      },
    },
    // Points to the user's creator/superior in the hierarchy
    // null for superadmin (top of hierarchy)
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    // Account lockout fields
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    // Login audit fields
    lastLoginAt: {
      type: Date,
    },
    lastLoginIp: {
      type: String,
    },
    // Who created this user
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
    collection: 'users',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ===== INDEXES =====
// Email uniqueness is already enforced by unique: true above
// Compound index for common queries: filter by role + active + not deleted
userSchema.index({ role: 1, isActive: 1, isDeleted: 1 });
// Parent lookup for hierarchy traversal
userSchema.index({ parentId: 1 });

// ===== VIRTUALS =====
/**
 * Returns true if the account is currently locked due to too many 
 * failed login attempts.
 */
userSchema.virtual('isAccountLocked').get(function () {
  if (!this.lockUntil) return false;
  return this.lockUntil > Date.now();
});

// ===== STATIC METHODS =====
/**
 * Find all descendant user IDs recursively using MongoDB $graphLookup.
 * This walks the parentId chain downward from the given userId.
 * 
 * @param {ObjectId|string} userId - The root user ID
 * @returns {Promise<ObjectId[]>} Array of descendant user IDs (including the root)
 */
userSchema.statics.findInHierarchy = async function (userId) {
  const result = await this.aggregate([
    { $match: { _id: new mongoose.Types.ObjectId(userId) } },
    {
      $graphLookup: {
        from: 'users',
        startWith: '$_id',
        connectFromField: '_id',
        connectToField: 'parentId',
        as: 'descendants',
        restrictSearchWithMatch: { isDeleted: false },
      },
    },
    {
      $project: {
        descendantIds: {
          $map: {
            input: '$descendants',
            as: 'd',
            in: '$$d._id',
          },
        },
      },
    },
  ]);

  if (!result.length) return [new mongoose.Types.ObjectId(userId)];

  // Include the root user's own ID
  const ids = result[0].descendantIds || [];
  ids.push(new mongoose.Types.ObjectId(userId));
  return ids;
};

// ===== QUERY MIDDLEWARE =====
// Exclude soft-deleted users from normal queries
userSchema.pre(/^find/, function () {
  // Allow opt-out via query option: .setOptions({ includeSoftDeleted: true })
  if (!this.getOptions().includeSoftDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

const User = mongoose.model('User', userSchema);

module.exports = User;
