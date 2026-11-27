require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const User = require('../src/models/User.model');
const Device = require('../src/models/Device.model');
const Token = require('../src/models/Token.model');
const TokenWallet = require('../src/models/TokenWallet.model');
const TokenTransaction = require('../src/models/TokenTransaction.model');

async function main() {
  const shouldConnect = mongoose.connection.readyState === 0;
  if (shouldConnect) {
    const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/test';
    console.log('Connecting to MongoDB at:', MONGODB_URI);
    await mongoose.connect(MONGODB_URI);
    console.log('Connected.');
  }

  // 1. Clean existing collections
  await User.deleteMany({});
  await Device.deleteMany({});
  await Token.deleteMany({});
  await TokenWallet.deleteMany({});
  await TokenTransaction.deleteMany({});

  console.log('Cleared existing data. Seeding Super Admin...');
  const adminEmail = 'admin@emm.local';
  const passwordHash = await bcrypt.hash('ChangeMe@123456', 10);
  const admin = await User.create({
    fullName: 'Farhan Siddiqui',
    email: adminEmail,
    phone: '+919999999999',
    passwordHash,
    role: 'superadmin',
    parentId: null,
    isActive: true,
  });

  console.log('Cleared existing mock data.');

  // Create Wallets
  await TokenWallet.create({ userId: admin._id, balance: 1000 });

  // 2. Create Super Distributor (parentId = admin._id)
  const sdPasswordHash = await bcrypt.hash('SuperDist@123456', 10);
  const sd = await User.create({
    fullName: 'SecureLock Distributor One',
    email: 'superdistributor@emm.local',
    phone: '+918888888888',
    passwordHash: sdPasswordHash,
    role: 'superdistributor',
    parentId: admin._id,
    isActive: true,
  });
  await TokenWallet.create({ userId: sd._id, balance: 250 });

  // Create System Allocation transaction for SD
  await TokenTransaction.create({
    sender: admin._id,
    receiver: sd._id,
    amount: 250,
    type: 'TRANSFER',
    note: 'Initial batch allocation'
  });

  // 3. Create Distributor (parentId = sd._id)
  const distPasswordHash = await bcrypt.hash('Distributor@123456', 10);
  const dist = await User.create({
    fullName: 'Saad Malik',
    email: 'distributor@emm.local',
    phone: '+917777777777',
    passwordHash: distPasswordHash,
    role: 'distributor',
    parentId: sd._id,
    isActive: true,
  });
  await TokenWallet.create({ userId: dist._id, balance: 75 });

  // Create transfer SD -> Dist
  await TokenTransaction.create({
    sender: sd._id,
    receiver: dist._id,
    amount: 75,
    type: 'TRANSFER',
    note: 'Regional supply tokens'
  });

  // 4. Create Agent (parentId = dist._id)
  const agentPasswordHash = await bcrypt.hash('Agent@123456', 10);
  const agent = await User.create({
    fullName: 'Adeel Khan',
    email: 'agent@emm.local',
    phone: '+916666666666',
    passwordHash: agentPasswordHash,
    role: 'agent',
    parentId: dist._id,
    isActive: true,
  });
  await TokenWallet.create({ userId: agent._id, balance: 20 });

  // Create transfer Dist -> Agent
  await TokenTransaction.create({
    sender: dist._id,
    receiver: agent._id,
    amount: 20,
    type: 'TRANSFER',
    note: 'Field Agent onboarding'
  });

  // 5. Create some Mock Tokens
  const tokens = [];
  const now = new Date();
  
  // Available tokens for agent
  for (let i = 0; i < 15; i++) {
    tokens.push({
      tokenCode: crypto.randomUUID(),
      issuedTo: agent._id,
      issuedBy: dist._id,
      status: 'available',
      purchasePrice: 1500,
    });
  }

  // Used tokens for agent (associated with devices later)
  const usedTokenIds = [];
  for (let i = 0; i < 5; i++) {
    const t = await Token.create({
      tokenCode: crypto.randomUUID(),
      issuedTo: agent._id,
      issuedBy: dist._id,
      status: 'used',
      purchasePrice: 1500,
      usedAt: new Date(Date.now() - i * 24 * 3600 * 1000),
    });
    usedTokenIds.push(t._id);
  }

  await Token.insertMany(tokens);
  console.log('Seeded tokens.');

  // 6. Create Mock Devices (assigned to sd, dist, agent)
  const devicesData = [
    {
      deviceId: crypto.randomUUID(),
      imei: '863920040592817',
      deviceModel: 'Galaxy S23 Ultra',
      manufacturer: 'Samsung',
      androidVersion: '13',
      assignedAgent: agent._id,
      assignedDistributor: dist._id,
      assignedSuperDistributor: sd._id,
      lockStatus: 'unlocked',
      lastHeartbeatAt: new Date(Date.now() - 5 * 60 * 1000), // 5 mins ago (online)
      lastKnownIp: '192.168.1.45',
      customerName: 'Aditya Patel',
      customerId: 'AADHAR-8899-0011',
      emiAmount: 3200,
      emiDueDate: new Date(Date.now() + 15 * 24 * 3600 * 1000),
      isEnrolled: true,
      enrolledAt: new Date(Date.now() - 30 * 24 * 3600 * 1000),
      tokenUsed: usedTokenIds[0]
    },
    {
      deviceId: crypto.randomUUID(),
      imei: '354890098711234',
      deviceModel: 'OnePlus 11R',
      manufacturer: 'OnePlus',
      androidVersion: '13',
      assignedAgent: agent._id,
      assignedDistributor: dist._id,
      assignedSuperDistributor: sd._id,
      lockStatus: 'locked',
      lockReason: 'EMI payment overdue by 10 days',
      lockedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
      lockedBy: admin._id,
      lastHeartbeatAt: new Date(Date.now() - 15 * 60 * 1000), // 15 mins ago
      lastKnownIp: '103.88.22.10',
      customerName: 'Priya Nair',
      customerId: 'AADHAR-7766-5544',
      emiAmount: 2500,
      emiDueDate: new Date(Date.now() - 10 * 24 * 3600 * 1000),
      isEnrolled: true,
      enrolledAt: new Date(Date.now() - 20 * 24 * 3600 * 1000),
      tokenUsed: usedTokenIds[1]
    },
    {
      deviceId: crypto.randomUUID(),
      imei: '861123048991203',
      deviceModel: 'Redmi Note 12 Pro',
      manufacturer: 'Xiaomi',
      androidVersion: '12',
      assignedAgent: agent._id,
      assignedDistributor: dist._id,
      assignedSuperDistributor: sd._id,
      lockStatus: 'grace_period',
      lockReason: 'Grace period granted for 3 days',
      lastHeartbeatAt: new Date(Date.now() - 2 * 3600 * 1000), // 2 hours ago
      lastKnownIp: '182.74.88.2',
      customerName: 'Vikram Singh',
      customerId: 'AADHAR-1122-3344',
      emiAmount: 1800,
      emiDueDate: new Date(Date.now() - 2 * 24 * 3600 * 1000),
      isEnrolled: true,
      enrolledAt: new Date(Date.now() - 45 * 24 * 3600 * 1000),
      tokenUsed: usedTokenIds[2]
    },
    {
      deviceId: crypto.randomUUID(),
      imei: '492281059918234',
      deviceModel: 'Realme GT Neo 3',
      manufacturer: 'Realme',
      androidVersion: '13',
      assignedAgent: agent._id,
      assignedDistributor: dist._id,
      assignedSuperDistributor: sd._id,
      lockStatus: 'unlocked',
      lastHeartbeatAt: new Date(Date.now() - 5 * 24 * 3600 * 1000), // 5 days ago (offline)
      lastKnownIp: '49.36.192.110',
      customerName: 'Amit Verma',
      customerId: 'AADHAR-9900-8877',
      emiAmount: 2200,
      emiDueDate: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      isEnrolled: true,
      enrolledAt: new Date(Date.now() - 10 * 24 * 3600 * 1000),
      tokenUsed: usedTokenIds[3]
    },
    {
      deviceId: crypto.randomUUID(),
      imei: '358891048899124',
      deviceModel: 'Vivo V27 Pro',
      manufacturer: 'Vivo',
      androidVersion: '13',
      assignedAgent: agent._id,
      assignedDistributor: dist._id,
      assignedSuperDistributor: sd._id,
      lockStatus: 'warning',
      lockReason: 'Sim Slot 1 changed alert',
      simSlot1: '8991023456789012345',
      simSlot2: '',
      simChangeDetected: true,
      simChangedAt: new Date(Date.now() - 12 * 3600 * 1000),
      lastHeartbeatAt: new Date(Date.now() - 10 * 60 * 1000), // 10 mins ago
      lastKnownIp: '103.45.221.8',
      customerName: 'Sneha Reddy',
      customerId: 'AADHAR-4433-2211',
      emiAmount: 2900,
      emiDueDate: new Date(Date.now() + 8 * 24 * 3600 * 1000),
      isEnrolled: true,
      enrolledAt: new Date(Date.now() - 15 * 24 * 3600 * 1000),
      tokenUsed: usedTokenIds[4]
    }
  ];

  await Device.insertMany(devicesData);
  console.log('Seeded devices.');

  console.log('Mock seeding complete!');
  console.log('Credentials for logging in:');
  console.log('  Admin:            admin@emm.local / ChangeMe@123456');
  console.log('  SuperDistributor: superdistributor@emm.local / SuperDist@123456');
  console.log('  Distributor:      distributor@emm.local / Distributor@123456');
  console.log('  Agent:            agent@emm.local / Agent@123456');

  if (require.main === module) {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch(console.error);
} else {
  module.exports = main;
}
