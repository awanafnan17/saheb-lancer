/**
 * Settings Model - Global System Configuration Settings
 *
 * Persists general settings, timezone settings, session timeout configurations,
 * and notification preferences.
 *
 * SECURITY NOTE:
 * - Read/Write are protected and restricted to authenticated operators
 * - Write mutations are restricted to the SuperAdmin role
 */

const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Settings key is required'],
      unique: true,
      trim: true,
    },
    value: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Settings value is required'],
    },
  },
  {
    timestamps: true,
    collection: 'settings',
  }
);

const Settings = mongoose.model('Settings', settingsSchema);

module.exports = Settings;
