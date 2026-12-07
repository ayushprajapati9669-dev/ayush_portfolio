const mongoose = require('mongoose');

const CertificateSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  issuer: { type: String, default: '' },
  issueDate: { type: String, default: '2025' },
  category: { type: String, default: '' },
  credentialId: { type: String, default: '' },
  credentialUrl: { type: String, default: '' },
  skillsCovered: { type: String, default: '' },
  description: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  fileUrl: { type: String, default: '' },
  fileType: { type: String, default: '' },
  fileName: { type: String, default: '' },
  downloadUrl: { type: String, default: '' },
  status: { type: String, default: 'Verified' },
  published: { type: Boolean, default: true },
  featured: { type: Boolean, default: false }
}, { timestamps: true, strict: false });

module.exports = mongoose.models.Certificate || mongoose.model('Certificate', CertificateSchema, 'certificates');

