/**
 * ═══════════════════════════════════════════════════════════════════
 * PASSWORD RESET OTP MODEL (models/PasswordResetOtp.js)
 * Schema for MongoDB-persisted temporary OTP tokens with TTL expiration
 * ═══════════════════════════════════════════════════════════════════
 */

const mongoose = require('mongoose');

const PasswordResetOtpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otp: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 }, // Automatically purged by MongoDB after expiry
    },
    attempts: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

const PasswordResetOtp =
  mongoose.models.PasswordResetOtp || mongoose.model('PasswordResetOtp', PasswordResetOtpSchema);

module.exports = PasswordResetOtp;

