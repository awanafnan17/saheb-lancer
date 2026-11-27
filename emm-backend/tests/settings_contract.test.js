/**
 * Settings Contract Integration Tests
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');

const { app } = require('../server');
const User = require('../src/models/User.model');
const Settings = require('../src/models/Settings.model');

let mongoServer;
let adminToken, distributorToken;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  // Set up roles
  await User.create({
    fullName: 'System Admin',
    email: 'admin@settingscontract.com',
    phone: '+919999999999',
    passwordHash: hash,
    role: 'superadmin',
  });

  await User.create({
    fullName: 'Distributor Node',
    email: 'dist@settingscontract.com',
    phone: '+919888888888',
    passwordHash: hash,
    role: 'distributor',
  });

  // Log in
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@settingscontract.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@settingscontract.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Settings Contract Tests', () => {
  test('GET /api/v1/settings loads default system settings', async () => {
    const res = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.systemName).toBe('Saheb SecureLock Command');
    expect(res.body.data.timezone).toBe('Asia/Karachi');
    expect(res.body.data['notifications.deviceOffline']).toBe(true);
  });

  test('POST /api/v1/settings allows superadmin to save configuration', async () => {
    const res = await request(app)
      .post('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        systemName: 'Updated Saheb Console',
        timezone: 'UTC',
        sessionTimeout: '8hr',
        'notifications.deviceOffline': false,
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify settings were persisted in DB and reflected in subsequent load
    const loadRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(loadRes.body.data.systemName).toBe('Updated Saheb Console');
    expect(loadRes.body.data.timezone).toBe('UTC');
    expect(loadRes.body.data.sessionTimeout).toBe('8hr');
    expect(loadRes.body.data['notifications.deviceOffline']).toBe(false);
  });

  test('POST /api/v1/settings rejects non-superadmin users with 403', async () => {
    const res = await request(app)
      .post('/api/v1/settings')
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({
        systemName: 'Hack attempt',
      });

    expect(res.statusCode).toBe(403);
    expect(res.body.errorCode).toBe('AUTH_INSUFFICIENT_ROLE');
  });

  test('POST /api/v1/settings payload validator rejects invalid field structures', async () => {
    // Invalid timezone value
    let res = await request(app)
      .post('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ timezone: 'Invalid/Zone' });
    expect(res.statusCode).toBe(400);

    // Invalid session timeout value
    res = await request(app)
      .post('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sessionTimeout: '99hr' });
    expect(res.statusCode).toBe(400);

    // Invalid notification preference type
    res = await request(app)
      .post('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ 'notifications.deviceOffline': 'not-a-boolean' });
    expect(res.statusCode).toBe(400);
  });
});
