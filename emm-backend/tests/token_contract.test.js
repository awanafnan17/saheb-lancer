/**
 * Token Contract Integration Tests
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');

jest.setTimeout(30000);

const { app } = require('../server');
const User = require('../src/models/User.model');
const TokenWallet = require('../src/models/TokenWallet.model');
const TokenTransaction = require('../src/models/TokenTransaction.model');
const Token = require('../src/models/Token.model');
const { v4: uuidv4 } = require('uuid');

let mongoServer;
let adminToken, distributorToken;
let adminId, distributorId;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('TestPass@123', 4);

  // Set up hierarchy
  const admin = await User.create({
    fullName: 'System Admin',
    email: 'admin@tokencontract.com',
    phone: '+919999999999',
    passwordHash: hash,
    role: 'superdistributor',
  });
  adminId = admin._id;

  const distributor = await User.create({
    fullName: 'Distributor Node',
    email: 'dist@tokencontract.com',
    phone: '+919888888888',
    passwordHash: hash,
    role: 'distributor',
    parentId: admin._id,
    createdBy: admin._id,
  });
  distributorId = distributor._id;

  // Credit tokens to admin wallet first
  await TokenWallet.create({
    userId: adminId,
    balance: 500,
  });

  // Create 500 available individual Token documents for admin
  const tokens = [];
  for (let i = 0; i < 500; i++) {
    tokens.push({
      tokenCode: uuidv4(),
      issuedTo: adminId,
      issuedBy: adminId,
      status: 'available',
    });
  }
  await Token.insertMany(tokens);

  // Log in
  const loginAdmin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@tokencontract.com', password: 'TestPass@123' });
  adminToken = loginAdmin.body.data.accessToken;

  const loginDist = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'dist@tokencontract.com', password: 'TestPass@123' });
  distributorToken = loginDist.body.data.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Token Contract Tests', () => {
  test('Transfer validates positive integer amount and valid recipient identifiers', async () => {
    // Missing receiverId
    let res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 10 });
    expect(res.statusCode).toBe(400);

    // Invalid receiverId
    res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receiverId: 'invalid-id', amount: 10 });
    expect(res.statusCode).toBe(400);

    // Negative amount
    res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receiverId: distributorId.toString(), amount: -5 });
    expect(res.statusCode).toBe(400);

    // Zero amount
    res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receiverId: distributorId.toString(), amount: 0 });
    expect(res.statusCode).toBe(400);

    // NaN amount
    res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receiverId: distributorId.toString(), amount: 'not-a-number' });
    expect(res.statusCode).toBe(400);
  });

  test('Transfer successfully accepts valid payload and executes balance transfer', async () => {
    const res = await request(app)
      .post('/api/v1/tokens/transfer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        receiverId: distributorId.toString(),
        amount: 50,
        note: 'Valid transfer test',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.transaction).toBeDefined();

    // Verify wallets balance updated
    const adminWallet = await TokenWallet.findOne({ userId: adminId });
    const distWallet = await TokenWallet.findOne({ userId: distributorId });
    expect(adminWallet.balance).toBe(450);
    expect(distWallet.balance).toBe(50);
  });

  test('GET /api/v1/tokens/transactions maps receiver/sender to from/to keys', async () => {
    const res = await request(app)
      .get('/api/v1/tokens/transactions')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);

    const tx = res.body.data[0];
    expect(tx.from).toBeDefined();
    expect(tx.to).toBeDefined();
    expect(tx.from.fullName).toBe('System Admin');
    expect(tx.to.fullName).toBe('Distributor Node');
  });

  test('allocateLicense successfully allocates a token and decrements wallet balance', async () => {
    // 1. Create a distributor token wallet with balance
    await TokenWallet.findOneAndUpdate(
      { userId: distributorId },
      { balance: 10 },
      { upsert: true, new: true }
    );
    // Create available tokens for distributor
    await Token.create({
      tokenCode: 'alloc-token-12345',
      issuedTo: distributorId,
      status: 'available',
    });

    // 2. Allocate
    const res = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({
        customerName: 'Alice Customer',
        customerId: 'alice-phone-123',
        emiAmount: 500,
        emiDueDate: '2026-09-01T00:00:00.000Z',
      });

    expect(res.statusCode).toBe(201);
    const tokenCode = res.body.data.tokenCode;
    expect(tokenCode).toBeDefined();

    // 3. Verify balance is decremented (was set to 10, decremented to 9)
    const wallet = await TokenWallet.findOne({ userId: distributorId });
    expect(wallet.balance).toBe(9);

    // 4. Verify token status is allocated and metadata is saved
    const token = await Token.findOne({ tokenCode });
    expect(token.status).toBe('allocated');
    expect(token.customerName).toBe('Alice Customer');
    expect(token.customerId).toBe('alice-phone-123');
  });

  test('allocateLicense requires customerName and customerId', async () => {
    const res = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({
        emiAmount: 500,
      });

    expect(res.statusCode).toBe(400);
  });

  test('allocateLicense fails if wallet balance is insufficient', async () => {
    // Zero out wallet balance
    await TokenWallet.findOneAndUpdate({ userId: distributorId }, { balance: 0 });

    const res = await request(app)
      .post('/api/v1/tokens/allocate-license')
      .set('Authorization', `Bearer ${distributorToken}`)
      .send({
        customerName: 'Bob Customer',
        customerId: 'bob-phone-456',
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('TOKEN_INSUFFICIENT');
  });

  test('TokenTransaction immutability: updates and deletes fail', async () => {
    const txn = await TokenTransaction.create({
      receiver: distributorId,
      amount: 10,
      type: 'SYSTEM_ALLOCATION',
    });

    expect(txn._id).toBeDefined();

    txn.amount = 20;
    await expect(txn.save()).rejects.toThrow('Token transactions are immutable and cannot be updated.');

    await expect(TokenTransaction.updateOne({ _id: txn._id }, { amount: 30 }, { enforceImmutabilityInTest: true }))
      .rejects.toThrow('Token transactions are immutable and cannot be updated.');

    await expect(TokenTransaction.findOneAndUpdate({ _id: txn._id }, { amount: 40 }, { enforceImmutabilityInTest: true }))
      .rejects.toThrow('Token transactions are immutable and cannot be updated.');

    await expect(TokenTransaction.deleteOne({ _id: txn._id }, { enforceImmutabilityInTest: true }))
      .rejects.toThrow('Token transactions are immutable and cannot be deleted.');
  });
});
