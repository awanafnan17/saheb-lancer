/**
 * Dev Startup Script
 * Uses mongodb-memory-server (already installed) to spin up an in-memory
 * MongoDB instance, then starts the main Express server.
 *
 * Usage: node dev-start.js
 */
require('dotenv').config();
const { MongoMemoryReplSet } = require('mongodb-memory-server');

async function main() {
  console.log('🚀 Starting in-memory MongoDB replica set...');

  const mongod = await MongoMemoryReplSet.create({
    replSet: {
      port: 27017,
      dbName: 'emm_db',
      name: 'rs0',
      storageEngine: 'wiredTiger',
    },
  });

  const uri = mongod.getUri();
  console.log(`✅ MongoDB running at: ${uri}`);

  // Override the MONGODB_URI environment variable BEFORE requiring server
  process.env.MONGODB_URI = uri;

  // Programmatically seed mock data
  console.log('🚀 Seeding mock data in-memory...');
  try {
    const seedMockData = require('./scripts/seedMockData');
    await seedMockData();
    console.log('✅ Mock data seeded successfully.');
  } catch (err) {
    console.error('❌ Database seeding failed:', err);
  }

  // Now start the main server
  console.log('🚀 Starting EMM Backend...');
  const { startServer } = require('./server');
  await startServer();

  // Graceful shutdown
  const shutdown = async () => {
    console.log('\n🛑 Shutting down...');
    await mongod.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Startup failed:', err);
  process.exit(1);
});
