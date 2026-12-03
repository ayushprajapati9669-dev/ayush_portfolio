const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { INITIAL_SEED_DATA } = require('../models/seedData');
const {
  sanitizeParticleSlides,
  DEFAULT_HOME_INTRO_HEADING,
  LEGACY_HOME_INTRO_HEADING,
  DEFAULT_SKILLS_HEADING,
  LEGACY_SKILLS_HEADING,
  sanitizeUiLabelsPatch
} = require('../validators/portfolioValidators');

function stripObsoleteProfileFields(profile) {
  if (!profile || typeof profile !== 'object') return false;
  let removed = false;
  for (const key of ['footerTagline', 'headerSubtitle', 'heroDescription']) {
    if (Object.prototype.hasOwnProperty.call(profile, key)) {
      delete profile[key];
      removed = true;
    }
  }
  if (profile.education && typeof profile.education === 'object' && Object.prototype.hasOwnProperty.call(profile.education, 'stage')) {
    delete profile.education.stage;
    removed = true;
  }
  for (const key of ['headline', 'supportingHeadline']) {
    if (typeof profile[key] === 'string') {
      const m = profile[key].trim().match(/^(.*?)(?:\r?\n+|\s*([.!?]+)\s*)that[’']s\s+[^\r\n.!?]*[.!?]?\s*$/i);
      if (m && (m[1] || '').trim()) {
        const before = m[1].trim();
        const punct = m[2] || '';
        const cleaned = punct && !/[.!?]$/.test(before) ? `${before}${punct[0]}` : before;
        if (cleaned !== profile[key]) {
          profile[key] = cleaned;
          removed = true;
        }
      }
    }
  }
  return removed;
}

function stripObsoleteUiLabels(uiLabels) {
  if (!uiLabels || typeof uiLabels !== 'object') return false;
  let mutated = false;
  if (Object.prototype.hasOwnProperty.call(uiLabels, 'homeBannerSubtext')) {
    delete uiLabels.homeBannerSubtext;
    mutated = true;
  }
  if (uiLabels.homeIntroHeading === LEGACY_HOME_INTRO_HEADING) {
    uiLabels.homeIntroHeading = DEFAULT_HOME_INTRO_HEADING;
    mutated = true;
  }
  if (uiLabels.homeSkillsHeading === LEGACY_SKILLS_HEADING) {
    uiLabels.homeSkillsHeading = DEFAULT_SKILLS_HEADING;
    mutated = true;
  }
  return mutated;
}

function stripObsoleteSettingsCopy(settings) {
  if (!settings || typeof settings !== 'object') return false;
  if (
    typeof settings.contactNote === 'string' &&
    /validated on the server|persisted directly to the portfolio database|review in the Admin CMS/i.test(settings.contactNote)
  ) {
    settings.contactNote = '';
    return true;
  }
  return false;
}

class PortfolioDataStore {
  constructor(dataFilePath, uploadsDir) {
    this.dataFilePath = dataFilePath;
    this.uploadsDir = uploadsDir || path.resolve(path.dirname(dataFilePath), '../uploads');
    this.mode = 'json-document-store';
    this._ensureLoaded();
  }

  _saveBase64ToUploads(dataUrl, prefix = 'hero_portrait') {
    if (!dataUrl || typeof dataUrl !== 'string' || (!dataUrl.startsWith('data:image/') && !dataUrl.startsWith('data:application/pdf'))) {
      return dataUrl;
    }
    try {
      let ext = 'jpg';
      let base64Data = '';
      if (dataUrl.startsWith('data:application/pdf')) {
        ext = 'pdf';
        const match = dataUrl.match(/^data:application\/pdf(?:;[a-zA-Z0-9=-]+)*;base64,(.+)$/);
        if (!match) return dataUrl;
        base64Data = match[1];
      } else {
        const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!match) return dataUrl;
        const rawExt = match[1].toLowerCase();
        ext = rawExt === 'jpeg' ? 'jpg' : rawExt === 'webp' ? 'webp' : rawExt === 'png' ? 'png' : 'jpg';
        base64Data = match[2];
      }
      const buffer = Buffer.from(base64Data, 'base64');
      const targetDir = this.uploadsDir || path.resolve(path.dirname(this.dataFilePath), '../uploads');
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const filename = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`;
      const filePath = path.join(targetDir, filename);
      fs.writeFileSync(filePath, buffer);
      return `/uploads/${filename}`;
    } catch (err) {
      console.warn('[PortfolioDataStore] Failed to save base64 to uploads:', err.message);
      return dataUrl;
    }
  }

  _ensureLoaded() {
    const dir = path.dirname(this.dataFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.dataFilePath)) {
      this.state = JSON.parse(JSON.stringify(INITIAL_SEED_DATA));
      this._persist();
    } else {
      try {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        this.state = JSON.parse(raw);
        let mutated = false;
        // Optimization: persist heavy base64 strings as /uploads/ files rather than overwriting user uploads
        if (Array.isArray(this.state.projects)) {
          this.state.projects.forEach(p => {
            if (p.thumbnailUrl && p.thumbnailUrl.startsWith('data:image')) {
              p.thumbnailUrl = this._saveBase64ToUploads(p.thumbnailUrl, 'project_thumb');
              mutated = true;
            }
          });
        }
        if (Array.isArray(this.state.certificates)) {
          this.state.certificates.forEach(c => {
            if (c.imageUrl && c.imageUrl.startsWith('data:image')) {
              c.imageUrl = this._saveBase64ToUploads(c.imageUrl, 'cert_img');
              mutated = true;
            }
          });
        }
        // Ensure legacy stand-in ceiling image is replaced with clean transparent hero cutout
        const isLegacyCeilingStandin = (u) => !u || (typeof u === 'string' && (u.startsWith('data:image/webp;base64,UklGRt5SAABXRUJQV') || u === '/images/ayush-portrait-new.jpg' || u === '/images/ayush-portrait-new.webp' || u === '/images/ayush-hero-portrait.png'));
        if (this.state.profile) {
          if (isLegacyCeilingStandin(this.state.profile.photoUrl)) {
            this.state.profile.photoUrl = '/uploads/hero_cutout_1794562459704_847.webp';
            mutated = true;
          }
          if (this.state.profile.portrait && isLegacyCeilingStandin(this.state.profile.portrait.url)) {
            this.state.profile.portrait.url = '/uploads/hero_cutout_1794562459704_847.webp';
            this.state.profile.portrait.isTemporaryStandIn = false;
            mutated = true;
          }
          if (typeof this.state.profile.resumeUrl === 'string' && this.state.profile.resumeUrl.startsWith('data:application/pdf')) {
            this.state.profile.resumeUrl = this._saveBase64ToUploads(this.state.profile.resumeUrl, 'resume');
            mutated = true;
          }
          const normalizedSlides = sanitizeParticleSlides(this.state.profile.particleSlides, { fallbackToDefault: true }).slides;
          if (JSON.stringify(this.state.profile.particleSlides) !== JSON.stringify(normalizedSlides)) {
            this.state.profile.particleSlides = normalizedSlides;
            mutated = true;
          }
        }
        // Ensure Workshop flagship milestone is present in learningJourney
        if (this.state.profile && Array.isArray(this.state.profile.learningJourney)) {
          const hasWorkshop = this.state.profile.learningJourney.some(m => m.id === 'm-workshop-mern-lead' || (m.title && m.title.includes('Workshop')));
          if (!hasWorkshop) {
            this.state.profile.learningJourney.unshift({
              id: 'm-workshop-mern-lead',
              title: '🎤 Lead Speaker & Instructor: MERN Stack & Cloud Architecture Workshop',
              desc: '<h3>Hands-on Architecture Workshop</h3><p>Organized and conducted a flagship 2-day technical bootcamp on <strong>MERN Stack Engineering and Cloud Deployment</strong> at SISTec Bhopal. Mentored 120+ engineering students building scalable REST APIs with Express & Node.js, reactive state with React, and robust schema modeling with MongoDB.</p><h3>Live Demo & Lab Outcomes</h3><ul><li>Live-coded a full-stack real-time collaboration app with Socket.io on stage.</li><li>Guided students through Git branching workflows and live cloud deployment on Render and Vercel.</li><li>Rated 4.9/5 across attendee feedback surveys.</li></ul>',
              year: 'Year 3',
              status: 'completed',
              metaLabel: 'Workshop · Technical Leadership',
              progress: 100,
              rating: 5,
              metric: '120+ Attendees · 2-Day Live Coding Lab & Project Deployment',
              tags: [
                'React JS',
                'Node.js',
                'MongoDB',
                'Socket.io',
                'Express.js',
                'Tailwind CSS'
              ],
              icon: 'fa-chalkboard-user',
              image: '/images/ayush-workshop-lead.jpg',
              imageAlt: 'Ayush Prajapati delivering MERN Stack Workshop on stage in front of students',
              link: 'https://github.com/ayushprajapati9669-dev',
              published: true,
              pinned: true,
              views: 320,
              createdAt: '2026-10-24T19:30:00.000Z'
            });
            mutated = true;
          }
        }
        if (this.state.settings && this.state.settings.mongodbUri) {
          delete this.state.settings.mongodbUri;
          mutated = true;
        }
        if (stripObsoleteProfileFields(this.state.profile)) {
          mutated = true;
        }
        if (stripObsoleteUiLabels(this.state.uiLabels)) {
          mutated = true;
        }
        if (stripObsoleteSettingsCopy(this.state.settings)) {
          mutated = true;
        }
        if (mutated) {
          this._persist();
          console.log('[PortfolioDataStore] Auto-optimized portfolio.json: stripped heavy base64 strings and seeded Workshop milestone!');
        }
      } catch (_err) {
        this.state = JSON.parse(JSON.stringify(INITIAL_SEED_DATA));
        this._persist();
      }
    }
  }

  _persist() {
    const tmpFile = `${this.dataFilePath}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.dataFilePath);
    if (typeof this.onPersistMongo === 'function') {
      this.onPersistMongo(this.state);
    }
  }

  resetToSeed() {
    this.state = JSON.parse(JSON.stringify(INITIAL_SEED_DATA));
    this._persist();
    return this.state;
  }

  // Admin Users
  findAdminByUsername(username) {
    const clean = String(username || '').trim().toLowerCase();
    if (!clean) return null;
    const users = Array.isArray(this.state.users) ? this.state.users : [];
    const direct = users.find(u => u.username && u.username.toLowerCase() === clean);
    if (direct) return direct;
    const knownAdminAliases = [
      'ayushprajapati9669@gmail.com',
      'ayush',
      'ayush prajapati',
      'admin',
      'ayush7162',
      '9669802554'
    ];
    if (knownAdminAliases.includes(clean) && users.length > 0) {
      return (
        users.find(u => u.username && u.username.toLowerCase() === 'ayushprajapati9669@gmail.com') ||
        users.find(u => u.username && u.username.toLowerCase() === 'ayush7162') ||
        users.find(u => u.role === 'admin') ||
        users[0]
      );
    }
    return null;
  }

  hasAnyAdmin() {
    return Array.isArray(this.state.users) && this.state.users.length > 0;
  }

  upsertAdminUser(username, passwordHash) {
    if (!Array.isArray(this.state.users)) this.state.users = [];
    const clean = String(username || '').trim();
    const existing = this.findAdminByUsername(clean);
    const now = new Date().toISOString();
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.updatedAt = now;
      this._persist();
      return { username: existing.username, role: existing.role, updatedAt: existing.updatedAt };
    }
    const created = {
      id: `usr-${crypto.randomBytes(6).toString('hex')}`,
      username: clean,
      passwordHash,
      role: 'admin',
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.state.users.push(created);
    this._persist();
    return { username: created.username, role: created.role, createdAt: created.createdAt };
  }

  recordAdminLogin(username) {
    const user = this.findAdminByUsername(username);
    if (user) {
      user.lastLoginAt = new Date().toISOString();
      this._persist();
    }
  }

  // Profile
  getProfile() {
    return JSON.parse(JSON.stringify(this.state.profile));
  }

  _syncBrandNameToSettings(newName, prevNames = [], explicitSiteName = undefined, explicitCopyright = undefined) {
    if (!newName || typeof newName !== 'string') return;
    const cleanNew = newName.trim();
    if (!cleanNew) return;
    const normalizedPrev = new Set(
      prevNames.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim().toLowerCase())
    );
    const currentSettings = this.state.settings || {};
    const nextSettings = { ...currentSettings };
    let changed = false;

    const currentSiteName = (currentSettings.siteName || '').trim();
    if (
      explicitSiteName === undefined &&
      (!currentSiteName || normalizedPrev.has(currentSiteName.toLowerCase()))
    ) {
      if (currentSiteName !== cleanNew) {
        nextSettings.siteName = cleanNew;
        changed = true;
      }
    }

    const currentCopyright = (currentSettings.copyrightText || '').trim();
    if (explicitCopyright === undefined && currentCopyright) {
      const match = currentCopyright.match(/^©\s*(\d{4})\s+(.+?)\.\s*All rights reserved\.?$/i);
      if (match && normalizedPrev.has(match[2].trim().toLowerCase())) {
        const updatedCopyright = `© ${match[1]} ${cleanNew}. All rights reserved.`;
        if (currentCopyright !== updatedCopyright) {
          nextSettings.copyrightText = updatedCopyright;
          changed = true;
        }
      }
    }

    if (changed) {
      this.state.settings = nextSettings;
    }
  }

  updateProfile(patch) {
    const prevProfileName = this.state.profile?.name;
    const prevDisplayName = this.state.profile?.displayName;
    const cleanedPatch = { ...patch };
    stripObsoleteProfileFields(cleanedPatch);
    if (cleanedPatch.displayName && cleanedPatch.name === undefined) {
      cleanedPatch.name = cleanedPatch.displayName;
    } else if (cleanedPatch.name && cleanedPatch.displayName === undefined) {
      cleanedPatch.displayName = cleanedPatch.name;
    }
    if (cleanedPatch.photoUrl && typeof cleanedPatch.photoUrl === 'string' && cleanedPatch.photoUrl.startsWith('data:image/')) {
      cleanedPatch.photoUrl = this._saveBase64ToUploads(cleanedPatch.photoUrl, 'hero_portrait');
    }
    if (cleanedPatch.resumeUrl && typeof cleanedPatch.resumeUrl === 'string' && cleanedPatch.resumeUrl.startsWith('data:application/pdf')) {
      cleanedPatch.resumeUrl = this._saveBase64ToUploads(cleanedPatch.resumeUrl, 'resume');
    }
    if (cleanedPatch.portrait && typeof cleanedPatch.portrait === 'object') {
      cleanedPatch.portrait = { ...cleanedPatch.portrait };
      if (cleanedPatch.portrait.url && typeof cleanedPatch.portrait.url === 'string' && cleanedPatch.portrait.url.startsWith('data:image/')) {
        cleanedPatch.portrait.url = this._saveBase64ToUploads(cleanedPatch.portrait.url, 'hero_portrait');
      }
    }
    if (cleanedPatch.photoUrl && (!cleanedPatch.portrait || !cleanedPatch.portrait.url)) {
      cleanedPatch.portrait = {
        ...(this.state.profile.portrait || {}),
        ...(cleanedPatch.portrait || {}),
        url: cleanedPatch.photoUrl,
        isTemporaryStandIn: false
      };
    } else if (cleanedPatch.portrait?.url && !cleanedPatch.photoUrl) {
      cleanedPatch.photoUrl = cleanedPatch.portrait.url;
    }
    if (cleanedPatch.particleSlides !== undefined) {
      cleanedPatch.particleSlides = sanitizeParticleSlides(cleanedPatch.particleSlides, { fallbackToDefault: true }).slides;
    }

    this.state.profile = {
      ...this.state.profile,
      ...cleanedPatch,
      education: {
        ...this.state.profile.education,
        ...(cleanedPatch.education || {})
      },
      socialLinks: {
        ...this.state.profile.socialLinks,
        ...(cleanedPatch.socialLinks || {})
      },
      portrait: {
        ...this.state.profile.portrait,
        ...(cleanedPatch.portrait || {})
      },
      updatedAt: new Date().toISOString()
    };
    stripObsoleteProfileFields(this.state.profile);
    if (cleanedPatch.resumeUrl && typeof cleanedPatch.resumeUrl === 'string') {
      const cleanName = cleanedPatch.resumeUrl.split('/').pop()?.split('?')[0] || 'Ayush_Prajapati_Resume.pdf';
      const existingResumes = Array.isArray(this.state.resumes) ? this.state.resumes : [];
      if (existingResumes.length === 0) {
        this.state.resumes = [{
          id: `res-${Date.now()}`,
          versionLabel: 'Primary Resume',
          fileName: cleanName,
          fileUrl: cleanedPatch.resumeUrl,
          isActive: true,
          uploadedAt: new Date().toISOString()
        }];
      } else {
        const hasActive = existingResumes.some((r) => r.isActive);
        this.state.resumes = existingResumes.map((r, idx) =>
          (r.isActive || (!hasActive && idx === 0))
            ? { ...r, fileUrl: cleanedPatch.resumeUrl, fileName: cleanName, isActive: true, uploadedAt: new Date().toISOString() }
            : r
        );
      }
    }
    const effectiveName = cleanedPatch.displayName || cleanedPatch.name;
    if (effectiveName) {
      this._syncBrandNameToSettings(effectiveName, [prevDisplayName, prevProfileName, 'Ayush Prajapati']);
    }
    if (cleanedPatch.email) {
      this.state.settings = { ...(this.state.settings || {}), contactEmail: cleanedPatch.email };
    }
    if (cleanedPatch.phone) {
      this.state.settings = { ...(this.state.settings || {}), contactPhone: cleanedPatch.phone };
    }
    this._persist();
    return this.getProfile();
  }

  // Projects
  getPublicProjects(categoryFilter) {
    let list = (this.state.projects || []).filter(p => p.status === 'published');
    if (categoryFilter && categoryFilter !== 'All') {
      list = list.filter(p => p.category.toLowerCase() === String(categoryFilter).toLowerCase());
    }
    return list
      .slice()
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
      .map(p => JSON.parse(JSON.stringify(p)));
  }

  getPublicProjectBySlug(slug) {
    const found = (this.state.projects || []).find(
      p => (p.slug === slug || p.id === slug) && p.status === 'published'
    );
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  getAllProjectsAdmin() {
    return (this.state.projects || [])
      .slice()
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
      .map(p => JSON.parse(JSON.stringify(p)));
  }

  getProjectByIdOrSlugAdmin(idOrSlug) {
    const found = (this.state.projects || []).find(
      p => p.id === idOrSlug || p.slug === idOrSlug
    );
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  createProject(projectData) {
    if (!Array.isArray(this.state.projects)) this.state.projects = [];
    if (this.state.projects.some(p => p.slug === projectData.slug)) {
      const err = new Error(`A project with slug "${projectData.slug}" already exists.`);
      err.statusCode = 409;
      throw err;
    }
    const now = new Date().toISOString();
    const newProj = {
      id: `proj-${crypto.randomBytes(5).toString('hex')}`,
      title: projectData.title,
      slug: projectData.slug,
      category: projectData.category || 'Full-Stack Web App',
      shortDescription: projectData.shortDescription,
      problemContext: projectData.problemContext || '',
      approachArchitecture: projectData.approachArchitecture || '',
      implementedFeatures: Array.isArray(projectData.implementedFeatures) ? projectData.implementedFeatures : [],
      lessonsLearned: projectData.lessonsLearned || '',
      disclaimer: projectData.disclaimer || '',
      technologies: Array.isArray(projectData.technologies) ? projectData.technologies : [],
      thumbnailType: projectData.thumbnailType || 'image',
      thumbnailUrl: projectData.thumbnailUrl || '',
      galleryImages: Array.isArray(projectData.galleryImages) ? projectData.galleryImages : [],
      githubUrl: projectData.githubUrl || '',
      liveDemoUrl: projectData.liveDemoUrl || '',
      featured: Boolean(projectData.featured),
      caseStudy: projectData.caseStudy || null,
      status: projectData.status === 'published' ? 'published' : 'draft',
      displayOrder: typeof projectData.displayOrder === 'number' ? projectData.displayOrder : this.state.projects.length + 1,
      createdAt: now,
      updatedAt: now
    };
    this.state.projects.push(newProj);
    this._persist();
    return JSON.parse(JSON.stringify(newProj));
  }

  _normalizeProjectMedia(proj) {
    if (!proj || typeof proj !== 'object') return proj;
    const updatedProj = { ...proj };
    if (updatedProj.thumbnail && typeof updatedProj.thumbnail === 'string' && updatedProj.thumbnail.startsWith('data:image/')) {
      updatedProj.thumbnail = this._saveBase64ToUploads(updatedProj.thumbnail, 'project_thumb');
    }
    if (updatedProj.thumbnailUrl && typeof updatedProj.thumbnailUrl === 'string' && updatedProj.thumbnailUrl.startsWith('data:image/')) {
      updatedProj.thumbnailUrl = this._saveBase64ToUploads(updatedProj.thumbnailUrl, 'project_thumb');
    }
    if (Array.isArray(updatedProj.galleryImages)) {
      updatedProj.galleryImages = updatedProj.galleryImages.map((img) =>
        typeof img === 'string' && img.startsWith('data:image/')
          ? this._saveBase64ToUploads(img, 'project_gallery')
          : img
      );
    }
    if (updatedProj.caseStudy && typeof updatedProj.caseStudy === 'object') {
      const cs = { ...updatedProj.caseStudy };
      if (typeof cs.architectureDiagramUrl === 'string' && cs.architectureDiagramUrl.startsWith('data:image/')) {
        cs.architectureDiagramUrl = this._saveBase64ToUploads(cs.architectureDiagramUrl, 'project_arch');
      }
      if (Array.isArray(cs.beforeScreenshots)) {
        cs.beforeScreenshots = cs.beforeScreenshots.map((img) =>
          typeof img === 'string' && img.startsWith('data:image/')
            ? this._saveBase64ToUploads(img, 'project_before')
            : img
        );
      }
      if (Array.isArray(cs.afterScreenshots)) {
        cs.afterScreenshots = cs.afterScreenshots.map((img) =>
          typeof img === 'string' && img.startsWith('data:image/')
            ? this._saveBase64ToUploads(img, 'project_after')
            : img
        );
      }
      updatedProj.caseStudy = cs;
    }
    return updatedProj;
  }

  updateProject(id, patch) {
    const idx = (this.state.projects || []).findIndex(p => p.id === id);
    if (idx === -1) return null;
    if (patch.slug && this.state.projects.some((p, i) => i !== idx && p.slug === patch.slug)) {
      const err = new Error(`Slug "${patch.slug}" is already used by another project.`);
      err.statusCode = 409;
      throw err;
    }
    const current = this.state.projects[idx];
    const cleanedPatch = this._normalizeProjectMedia({ ...patch });
    const updated = {
      ...current,
      ...cleanedPatch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString()
    };
    this.state.projects[idx] = updated;
    this._persist();
    return JSON.parse(JSON.stringify(updated));
  }

  deleteProject(id) {
    const idx = (this.state.projects || []).findIndex(p => p.id === id);
    if (idx === -1) return false;
    this.state.projects.splice(idx, 1);
    this._persist();
    return true;
  }

  // Certificates
  getCertificates() {
    return JSON.parse(JSON.stringify(this.state.certificates || []));
  }

  getPublicCertificates() {
    if (!Array.isArray(this.state?.certificates)) {
      return [];
    }

    const CANONICAL_PUBLIC_STATUSES = new Set(['verified', 'accredited', 'published']);
    const DISALLOWED_STATUSES = new Set(['draft', 'pending', 'in review', 'in_review', 'unpublished', 'archived']);

    return this.state.certificates
      .filter((cert) => {
        // 1. Must be a valid, non-null object
        if (!cert || typeof cert !== 'object') return false;

        // 2. Must possess valid, non-empty title and issuer
        if (typeof cert.title !== 'string' || !cert.title.trim()) return false;
        if (typeof cert.issuer !== 'string' || !cert.issuer.trim()) return false;

        // 3. published === false or explicit draft flags are strictly rejected
        if (cert.published === false || cert.isDraft === true || cert.draft === true) return false;

        // 4. Status must be an explicit, non-empty string.
        // Unknown, missing, or empty statuses are strictly rejected, even when published === true.
        if (typeof cert.status !== 'string' || !cert.status.trim()) return false;
        const normalizedStatus = cert.status.trim().toLowerCase();

        // 5. Explicitly reject draft, pending, review, unpublished, archived
        if (DISALLOWED_STATUSES.has(normalizedStatus)) {
          return false;
        }

        // 6. Only explicitly allowed canonical statuses are accepted ('verified', 'accredited', 'published').
        // Unknown statuses are rejected, even when published === true.
        if (!CANONICAL_PUBLIC_STATUSES.has(normalizedStatus)) {
          return false;
        }

        // 7. If published boolean is provided, it must be explicitly true
        if (cert.published !== undefined && cert.published !== true) {
          return false;
        }

        return true;
      })
      .map((c) => JSON.parse(JSON.stringify(c)));
  }

  upsertCertificate(certPayload) {
    if (!Array.isArray(this.state.certificates)) this.state.certificates = [];
    const now = new Date().toISOString();
    let cleanedCert = { ...certPayload };
    if (cleanedCert.imageUrl && typeof cleanedCert.imageUrl === 'string' && cleanedCert.imageUrl.startsWith('data:image/')) {
      cleanedCert.imageUrl = this._saveBase64ToUploads(cleanedCert.imageUrl, 'cert_img');
    }

    const certStatus = certPayload.status ? String(certPayload.status).trim() : 'Verified';
    const isExplicitlyPublished = typeof certPayload.published === 'boolean'
      ? certPayload.published
      : ['published', 'verified', 'accredited'].includes(certStatus.toLowerCase());

    if (cleanedCert.id) {
      const idx = this.state.certificates.findIndex(c => c.id === certPayload.id);
      if (idx !== -1) {
        this.state.certificates[idx] = {
          ...this.state.certificates[idx],
          ...certPayload,
          status: certStatus,
          published: isExplicitlyPublished,
          updatedAt: now
        };
        this._persist();
        return JSON.parse(JSON.stringify(this.state.certificates[idx]));
      }
    }
    const created = {
      id: certPayload.id || `cert-${crypto.randomBytes(4).toString('hex')}`,
      title: certPayload.title,
      issuer: certPayload.issuer,
      issueDate: certPayload.issueDate || '',
      credentialId: certPayload.credentialId || '',
      credentialUrl: certPayload.credentialUrl || '',
      skillsCovered: certPayload.skillsCovered || '',
      imageUrl: certPayload.imageUrl || '',
      downloadUrl: certPayload.downloadUrl || certPayload.imageUrl || '',
      status: certStatus,
      published: isExplicitlyPublished,
      createdAt: now,
      updatedAt: now
    };
    this.state.certificates.unshift(created);
    this._persist();
    return JSON.parse(JSON.stringify(created));
  }

  deleteCertificate(id) {
    const idx = (this.state.certificates || []).findIndex(c => c.id === id);
    if (idx === -1) return false;
    this.state.certificates.splice(idx, 1);
    this._persist();
    return true;
  }

  // Skills
  getSkills() {
    return (this.state.skills || [])
      .slice()
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
      .map(s => JSON.parse(JSON.stringify(s)));
  }

  upsertSkillCategory(categoryPayload) {
    if (!Array.isArray(this.state.skills)) this.state.skills = [];
    const now = new Date().toISOString();
    if (categoryPayload.id) {
      const idx = this.state.skills.findIndex(s => s.id === categoryPayload.id);
      if (idx !== -1) {
        this.state.skills[idx] = {
          ...this.state.skills[idx],
          ...categoryPayload,
          updatedAt: now
        };
        this._persist();
        return JSON.parse(JSON.stringify(this.state.skills[idx]));
      }
    }
    const created = {
      id: `skill-cat-${crypto.randomBytes(4).toString('hex')}`,
      category: categoryPayload.category,
      description: categoryPayload.description || '',
      displayOrder: typeof categoryPayload.displayOrder === 'number' ? categoryPayload.displayOrder : this.state.skills.length + 1,
      items: Array.isArray(categoryPayload.items) ? categoryPayload.items : [],
      updatedAt: now
    };
    this.state.skills.push(created);
    this._persist();
    return JSON.parse(JSON.stringify(created));
  }

  deleteSkillCategory(id) {
    const idx = (this.state.skills || []).findIndex(s => s.id === id);
    if (idx === -1) return false;
    this.state.skills.splice(idx, 1);
    this._persist();
    return true;
  }

  // Media
  getMediaList() {
    return JSON.parse(JSON.stringify(this.state.media || []));
  }

  addMediaRecord(record) {
    if (!Array.isArray(this.state.media)) this.state.media = [];
    const item = {
      id: `media-${crypto.randomBytes(5).toString('hex')}`,
      ...record,
      createdAt: new Date().toISOString()
    };
    this.state.media.unshift(item);
    this._persist();
    return JSON.parse(JSON.stringify(item));
  }

  // Messages
  createMessage(msgPayload) {
    if (!Array.isArray(this.state.messages)) this.state.messages = [];
    const now = new Date().toISOString();
    const item = {
      id: `msg-${crypto.randomBytes(5).toString('hex')}`,
      name: msgPayload.name,
      email: msgPayload.email,
      subject: msgPayload.subject,
      message: msgPayload.message,
      status: 'unread',
      createdAt: now,
      updatedAt: now
    };
    this.state.messages.unshift(item);
    this._persist();
    return JSON.parse(JSON.stringify(item));
  }

  getMessagesAdmin() {
    return JSON.parse(JSON.stringify(this.state.messages || []));
  }

  updateMessageStatus(id, status) {
    const found = (this.state.messages || []).find(m => m.id === id);
    if (!found) return null;
    found.status = status === 'read' ? 'read' : 'unread';
    found.updatedAt = new Date().toISOString();
    this._persist();
    return JSON.parse(JSON.stringify(found));
  }

  deleteMessage(id) {
    const idx = (this.state.messages || []).findIndex(m => m.id === id);
    if (idx === -1) return false;
    this.state.messages.splice(idx, 1);
    this._persist();
    return true;
  }

  // Settings
  getSettings() {
    return JSON.parse(JSON.stringify(this.state.settings || {}));
  }

  getPublicSettings() {
    const raw = this.state.settings || {};
    const PUBLIC_SETTINGS_ALLOWLIST = [
      'siteTitle',
      'siteName',
      'seoTitle',
      'seoDescription',
      'seoKeywords',
      'ogTitle',
      'ogDescription',
      'ogImage',
      'canonicalUrl',
      'robotsIndex',
      'author',
      'themeMode',
      'accentColor',
      'bgBase',
      'bgSurface',
      'fontHeading',
      'fontBody',
      'glowIntensity',
      'particlesEnabled',
      'showLeetCodeCard',
      'contactEmail',
      'contactPhone',
      'contactNote',
      'maintenanceMode',
      'copyrightText',
      'updatedAt'
    ];
    const filtered = {};
    for (const key of PUBLIC_SETTINGS_ALLOWLIST) {
      if (raw[key] !== undefined) {
        filtered[key] = raw[key];
      }
    }
    return filtered;
  }

  updateSettings(patch) {
    const cleanedPatch = { ...patch };
    delete cleanedPatch.mongodbUri;
    stripObsoleteSettingsCopy(cleanedPatch);
    this.state.settings = {
      ...this.state.settings,
      ...cleanedPatch,
      updatedAt: new Date().toISOString()
    };
    stripObsoleteSettingsCopy(this.state.settings);
    if (this.state.settings.mongodbUri) delete this.state.settings.mongodbUri;
    this._persist();
    return this.getSettings();
  }

  // Resumes
  getResumes() {
    return JSON.parse(JSON.stringify(this.state.resumes || []));
  }

  upsertResume(resumeData) {
    if (!Array.isArray(this.state.resumes)) this.state.resumes = [];
    const now = new Date().toISOString();
    const id = resumeData.id || `res-${crypto.randomBytes(6).toString('hex')}`;
    let fileUrl = String(resumeData.fileUrl || '').trim();
    if (fileUrl.startsWith('data:application/pdf')) {
      fileUrl = this._saveBase64ToUploads(fileUrl, 'resume');
    }
    const clean = {
      id,
      title: String(resumeData.title || 'Ayush Prajapati - Official Resume').trim(),
      fileName: String(resumeData.fileName || 'Ayush_Prajapati_Resume.pdf').trim(),
      fileUrl,
      fileType: String(resumeData.fileType || 'application/pdf').trim(),
      sizeBytes: Number(resumeData.sizeBytes) || 0,
      uploadedAt: resumeData.uploadedAt || now,
      isActive: resumeData.isActive !== false
    };

    // If active, make sure other resumes are inactive
    if (clean.isActive) {
      this.state.resumes.forEach(r => { r.isActive = false; });
      if (clean.fileUrl) {
        if (!this.state.profile) this.state.profile = {};
        this.state.profile.resumeUrl = clean.fileUrl;
      }
    }

    const idx = this.state.resumes.findIndex(r => r.id === id);
    if (idx !== -1) {
      this.state.resumes[idx] = { ...this.state.resumes[idx], ...clean };
    } else {
      this.state.resumes.unshift(clean);
    }
    this._persist();
    return clean;
  }

  deleteResume(id) {
    if (!Array.isArray(this.state.resumes)) return false;
    const idx = this.state.resumes.findIndex(r => r.id === id);
    if (idx === -1) return false;
    this.state.resumes.splice(idx, 1);
    this._persist();
    return true;
  }

  // Full state sync (used by v4 Admin CMS sync)
  syncPortfolioState(payload) {
    const prevProfileEmail = this.state.profile?.email;
    const prevProfilePhone = this.state.profile?.phone;
    const prevDisplayName = this.state.profile?.displayName;
    const prevProfileName = this.state.profile?.name;
    const prevSiteName = this.state.settings?.siteName;
    const prevCopyrightText = this.state.settings?.copyrightText;
    const prevContactEmail = this.state.settings?.contactEmail;
    const prevContactPhone = this.state.settings?.contactPhone;

    if (payload.settings && typeof payload.settings === 'object') {
      const cleanedSettings = { ...payload.settings };
      delete cleanedSettings.mongodbUri;
      if (cleanedSettings.showLeetCodeCard !== undefined) {
        cleanedSettings.showLeetCodeCard = Boolean(cleanedSettings.showLeetCodeCard);
      }
      stripObsoleteSettingsCopy(cleanedSettings);
      this.state.settings = { ...this.state.settings, ...cleanedSettings };
      stripObsoleteSettingsCopy(this.state.settings);
      if (this.state.settings.mongodbUri) delete this.state.settings.mongodbUri;
    }

    if (payload.profile && typeof payload.profile === 'object') {
      const pCopy = { ...payload.profile };
      stripObsoleteProfileFields(pCopy);
      for (const field of ['displayName', 'name', 'email', 'phone', 'location', 'monogram']) {
        if (typeof pCopy[field] === 'string') {
          pCopy[field] = pCopy[field].trim();
        }
      }
      if (pCopy.displayName && pCopy.displayName !== prevDisplayName && (!pCopy.name || pCopy.name === prevProfileName)) {
        pCopy.name = pCopy.displayName;
      } else if (pCopy.name && pCopy.name !== prevProfileName && (!pCopy.displayName || pCopy.displayName === prevDisplayName)) {
        pCopy.displayName = pCopy.name;
      }
      if (pCopy.photoUrl && typeof pCopy.photoUrl === 'string' && pCopy.photoUrl.startsWith('data:image/')) {
        pCopy.photoUrl = this._saveBase64ToUploads(pCopy.photoUrl, 'hero_portrait');
      }
      if (pCopy.portrait && typeof pCopy.portrait === 'object') {
        pCopy.portrait = { ...pCopy.portrait };
        if (pCopy.portrait.url && typeof pCopy.portrait.url === 'string' && pCopy.portrait.url.startsWith('data:image/')) {
          pCopy.portrait.url = this._saveBase64ToUploads(pCopy.portrait.url, 'hero_portrait');
        }
      }
      if (pCopy.photoUrl && (!pCopy.portrait || !pCopy.portrait.url)) {
        pCopy.portrait = {
          ...(this.state.profile.portrait || {}),
          ...(pCopy.portrait || {}),
          url: pCopy.photoUrl,
          isTemporaryStandIn: false
        };
      } else if (pCopy.portrait?.url && !pCopy.photoUrl) {
        pCopy.photoUrl = pCopy.portrait.url;
      }
      if (pCopy.resumeUrl && typeof pCopy.resumeUrl === 'string' && pCopy.resumeUrl.startsWith('data:application/pdf')) {
        pCopy.resumeUrl = this._saveBase64ToUploads(pCopy.resumeUrl, 'resume');
      }
      const isLegacyCeiling = (u) => !u || (typeof u === 'string' && (u.startsWith('data:image/webp;base64,UklGRt5SAABXRUJQV') || u === '/images/ayush-portrait-new.jpg' || u === '/images/ayush-portrait-new.webp' || u === '/images/ayush-hero-portrait.png'));
      if (pCopy.photoUrl && isLegacyCeiling(pCopy.photoUrl)) {
        pCopy.photoUrl = '/uploads/hero_cutout_1794562459704_847.webp';
      }
      if (pCopy.portrait && isLegacyCeiling(pCopy.portrait.url)) {
        pCopy.portrait = { ...pCopy.portrait, url: '/uploads/hero_cutout_1794562459704_847.webp', isTemporaryStandIn: false };
      }
      if (pCopy.particleSlides !== undefined) {
        pCopy.particleSlides = sanitizeParticleSlides(pCopy.particleSlides, { fallbackToDefault: true }).slides;
      }

      this.state.profile = { ...this.state.profile, ...pCopy };
      if (!Array.isArray(this.state.profile.particleSlides) || this.state.profile.particleSlides.length === 0) {
        this.state.profile.particleSlides = sanitizeParticleSlides(null, { fallbackToDefault: true }).slides;
      }
      stripObsoleteProfileFields(this.state.profile);

      const effectiveName = pCopy.displayName || pCopy.name;
      if (effectiveName && (effectiveName !== prevDisplayName || effectiveName !== prevProfileName)) {
        const siteNameUnchanged = !payload.settings || payload.settings.siteName === prevSiteName;
        const copyrightUnchanged = !payload.settings || payload.settings.copyrightText === prevCopyrightText;
        this._syncBrandNameToSettings(
          effectiveName,
          [prevDisplayName, prevProfileName, 'Ayush Prajapati'],
          siteNameUnchanged ? undefined : payload.settings?.siteName,
          copyrightUnchanged ? undefined : payload.settings?.copyrightText
        );
      }

      if (pCopy.email && pCopy.email !== prevProfileEmail && (!payload.settings || payload.settings.contactEmail === prevContactEmail)) {
        this.state.settings = { ...(this.state.settings || {}), contactEmail: pCopy.email };
      }
      if (pCopy.phone && pCopy.phone !== prevProfilePhone && (!payload.settings || payload.settings.contactPhone === prevContactPhone)) {
        this.state.settings = { ...(this.state.settings || {}), contactPhone: pCopy.phone };
      }
    }
    if (Array.isArray(payload.projects)) {
      this.state.projects = payload.projects.map((proj) => this._normalizeProjectMedia(proj));
    }
    if (Array.isArray(payload.skills)) {
      this.state.skills = payload.skills;
    }
    if (Array.isArray(payload.certificates)) {
      this.state.certificates = payload.certificates.map((cert) => {
        if (!cert || typeof cert !== 'object') return cert;
        let updatedCert = { ...cert };
        if (updatedCert.imageUrl && typeof updatedCert.imageUrl === 'string' && updatedCert.imageUrl.startsWith('data:image/')) {
          updatedCert.imageUrl = this._saveBase64ToUploads(updatedCert.imageUrl, 'cert_img');
        }
        return updatedCert;
      });
    }
    if (Array.isArray(payload.resumes)) {
      this.state.resumes = payload.resumes.map((r) => {
        if (!r || typeof r !== 'object') return r;
        let updatedResume = { ...r };
        if (updatedResume.fileUrl && typeof updatedResume.fileUrl === 'string' && updatedResume.fileUrl.startsWith('data:application/pdf')) {
          updatedResume.fileUrl = this._saveBase64ToUploads(updatedResume.fileUrl, 'resume');
        }
        return updatedResume;
      });
    }
    if (Array.isArray(payload.messages)) {
      this.state.messages = payload.messages;
    }
    if (payload.uiLabels && typeof payload.uiLabels === 'object') {
      const cleanPatch = sanitizeUiLabelsPatch(payload.uiLabels);
      this.state.uiLabels = { ...(this.state.uiLabels || {}), ...cleanPatch };
      stripObsoleteUiLabels(this.state.uiLabels);
    }
    this._persist();
    return {
      profile: this.getProfile(),
      projects: this.getAllProjectsAdmin(),
      skills: this.getSkills(),
      certificates: this.getCertificates(),
      resumes: this.getResumes(),
      messages: this.getMessagesAdmin(),
      settings: this.getSettings(),
      uiLabels: this.state.uiLabels || {}
    };
  }

  // Dashboard Summary
  getAdminSummary() {
    const projects = this.state.projects || [];
    const messages = this.state.messages || [];
    const certificates = this.state.certificates || [];
    const publishedCount = projects.filter(p => p.status === 'published').length;
    const draftCount = projects.filter(p => p.status === 'draft').length;
    const unreadMessagesCount = messages.filter(m => m.status === 'unread').length;
    const recentProjects = projects
      .slice()
      .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
      .slice(0, 5)
      .map(p => ({
        id: p.id,
        title: p.title,
        slug: p.slug,
        status: p.status,
        featured: p.featured,
        updatedAt: p.updatedAt
      }));
    return {
      publishedProjectsCount: publishedCount,
      draftProjectsCount: draftCount,
      totalProjectsCount: projects.length,
      certificatesCount: certificates.length,
      totalMessagesCount: messages.length,
      unreadMessagesCount,
      skillCategoriesCount: (this.state.skills || []).length,
      mediaAssetsCount: (this.state.media || []).length,
      storageEngine: this.mode,
      recentProjects
    };
  }
}

module.exports = {
  PortfolioDataStore,
  stripObsoleteProfileFields,
  stripObsoleteUiLabels,
  stripObsoleteSettingsCopy
};
