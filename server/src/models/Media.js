const mongoose = require('mongoose');

const MediaSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  filename: { type: String, default: '' },
  originalName: { type: String, default: '' },
  mimeType: { type: String, default: '' },
  sizeBytes: { type: Number, default: 0 },
  url: { type: String, required: true },
  role: { type: String, default: 'general' },
  folder: { type: String, default: '' },
  storage: { type: String, default: 'cloudinary' },
  alt: { type: String, default: '' }
}, { timestamps: true, strict: false });

module.exports = mongoose.models.Media || mongoose.model('Media', MediaSchema, 'media');
