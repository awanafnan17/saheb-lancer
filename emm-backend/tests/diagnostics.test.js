/**
   * Provisioning Diagnostics Endpoint Tests
   */

const request = require('supertest');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { app } = require('../server');
const DiagnosticAttempt = require('../src/models/DiagnosticAttempt.model');
const ProvisioningDiagnostic = require('../src/models/ProvisioningDiagnostic.model');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri);
  }
  process.env.DIAGNOSTICS_IP_HASH_SECRET = 'test_ip_hash_secret_key';
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Provisioning Diagnostics API Endpoint Tests', () => {
  beforeEach(async () => {
    await DiagnosticAttempt.collection.deleteMany({});
    await ProvisioningDiagnostic.collection.deleteMany({});
  });

  test('POST /api/v1/provisioning-diagnostics with valid attempt stores diagnostic log and returns 204', async () => {
    // 1. Create a valid diagnostic attempt
    const attemptId = 'valid_attempt_12345';
    const expiresAt = new Date(Date.now() + 60000); // Expires in 60 seconds
    const attempt = new DiagnosticAttempt({
      attemptId,
      expiresAt,
      status: 'active',
      expectedVersionCode: 14,
      maxEvents: 10,
      eventCount: 0,
    });
    await attempt.save();

    // 2. Make valid request
    const payload = {
      attemptId,
      stage: 'APP_ON_CREATE',
      versionCode: 14,
      sdkInt: 34,
      timestamp: new Date().toISOString(),
      extraFieldToDiscard: 'should_be_ignored',
    };

    const res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);

    expect(res.statusCode).toBe(204);

    // Verify it is stored in database
    const saved = await ProvisioningDiagnostic.findOne({ attemptId });
    expect(saved).not.toBeNull();
    expect(saved.stage).toBe('APP_ON_CREATE');
    expect(saved.appVersion).toBe(14);
    expect(saved.sdkInt).toBe(34);
    expect(saved.extraFieldToDiscard).toBeUndefined(); // Discard unexpected fields

    // Verify sourceIpHash is HMAC
    const expectedHash = crypto
      .createHmac('sha256', process.env.DIAGNOSTICS_IP_HASH_SECRET)
      .update('::ffff:127.0.0.1')
      .digest('hex');
    expect(saved.sourceIpHash).toBe(expectedHash);

    // Verify eventCount incremented in attempt registry
    const updatedAttempt = await DiagnosticAttempt.findOne({ attemptId });
    expect(updatedAttempt.eventCount).toBe(1);
  });

  test('POST /api/v1/provisioning-diagnostics with unknown attempt ID returns 204 without database storage', async () => {
    const payload = {
      attemptId: 'unknown_attempt_99999',
      stage: 'APP_ON_CREATE',
      versionCode: 14,
      sdkInt: 34,
      timestamp: new Date().toISOString(),
    };

    const res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);

    expect(res.statusCode).toBe(204);

    const saved = await ProvisioningDiagnostic.findOne({ attemptId: 'unknown_attempt_99999' });
    expect(saved).toBeNull();
  });

  test('POST /api/v1/provisioning-diagnostics with expired attempt returns 204 without database storage', async () => {
    const attemptId = 'expired_attempt_12345';
    const expiresAt = new Date(Date.now() - 1000); // Expired 1 second ago
    const attempt = new DiagnosticAttempt({
      attemptId,
      expiresAt,
      status: 'active',
      expectedVersionCode: 14,
      maxEvents: 10,
      eventCount: 0,
    });
    await attempt.save();

    const payload = {
      attemptId,
      stage: 'APP_ON_CREATE',
      versionCode: 14,
      sdkInt: 34,
      timestamp: new Date().toISOString(),
    };

    const res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);

    expect(res.statusCode).toBe(204);

    const saved = await ProvisioningDiagnostic.findOne({ attemptId });
    expect(saved).toBeNull();
  });

  test('POST /api/v1/provisioning-diagnostics with invalid stage returns 204 without database storage', async () => {
    const attemptId = 'valid_attempt_12345';
    const expiresAt = new Date(Date.now() + 60000);
    const attempt = new DiagnosticAttempt({
      attemptId,
      expiresAt,
      status: 'active',
      expectedVersionCode: 14,
      maxEvents: 10,
      eventCount: 0,
    });
    await attempt.save();

    const payload = {
      attemptId,
      stage: 'INVALID_STAGE_VALUE',
      versionCode: 14,
      sdkInt: 34,
      timestamp: new Date().toISOString(),
    };

    const res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);

    expect(res.statusCode).toBe(204);

    const saved = await ProvisioningDiagnostic.findOne({ attemptId });
    expect(saved).toBeNull();
  });

  test('POST /api/v1/provisioning-diagnostics enforces event limit', async () => {
    const attemptId = 'valid_attempt_12345';
    const expiresAt = new Date(Date.now() + 60000);
    const attempt = new DiagnosticAttempt({
      attemptId,
      expiresAt,
      status: 'active',
      expectedVersionCode: 14,
      maxEvents: 1, // Max 1 event
      eventCount: 0,
    });
    await attempt.save();

    const payload = {
      attemptId,
      stage: 'APP_ON_CREATE',
      versionCode: 14,
      sdkInt: 34,
      timestamp: new Date().toISOString(),
    };

    // First request should succeed
    let res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);
    expect(res.statusCode).toBe(204);

    // Second request should exceed maxEvents limit and return 204 without storing
    res = await request(app)
      .post('/api/v1/provisioning-diagnostics')
      .send(payload);
    expect(res.statusCode).toBe(204);

    const count = await ProvisioningDiagnostic.countDocuments({ attemptId });
    expect(count).toBe(1); // Only 1 event is stored
  });
});
