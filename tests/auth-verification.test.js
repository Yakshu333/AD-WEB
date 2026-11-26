/**
 * ═══════════════════════════════════════════════════════════════════
 * AUTHENTICATION SYSTEM COMPREHENSIVE VERIFICATION TEST SUITE
 * Tests all 10 required scenarios:
 * 1. Existing user login
 * 2. Legacy plain-text password migration
 * 3. Login using an already-hashed password
 * 4. New user registration
 * 5. Duplicate email registration
 * 6. Duplicate mobile registration
 * 7. Re-registration after account deletion
 * 8. Password reset via verified email OTP
 * 9. Login after password reset
 * 10. MongoDB connection failure handling (503 response)
 * ═══════════════════════════════════════════════════════════════════
 */

const http = require('http');
const mongoose = require('mongoose');
const path = require('path');
const User = require('../models/User');
const PasswordResetOtp = require('../models/PasswordResetOtp');
const { connectDB } = require('../db');
const { server } = require('../server');

const TEST_PORT = 3199;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

function postRequest(endpoint, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request(
      `${BASE_URL}${endpoint}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      res => {
        let resBody = '';
        res.on('data', chunk => (resBody += chunk));
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(resBody);
          } catch (e) {
            parsed = { raw: resBody };
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    throw new Error(message);
  }
  console.log(`  ✓ ${message}`);
}

async function runTestSuite() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('🧪 RUNNING AUTHENTICATION VERIFICATION TEST SUITE');
  console.log('══════════════════════════════════════════════════════════════════\n');

  // Start test server on TEST_PORT
  await connectDB();
  await new Promise(resolve => server.listen(TEST_PORT, resolve));
  console.log(`Test server active on ${BASE_URL}\n`);

  const results = [];

  try {
    // ─────────────────────────────────────────────────────────────
    // TEST 1: Existing User Login
    // ─────────────────────────────────────────────────────────────
    console.log('▶ TEST 1: Existing User Login (with legacy credentials)');
    const existingEmail = 'yakshendrakumar3@gmail.com';
    const existingPlainPassword = '123456';

    const loginRes1 = await postRequest('/api/auth/login', {
      identifier: existingEmail,
      password: existingPlainPassword,
    });

    assert(loginRes1.status === 200, `Login status must be 200 (got ${loginRes1.status})`);
    assert(Boolean(loginRes1.data.token), 'Response must contain a valid session token');
    assert(loginRes1.data.user.email === existingEmail, `User email must match ${existingEmail}`);
    assert(loginRes1.data.user.password === undefined, 'Response must NEVER contain password or hash');
    results.push({ test: '1. Existing User Login', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Legacy Plain-Text Password Migration
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 2: Legacy Plain-Text Password Migration');
    const migratedUser = await User.findOne({ email: existingEmail });
    assert(Boolean(migratedUser), 'User record must exist in MongoDB');
    assert(migratedUser.password !== existingPlainPassword, 'Password must no longer be plain-text');
    assert(
      User.isBcryptHash(migratedUser.password),
      `Stored password must be a valid bcrypt hash (format: $2a$/$2b$/$2y$). Got: ${migratedUser.password.substring(0, 15)}...`
    );
    results.push({ test: '2. Legacy Plain-Text Password Migration', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Login Using an Already-Hashed Password
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 3: Login Using an Already-Hashed Password');
    const loginRes3 = await postRequest('/api/auth/login', {
      identifier: existingEmail,
      password: existingPlainPassword,
    });
    assert(loginRes3.status === 200, `Login with migrated bcrypt hash must succeed with 200 (got ${loginRes3.status})`);

    // Verify rejection on wrong password
    const loginWrongRes = await postRequest('/api/auth/login', {
      identifier: existingEmail,
      password: 'IncorrectPassword999!',
    });
    assert(loginWrongRes.status === 401, `Login with wrong password must return 401 (got ${loginWrongRes.status})`);
    results.push({ test: '3. Login Using an Already-Hashed Password', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 4: New User Registration
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 4: New User Registration');
    const newClinician = {
      name: 'Dr. Sarah Connor',
      email: 'sarah.connor@cyber-neuro.org',
      mobile: '9822334455',
      password: 'ClinicalKey2026!',
      clearance_level: 'LEVEL 4 (RESEARCH LEAD)',
    };

    // Clean up if existed from prior run
    await User.deleteOne({ email: newClinician.email });

    const regRes = await postRequest('/api/auth/register', newClinician);
    assert(regRes.status === 201, `Registration status must be 201 (got ${regRes.status})`);
    assert(Boolean(regRes.data.token), 'Registration response must contain session token');
    assert(regRes.data.user.email === newClinician.email, 'Registered email must match');
    assert(regRes.data.user.password === undefined, 'Registration response must NEVER contain password or hash');

    // Verify in MongoDB that password was hashed once and only once
    const savedNewUser = await User.findOne({ email: newClinician.email });
    assert(Boolean(savedNewUser), 'New user must exist in MongoDB');
    assert(
      User.isBcryptHash(savedNewUser.password),
      'New user password must be a valid bcrypt hash'
    );
    // Verify login works for new user
    const newLoginRes = await postRequest('/api/auth/login', {
      identifier: newClinician.email,
      password: newClinician.password,
    });
    assert(newLoginRes.status === 200, 'New user must be able to log in immediately');
    results.push({ test: '4. New User Registration', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Duplicate Email Registration
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 5: Duplicate Email Registration');
    const dupEmailRes = await postRequest('/api/auth/register', {
      name: 'Imposter Clinician',
      email: '  SARAH.CONNOR@CYBER-NEURO.ORG  ', // test case insensitivity and whitespace trimming
      mobile: '9111222333',
      password: 'AnotherPassword2026!',
    });
    assert(dupEmailRes.status === 409, `Duplicate email registration must return 409 (got ${dupEmailRes.status})`);
    assert(
      dupEmailRes.data.detail.toLowerCase().includes('already registered'),
      `Error detail must mention registration conflict (got: "${dupEmailRes.data.detail}")`
    );
    results.push({ test: '5. Duplicate Email Registration', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 6: Duplicate Mobile Registration
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 6: Duplicate Mobile Registration');
    const dupMobileRes = await postRequest('/api/auth/register', {
      name: 'Different Name',
      email: 'different.email@neuro.org',
      mobile: '9822334455', // same mobile as sarah connor
      password: 'AnotherPassword2026!',
    });
    assert(dupMobileRes.status === 409, `Duplicate mobile registration must return 409 (got ${dupMobileRes.status})`);
    assert(
      dupMobileRes.data.detail.toLowerCase().includes('already registered'),
      `Error detail must mention registration conflict (got: "${dupMobileRes.data.detail}")`
    );
    results.push({ test: '6. Duplicate Mobile Registration', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 7: Re-Registration After Account Deletion
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 7: Re-Registration After Account Deletion');
    // Genuinely delete the user from MongoDB
    const deleteResult = await User.deleteOne({ email: newClinician.email });
    assert(deleteResult.deletedCount === 1, 'Account must be deleted from MongoDB');

    // Attempt to register again with identical details
    const reRegRes = await postRequest('/api/auth/register', newClinician);
    assert(
      reRegRes.status === 201,
      `Re-registering after deletion must succeed with 201 (got ${reRegRes.status}, detail: ${JSON.stringify(reRegRes.data)})`
    );
    assert(reRegRes.data.user.email === newClinician.email, 'Re-registered user email must match');
    results.push({ test: '7. Re-Registration After Account Deletion', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 8: Password Reset via Verified Email OTP
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 8: Password Reset via Verified Email OTP');
    // 8a: Request OTP
    const otpRequestRes = await postRequest('/api/auth/forgot-password', {
      email: newClinician.email,
    });
    assert(otpRequestRes.status === 200, `Request OTP must return 200 (got ${otpRequestRes.status})`);
    assert(Boolean(otpRequestRes.data.debug_otp), 'Debug OTP must be generated');
    const dispatchedOtp = otpRequestRes.data.debug_otp;

    // Verify OTP record in MongoDB
    const otpRecord = await PasswordResetOtp.findOne({ email: newClinician.email });
    assert(Boolean(otpRecord), 'OTP token record must exist in MongoDB');
    assert(otpRecord.otp === dispatchedOtp, 'Stored OTP must match dispatched OTP');

    // 8b: Submit wrong OTP
    const wrongOtpRes = await postRequest('/api/auth/reset-password', {
      email: newClinician.email,
      otp: '000000',
      newPassword: 'BrandNewKey2026!',
    });
    assert(wrongOtpRes.status === 400, `Invalid OTP must return 400 (got ${wrongOtpRes.status})`);

    // 8c: Submit correct OTP with new password
    const correctResetRes = await postRequest('/api/auth/reset-password', {
      email: newClinician.email,
      otp: dispatchedOtp,
      newPassword: 'BrandNewKey2026!',
    });
    assert(correctResetRes.status === 200, `Valid OTP reset must return 200 (got ${correctResetRes.status})`);

    // Verify OTP was purged
    const purgedOtp = await PasswordResetOtp.findOne({ email: newClinician.email });
    assert(!purgedOtp, 'Used OTP must be purged from MongoDB');
    results.push({ test: '8. Password Reset via Verified Email OTP', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 9: Login After Password Reset
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 9: Login After Password Reset');
    // Attempt with old password
    const oldLoginRes = await postRequest('/api/auth/login', {
      identifier: newClinician.email,
      password: newClinician.password,
    });
    assert(oldLoginRes.status === 401, `Login with old password must return 401 (got ${oldLoginRes.status})`);

    // Attempt with new password
    const newKeyLoginRes = await postRequest('/api/auth/login', {
      identifier: newClinician.email,
      password: 'BrandNewKey2026!',
    });
    assert(newKeyLoginRes.status === 200, `Login with new password must return 200 (got ${newKeyLoginRes.status})`);
    results.push({ test: '9. Login After Password Reset', passed: true });

    // ─────────────────────────────────────────────────────────────
    // TEST 10: MongoDB Connection Failure Handling
    // ─────────────────────────────────────────────────────────────
    console.log('\n▶ TEST 10: MongoDB Connection Failure Handling (503 Service Unavailable)');
    const dbModule = require('../db');
    const originalIsConnected = dbModule.isConnected;
    // Mock database offline
    dbModule.isConnected = () => false;

    const offlineLoginRes = await postRequest('/api/auth/login', {
      identifier: newClinician.email,
      password: 'BrandNewKey2026!',
    });
    assert(offlineLoginRes.status === 503, `Offline login must return 503 (got ${offlineLoginRes.status})`);
    assert(
      offlineLoginRes.data.detail.includes('Database Unavailable'),
      'Offline error message must indicate database unavailability'
    );

    const offlineRegRes = await postRequest('/api/auth/register', {
      name: 'Offline Clinician',
      email: 'offline@neuro.org',
      password: 'SomePassword123!',
    });
    assert(offlineRegRes.status === 503, `Offline registration must return 503 (got ${offlineRegRes.status})`);

    const offlineResetRes = await postRequest('/api/auth/forgot-password', {
      email: newClinician.email,
    });
    assert(offlineResetRes.status === 503, `Offline password reset must return 503 (got ${offlineResetRes.status})`);

    // Restore original isConnected
    dbModule.isConnected = originalIsConnected;
    results.push({ test: '10. MongoDB Connection Failure (503 Service Unavailable)', passed: true });

    // Clean up temporary test clinician
    await User.deleteOne({ email: newClinician.email });

    console.log('\n══════════════════════════════════════════════════════════════════');
    console.log('✅ ALL 10 AUTHENTICATION TEST SCENARIOS PASSED SUCCESSFULLY!');
    console.log('══════════════════════════════════════════════════════════════════');
    console.table(results);

    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST SUITE FAILED:', err.message);
    process.exit(1);
  }
}

runTestSuite();

