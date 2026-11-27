/**
 * Administrative Script - Create EMM Diagnostic Attempt Registry Entry
 * 
 * Usage: node scripts/create_diagnostic_attempt.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const crypto = require('crypto');
const DiagnosticAttempt = require('../src/models/DiagnosticAttempt.model');

const createAttempt = async () => {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('MONGODB_URI not set in environment');
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const attemptId = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000); // Expires in 2 hours

    const attempt = await DiagnosticAttempt.create({
      attemptId,
      expiresAt,
      status: 'active',
      expectedVersionCode: 14,
      maxEvents: 50,
      eventCount: 0,
    });

    console.log('Diagnostic attempt registered successfully:');
    console.log(`  Attempt ID:            ${attempt.attemptId}`);
    console.log(`  Expected Version Code: ${attempt.expectedVersionCode}`);
    console.log(`  Expires At:            ${attempt.expiresAt.toISOString()}`);
    console.log(`  Max Events:            ${attempt.maxEvents}`);

    await mongoose.disconnect();
    
    // Output just the raw attempt ID on the last line for easy scripting/extraction
    console.log(attemptId);
  } catch (error) {
    console.error('Failed to create diagnostic attempt:', error.message);
    process.exit(1);
  }
};

createAttempt();
