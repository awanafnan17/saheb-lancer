/**
 * Database Seed Script - Create Initial Super Admin
 * 
 * Usage: node scripts/seedAdmin.js
 * 
 * Creates the first SuperAdmin account using environment variables.
 * This account is the root of the entire hierarchy.
 * 
 * SECURITY NOTE:
 * - Seed credentials must come from environment variables
 * - This script is idempotent - won't create duplicates
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../src/models/User.model');

const seedAdmin = async () => {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('MONGODB_URI not set in environment');
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const emailEnv = process.env.SEED_ADMIN_EMAIL;
    const passwordEnv = process.env.SEED_ADMIN_PASSWORD;

    if (!emailEnv || !passwordEnv) {
      console.error('ERROR: SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD environment variables are required.');
      process.exit(1);
    }

    const email = emailEnv;
    const password = passwordEnv;
    const fullName = process.env.SEED_ADMIN_FULLNAME || 'Super Admin';
    const phone = process.env.SEED_ADMIN_PHONE || '+10000000000';

    // Check if admin already exists
    const existing = await User.findOne({ email }).setOptions({ includeSoftDeleted: true });
    if (existing) {
      console.log('SuperAdmin already exists:', email);
      await mongoose.disconnect();
      return;
    }

    const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const admin = await User.create({
      fullName,
      email,
      phone,
      passwordHash,
      role: 'superadmin',
      parentId: null,
      isActive: true,
    });

    console.log('SuperAdmin created successfully:');
    console.log(`  ID:    ${admin._id}`);
    console.log(`  Email: ${admin.email}`);
    console.log(`  Name:  ${admin.fullName}`);
    console.log(`  Role:  ${admin.role}`);
    console.log('\nStore the administrator credentials in an approved secrets manager.');

    await mongoose.disconnect();
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exit(1);
  }
};

seedAdmin();
