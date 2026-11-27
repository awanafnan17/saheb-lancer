/**
 * MongoDB Connection Configuration
 * 
 * Establishes and manages the MongoDB connection using Mongoose ODM.
 * Includes connection event handlers for logging and graceful shutdown.
 * 
 * SECURITY NOTE:
 * - Connection URI comes from environment variables, never hardcoded
 * - autoIndex disabled in production to prevent performance degradation
 * - Connection events logged for operational monitoring
 */

const mongoose = require('mongoose');
const logger = require('../utils/logger');

const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    logger.error('MONGODB_URI is not defined in environment variables');
    process.exit(1);
  }

  const options = {
    // Disable auto-indexing in production; run index creation in migration scripts
    autoIndex: process.env.NODE_ENV !== 'production',
    // Connection pool
    maxPoolSize: 10,
    // Timeout settings
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    // Replica set: read from env so local standalone dev still works.
    // In production the URI also carries ?replicaSet=rs0 (belt-and-suspenders).
    ...(process.env.MONGODB_REPLICA_SET ? { replicaSet: process.env.MONGODB_REPLICA_SET } : {}),
    readPreference: 'primary',
  };

  try {
    await mongoose.connect(mongoURI, options);
    logger.info('MongoDB connected successfully', {
      host: mongoose.connection.host,
      name: mongoose.connection.name,
    });

    // Check if replica set configuration is present or if mongoose is connected to a replica set (Issue 10G-005)
    const isReplicaSet = !!(process.env.MONGODB_REPLICA_SET || mongoURI.includes('replicaSet') || mongoose.connection.client?.options?.replicaSet);
    if (!isReplicaSet) {
      const errMsg = 'CRITICAL: MongoDB is running without a replica set configuration. Standalone MongoDB nodes do not support sessions or multi-document transactions. Payment verification and wallet transfers requiring transaction sessions will fail.';
      if (process.env.NODE_ENV === 'production') {
        logger.error(errMsg + ' Startup aborted.');
        process.exit(1);
      } else {
        logger.warn(errMsg);
      }
    }
  } catch (error) {
    logger.error('MongoDB connection failed', { error: error.message });
    process.exit(1);
  }

  // Connection event handlers
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error('MongoDB connection error', { error: err.message });
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB reconnected');
  });

  // Graceful shutdown
  const gracefulShutdown = async (signal) => {
    logger.info(`${signal} received, closing MongoDB connection`);
    await mongoose.connection.close();
    process.exit(0);
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
};

module.exports = connectDB;
