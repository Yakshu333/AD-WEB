/**
 * ═══════════════════════════════════════════════════════════════════
 * MONGODB DATABASE CONNECTION CONTROLLER (db.js)
 * Connects to local MongoDB or MongoDB Atlas via MONGODB_URI
 * ═══════════════════════════════════════════════════════════════════
 */

const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/alzheimers_mri';
const DB_NAME = process.env.DB_NAME || undefined;

let isConnected = false;
let authRequired = false;
let listenersRegistered = false;

/** Redact embedded username/password credentials before logging or exposing health metadata. */
function maskMongoUri(uri) {
  return String(uri || '').replace(/\/\/([^:@/]+):([^@/]+)@/, '//***:***@');
}

async function connectDB() {
  try {
    mongoose.set('strictQuery', false);

    console.log(`[MongoDB] Attempting connection to: ${maskMongoUri(MONGODB_URI)} ...`);

    const conn = await mongoose.connect(MONGODB_URI, {
      dbName: DB_NAME,
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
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
        console.warn('[MongoDB Authorization Notice] Database requires authentication. Verify MONGODB_URI credentials and authSource.');
      }
    }

    if (!listenersRegistered) {
      listenersRegistered = true;
      mongoose.connection.on('error', (err) => {
        console.error('[MongoDB Error]', err.message);
        isConnected = false;
      });

      mongoose.connection.on('disconnected', () => {
        console.warn('[MongoDB] Disconnected from MongoDB.');
        isConnected = false;
      });

      mongoose.connection.on('reconnected', () => {
        console.log('[MongoDB] Reconnected to MongoDB.');
        isConnected = true;
      });
    }

    return conn;
  } catch (error) {
    isConnected = false;
    console.error(`[MongoDB Connection Failed]: ${error.message}`);
    console.warn(`[MongoDB Warning] Running with local memory fallback until MongoDB is accessible.`);
    return null;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    isConnected = false;
  }
}

function getStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
    authRequired,
    host: mongoose.connection.host || '127.0.0.1',
    port: mongoose.connection.port || 27017,
    dbName: mongoose.connection.name || DB_NAME || 'alzheimers_mri',
    uri: maskMongoUri(MONGODB_URI),
  };
}

module.exports = {
  connectDB,
  disconnectDB,
  maskMongoUri,
  mongoose,
  isConnected: () => isConnected && mongoose.connection.readyState === 1,
  getStatus,
};
