const mongoose = require('mongoose');
const { connectMongo, resetMongoConnection } = require('./mongoConnection');

let memoryServer = null;

/**
 * Connects to MongoDB. If MONGO_URI is not configured, falls back to an
 * embedded single-member replica set so the app runs with zero setup and
 * development recovery transactions are supported (local demos only).
 */
async function connectDB() {
  if (mongoose.connection.readyState === 1) return;

  const uri = process.env.MONGO_URI;
  if (!uri && process.env.NODE_ENV === 'production') {
    throw new Error('MONGO_URI is required in production; refusing to start with an in-memory database.');
  }

  if (uri) {
    await connectMongo(uri);
    console.log('MongoDB connected (MONGO_URI)');
    return;
  }

  const { MongoMemoryReplSet } = require('mongodb-memory-server');
  memoryServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const memUri = memoryServer.getUri('techfest');
  await connectMongo(memUri);
  console.log('MongoDB connected (embedded in-memory replica set)');
  console.log('WARNING: data lives in memory only. Set MONGO_URI for persistent storage.');
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  resetMongoConnection();
}

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;
