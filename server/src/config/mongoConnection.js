const mongoose = require('mongoose');

let connectionPromise = null;

function isMongoUri(uri) {
  try {
    const protocol = new URL(uri).protocol;
    return protocol === 'mongodb:' || protocol === 'mongodb+srv:';
  } catch {
    return false;
  }
}

function connectMongo(uri) {
  if (!isMongoUri(uri)) {
    throw new Error('MONGO_URI must be a valid mongodb:// or mongodb+srv:// connection string.');
  }
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (connectionPromise) return connectionPromise;

  connectionPromise = mongoose.connect(uri).catch((error) => {
    connectionPromise = null;
    throw error;
  });
  return connectionPromise;
}

function resetMongoConnection() {
  connectionPromise = null;
}

module.exports = { connectMongo, resetMongoConnection };
