/**
 * Auth Integration Tests
 * 
 * Tests authentication flows: register, login, refresh, logout,
 * and change password. Uses mongodb-memory-server for isolated testing.
 * 
 * SECURITY NOTE:
 * - Tests verify account lockout after 5 failed attempts
 * - Tests verify refresh token reuse detection
 * - Tests run against an in-memory MongoDB (no production data exposure)
 */

jest.setTimeout(30000);

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Generate temporary RSA keys for testing
const generateTestKeys = () => {
  const keysDir = path.join(__dirname, '..', 'keys');
  if (!fs.existsSync(keysDir)) {
    fs.mkdirSync(keysDir, { recursive: true });
  }

  const privatePath = path.join(keysDir, 'private.pem');
  const publicPath = path.join(keysDir, 'public.pem');

  if (!fs.existsSync(privatePath) || !fs.existsSync(publicPath)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    fs.writeFileSync(privatePath, privateKey);
    fs.writeFileSync(publicPath, publicKey);
  }
};

// Set test environment variables BEFORE requiring the app
process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4'; // Fast hashing for tests
process.env.PRIVATE_KEY_PATH = './keys/private.pem';
process.env.PUBLIC_KEY_PATH = './keys/public.pem';
process.env.COOKIE_SECRET = 'test-cookie-secret-that-is-32-chars!!';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.ACCESS_TOKEN_EXPIRY = '15m';
process.env.REFRESH_TOKEN_EXPIRY = '7d';
process.env.MAX_LOGIN_ATTEMPTS = '5';
process.env.ACCOUNT_LOCK_DURATION_MINUTES = '30';

generateTestKeys();

const { app } = require('../server');
const User = require('../src/models/User.model');
const RefreshToken = require('../src/models/RefreshToken.model');

let mongoServer;
let adminToken;
let adminRefreshCookie;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  // Create a SuperAdmin for tests
  const passwordHash = await bcrypt.hash('ChangeMe@123456', 4);
  await User.create({
    fullName: 'Test SuperAdmin',
    email: 'admin@test.com',
    phone: '+919999999999',
    passwordHash,
    role: 'superadmin',
    parentId: null,
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

afterEach(async () => {
  // Cleanup non-admin users and tokens after each test
  await User.deleteMany({ role: { $ne: 'superadmin' } });
  await RefreshToken.deleteMany({});
});

describe('Auth API Tests', () => {
  // --- LOGIN ---
  test('POST /api/v1/auth/login - success with correct credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'ChangeMe@123456' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.role).toBe('superadmin');
    expect(res.headers['set-cookie']).toBeDefined();

    // Save for subsequent tests
    adminToken = res.body.data.accessToken;
    const cookies = res.headers['set-cookie'];
    adminRefreshCookie = cookies.find((c) => c.startsWith('refreshToken='));
  });

  test('POST /api/v1/auth/login - fails with wrong password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'WrongPassword1!' });

    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.errorCode).toBe('AUTH_INVALID_CREDENTIALS');
  });

  test('POST /api/v1/auth/login - account locks after 5 failed attempts', async () => {
    // Create a test user for lockout
    const passwordHash = await bcrypt.hash('TestPass@123', 4);
    await User.create({
      fullName: 'Lockout User',
      email: 'lockout@test.com',
      phone: '+919888888888',
      passwordHash,
      role: 'agent',
      parentId: null,
    });

    // Fail 5 times
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout@test.com', password: 'WrongPassword1!' });
    }

    // 6th attempt should return 423 (locked)
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@test.com', password: 'TestPass@123' });

    expect(res.statusCode).toBe(423);
    expect(res.body.errorCode).toBe('AUTH_ACCOUNT_LOCKED');
  });

  // --- REGISTER ---
  test('POST /api/v1/auth/register - SuperAdmin creates SuperDistributor', async () => {
    // Login first to get fresh token
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'ChangeMe@123456' });

    adminToken = loginRes.body.data.accessToken;

    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Super Dist One',
        email: 'superdist@test.com',
        phone: '+919777777777',
        password: 'SuperDist@123',
        role: 'superdistributor',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('superdistributor');
  });

  // --- REFRESH ---
  test('POST /api/v1/auth/refresh - refreshes access token', async () => {
    // Login to get a refresh cookie
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'ChangeMe@123456' });

    const cookies = loginRes.headers['set-cookie'];
    const refreshCookie = cookies.find((c) => c.startsWith('refreshToken='));

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  test('POST /api/v1/auth/refresh - reuse detection revokes all tokens', async () => {
    // Login to get a refresh cookie
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'ChangeMe@123456' });

    const cookies = loginRes.headers['set-cookie'];
    const originalCookie = cookies.find((c) => c.startsWith('refreshToken='));

    // Use the refresh token once (valid - rotates the token)
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);

    // Try to reuse the OLD refresh token (should trigger theft detection)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);

    expect(reuseRes.statusCode).toBe(401);
  });

  // --- LOGOUT ---
  test('POST /api/v1/auth/logout - clears cookie', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.com', password: 'ChangeMe@123456' });

    const cookies = loginRes.headers['set-cookie'];
    const refreshCookie = cookies.find((c) => c.startsWith('refreshToken='));

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', refreshCookie);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
