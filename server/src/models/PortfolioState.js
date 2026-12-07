let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (_err) {
  mongoose = null;
}

if (mongoose) {
  const ProjectSchema = new mongoose.Schema({
    id: { type: String, required: true },
    title: { type: String, required: true },
    slug: String,
    category: { type: String, default: '' },
    shortDescription: { type: String, default: '' },
    technologies: [String],
    thumbnailUrl: { type: String, default: '' },
    githubUrl: { type: String, default: '' },
    liveDemoUrl: { type: String, default: '' },
    featured: { type: Boolean, default: true },
    published: { type: Boolean, default: true },
    status: { type: String, default: 'published' },
    displayOrder: { type: Number, default: 1 }
  }, { timestamps: true, strict: false });

  const CertificateSchema = new mongoose.Schema({
    id: { type: String, required: true },
    title: { type: String, required: true },
    issuer: { type: String, default: '' },
    issueDate: { type: String, default: '' },
    credentialId: String,
    credentialUrl: String,
    skillsCovered: mongoose.Schema.Types.Mixed,
    imageUrl: { type: String, default: '' }
  }, { timestamps: true, strict: false });

  const PortfolioStateSchema = new mongoose.Schema({
    singletonKey: { type: String, default: 'main_portfolio', unique: true },
    profile: { type: mongoose.Schema.Types.Mixed, required: true },
    projects: [ProjectSchema],
    skills: [mongoose.Schema.Types.Mixed],
    certificates: [CertificateSchema],
    resumes: [mongoose.Schema.Types.Mixed],
    media: [mongoose.Schema.Types.Mixed],
    messages: [mongoose.Schema.Types.Mixed],
    settings: mongoose.Schema.Types.Mixed,
    uiLabels: { type: mongoose.Schema.Types.Mixed, default: {} },
    hydratedCollections: { type: mongoose.Schema.Types.Mixed, default: {} },
    adminConfig: {
      username: { type: String, default: 'ayushprajapati9669@gmail.com' },
      passwordHash: { type: String, default: '' },
      recoveryEmail: { type: String, default: 'ayushprajapati9669@gmail.com' },
      recoveryPhone: { type: String, default: '9669802554' }
    }
  }, { timestamps: true, strict: false });

  module.exports = mongoose.models.PortfolioState || mongoose.model('PortfolioState', PortfolioStateSchema);
} else {
  module.exports = null;
}
