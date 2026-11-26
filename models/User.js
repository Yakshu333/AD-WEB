
/**
 * ═══════════════════════════════════════════════════════════════════
 * CLINICIAN USER MODEL (models/User.js)
 * Schema and helpers for MongoDB-persisted clinical credentials.
 * Single source of responsibility for password hashing and verification.
 * ═══════════════════════════════════════════════════════════════════
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Strict bcrypt hash format: $2a$, $2b$, or $2y$ followed by cost and 53 chars
const BCRYPT_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function isBcryptHash(str) {
  return typeof str === 'string' && BCRYPT_REGEX.test(str);
}

const UserSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    mobile: {
      type: String,
      default: '',
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    clearanceLevel: {
      type: String,
      default: 'LEVEL 3 (CLINICAL)',
    },
    registeredAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// ── Single Source of Responsibility for Password Hashing ──

// Pre-save hook: Hashes plain-text passwords before saving
UserSchema.pre('save', async function () {
  // If the password is not modified and it's already a valid bcrypt hash, nothing to do
  if (!this.isModified('password') && isBcryptHash(this.password)) {
    return;
  }

  // Never re-hash an already hashed password
  if (isBcryptHash(this.password)) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Pre-update hook: Ensures findOneAndUpdate / updateOne never bypass hashing
UserSchema.pre(['updateOne', 'findOneAndUpdate'], async function () {
  const update = this.getUpdate();
  if (!update) return;

  // Check direct password property
  if (typeof update.password === 'string') {
    if (!isBcryptHash(update.password)) {
      const salt = await bcrypt.genSalt(10);
      update.password = await bcrypt.hash(update.password, salt);
    }
  }

  // Check $set.password property
  if (update.$set && typeof update.$set.password === 'string') {
    if (!isBcryptHash(update.$set.password)) {
      const salt = await bcrypt.genSalt(10);
      update.$set.password = await bcrypt.hash(update.$set.password, salt);
    }
  }
});

// ── Instance Methods ──

/**
 * Verify candidate password against stored password.
 * Returns { isMatch: boolean, isLegacy: boolean }
 * If isLegacy === true, the stored password is plain-text and should be migrated to bcrypt.
 */
UserSchema.methods.verifyPassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) {
    return { isMatch: false, isLegacy: false };
  }

  if (isBcryptHash(this.password)) {
    const isMatch = await bcrypt.compare(candidatePassword, this.password);
    return { isMatch, isLegacy: false };
  }

  // Legacy plain-text password comparison
  const isMatch = this.password === candidatePassword;
  return { isMatch, isLegacy: isMatch };
};

// ── Static Helper ──
UserSchema.statics.isBcryptHash = isBcryptHash;

// ── Default Clinical Accounts ──
// Programmatically generate valid bcrypt hashes from the documented credentials:
// Dr. Eleanor Vance: dr.vance@neuro.org / Clearance2026!
// Utkarsh Jha: u.jha@kmit-neuro.edu (9848012345) / Research2026!
function getGeneratedDefaultClinicians() {
  return [
    {
      id: 'CLIN-8821',
      name: 'Dr. Eleanor Vance',
      email: 'dr.vance@neuro.org',
      mobile: '9876543210',
      password: bcrypt.hashSync('Clearance2026!', 10),
      clearanceLevel: 'LEVEL 3 (CLINICAL)',
      registeredAt: new Date('2026-01-15T08:30:00Z'),
    },
    {
      id: 'RES-4402',
      name: 'Utkarsh Jha',
      email: 'u.jha@kmit-neuro.edu',
      mobile: '9848012345',
      password: bcrypt.hashSync('Research2026!', 10),
      clearanceLevel: 'LEVEL 3 (RESEARCH LAB)',
      registeredAt: new Date('2026-02-01T10:15:00Z'),
    },
  ];
}

/**
 * Explicit and idempotent initial seeding.
 * Uses a persistent system marker so deleting users from MongoDB does NOT
 * cause the server to automatically recreate them on restart.
 */
UserSchema.statics.seedDefaultUsers = async function (options = {}) {
  const { force = false } = options;
  try {
    const db = mongoose.connection.db;
    if (!db) return;

    const configColl = db.collection('system_config');
    const marker = await configColl.findOne({ key: 'default_accounts_seeded' });

    // If already seeded in database history, do not recreate deleted users unless explicitly forced
    if (marker && !force) {
      return;
    }

    const count = await this.countDocuments();
    if (count === 0 || force) {
      const defaultUsers = getGeneratedDefaultClinicians();
      for (const u of defaultUsers) {
        const exists = await this.findOne({ email: u.email });
        if (!exists) {
          await this.create(u);
        }
      }
      console.log(`[MongoDB] Initialized default clinical clearance accounts with verified bcrypt hashes.`);
    }

    // Set permanent system marker so deleted accounts are never resurrected automatically
    await configColl.updateOne(
      { key: 'default_accounts_seeded' },
      { $set: { key: 'default_accounts_seeded', seededAt: new Date() } },
      { upsert: true }
    );
  } catch (err) {
    console.warn('[MongoDB Seed Warning]', err.message);
  }
};

const User = mongoose.models.User || mongoose.model('User', UserSchema);

module.exports = User;
