/**
 * Payment and Token Integrity Integration Tests
 */

jest.setTimeout(30000);

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// 1. Mock the PaymentGatewayService to prevent real network calls
jest.mock('../src/services/paymentGateway.service', () => {
  const crypto = require('crypto');
  return {
    createOrder: jest.fn().mockImplementation(async ({ amount, currency, notes }) => {
      return {
        id: 'order_mock_' + Math.random().toString(36).substring(7),
        amount,
        currency,
        notes,
      };
    }),
    fetchOrder: jest.fn().mockImplementation(async (orderId) => {
      if (orderId === 'order_invalid_currency') {
        return { id: orderId, amount: 10000, currency: 'USD' };
      }
      if (orderId === 'order_invalid_tier') {
        return { id: orderId, amount: 1234, currency: 'INR' };
      }
      if (orderId === 'order_mismatch') {
        return { id: orderId, amount: 90000, currency: 'INR' }; // 900 INR mismatch
      }
      // Default valid package small amount: 100 INR = 10000 paise
      return { id: orderId, amount: 10000, currency: 'INR' };
    }),
    fetchPayment: jest.fn().mockImplementation(async (paymentId) => {
      if (paymentId === 'pay_failed') {
        return { id: paymentId, amount: 10000, currency: 'INR', status: 'failed' };
      }
      if (paymentId === 'pay_usd') {
        return { id: paymentId, amount: 10000, currency: 'USD', status: 'captured' };
      }
      if (paymentId === 'pay_mismatch') {
        return { id: paymentId, amount: 90000, currency: 'INR', status: 'captured' };
      }
      return { id: paymentId, amount: 10000, currency: 'INR', status: 'captured' };
    }),
    verifySignature: jest.fn().mockImplementation(({ orderId, paymentId, signature }) => {
      if (signature === 'invalid_sig') return false;
      const expected = crypto
        .createHmac('sha256', 'test_secret')
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      return expected === signature;
    }),
  };
});

process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';
process.env.PRIVATE_KEY_PATH = './keys/private.pem';
process.env.PUBLIC_KEY_PATH = './keys/public.pem';
process.env.COOKIE_SECRET = 'test-cookie-secret-that-is-32-chars!!';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

// Ensure RSA keys exist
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

const { app } = require('../server');
const User = require('../src/models/User.model');
const Payment = require('../src/models/Payment.model');
const TokenWallet = require('../src/models/TokenWallet.model');
const TokenTransaction = require('../src/models/TokenTransaction.model');
const Token = require('../src/models/Token.model');

let mongoServer;
let agentToken, secondAgentToken;
let agentId, secondAgentId;

beforeAll(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { storageEngine: 'wiredTiger' }
  });
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  const hash = await bcrypt.hash('AgentPass@123', 4);
  const agent = await User.create({
    fullName: 'Test Agent One',
    email: 'agent1@testpayments.com',
    phone: '+919999900001',
    passwordHash: hash,
    role: 'agent',
  });
  agentId = agent._id;

  const secondAgent = await User.create({
    fullName: 'Test Agent Two',
    email: 'agent2@testpayments.com',
    phone: '+919999900002',
    passwordHash: hash,
    role: 'agent',
  });
  secondAgentId = secondAgent._id;

  // Logins
  const loginRes1 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent1@testpayments.com', password: 'AgentPass@123' });
  agentToken = loginRes1.body.data.accessToken;

  const loginRes2 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'agent2@testpayments.com', password: 'AgentPass@123' });
  secondAgentToken = loginRes2.body.data.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Payment.deleteMany({});
  await TokenWallet.deleteMany({});
  await TokenTransaction.deleteMany({});
  await Token.deleteMany({});
});

