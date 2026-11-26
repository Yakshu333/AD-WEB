/**
 * ═══════════════════════════════════════════════════════════════════
 * MRI SCAN RECORD MODEL (models/Scan.js)
 * Schema for MongoDB-persisted Alzheimer's MRI diagnostic evaluations
 * ═══════════════════════════════════════════════════════════════════
 */

const mongoose = require('mongoose');

const ScanSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    userName: {
      type: String,
      default: 'Authorized Clinician',
    },
    userId: {
      type: String,
      default: '',
    },
    predicted_class: {
      type: String,
      required: true,
      enum: ['NonDemented', 'VeryMildDemented', 'MildDemented', 'ModerateDemented'],
    },
    confidence: {
      type: Number,
      required: true,
    },
    probabilities: {
      NonDemented: { type: Number, default: 0 },
      VeryMildDemented: { type: Number, default: 0 },
      MildDemented: { type: Number, default: 0 },
      ModerateDemented: { type: Number, default: 0 },
    },
    has_xrai: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

const Scan = mongoose.models.Scan || mongoose.model('Scan', ScanSchema);

module.exports = Scan;
