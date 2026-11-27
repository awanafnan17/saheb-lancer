/**
 * Device Integration Tests
 * 
 * Tests device enrollment, heartbeat, lock/unlock, and SIM change detection.
 * 
 * SECURITY NOTE:
 * - Tests verify token consumption on enrollment
 * - Tests verify device authentication with deviceId + secret
 * - Tests verify role restrictions on lock/unlock
 * - Socket.io events are not tested in integration (would require socket client)
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');

jest.setTimeout(60000);
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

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

process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';
process.env.PRIVATE_KEY_PATH = './keys/private.pem';
process.env.PUBLIC_KEY_PATH = './keys/public.pem';
process.env.COOKIE_SECRET = 'test-cookie-secret-that-is-32-chars!!';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.ACCESS_TOKEN_EXPIRY = '15m';
process.env.REFRESH_TOKEN_EXPIRY = '7d';
process.env.DEVICE_SECRET_LENGTH = '32';
process.env.API_BASE_URL = 'http://localhost:3001';

generateTestKeys();

const { app } = require('../server');
const User = require('../src/models/User.model');
const Token = require('../src/models/Token.model');
const Device = require('../src/models/Device.model');
const TokenWallet = require('../src/models/TokenWallet.model');

let mongoServer;
let adminToken, distributorToken, agentToken;
let adminId, superDistId, distributorId, agentId;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  const admin = await User.create({
    fullName: 'Test Admin',
    email: 'admin@device.com',
    phone: '+919999999999',
    passwordHash: hash,
    role: 'superadmin',
  });
  adminId = admin._id;

  const superDist = await User.create({
    fullName: 'Test SuperDist',
    email: 'superdist@device.com',
    phone: '+919888888888',
    passwordHash: hash,
    role: 'superdistributor',
    parentId: admin._id,
    createdBy: admin._id,
  });
  superDistId = superDist._id;

  const distributor = await User.create({
    fullName: 'Test Distributor',
    email: 'dist@device.com',
    phone: '+919777777777',
    passwordHash: hash,
    role: 'distributor',
    parentId: superDist._id,
    createdBy: superDist._id,
  });
  distributorId = distributor._id;

  const agent = await User.create({
    fullName: 'Test Agent',
    email: 'agent@device.com',
    phone: '+919666666666',
    passwordHash: hash,
    role: 'agent',
    parentId: distributor._id,
    createdBy: distributor._id,
  });
  agentId = agent._id;

  // Login
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@device.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@device.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;

  const loginAgent = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent@device.com', password: 'TestPass@123' });
  agentToken = loginAgent.body.data.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Device API Tests', () => {
  let enrolledDeviceId;
  let enrolledDeviceSecret;

  test('Agent enrolls device with sufficient tokens - 201', async () => {
    // First, create an available token for the agent
    const token = await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      issuedBy: distributorId,
      status: 'available',
      purchasePrice: 100,
    });
    await TokenWallet.findOneAndUpdate(
      { userId: agentId },
      { balance: 10 },
      { upsert: true }
    );

    const allocRes = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        customerName: 'Test Customer',
        customerId: '1234-5678-9012',
        emiAmount: 2000,
        emiDueDate: '2025-02-15T00:00:00.000Z',
      });

    expect(allocRes.statusCode).toBe(201);
    const tokenCode = allocRes.body.data.tokenCode;
    expect(tokenCode).toBeDefined();

    const res = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: tokenCode,
        imei: '123456789012345',
        deviceModel: 'Samsung Galaxy A14',
        androidVersion: '13',
        manufacturer: 'Samsung',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.deviceId).toBeDefined();
    expect(res.body.data.deviceId).not.toBeNull();
    expect(res.body.data.deviceId).not.toBe('');
    expect(res.body.data.rawSecret).toBeDefined();
    expect(res.body.data.rawSecret).not.toBeNull();
    expect(res.body.data.rawSecret).not.toBe('');

    const dbDevice = await Device.findOne({ deviceId: res.body.data.deviceId });
    expect(dbDevice).not.toBeNull();
    expect(res.body.data.deviceId).toBe(dbDevice.deviceId);

    enrolledDeviceId = res.body.data.deviceId;
    enrolledDeviceSecret = res.body.data.rawSecret;
  });

  test('Allocation fails with 400 if balance is 0', async () => {
    await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 0 });

    const res = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        customerName: 'No Balance Customer',
        customerId: '9999-9999',
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('TOKEN_INSUFFICIENT');
  });

  test('Self-enroll is blocked by default in all environments', async () => {
    const originalAllowSelf = process.env.ALLOW_SELF_ENROLLMENT;
    process.env.ALLOW_SELF_ENROLLMENT = 'false';

    try {
      const res = await request(app)
        .post('/api/v1/devices/self-enroll')
        .send({
          manufacturer: 'Google',
          deviceModel: 'Pixel 8',
          androidVersion: '14',
        });

      expect(res.statusCode).toBe(403);
      expect(res.body.errorCode).toBe('SELF_ENROLLMENT_DISABLED');
    } finally {
      process.env.ALLOW_SELF_ENROLLMENT = originalAllowSelf;
    }
  });

  test('Self-enroll succeeds if ALLOW_SELF_ENROLLMENT is true', async () => {
    const originalAllowSelf = process.env.ALLOW_SELF_ENROLLMENT;
    process.env.ALLOW_SELF_ENROLLMENT = 'true';

    try {
      const res = await request(app)
        .post('/api/v1/devices/self-enroll')
        .send({
          manufacturer: 'Google',
          deviceModel: 'Pixel 8',
          androidVersion: '14',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
    } finally {
      process.env.ALLOW_SELF_ENROLLMENT = originalAllowSelf;
    }
  });

  test('Reusing the same enrollment token code for a second device fails', async () => {
    const token = await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      status: 'available',
    });
    await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 5 });

    const alloc = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ customerName: 'Double Customer', customerId: '8888-8888' });
    const tokenCode = alloc.body.data.tokenCode;

    const enroll1 = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: tokenCode,
        imei: '888888888888881',
        deviceModel: 'Test S1',
      });
    expect(enroll1.statusCode).toBe(201);

    const enroll2 = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: tokenCode,
        imei: '888888888888882',
        deviceModel: 'Test S2',
      });
    expect(enroll2.statusCode).toBe(400);
    expect(enroll2.body.errorCode).toBe('ENROLLMENT_FAILED');
  });

  test('Concurrent enrollment requests using Promise.all fail cleanly with exactly one success', async () => {
    await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      issuedBy: distributorId,
      status: 'available',
      purchasePrice: 100,
    });
    await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 5 });
    const alloc = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ customerName: 'Concurrent Customer', customerId: '9999-9999' });
    const tokenCode = alloc.body.data.tokenCode;

    const enrollments = await Promise.all([
      request(app)
        .post('/api/v1/devices/enroll')
        .send({
          enrollmentToken: tokenCode,
          imei: '999999999999991',
          deviceModel: 'Concurrent Phone 1',
        }),
      request(app)
        .post('/api/v1/devices/enroll')
        .send({
          enrollmentToken: tokenCode,
          imei: '999999999999992',
          deviceModel: 'Concurrent Phone 2',
        }),
    ]);

    const successRes = enrollments.find(r => r.statusCode === 201);
    const failureRes = enrollments.find(r => r.statusCode === 400);

    expect(successRes).toBeDefined();
    expect(failureRes).toBeDefined();
    expect(failureRes.body.errorCode).toBe('ENROLLMENT_FAILED');

    const devices = await Device.find({
      imei: { $in: ['999999999999991', '999999999999992'] },
    });
    expect(devices.length).toBe(1);

    const tokenCheck = await Token.findOne({ tokenCode });
    expect(tokenCheck.status).toBe('consumed');
    expect(tokenCheck.usedForDevice.toString()).toBe(devices[0]._id.toString());
  });

  test('Expired enrollment token fails with generic error', async () => {
    const token = await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      status: 'allocated',
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: token.tokenCode,
        imei: '777777777777771',
        deviceModel: 'Expired S1',
      });
    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('ENROLLMENT_FAILED');
  });

  test('Invalid enrollment token fails with generic error', async () => {
    const res = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: 'does-not-exist-at-all',
        imei: '666666666666661',
        deviceModel: 'Invalid Model',
      });
    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('ENROLLMENT_FAILED');
  });

  test('Failed enrollment (e.g. duplicate IMEI) does not consume the token', async () => {
    const token = await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      status: 'available',
    });
    await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 5 });

    const alloc = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ customerName: 'Failing Customer', customerId: '5555-5555' });
    const tokenCode = alloc.body.data.tokenCode;

    await Device.create({
      deviceId: uuidv4(),
      imei: '111112222233333',
      deviceModel: 'Conflict Phone',
      deviceSecret: 'dummy',
      isEnrolled: true,
      assignedAgent: agentId,
      assignedDistributor: distributorId,
      assignedSuperDistributor: adminId,
    });

    const res = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: tokenCode,
        imei: '111112222233333',
        deviceModel: 'Some Model',
      });
    expect(res.statusCode).toBe(409);

    const tokenCheck = await Token.findOne({ tokenCode });
    expect(tokenCheck.status).toBe('allocated');
    expect(tokenCheck.usedForDevice || null).toBeNull();
  });

  test('Device heartbeat with valid secret - 200', async () => {
    if (!enrolledDeviceId || !enrolledDeviceSecret) {
      const token = await Token.create({
        tokenCode: uuidv4(),
        issuedTo: agentId,
        status: 'available',
      });
      await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 10 }, { upsert: true });

      const alloc = await request(app)
        .post('/api/v1/tokens/allocate-license')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ customerName: 'Heartbeat Customer', customerId: '1111-2222' });
      const tokenCode = alloc.body.data.tokenCode;

      const enrollRes = await request(app)
        .post('/api/v1/devices/enroll')
        .send({
          enrollmentToken: tokenCode,
          imei: '111111111111111',
          deviceModel: 'Test Phone',
          manufacturer: 'Test',
        });

      expect(enrollRes.body.data.deviceId).toBeDefined();
      expect(enrollRes.body.data.deviceId).not.toBeNull();
      expect(enrollRes.body.data.deviceId).not.toBe('');
      expect(enrollRes.body.data.rawSecret).toBeDefined();
      expect(enrollRes.body.data.rawSecret).not.toBeNull();
      expect(enrollRes.body.data.rawSecret).not.toBe('');

      enrolledDeviceId = enrollRes.body.data.deviceId;
      enrolledDeviceSecret = enrollRes.body.data.rawSecret;
    }

    expect(enrolledDeviceId).toBeDefined();
    expect(enrolledDeviceId).not.toBeNull();
    expect(enrolledDeviceId).not.toBe('');
    expect(enrolledDeviceSecret).toBeDefined();
    expect(enrolledDeviceSecret).not.toBeNull();
    expect(enrolledDeviceSecret).not.toBe('');

    const res = await request(app)
      .post(`/api/v1/devices/${enrolledDeviceId}/heartbeat`)
      .set('Authorization', `Device ${enrolledDeviceId}:${enrolledDeviceSecret}`)
      .send({
        simSlot1: '9876543210',
        lat: 28.6139,
        lng: 77.209,
        accuracy: 10,
        batteryLevel: 85,
        isOnline: true,
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('Device heartbeat with invalid secret - 401', async () => {
    expect(enrolledDeviceId).toBeDefined();
    expect(enrolledDeviceId).not.toBeNull();
    expect(enrolledDeviceId).not.toBe('');

    const res = await request(app)
      .post(`/api/v1/devices/${enrolledDeviceId}/heartbeat`)
      .set('Authorization', `Device ${enrolledDeviceId}:invalid-secret-here`)
      .send({
        simSlot1: '9876543210',
        batteryLevel: 50,
      });

    expect(res.statusCode).toBe(401);
    expect(res.body.errorCode).toBe('DEVICE_AUTH_FAILED');
  });

  test('Lock device as distributor - 200', async () => {
    expect(enrolledDeviceId).toBeDefined();
    expect(enrolledDeviceId).not.toBeNull();
    expect(enrolledDeviceId).not.toBe('');

    const res = await request(app)
      .post(`/api/v1/devices/${enrolledDeviceId}/lock`)
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({ reason: 'EMI payment missed for December' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.lockStatus).toBe('locked');
  });

  test('Agent tries to lock device - 403', async () => {
    const token = await Token.create({
      tokenCode: uuidv4(),
      issuedTo: agentId,
      status: 'available',
    });
    await TokenWallet.findOneAndUpdate({ userId: agentId }, { balance: 10 }, { upsert: true });

    const alloc = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ customerName: 'Lock Trial Customer', customerId: '2222-3333' });
    const tokenCode = alloc.body.data.tokenCode;

    const enrollRes = await request(app)
      .post('/api/v1/devices/enroll')
      .send({
        enrollmentToken: tokenCode,
        imei: '222222222222222',
        deviceModel: 'Another Phone',
        manufacturer: 'Test',
      });

    const newDeviceId = enrollRes.body.data.deviceId;
    expect(newDeviceId).toBeDefined();
    expect(newDeviceId).not.toBeNull();
    expect(newDeviceId).not.toBe('');

    const res = await request(app)
      .post(`/api/v1/devices/${newDeviceId}/lock`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ reason: 'Should not work' });

    expect(res.statusCode).toBe(403);
  });

  test('SIM change detection on heartbeat', async () => {
    expect(enrolledDeviceId).toBeDefined();
    expect(enrolledDeviceId).not.toBeNull();
    expect(enrolledDeviceId).not.toBe('');

    // First heartbeat with SIM 1
    await request(app)
      .post(`/api/v1/devices/${enrolledDeviceId}/heartbeat`)
      .set('Authorization', `Device ${enrolledDeviceId}:${enrolledDeviceSecret}`)
      .send({
        simSlot1: '9876543210',
        batteryLevel: 80,
      });

    // Second heartbeat with DIFFERENT SIM
    const res = await request(app)
      .post(`/api/v1/devices/${enrolledDeviceId}/heartbeat`)
      .set('Authorization', `Device ${enrolledDeviceId}:${enrolledDeviceSecret}`)
      .send({
        simSlot1: '1111111111',
        batteryLevel: 75,
      });

    expect(res.statusCode).toBe(200);

    // Verify SIM change was detected in the database
    const device = await Device.findOne({ deviceId: enrolledDeviceId });
    expect(device.simChangeDetected).toBe(true);
    expect(device.simChangedAt).toBeDefined();
  });

  test('Lock device with unknown device ID - 404', async () => {
    const unknownId = uuidv4();
    const res = await request(app)
      .post(`/api/v1/devices/${unknownId}/lock`)
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({ reason: 'Test unknown device' });

    expect(res.statusCode).toBe(404);
    expect(res.body.errorCode).toBe('DEVICE_NOT_FOUND');
  });

  test('Lock device with malformed device ID - 400', async () => {
    const malformedId = 'not-a-valid-uuid-or-mongoid';
    const res = await request(app)
      .post(`/api/v1/devices/${malformedId}/lock`)
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({ reason: 'Test malformed ID' });

    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('VALIDATION_ERROR');
  });
});
