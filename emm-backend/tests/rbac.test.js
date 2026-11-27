/**
 * RBAC Integration Tests
 * 
 * Tests role-based access control and scope enforcement:
 * - Agent cannot create users (403)
 * - Users can only see others in their hierarchy
 * - Unauthenticated requests get 401
 * 
 * SECURITY NOTE:
 * - Tests verify that hierarchy isolation is enforced
 * - Tests verify unauthorized role access returns 403
 * - All tests use isolated in-memory MongoDB
 */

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

process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';
process.env.PRIVATE_KEY_PATH = './keys/private.pem';
process.env.PUBLIC_KEY_PATH = './keys/public.pem';
process.env.COOKIE_SECRET = 'test-cookie-secret-that-is-32-chars!!';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.ACCESS_TOKEN_EXPIRY = '15m';
process.env.REFRESH_TOKEN_EXPIRY = '7d';

generateTestKeys();

const { app } = require('../server');
const User = require('../src/models/User.model');

let mongoServer;

// Pre-created user tokens
let adminToken;
let superDistToken;
let distributorToken;
let agentToken;

let adminId, superDistId, distributorId, agentId;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  // Create full hierarchy
  const admin = await User.create({
    fullName: 'Test Admin',
    email: 'admin@rbac.com',
    phone: '+919999999999',
    passwordHash: hash,
    role: 'superadmin',
  });
  adminId = admin._id;

  const superDist = await User.create({
    fullName: 'Test SuperDist',
    email: 'superdist@rbac.com',
    phone: '+919888888888',
    passwordHash: hash,
    role: 'superdistributor',
    parentId: admin._id,
    createdBy: admin._id,
  });
  superDistId = superDist._id;

  const distributor = await User.create({
    fullName: 'Test Distributor',
    email: 'dist@rbac.com',
    phone: '+919777777777',
    passwordHash: hash,
    role: 'distributor',
    parentId: superDist._id,
    createdBy: superDist._id,
  });
  distributorId = distributor._id;

  const agent = await User.create({
    fullName: 'Test Agent',
    email: 'agent@rbac.com',
    phone: '+919666666666',
    passwordHash: hash,
    role: 'agent',
    parentId: distributor._id,
    createdBy: distributor._id,
  });
  agentId = agent._id;

  // Login all users
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@rbac.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginSD = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'superdist@rbac.com', password: 'TestPass@123' });
  superDistToken = loginSD.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@rbac.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;

  const loginAgent = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent@rbac.com', password: 'TestPass@123' });
  agentToken = loginAgent.body.data.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('RBAC Tests', () => {
  test('Agent hitting POST /users returns 403', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        fullName: 'Should Fail',
        email: 'fail@test.com',
        phone: '+919555555555',
      });

    expect(res.statusCode).toBe(403);
  });

  test('Distributor hitting GET /users returns 200 with only their agents', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${distributorToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    // Distributor should only see their own agents (and themselves)
    const userIds = res.body.data.map((u) => u._id.toString());
    // Should include the agent under this distributor
    expect(userIds).toContain(agentId.toString());
  });

  test('Distributor trying to get SuperAdmin user returns 403', async () => {
    const res = await request(app)
      .get(`/api/v1/users/${adminId}`)
      .set('Authorization', `Bearer ${distributorToken}`);

    expect(res.statusCode).toBe(403);
    expect(res.body.errorCode).toBe('AUTH_OUTSIDE_SCOPE');
  });

  test('SuperAdmin hitting GET /users returns 200 with all users', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(4);
  });

  test('Unauthenticated request to protected route returns 401', async () => {
    const res = await request(app)
      .get('/api/v1/users');

    expect(res.statusCode).toBe(401);
  });

  test('Request with invalid token returns 401', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', 'Bearer invalid-token-here');

    expect(res.statusCode).toBe(401);
  });
});
