/**
 * Security Integration Tests for Batch 16G
 */

jest.setTimeout(60000);

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Set test environment variables BEFORE requiring the app
process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4'; // Fast hashing for tests
process.env.PRIVATE_KEY_PATH = './keys/private.pem';
process.env.PUBLIC_KEY_PATH = './keys/public.pem';
process.env.COOKIE_SECRET = 'test-cookie-secret-that-is-32-chars!!';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.ACCESS_TOKEN_EXPIRY = '15m';
process.env.REFRESH_TOKEN_EXPIRY = '7d';
process.env.MAX_LOGIN_ATTEMPTS = '3'; // Hard lockout at 3 for faster test
process.env.ACCOUNT_LOCK_DURATION_MINUTES = '1'; // 1 minute lockout for testing cooldown expiry

const { app } = require('../server');
const User = require('../src/models/User.model');
const TokenWallet = require('../src/models/TokenWallet.model');
const Token = require('../src/models/Token.model');
const logger = require('../src/utils/logger');
const { signAccessToken } = require('../src/config/jwt');

let mongoServer;
let superAdminUser;
let superDistUser;
let distUser;
let agentUser;
let otherDistUser;
let otherAgentUser;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const passwordHash = await bcrypt.hash('Password@123', 4);

  // Set up hierarchy: SuperAdmin -> SuperDistributor -> Distributor -> Agent
  superAdminUser = await User.create({
    fullName: 'SA User',
    email: 'sa@test.com',
    phone: '+919999900000',
    passwordHash,
    role: 'superadmin',
    parentId: null,
  });

  superDistUser = await User.create({
    fullName: 'SD User',
    email: 'sd@test.com',
    phone: '+919999900001',
    passwordHash,
    role: 'superdistributor',
    parentId: superAdminUser._id,
  });

  distUser = await User.create({
    fullName: 'Dist User',
    email: 'dist@test.com',
    phone: '+919999900002',
    passwordHash,
    role: 'distributor',
    parentId: superDistUser._id,
  });

  agentUser = await User.create({
    fullName: 'Agent User',
    email: 'agent@test.com',
    phone: '+919999900003',
    passwordHash,
    role: 'agent',
    parentId: distUser._id,
  });

  // A sibling branch distributor under a different SuperDistributor for hierarchy privacy tests
  otherDistUser = await User.create({
    fullName: 'Other Dist User',
    email: 'otherdist@test.com',
    phone: '+919999900004',
    passwordHash,
    role: 'distributor',
    parentId: superAdminUser._id, // Under superadmin, not superDistUser
  });

  otherAgentUser = await User.create({
    fullName: 'Other Agent User',
    email: 'otheragent@test.com',
    phone: '+919999900005',
    passwordHash,
    role: 'agent',
    parentId: otherDistUser._id, // under other distributor
  });

  // Create wallets and mint tokens for testing transfers
  await TokenWallet.create({ userId: superDistUser._id, balance: 100 });
  await TokenWallet.create({ userId: distUser._id, balance: 50 });
  await TokenWallet.create({ userId: agentUser._id, balance: 10 });
  await TokenWallet.create({ userId: otherDistUser._id, balance: 0 });
  await TokenWallet.create({ userId: otherAgentUser._id, balance: 0 });

  for (let i = 0; i < 50; i++) {
    await Token.create({
      tokenCode: `TK-${distUser._id}-${i}`,
      issuedTo: distUser._id,
      status: 'available',
    });
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Security Hardening Integration Tests', () => {
  
  describe('Winston Logger Sensitive Data Redaction (10F-011)', () => {
    test('logger.redactSensitive redacts all scoped sensitive fields', () => {
      const sensitiveData = {
        password: 'my-super-secret-password',
        authorization: 'Bearer jwt-token-content',
        cookie: 'session=12345678',
        token: 'jwt-token-string',
        otp: '123456',
        privateKey: '-----BEGIN PRIVATE KEY-----...',
        simIdentifier: '123456789012345',
        deviceSecret: 'dev-secret-hash',
        paymentSecret: 'razorpay-secret-key',
        enrollmentToken: 'enrollment-code-uuid',
        safeKey: 'non-sensitive-value',
      };

      const redacted = logger.redactSensitive(sensitiveData);

      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.authorization).toBe('[REDACTED]');
      expect(redacted.cookie).toBe('[REDACTED]');
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.otp).toBe('[REDACTED]');
      expect(redacted.privateKey).toBe('[REDACTED]');
      expect(redacted.simIdentifier).toBe('[REDACTED]');
      expect(redacted.deviceSecret).toBe('[REDACTED]');
      expect(redacted.paymentSecret).toBe('[REDACTED]');
      expect(redacted.enrollmentToken).toBe('[REDACTED]');
      expect(redacted.safeKey).toBe('non-sensitive-value');
    });
  });

  describe('Brute-force lockout and user enumeration timing defense (10F-004)', () => {
    test('non-existent user login returns uniform AUTH_INVALID_CREDENTIALS error', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nonexistent@test.com', password: 'wrongpassword' });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.errorCode).toBe('AUTH_INVALID_CREDENTIALS');
      expect(res.body.message).toBe('Invalid email or password.');
    });

    test('inactive user login returns uniform AUTH_INVALID_CREDENTIALS error to prevent active state exposure', async () => {
      // Temporarily deactivate agent
      await User.findByIdAndUpdate(agentUser._id, { isActive: false });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent@test.com', password: 'Password@123' });

      // Reactivate agent
      await User.findByIdAndUpdate(agentUser._id, { isActive: true });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.errorCode).toBe('AUTH_INVALID_CREDENTIALS');
      expect(res.body.message).toBe('Invalid email or password.');
    });

    test('cooldown lockout resets failed attempts on first failed login after expiration', async () => {
      const testUser = await User.create({
        fullName: 'Lockout Test',
        email: 'lockout-test@test.com',
        phone: '+919999900099',
        passwordHash: await bcrypt.hash('Password@123', 4),
        role: 'agent',
        parentId: null,
      });

      // Fail 3 times (the MAX_LOGIN_ATTEMPTS for tests is set to 3)
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email: 'lockout-test@test.com', password: 'WrongPassword' });
      }

      // 4th attempt: user is locked out
      let res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout-test@test.com', password: 'Password@123' });

      expect(res.statusCode).toBe(423);
      expect(res.body.errorCode).toBe('AUTH_ACCOUNT_LOCKED');

      // Fast forward lockUntil (simulate time elapsed)
      await User.findByIdAndUpdate(testUser._id, {
        lockUntil: new Date(Date.now() - 1000) // Expiration in the past
      });

      // Now, try failed attempt again. It should NOT immediately lock, it should reset failed count and increment to 1.
      res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout-test@test.com', password: 'WrongPassword' });

      expect(res.statusCode).toBe(401);
      expect(res.body.errorCode).toBe('AUTH_INVALID_CREDENTIALS');

      // Attempt login again. Since count was reset to 1 and incremented to 1, this second failed attempt should still be 401 (not locked).
      res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout-test@test.com', password: 'WrongPassword' });

      expect(res.statusCode).toBe(401);
      expect(res.body.errorCode).toBe('AUTH_INVALID_CREDENTIALS');
    });
  });

  describe('MLM Hierarchy Privacy & Token Isolation Gates (10F-005)', () => {
    test('distributor can transfer tokens to their direct child agent', async () => {
      const distToken = signAccessToken({ sub: distUser._id, role: 'distributor', sessionId: 's1' });

      const res = await request(app)
        .post('/api/v1/tokens/transfer')
        .set('Authorization', `Bearer ${distToken}`)
        .send({ receiverId: agentUser._id, amount: 5, note: 'Valid distributor-to-agent transfer' });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.transaction).toBeDefined();
    });

    test('distributor cannot transfer tokens to sibling branch or unrelated distributor', async () => {
      const distToken = signAccessToken({ sub: distUser._id, role: 'distributor', sessionId: 's2' });

      const res = await request(app)
        .post('/api/v1/tokens/transfer')
        .set('Authorization', `Bearer ${distToken}`)
        .send({ receiverId: otherAgentUser._id, amount: 5, note: 'Should be blocked' });

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Receiver is outside your direct hierarchy branch');
    });

    test('distributor cannot transfer tokens to another distributor (invalid role transition)', async () => {
      // Create another distributor under the same SuperDistributor (sdUser)
      const siblingDist = await User.create({
        fullName: 'Sibling Dist',
        email: 'sibdist@test.com',
        phone: '+919999900010',
        passwordHash: 'dummy',
        role: 'distributor',
        parentId: superDistUser._id,
      });

      const distToken = signAccessToken({ sub: distUser._id, role: 'distributor', sessionId: 's3' });

      const res = await request(app)
        .post('/api/v1/tokens/transfer')
        .set('Authorization', `Bearer ${distToken}`)
        .send({ receiverId: siblingDist._id, amount: 5, note: 'Invalid role transition' });

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('cannot transfer to');
    });

    test('agent cannot transfer tokens to upline distributor (invalid role direction)', async () => {
      const agentToken = signAccessToken({ sub: agentUser._id, role: 'agent', sessionId: 's4' });

      const res = await request(app)
        .post('/api/v1/tokens/transfer')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ receiverId: distUser._id, amount: 1, note: 'Upline transfer' });

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('cannot transfer to');
    });
  });
});
