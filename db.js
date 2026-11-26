/**
 * ═══════════════════════════════════════════════════════════════════
 * LOCAL MONGODB DATABASE CONNECTION CONTROLLER (db.js)
 * Connects to MongoDB running on localhost:27017 using Mongoose
 * ═══════════════════════════════════════════════════════════════════
 */

const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/alzheimers_mri';

let isConnected = false;
let authRequired = false;

async function connectDB() {
  try {
    mongoose.set('strictQuery', false);

    console.log(`[MongoDB] Attempting connection to: ${MONGODB_URI} ...`);

    const conn = await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s if MongoDB isn't running
    });

    isConnected = true;
    console.log(`[MongoDB] Connected successfully to host: ${conn.connection.host}, database: ${conn.connection.name}`);

    // Test authorization with a collection check
    try {
      await conn.connection.db.collection('system_check').estimatedDocumentCount();
      authRequired = false;
    } catch (authErr) {
      if (authErr.code === 13 || authErr.message.includes('requires authentication') || authErr.message.includes('Unauthorized')) {
        authRequired = true;
        console.warn(`
  ────────────────────────────────────────────────────────────────
  ⚠️  [MongoDB Authorization Notice]
  Your local MongoDB server has 'security.authorization: enabled'
  in 'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.cfg'.
  
  Options to complete authentication:
  1. If you already created a MongoDB user, configure your .env:
     MONGODB_URI=mongodb://<username>:<password>@127.0.0.1:27017/alzheimers_mri?authSource=admin
  
  2. For passwordless local development (recommended for local testing):
     In 'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.cfg' (line 19), comment out:
     # security:
     #   authorization: enabled
     Save and restart the MongoDB service in Windows Services or run:
     net stop MongoDB && net start MongoDB
  ────────────────────────────────────────────────────────────────
        `);
      }
    }

    // Event listeners
    mongoose.connection.on('error', (err) => {
      console.error('[MongoDB Error]', err.message);
      isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[MongoDB] Disconnected from local server.');
      isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      console.log('[MongoDB] Reconnected to local server.');
      isConnected = true;
    });

    return conn;
  } catch (error) {
    isConnected = false;
    console.error(`[MongoDB Connection Failed]: ${error.message}`);
    console.warn(`[MongoDB Warning] Running with local memory fallback until local MongoDB is accessible.`);
    return null;
  }
}

function getStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
    authRequired,
    host: mongoose.connection.host || '127.0.0.1',
    port: mongoose.connection.port || 27017,
    dbName: mongoose.connection.name || 'alzheimers_mri',
    uri: MONGODB_URI,
  };
}

module.exports = {
  connectDB,
  mongoose,
  isConnected: () => isConnected && mongoose.connection.readyState === 1,
  getStatus,
};
