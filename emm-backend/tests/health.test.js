/**
 * Health Check and Startup Config Tests
 */

const request = require('supertest');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { app } = require('../server');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  // Ensure the database is connected
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri);
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Health and Deployment Config Readiness Tests', () => {
  test('GET /api/v1/health returns healthy payload structure when DB is connected and private key exists', async () => {
    const dummyKeyPath = path.resolve(__dirname, 'dummy_private.pem');
    fs.writeFileSync(dummyKeyPath, 'DUMMY PRIVATE KEY CONTENT');
    const originalEnvPath = process.env.PRIVATE_KEY_PATH;
    process.env.PRIVATE_KEY_PATH = dummyKeyPath;

    const res = await request(app).get('/api/v1/health');

    // Clean up
    process.env.PRIVATE_KEY_PATH = originalEnvPath;
    if (fs.existsSync(dummyKeyPath)) {
      fs.unlinkSync(dummyKeyPath);
    }

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.database).toBe('connected');
    expect(res.body.data.signingKeys).toBe('configured');
    expect(res.body.data).not.toHaveProperty('privateKey');
    expect(res.body.data).not.toHaveProperty('secret');
  });

  test('GET /api/v1/health returns 503 degraded status when command signing keys are missing', async () => {
    const originalEnvPath = process.env.PRIVATE_KEY_PATH;
    process.env.PRIVATE_KEY_PATH = './keys/non_existent_key_file.pem';

    const res = await request(app).get('/api/v1/health');

    // Clean up
    process.env.PRIVATE_KEY_PATH = originalEnvPath;

    expect(res.statusCode).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.errorCode).toBe('SERVICE_DEGRADED');
    expect(res.body.meta.status).toBe('unhealthy');
    expect(res.body.meta.signingKeys).toBe('missing');
  });
});
