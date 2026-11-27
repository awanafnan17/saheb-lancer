/**
 * User Contract Integration Tests
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');

const { app } = require('../server');
const User = require('../src/models/User.model');

let mongoServer;
let adminToken, distributorToken, agentToken;
let adminId, distributorId, agentId, otherAgentId;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  // Set up hierarchy
  const admin = await User.create({
    fullName: 'System Admin',
    email: 'admin@contract.com',
    phone: '+919999999999',
    passwordHash: hash,
    role: 'superadmin',
  });
  adminId = admin._id;

  const distributor = await User.create({
    fullName: 'Distributor Node',
    email: 'dist@contract.com',
    phone: '+919888888888',
    passwordHash: hash,
    role: 'distributor',
    parentId: admin._id,
    createdBy: admin._id,
  });
  distributorId = distributor._id;

  const agent = await User.create({
    fullName: 'Agent Branch',
    email: 'agent@contract.com',
    phone: '+919777777777',
    passwordHash: hash,
    role: 'agent',
    parentId: distributor._id,
    createdBy: distributor._id,
  });
  agentId = agent._id;

  const otherAgent = await User.create({
    fullName: 'Other Agent',
    email: 'otheragent@contract.com',
    phone: '+919666666666',
    passwordHash: hash,
    role: 'agent',
    parentId: admin._id, // Under admin directly, not distributor
    createdBy: admin._id,
  });
  otherAgentId = otherAgent._id;

  // Log in
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@contract.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@contract.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;

  const loginAgent = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent@contract.com', password: 'TestPass@123' });
  agentToken = loginAgent.body.data.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('User Delete Contract Tests', () => {
  test('SuperAdmin can soft-delete an agent', async () => {
    const res = await request(app)
      .delete(`/api/v1/users/${agentId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.isDeleted).toBe(true);
    expect(res.body.data.isActive).toBe(false);

    // Verify they are no longer returned in list queries
    const listRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`);

    const ids = listRes.body.data.map((u) => u._id.toString());
    expect(ids).not.toContain(agentId.toString());
  });

  test('Subsequent deletion of the same user is idempotent (returns 200)', async () => {
    const res = await request(app)
      .delete(`/api/v1/users/${agentId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.isDeleted).toBe(true);
  });

  test('Deleting a non-existent user returns 404', async () => {
    const fakeId = new mongoose.Types.ObjectId();
    const res = await request(app)
      .delete(`/api/v1/users/${fakeId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(404);
  });

  test('User cannot delete themselves', async () => {
    const res = await request(app)
      .delete(`/api/v1/users/${distributorId}`)
      .set('Authorization', `Bearer ${distributorToken}`);

    expect(res.statusCode).toBe(400);
  });

  test('Distributor cannot delete a user outside their scope hierarchy branch', async () => {
    const res = await request(app)
      .delete(`/api/v1/users/${otherAgentId}`)
      .set('Authorization', `Bearer ${distributorToken}`);

    expect(res.statusCode).toBe(403);
  });
});