describe('Payment and Token Purchase Flow Integration', () => {
  test('POST /razorpay/order creates order with server config and stores pending payment', async () => {
    const res = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ packageId: 'package_small' });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.orderId).toBeDefined();
    expect(res.body.data.tokenAmount).toBe(10);
    expect(res.body.data.totalAmount).toBe(100);

    // Verify pending Payment is created in database
    const pendingPayment = await Payment.findOne({
      razorpayOrderId: res.body.data.orderId,
      status: 'pending',
    });
    expect(pendingPayment).toBeDefined();
    expect(pendingPayment.amount).toBe(100);
    expect(pendingPayment.agentId.toString()).toBe(agentId.toString());
  });

  test('valid verification transitions status, credits tokens and adds transaction logs', async () => {
    const orderId = 'order_valid_small_123';
    const paymentId = 'pay_valid_small_123';
    const signature = crypto
      .createHmac('sha256', 'test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    // Setup pending Payment record in database first
    await Payment.create({
      agentId,
      amount: 100, // matching package_small totalAmount
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: orderId,
      packageId: 'package_small',
    });

    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.tokenAmount).toBe(10);
    expect(res.body.data.newBalance).toBe(10);

    // Assert database values
    const wallet = await TokenWallet.findOne({ userId: agentId });
    expect(wallet.balance).toBe(10);

    const transaction = await TokenTransaction.findOne({ receiver: agentId });
    expect(transaction.amount).toBe(10);
    expect(transaction.type).toBe('SYSTEM_ALLOCATION');

    // Assert ledger consistency: Balance === Credits - Debits
    const credits = await TokenTransaction.aggregate([
      { $match: { receiver: agentId, sender: { $ne: agentId } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const debits = await TokenTransaction.aggregate([
      { $match: { sender: agentId } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalCredits = credits.length ? credits[0].total : 0;
    const totalDebits = debits.length ? debits[0].total : 0;
    expect(wallet.balance).toBe(totalCredits - totalDebits);

    // Verify individual Token documents created
    const tokens = await Token.find({ issuedTo: agentId });
    expect(tokens.length).toBe(10);
  });

  test('duplicate verification by same agent returns safe idempotent status', async () => {
    const orderId = 'order_idempotent_small';
    const paymentId = 'pay_idempotent_small';
    const signature = crypto
      .createHmac('sha256', 'test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    await Payment.create({
      agentId,
      amount: 100,
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: orderId,
      packageId: 'package_small',
    });

    // 1st verification
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    // 2nd verification (Replay)
    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.alreadyProcessed).toBe(true);

    // Verify wallet not double credited
    const wallet = await TokenWallet.findOne({ userId: agentId });
    expect(wallet.balance).toBe(10);

    // Verify only one ledger transaction exists
    const txnCount = await TokenTransaction.countDocuments({ receiver: agentId });
    expect(txnCount).toBe(1);
  });

  test('duplicate verification by different agent fails BOLA check with 403', async () => {
    const orderId = 'order_bola_check';
    const paymentId = 'pay_bola_check';
    const signature = crypto
      .createHmac('sha256', 'test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    await Payment.create({
      agentId,
      amount: 100,
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: orderId,
      packageId: 'package_small',
    });

    // Verify as Agent 1 (succeeds)
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    // Replay as Agent 2 (fails 403 BOLA)
    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${secondAgentToken}`)
      .send({ orderId, paymentId, signature });

    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('payment details mismatches or signature invalid fails verification', async () => {
    const orderId = 'order_invalid_currency';
    const paymentId = 'pay_usd';
    const signature = crypto
      .createHmac('sha256', 'test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    await Payment.create({
      agentId,
      amount: 100,
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: orderId,
      packageId: 'package_small',
    });

    // Mismatched currency (USD)
    const resCurrency = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    expect(resCurrency.statusCode).toBe(400);
    expect(resCurrency.body.errorCode).toBe('RAZORPAY_INVALID_CURRENCY');

    // Invalid signature
    const resSignature = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature: 'invalid_sig' });

    expect(resSignature.statusCode).toBe(400);
    expect(resSignature.body.errorCode).toBe('RAZORPAY_SIGNATURE_INVALID');
  });

  test('failed gateway status checks do not grant tokens', async () => {
    const orderId = 'order_failed_small';
    const paymentId = 'pay_failed'; // Mock returns status: failed
    const signature = crypto
      .createHmac('sha256', 'test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    await Payment.create({
      agentId,
      amount: 100,
      paymentMethod: 'razorpay',
      status: 'pending',
      razorpayOrderId: orderId,
      packageId: 'package_small',
    });

    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ orderId, paymentId, signature });

    expect(res.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('PAYMENT_STATUS_INVALID');

    // Verify wallet not credited
    const wallet = await TokenWallet.findOne({ userId: agentId });
    expect(wallet ? wallet.balance : 0).toBe(0);
  });
});
