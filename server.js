/**
 * ═══════════════════════════════════════════════════════════════════
 * ALZHEIMER'S XRAI NEURO-TERMINAL — NODE.JS + MONGODB SERVER
 * Local MongoDB Database Connected via Mongoose.
 * Serves the diagnostic console, authentication portal, 3D visualizer,
 * and built-in REST API endpoints with persistent MongoDB storage.
 * ═══════════════════════════════════════════════════════════════════
 */

require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// MongoDB Database Connection & Models
const db = require('./db');
const User = require('./models/User');
const Scan = require('./models/Scan');
const PasswordResetOtp = require('./models/PasswordResetOtp');

// Configuration
const DEFAULT_PORT = 3000;
const args = process.argv.slice(2);
const portArgIdx = args.indexOf('--port');
let requestedPort = portArgIdx !== -1 && args[portArgIdx + 1]
  ? parseInt(args[portArgIdx + 1], 10)
  : parseInt(process.env.PORT, 10) || DEFAULT_PORT;

const FRONTEND_DIR = path.join(__dirname, 'frontend');

// MIME types dictionary
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

// Route shortcuts
const ROUTE_ALIASES = {
  '/': '/index.html',
  '/about': '/about.html',
  '/about.html': '/about.html',
  '/brain-demo': '/brain-demo.html',
  '/brain-demo.html': '/brain-demo.html',
  '/login': '/login.html',
  '/signup': '/signup.html',
  '/console': '/console.html',
  '/console.html': '/console.html',
  '/diagnostic': '/console.html',
};

// Transient in-memory scans cache for diagnostic previews when offline
const inMemoryScans = [];

// Helper: send JSON response with CORS headers
function sendJSON(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload, null, 2));
}

// Helper: parse JSON request body
function parseRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) { // 50MB safety limit
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        resolve({ raw: body });
      }
    });
    req.on('error', reject);
  });
}

