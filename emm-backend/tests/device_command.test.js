/**
 * Device Command and Security Integration Tests
 * 
 * Target Issues:
 * - 10F-006 Command acknowledgement BOLA protection
 * - 10F-007 Command replay vulnerability
 * - 10D-005 Command replay protection dependency
 * - 10F-010 Missing validators for command ack and self-enroll endpoints
 * - 10D-009 WIPE command enum contract validation
 * - Related command idempotency and device route validation
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');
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

jest.setTimeout(60000);
generateTestKeys();

const { app } = require('../server');
const User = require('../src/models/User.model');
const Token = require('../src/models/Token.model');
const Device = require('../src/models/Device.model');

let mongoServer;
let adminToken, distributorToken, agentToken;
let adminId, distributorId, agentId;
let device1, device2;
let device1Secret, device2Secret;
let deviceId1, deviceId2;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  const admin = await User.create({
    fullName: 'Test Admin',
    email: 'admin@devicecmd.com',
    phone: '+919999999991',
    passwordHash: hash,
    role: 'superadmin',
  });
  adminId = admin._id;

  const distributor = await User.create({
    fullName: 'Test Distributor',
    email: 'dist@devicecmd.com',
    phone: '+919777777771',
    passwordHash: hash,
    role: 'distributor',
    parentId: admin._id,
    createdBy: admin._id,
  });
  distributorId = distributor._id;

  const agent = await User.create({
    fullName: 'Test Agent',
    email: 'agent@devicecmd.com',
    phone: '+919666666661',
    passwordHash: hash,
    role: 'agent',
    parentId: distributor._id,
    createdBy: distributor._id,
  });
  agentId = agent._id;

  // Login
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@devicecmd.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@devicecmd.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;

  const loginAgent = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent@devicecmd.com', password: 'TestPass@123' });
  agentToken = loginAgent.body.data.accessToken;

  // Create two devices for scope / BOLA tests
  deviceId1 = uuidv4();
  deviceId2 = uuidv4();

  const rawSecret1 = 'secret-device-1-very-long-secret-key-32-chars';
  const hashedSecret1 = await bcrypt.hash(rawSecret1, 4);
  device1 = await Device.create({
    deviceId: deviceId1,
    imei: '123456789012341',
    deviceModel: 'Samsung Galaxy S23',
    assignedAgent: agentId,
    assignedDistributor: distributorId,
    assignedSuperDistributor: distributorId,
    deviceSecret: hashedSecret1,
    isEnrolled: true,
  });
  device1Secret = rawSecret1;

  const rawSecret2 = 'secret-device-2-very-long-secret-key-32-chars';
  const hashedSecret2 = await bcrypt.hash(rawSecret2, 4);
  device2 = await Device.create({
    deviceId: deviceId2,
    imei: '123456789012342',
    deviceModel: 'Pixel 8 Pro',
    assignedAgent: agentId,
    assignedDistributor: distributorId,
    assignedSuperDistributor: distributorId,
    deviceSecret: hashedSecret2,
    isEnrolled: true,
  });
  device2Secret = rawSecret2;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Batch 16C - Backend Device Command Security Tests', () => {
  
  describe('BOLA and Authentication Gaps (10F-006)', () => {
    test('Device cannot ack a command for another device - 403 Forbidden', async () => {
      // Create a pending command for Device 1
      const commandId = uuidv4();
      await Device.updateOne(
        { deviceId: deviceId1 },
        {
          $set: {
            pendingCommand: {
              action: 'LOCK',
              reason: 'BOLA test',
              issuedBy: 'Admin',
              commandId,
              createdAt: new Date(),
            }
          }
        }
      );

      // Device 2 attempts to acknowledge Device 1's command
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${commandId}/ack`)
        .set('Authorization', `Device ${deviceId2}:${device2Secret}`)
        .send();

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);

      // Verify command remains pending on Device 1
      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.pendingCommand).not.toBeNull();
      expect(d1.pendingCommand.commandId).toBe(commandId);
    });

    test('Ack with route deviceId mismatch is rejected - 403 Forbidden', async () => {
      const commandId = uuidv4();
      // Device 1 uses Device 1 credentials but sets a mismatched deviceId in route
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId2}/commands/${commandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(403);
    });
  });

  describe('Command Replay and Idempotency Protection (10F-007, 10D-005)', () => {
    test('Valid ack clears only the correct pending command', async () => {
      const commandId = uuidv4();
      const CommandHistory = mongoose.model('CommandHistory');
      await CommandHistory.create({
        commandId,
        deviceId: deviceId1,
        action: 'LOCK',
        status: 'issued',
      });

      await Device.updateOne(
        { deviceId: deviceId1 },
        {
          $set: {
            pendingCommand: {
              action: 'LOCK',
              commandId,
              createdAt: new Date(),
            }
          }
        }
      );

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${commandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify pendingCommand is cleared
      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.pendingCommand).toBeNull();
    });

    test('Repeated ack is idempotent and returns alreadyProcessed flag', async () => {
      const commandId = uuidv4();
      
      // Issue a LOCK command
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/lock`)
        .set('Authorization', `Bearer ${distributorToken}`)
        .send({ reason: 'idempotency test' });

      const d1 = await Device.findOne({ deviceId: deviceId1 });
      const activeCommandId = d1.pendingCommand.commandId;

      // First ack
      const res1 = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${activeCommandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res1.statusCode).toBe(200);

      // Second/repeated ack for the same command ID
      const res2 = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${activeCommandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res2.statusCode).toBe(200);
      expect(res2.body.data.alreadyProcessed).toBe(true);
    });

    test('Stale commandId cannot clear a newer pending command', async () => {
      const oldCommandId = uuidv4();
      const newCommandId = uuidv4();

      const CommandHistory = mongoose.model('CommandHistory');
      await CommandHistory.create({
        commandId: oldCommandId,
        deviceId: deviceId1,
        action: 'LOCK',
        status: 'cancelled',
      });

      // Setup a newer pending command in DB
      await Device.updateOne(
        { deviceId: deviceId1 },
        {
          $set: {
            pendingCommand: {
              action: 'UNLOCK',
              commandId: newCommandId,
              createdAt: new Date(),
            }
          }
        }
      );

      // Try acknowledging with the stale/older commandId
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${oldCommandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);

      // Verify the new pending command was NOT cleared
      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.pendingCommand).not.toBeNull();
      expect(d1.pendingCommand.commandId).toBe(newCommandId);
    });

    test('Lock/unlock command overwrite behavior is deterministic (newest wins)', async () => {
      // Send LOCK
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/lock`)
        .set('Authorization', `Bearer ${distributorToken}`)
        .send({ reason: 'Lock override' });

      let d1 = await Device.findOne({ deviceId: deviceId1 });
      const firstCmdId = d1.pendingCommand.commandId;
      expect(d1.pendingCommand.action).toBe('LOCK');

      // Send UNLOCK immediately (overwriting/cancelling the previous)
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/unlock`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send();

      d1 = await Device.findOne({ deviceId: deviceId1 });
      const secondCmdId = d1.pendingCommand.commandId;
      expect(d1.pendingCommand.action).toBe('UNLOCK');
      expect(secondCmdId).not.toBe(firstCmdId);

      // Check that the old command in history is cancelled
      const CommandHistory = mongoose.model('CommandHistory');
      const oldCmd = await CommandHistory.findOne({ commandId: firstCmdId });
      expect(oldCmd.status).toBe('cancelled');
    });
  });

  describe('WIPE Command Enum and Support (10D-009)', () => {
    test('Device model permits WIPE action in pendingCommand.action schema', async () => {
      const d1 = await Device.findOne({ deviceId: deviceId1 });
      d1.pendingCommand = {
        action: 'WIPE',
        commandId: uuidv4(),
        createdAt: new Date(),
      };
      
      let error = null;
      try {
        await d1.save();
      } catch (err) {
        error = err;
      }
      expect(error).toBeNull();
    });

    test('POST /api/v1/devices/:deviceId/wipe succeeds for superadmin and creates WIPE command', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'stolen report' });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      
      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.desiredLockState).toBe('wiped');
      expect(d1.pendingCommand.action).toBe('WIPE');
      expect(d1.pendingCommand.reason).toBe('stolen report');
      expect(d1.lastCommandStatus).toBe('issued');
    });

    test('POST /api/v1/devices/:deviceId/wipe is rejected with 403 for distributor', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${distributorToken}`)
        .send({ reason: 'stolen report' });

      expect(res.statusCode).toBe(403);
    });

    test('POST /api/v1/devices/:deviceId/wipe is rejected with 403 for agent', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ reason: 'stolen report' });

      expect(res.statusCode).toBe(403);
    });

    test('POST /api/v1/devices/:deviceId/wipe fails without a reason', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({}); // reason missing

      expect(res.statusCode).toBe(400);
      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    });
  });

  describe('Heartbeat Delivery, Expiry & Telemetry checks', () => {
    test('Heartbeat returns signed WIPE command for correct device and updates batteryLevel', async () => {
      // Set a pending WIPE command on Device 1
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'testing WIPE delivery' });

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/heartbeat`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send({ batteryLevel: 85 });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.command).not.toBeNull();
      expect(res.body.data.command.signed_jwt).toBeDefined();

      const decoded = require('jsonwebtoken').decode(res.body.data.command.signed_jwt);
      expect(decoded.command).toBe('WIPE');
      expect(decoded.device_id).toBe(deviceId1);
      expect(decoded.reason).toBe('testing WIPE delivery');

      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.batteryLevel).toBe(85);
    });

    test('Heartbeat does not leak command to another device', async () => {
      // Device 1 has WIPE command pending. Device 2 heartbeats and should get no command
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId2}/heartbeat`)
        .set('Authorization', `Device ${deviceId2}:${device2Secret}`)
        .send({ batteryLevel: 90 });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.command).toBeNull();
    });

    test('Heartbeat does not deliver expired command and marks it expired', async () => {
      const commandId = uuidv4();
      const CommandHistory = mongoose.model('CommandHistory');
      
      await CommandHistory.create({
        commandId,
        deviceId: deviceId1,
        action: 'LOCK',
        status: 'issued',
        issuedAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
      });

      await Device.updateOne(
        { deviceId: deviceId1 },
        {
          $set: {
            pendingCommand: {
              action: 'LOCK',
              commandId,
              createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
            }
          }
        }
      );

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/heartbeat`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);
      expect(res.body.data.command).toBeNull();

      const d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.pendingCommand).toBeNull();
      expect(d1.lastCommandStatus).toBe('expired');

      const history = await CommandHistory.findOne({ commandId });
      expect(history.status).toBe('expired');
    });
  });

  describe('ACK Flow, Normalization, & State Reconciliations', () => {
    test('ACK succeeds for correct device and command and reconciles lockStatus/reportedLockState', async () => {
      // Reset device state to unlocked first to ensure test isolation
      await Device.updateOne(
        { deviceId: deviceId1 },
        {
          $set: {
            desiredLockState: 'unlocked',
            reportedLockState: 'unlocked',
            lockStatus: 'unlocked',
          }
        }
      );

      // Issue LOCK command
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/lock`)
        .set('Authorization', `Bearer ${distributorToken}`)
        .send({ reason: 'Lock test' });

      let d1 = await Device.findOne({ deviceId: deviceId1 });
      const activeCommandId = d1.pendingCommand.commandId;
      expect(d1.desiredLockState).toBe('locked');
      expect(d1.reportedLockState).toBe('unlocked'); // Not ACKed yet

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${activeCommandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);

      d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.reportedLockState).toBe('locked');
      expect(d1.lockStatus).toBe('locked');
      expect(d1.lastCommandStatus).toBe('acknowledged');
      expect(d1.pendingCommand).toBeNull();
    });

    test('ACK succeeds for correct device and WIPE command and sets state correctly', async () => {
      await request(app)
        .post(`/api/v1/devices/${deviceId1}/wipe`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'WIPE test' });

      let d1 = await Device.findOne({ deviceId: deviceId1 });
      const activeCommandId = d1.pendingCommand.commandId;
      expect(d1.desiredLockState).toBe('wiped');

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${activeCommandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);

      d1 = await Device.findOne({ deviceId: deviceId1 });
      expect(d1.reportedLockState).toBe('wiped');
      expect(d1.lockStatus).toBe('locked'); // compatibility check
    });

    test('ACK for nonexistent command fails safely with 404', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${uuidv4()}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(404);
      expect(res.body.errorCode).toBe('COMMAND_NOT_FOUND');
    });

    test('ACK for cancelled/expired command returns error message', async () => {
      const commandId = uuidv4();
      const CommandHistory = mongoose.model('CommandHistory');
      await CommandHistory.create({
        commandId,
        deviceId: deviceId1,
        action: 'LOCK',
        status: 'expired',
      });

      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/${commandId}/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(200);
      expect(res.body.data.acknowledged).toBe(false);
      expect(res.body.data.error).toBe('Command was expired');
    });
  });

  describe('Explicit Key Validation checks', () => {
    test('invalid signing key validation fails only during explicit startup validation', () => {
      const originalPath = process.env.PRIVATE_KEY_PATH;
      process.env.PRIVATE_KEY_PATH = './nonexistent/private.pem';
      
      const { validateSigningKeys } = require('../src/config/jwt');
      
      expect(() => {
        validateSigningKeys();
      }).toThrow();
      
      // Restore
      process.env.PRIVATE_KEY_PATH = originalPath;
    });
  });

  describe('Missing Endpoint and Parameter Validators (10F-010)', () => {
    test('Self-enroll validator rejects missing deviceModel - 400 Bad Request', async () => {
      const res = await request(app)
        .post('/api/v1/devices/self-enroll')
        .send({
          manufacturer: 'Google',
          androidVersion: '14'
          // deviceModel missing
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    });

    test('Self-enroll validator accepts complete payload', async () => {
      const originalAllowSelf = process.env.ALLOW_SELF_ENROLLMENT;
      process.env.ALLOW_SELF_ENROLLMENT = 'true';
      try {
        const res = await request(app)
          .post('/api/v1/devices/self-enroll')
          .send({
            manufacturer: 'Google',
            deviceModel: 'Pixel 8',
            androidVersion: '14'
          });

        expect(res.statusCode).toBe(201);
        expect(res.body.data.device_id).toBeDefined();
      } finally {
        process.env.ALLOW_SELF_ENROLLMENT = originalAllowSelf;
      }
    });

    test('Acknowledge command route rejects malformed commandId - 400 Bad Request', async () => {
      const res = await request(app)
        .post(`/api/v1/devices/${deviceId1}/commands/not-a-valid-uuid/ack`)
        .set('Authorization', `Device ${deviceId1}:${device1Secret}`)
        .send();

      expect(res.statusCode).toBe(400);
      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    });
  });
});