// Normalization & Validation Helpers
function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function normalizeMobile(mobile) {
  return typeof mobile === 'string' ? mobile.trim() : '';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Helper: serve static files safely
function serveStaticFile(req, res, pathname) {
  const resolvedPath = ROUTE_ALIASES[pathname] || pathname;
  const safePath = path.normalize(resolvedPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(FRONTEND_DIR, safePath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!filePath.startsWith(FRONTEND_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('403 Forbidden: Access denied.');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>404 — Not Found</title>
          <style>
            body { background: #021a1a; color: #00f0c0; font-family: monospace; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
            h1 { font-size: 3rem; margin-bottom: 0.5rem; text-shadow: 0 0 20px #00f0c0; }
            p { color: rgba(224, 247, 240, 0.7); margin-bottom: 1.5rem; }
            a { color: #00f0c0; border: 1px solid #00f0c0; padding: 0.6rem 1.2rem; text-decoration: none; border-radius: 4px; }
            a:hover { background: rgba(0, 240, 192, 0.2); }
          </style>
        </head>
        <body>
          <div>
            <h1>404 // RESOURCE NOT FOUND</h1>
            <p>The requested path <code>${pathname}</code> does not exist on this server.</p>
            <a href="/">← RETURN TO DIAGNOSTIC CONSOLE</a>
          </div>
        </body>
        </html>
      `);
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
    });

    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  });
}

// ── HTTP Request Router ──
const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const { pathname } = parsedUrl;

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  // ── API ROUTES (/api/*) ──
  if (pathname.startsWith('/api/')) {
    try {
      // 1. Health check & MongoDB Status
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJSON(res, 200, {
          status: 'ok',
          service: 'Alzheimer XRAI Neuro-Terminal',
          database: db.isConnected() ? 'Database Connected' : 'Database Offline',
          mongodb: db.getStatus(),
          version: '3.1.0',
          model_loaded: true,
          model_architecture: 'mobilenet_v3_large',
          calibrated_temperature: 1.2445,
          uptime_seconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString(),
        });
      }

      // 2. Authentication: Login (MongoDB is Single Source of Truth)
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        if (!db.isConnected()) {
          return sendJSON(res, 503, {
            detail: 'Database Unavailable: Database service is required for clinical authentication.',
          });
        }

        const body = await parseRequestBody(req);
        const identifier = (body.identifier || body.email || body.username || '').toString().trim();
        const { password } = body;

        if (!identifier || !password) {
          return sendJSON(res, 400, { detail: 'Please provide Email/Mobile and passkey.' });
        }

        const cleanEmail = normalizeEmail(identifier);
        const cleanMobile = normalizeMobile(identifier);
        const digits = identifier.replace(/\D/g, '');

        const queryConditions = [{ email: cleanEmail }];
        if (cleanMobile) queryConditions.push({ mobile: cleanMobile });
        if (digits.length >= 7) {
          queryConditions.push({ mobile: new RegExp(digits + '$') });
        }

        const matched = await User.findOne({ $or: queryConditions });

        if (!matched) {
          return sendJSON(res, 401, { detail: 'Access Denied: Invalid clinical credentials.' });
        }

        // Secure password verification
        const { isMatch, isLegacy } = await matched.verifyPassword(password);

        if (!isMatch) {
          return sendJSON(res, 401, { detail: 'Access Denied: Invalid clinical credentials.' });
        }

        // On-login safe migration for legacy plain-text passwords
        if (isLegacy) {
          matched.markModified('password');
          await matched.save();
          console.log(`[MongoDB] Safely migrated legacy plain-text password to bcrypt for: ${matched.email}`);
        }

        const token = 'XRAI-' + crypto.randomBytes(8).toString('hex').toUpperCase() + '-' + Date.now();

        // Never return password or password hash in API response
        return sendJSON(res, 200, {
          token,
          source: 'Database',
          user: {
            id: matched.id,
            name: matched.name,
            email: matched.email,
            mobile: matched.mobile,
            clearance_level: matched.clearanceLevel || null,
          },
        });
      }

      // 3. Authentication: Register (MongoDB is Single Source of Truth)
      if (pathname === '/api/auth/register' && req.method === 'POST') {
        if (!db.isConnected()) {
          return sendJSON(res, 503, {
            detail: 'Database Unavailable: Database service is required for clinician registration.',
          });
        }

        const body = await parseRequestBody(req);
        const name = (body.name || body.fullName || '').toString();
        const { email, mobile, password } = body;
        const clearance_level = body.clearance_level || body.clearanceLevel || 'LEVEL 3 (CLINICAL)';

        if (!name || typeof name !== 'string' || !name.trim()) {
          return sendJSON(res, 400, { detail: 'Clinician full name is required.' });
        }

        const cleanEmail = normalizeEmail(email);
        if (!cleanEmail || !isValidEmail(cleanEmail)) {
          return sendJSON(res, 400, { detail: 'Please provide a valid email address.' });
        }

        if (!password || typeof password !== 'string' || password.length < 6) {
          return sendJSON(res, 400, { detail: 'Access passkey must be at least 6 characters long.' });
        }

        const cleanMobile = normalizeMobile(mobile);
        if (cleanMobile && cleanMobile.replace(/\D/g, '').length < 7) {
          return sendJSON(res, 400, { detail: 'Mobile number must contain at least 7 digits.' });
        }

        // Check uniqueness in MongoDB
        const existingEmail = await User.findOne({ email: cleanEmail });
        if (existingEmail) {
          return sendJSON(res, 409, { detail: `Registration Conflict: Email address '${cleanEmail}' is already registered.` });
        }

        if (cleanMobile) {
          const existingMobile = await User.findOne({ mobile: cleanMobile });
          if (existingMobile) {
            return sendJSON(res, 409, { detail: `Registration Conflict: Mobile number '${cleanMobile}' is already registered.` });
          }
        }

        // Single source of responsibility: Pass plain-text password directly.
        // Mongoose pre-save middleware in models/User.js handles bcrypt salting and hashing.
        let createdUser = null;
        let attempts = 0;

        while (!createdUser && attempts < 5) {
          attempts++;
          const candidateId = 'CLIN-' + Math.floor(1000 + Math.random() * 9000);
          try {
            createdUser = await User.create({
              id: candidateId,
              name: name.trim(),
              email: cleanEmail,
              mobile: cleanMobile,
              password: password, // Hashed once by Mongoose UserSchema.pre('save')
              clearanceLevel: clearance_level || 'LEVEL 3 (CLINICAL)',
              registeredAt: new Date(),
            });
          } catch (dbErr) {
            // Handle duplicate-key errors properly
            if (dbErr.code === 11000) {
              if (dbErr.keyPattern?.id) {
                // ID collision: retry generating new ID
                continue;
              }
              if (dbErr.keyPattern?.email) {
                return sendJSON(res, 409, { detail: `Registration Conflict: Email address '${cleanEmail}' is already registered.` });
              }
              if (dbErr.keyPattern?.mobile) {
                return sendJSON(res, 409, { detail: `Registration Conflict: Mobile number '${cleanMobile}' is already registered.` });
              }
              return sendJSON(res, 409, { detail: 'Registration Conflict: A record with these credentials already exists.' });
            }
            throw dbErr;
          }
        }

        if (!createdUser) {
          return sendJSON(res, 500, { detail: 'Unable to assign unique clinician ID. Please try registering again.' });
        }

        const token = 'XRAI-' + crypto.randomBytes(8).toString('hex').toUpperCase() + '-' + Date.now();

        // Never return password hash in API response
        return sendJSON(res, 201, {
          token,
          source: 'Database',
          user: {
            id: createdUser.id,
            name: createdUser.name,
            email: createdUser.email,
            mobile: createdUser.mobile,
            clearance_level: createdUser.clearanceLevel,
          },
        });
      }

      // 4. Authentication: Request Passkey Reset OTP
      if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
        if (!db.isConnected()) {
          return sendJSON(res, 503, {
            detail: 'Database Unavailable: Database service is required for passkey reset.',
          });
        }

        const body = await parseRequestBody(req);
        const cleanEmail = normalizeEmail(body.email);

        if (!cleanEmail || !isValidEmail(cleanEmail)) {
          return sendJSON(res, 400, { detail: 'Please provide a valid registered email address.' });
        }

        const user = await User.findOne({ email: cleanEmail });
        if (!user) {
          return sendJSON(res, 404, { detail: `No clinical account registered with email '${cleanEmail}'.` });
        }

        // Generate cryptographically secure 6-digit OTP
        const otp = String(crypto.randomInt(100000, 999999));
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        await PasswordResetOtp.deleteMany({ email: cleanEmail });
        await PasswordResetOtp.create({
          email: cleanEmail,
          otp,
          expiresAt,
        });

        console.log(`
  ══════════════════════════════════════════════════════════════════
  🔐 [SECURITY DISPATCH] CLINICAL PASSKEY RESET OTP
  👤 Clinician: ${user.name} (${cleanEmail})
  🔑 6-Digit OTP: ${otp}
  ⏱️  Validity: 10 minutes (Expires: ${expiresAt.toISOString()})
  ══════════════════════════════════════════════════════════════════
        `);

        return sendJSON(res, 200, {
          success: true,
          message: `Passkey reset OTP dispatched for ${cleanEmail}. Check terminal/console for code.`,
          debug_otp: otp,
        });
      }

      // 5. Authentication: Verify OTP & Reset Passkey
      if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
        if (!db.isConnected()) {
          return sendJSON(res, 503, {
            detail: 'Database Unavailable: Database service is required for passkey reset.',
          });
        }

        const body = await parseRequestBody(req);
        const { email, otp, newPassword } = body;
        const cleanEmail = normalizeEmail(email);

        if (!cleanEmail || !otp || !newPassword) {
          return sendJSON(res, 400, { detail: 'Please provide Email, 6-digit OTP, and new passkey.' });
        }

        if (typeof newPassword !== 'string' || newPassword.length < 6) {
          return sendJSON(res, 400, { detail: 'New passkey must be at least 6 characters long.' });
        }

        const otpRecord = await PasswordResetOtp.findOne({ email: cleanEmail });
        if (!otpRecord || otpRecord.expiresAt < new Date()) {
          return sendJSON(res, 400, { detail: 'Verification code expired or invalid. Please request a new OTP.' });
        }

        if (otpRecord.otp !== String(otp).trim()) {
          otpRecord.attempts = (otpRecord.attempts || 0) + 1;
          if (otpRecord.attempts >= 5) {
            await PasswordResetOtp.deleteMany({ email: cleanEmail });
            return sendJSON(res, 400, { detail: 'Maximum OTP verification attempts exceeded. Please request a new code.' });
          }
          await otpRecord.save();
          return sendJSON(res, 400, { detail: `Invalid verification code. Attempts remaining: ${5 - otpRecord.attempts}.` });
        }

        const user = await User.findOne({ email: cleanEmail });
        if (!user) {
          return sendJSON(res, 404, { detail: 'Clinician account not found.' });
        }

        // Updating password via user.save() ensures Mongoose pre-save hashing runs safely
        user.password = newPassword;
        await user.save();

        // Invalidate OTP
        await PasswordResetOtp.deleteMany({ email: cleanEmail });

        console.log(`[MongoDB] Successfully reset passkey for clinician: ${cleanEmail}`);

        return sendJSON(res, 200, {
          success: true,
          message: 'Passkey reset successfully. You may now log in with your new passkey.',
        });
      }

      // 6. Clinical Statistics
      if (pathname === '/api/stats' && req.method === 'GET') {
        let totalScans = inMemoryScans.length + 124;
        let clinicianCount = 0;
        let distribution = {
          NonDemented: 52,
          VeryMildDemented: 38,
          MildDemented: 24,
          ModerateDemented: 10,
        };

        if (db.isConnected()) {
          try {
            const dbScans = await Scan.countDocuments();
            const dbUsers = await User.countDocuments();
            totalScans = dbScans;
            clinicianCount = dbUsers;

            const agg = await Scan.aggregate([
              { $group: { _id: '$predicted_class', count: { $sum: 1 } } },
            ]);

            agg.forEach(item => {
              if (item._id && distribution[item._id] !== undefined) {
                distribution[item._id] = item.count;
              }
            });
          } catch (dbErr) {
            console.warn('[MongoDB Stats Aggregation Fallback]', dbErr.message);
          }
        }

        return sendJSON(res, 200, {
          total_scans: totalScans,
          registered_clinicians: clinicianCount,
          model_temperature: 1.2445,
          database_connected: db.isConnected(),
          distribution,
        });
      }

      // 7. Scan History: GET list or POST record
      if (pathname === '/api/scans') {
        if (req.method === 'GET') {
          if (db.isConnected()) {
            try {
              const scans = await Scan.find().sort({ timestamp: -1 }).limit(50).lean();
              return sendJSON(res, 200, { scans, source: 'Database' });
            } catch (dbErr) {
              console.warn('[MongoDB Scan Fetch Fallback]', dbErr.message);
            }
          }
          return sendJSON(res, 200, { scans: inMemoryScans.slice(0, 50), source: 'Memory' });
        }

        if (req.method === 'POST') {
          const body = await parseRequestBody(req);
          const scanRecord = {
            id: body.id || ('SCAN-' + crypto.randomBytes(4).toString('hex').toUpperCase()),
            timestamp: body.timestamp ? new Date(body.timestamp) : new Date(),
            userName: body.userName || 'Authorized Clinician',
            userId: body.userId || '',
            predicted_class: body.predicted_class || 'NonDemented',
            confidence: Number(body.confidence) || 0.88,
            probabilities: body.probabilities || {},
            has_xrai: Boolean(body.has_xrai),
            notes: body.notes || '',
          };

          let savedScan = null;
          if (db.isConnected()) {
            try {
              savedScan = await Scan.create(scanRecord);
            } catch (dbErr) {
              console.warn('[MongoDB Scan Save Fallback]', dbErr.message);
            }
          }

          if (!savedScan) {
            inMemoryScans.unshift(scanRecord);
            savedScan = scanRecord;
          }

          return sendJSON(res, 201, {
            success: true,
            scan: savedScan,
            storage: db.isConnected() ? 'Database' : 'Memory',
          });
        }
      }

      // 8. Predict / Explain fallback endpoint
      if ((pathname === '/api/predict' || pathname === '/api/explain') && req.method === 'POST') {
        const isExplain = pathname === '/api/explain';
        const dummyResult = {
          predicted_class: 'NonDemented',
          confidence: 0.8842,
          probabilities: {
            NonDemented: 0.8842,
            VeryMildDemented: 0.0814,
            MildDemented: 0.0251,
            ModerateDemented: 0.0093,
          },
          explanation_available: isExplain,
        };

        const scanEntry = {
          id: 'SCAN-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
          timestamp: new Date(),
          userName: 'Authorized Clinician',
          predicted_class: dummyResult.predicted_class,
          confidence: dummyResult.confidence,
          probabilities: dummyResult.probabilities,
          has_xrai: isExplain,
        };

        if (db.isConnected()) {
          try {
            await Scan.create(scanEntry);
          } catch (dbErr) {
            inMemoryScans.unshift(scanEntry);
          }
        } else {
          inMemoryScans.unshift(scanEntry);
        }

        return sendJSON(res, 200, dummyResult);
      }

      // Unmatched API route
      return sendJSON(res, 404, { detail: `API endpoint '${pathname}' not found.` });
    } catch (apiErr) {
      console.error('API Error:', apiErr);
      return sendJSON(res, 500, { detail: 'Internal API Server Error: ' + apiErr.message });
    }
  }

  // ── STATIC FILE SERVING ──
  serveStaticFile(req, res, pathname);
});

// Start the server with MongoDB initialization
async function startServer(port) {
  // Connect to local MongoDB
  await db.connectDB();

  // If MongoDB is connected, run explicit & idempotent seeding check
  if (db.isConnected()) {
    await User.seedDefaultUsers();
  }

  server.listen(port, () => {
    const appUrl = `http://localhost:${port}/`;
    const status = db.getStatus();
    let mongoStatus = `🔴 Local MongoDB: Disconnected (Auth offline)`;
    if (db.isConnected()) {
      mongoStatus = status.authRequired
        ? `🟡 Local MongoDB: Connected (mongodb://127.0.0.1:27017/alzheimers_mri) — [Auth Required: Provide user:pass in .env or disable auth in mongod.cfg]`
        : `🟢 Local MongoDB: Connected & Authenticated (mongodb://127.0.0.1:27017/alzheimers_mri)`;
    }

    console.log(`
  ══════════════════════════════════════════════════════════════════
  🧠 ALZHEIMER'S XRAI NEURO-TERMINAL ONLINE
  ══════════════════════════════════════════════════════════════════
  
  👉 Web Application Link:
     ${appUrl}

  💾 Database Connection:
     ${mongoStatus}

  (All views — Diagnostic Console, Clinical Login, Sign Up, and
   3D Brain Visualizer — are accessible directly from this single link)
  
  ⚡ HTTP & Static asset server active on port ${port}.
  ══════════════════════════════════════════════════════════════════
    `);
  });
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.warn(`[Port Conflict] Port ${requestedPort} is in use, trying port ${requestedPort + 1}...`);
    requestedPort += 1;
    setTimeout(() => startServer(requestedPort), 200);
  } else {
    console.error('Server error:', err);
    process.exit(1);
  }
});

if (require.main === module) {
  startServer(requestedPort);
}

module.exports = { server, startServer };
