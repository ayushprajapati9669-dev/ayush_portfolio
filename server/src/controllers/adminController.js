const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { readJsonBody, sendJson } = require('../utils/httpUtils');
const {
  sanitizeText,
  isValidUrlOrEmpty,
  validateProjectInput,
  validateMediaUpload,
  sanitizeParticleSlides
} = require('../validators/portfolioValidators');
const { persistMediaUpload, uploadExistingFileToCloudinary } = require('../services/mediaService');
const analyticsService = require('../services/analyticsService');
const { generateCaseStudyDraft, runAdminAiAssist } = require('../services/aiAssistantService');
const { isGeminiConfigured, resolveGeminiConfig } = require('../services/geminiClient');

function createAdminController({ store, config }) {
  async function flushMongoPersistence(context = 'mutation') {
    if (typeof store.onPersistMongo === 'function') {
      try {
        await store.onPersistMongo(store.state);
      } catch (err) {
        console.warn(`[AdminController] Mongo persistence warning (${context}):`, err.message);
      }
    }
  }

  return {
    getSummary(req, res) {
      return sendJson(res, 200, { summary: store.getAdminSummary() });
    },

    getBootstrap(req, res) {
      const state = store.state || {};
      return sendJson(res, 200, {
        profile: store.getProfile(),
        projects: store.getAllProjectsAdmin(),
        skills: store.getSkills(),
        certificates: store.getCertificates(),
        resumes: store.getResumes(),
        messages: store.getMessagesAdmin(),
        settings: store.getSettings(),
        uiLabels: state.uiLabels || {}
      });
    },

    getAnalytics(req, res) {
      return sendJson(res, 200, { analytics: analyticsService.getSummary() });
    },

    async resetAnalytics(req, res) {
      const analytics = await analyticsService.reset();
      return sendJson(res, 200, { success: true, analytics });
    },

    getAiStatus(req, res) {
      const resolved = resolveGeminiConfig(config);
      const configured = isGeminiConfigured(config);
      return sendJson(res, 200, {
        success: true,
        aiConfigured: configured,
        model: configured ? resolved.model : 'local-smart-fallback',
        mode: configured ? 'gemini' : 'local-fallback'
      });
    },

    async postAdminAiAssist(req, res) {
      try {
        const body = await readJsonBody(req);
        const action = typeof body?.action === 'string' ? body.action.trim() : '';
        if (!action) {
          return sendJson(res, 400, { success: false, error: 'AI assist action is required.' });
        }
        const result = await runAdminAiAssist({
          action,
          payload: body?.payload && typeof body.payload === 'object' ? body.payload : {},
          portfolioState: store.state || {},
          config
        });
        return sendJson(res, 200, { success: true, ...result });
      } catch (err) {
        const status = err.statusCode || 500;
        return sendJson(res, status, { success: false, error: err.message || 'AI assist error' });
      }
    },

    async generateAiCaseStudy(req, res) {
      const body = await readJsonBody(req);
      const draft = await generateCaseStudyDraft({ ...(body || {}), portfolioState: store.state || {} }, config);
      return sendJson(res, 200, { success: true, draft });
    },

    async updateProfile(req, res) {
      const body = await readJsonBody(req);
      const patch = {};
      if (body.name !== undefined) patch.name = sanitizeText(body.name, 120);
      if (body.displayName !== undefined) patch.displayName = sanitizeText(body.displayName, 120);
      if (body.monogram !== undefined) patch.monogram = sanitizeText(body.monogram, 10);
      if (body.email !== undefined) patch.email = sanitizeText(body.email, 160);
      if (body.phone !== undefined) patch.phone = sanitizeText(body.phone, 60);
      if (body.eyebrow !== undefined) patch.eyebrow = sanitizeText(body.eyebrow, 160);
      if (body.headline !== undefined) patch.headline = sanitizeText(body.headline, 160);
      if (body.supportingHeadline !== undefined) patch.supportingHeadline = sanitizeText(body.supportingHeadline, 200);
      if (body.availabilityLabel !== undefined) patch.availabilityLabel = sanitizeText(body.availabilityLabel, 140);
      if (body.primaryCtaText !== undefined) patch.primaryCtaText = sanitizeText(body.primaryCtaText, 60);
      if (body.secondaryCtaText !== undefined) patch.secondaryCtaText = sanitizeText(body.secondaryCtaText, 60);
      if (body.location !== undefined) patch.location = sanitizeText(body.location, 160);
      if (body.photoUrl !== undefined) patch.photoUrl = sanitizeText(body.photoUrl, 2000000);
      if (body.resumeUrl !== undefined) patch.resumeUrl = sanitizeText(body.resumeUrl, 2000000);
      if (body.education && typeof body.education === 'object') {
        const eduPatch = {};
        if (body.education.degree !== undefined) eduPatch.degree = sanitizeText(body.education.degree, 160);
        if (body.education.college !== undefined) eduPatch.college = sanitizeText(body.education.college, 160);
        if (body.education.location !== undefined) eduPatch.location = sanitizeText(body.education.location, 160);
        if (body.education.cgpa !== undefined) eduPatch.cgpa = sanitizeText(body.education.cgpa, 100);
        if (body.education.schoolBoard !== undefined) eduPatch.schoolBoard = sanitizeText(body.education.schoolBoard, 160);
        if (body.education.schoolXII !== undefined) eduPatch.schoolXII = sanitizeText(body.education.schoolXII, 200);
        if (body.education.schoolScore !== undefined) eduPatch.schoolScore = sanitizeText(body.education.schoolScore, 100);
        patch.education = eduPatch;
      }
      if (Array.isArray(body.aboutBio)) {
        patch.aboutBio = body.aboutBio.map(p => sanitizeText(String(p), 1000)).filter(Boolean);
      }
      if (Array.isArray(body.learningJourney)) {
        patch.learningJourney = body.learningJourney.map(item => ({
          ...item,
          phase: sanitizeText(item.phase || item.metaLabel || '', 120),
          metaLabel: sanitizeText(item.metaLabel || item.phase || '', 120),
          year: sanitizeText(item.year || item.yearBadge || '', 60),
          yearBadge: sanitizeText(item.yearBadge || item.year || '', 60),
          title: sanitizeText(item.title || '', 200),
          description: sanitizeText(item.description || item.desc || '', 3000),
          desc: sanitizeText(item.desc || item.description || '', 3000)
        })).filter(item => item.title || item.description || item.desc);
      }
      if (body.socialLinks && typeof body.socialLinks === 'object') {
        for (const k of ['github', 'linkedin', 'instagram']) {
          if (body.socialLinks[k] !== undefined && !isValidUrlOrEmpty(body.socialLinks[k])) {
            return sendJson(res, 400, { error: `Invalid social URL for ${k}` });
          }
        }
        patch.socialLinks = {
          github: sanitizeText(body.socialLinks.github || '', 300),
          linkedin: sanitizeText(body.socialLinks.linkedin || '', 300),
          instagram: sanitizeText(body.socialLinks.instagram || '', 300)
        };
      }
      if (body.portrait && typeof body.portrait === 'object') {
        patch.portrait = {
          ...store.getProfile().portrait,
          url: body.portrait.url !== undefined ? sanitizeText(body.portrait.url, 2000000) : store.getProfile().portrait.url,
          alt: body.portrait.alt !== undefined ? sanitizeText(body.portrait.alt, 300) : store.getProfile().portrait.alt,
          caption: body.portrait.caption !== undefined ? sanitizeText(body.portrait.caption, 200) : store.getProfile().portrait.caption,
          isTemporaryStandIn: body.portrait.isTemporaryStandIn !== undefined ? Boolean(body.portrait.isTemporaryStandIn) : store.getProfile().portrait.isTemporaryStandIn,
          scale: Number.isFinite(Number(body.portrait.scale)) ? Math.min(1.5, Math.max(0.6, Number(body.portrait.scale))) : 1.0,
          offsetX: Number.isFinite(Number(body.portrait.offsetX)) ? Math.min(120, Math.max(-120, Number(body.portrait.offsetX))) : 0,
          offsetY: Number.isFinite(Number(body.portrait.offsetY)) ? Math.min(120, Math.max(-120, Number(body.portrait.offsetY))) : 0,
          particleDensity: Number.isFinite(Number(body.portrait.particleDensity)) ? Math.min(8, Math.max(3, Number(body.portrait.particleDensity))) : 4
        };
      }
      if (body.particleSlides !== undefined) {
        const slideResult = sanitizeParticleSlides(body.particleSlides, { fallbackToDefault: false });
        if (!slideResult.valid) {
          return sendJson(res, 400, { error: slideResult.error });
        }
        patch.particleSlides = slideResult.slides;
      }
      const updated = store.updateProfile(patch);
      await flushMongoPersistence('updateProfile');
      return sendJson(res, 200, { profile: updated });
    },

    listProjects(req, res) {
      return sendJson(res, 200, { projects: store.getAllProjectsAdmin() });
    },

    previewProject(req, res, pathname) {
      const idOrSlug = decodeURIComponent(pathname.replace('/api/admin/projects/preview/', ''));
      const proj = store.getProjectByIdOrSlugAdmin(idOrSlug);
      if (!proj) return sendJson(res, 404, { error: 'Project not found for preview.' });
      return sendJson(res, 200, { project: proj, previewMode: true });
    },

    async createProject(req, res) {
      const body = await readJsonBody(req);
      const validation = validateProjectInput(body, false);
      if (!validation.valid) {
        return sendJson(res, 400, { error: 'Project validation failed', details: validation.errors });
      }
      const created = store.createProject(validation.data);
      await flushMongoPersistence('createProject');
      return sendJson(res, 201, { project: created });
    },

    async updateProject(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/projects/', ''));
      const body = await readJsonBody(req);
      const validation = validateProjectInput(body, true);
      if (!validation.valid) {
        return sendJson(res, 400, { error: 'Project validation failed', details: validation.errors });
      }
      const updated = store.updateProject(id, validation.data);
      if (!updated) return sendJson(res, 404, { error: 'Project not found.' });
      await flushMongoPersistence('updateProject');
      return sendJson(res, 200, { project: updated });
    },

    async deleteProject(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/projects/', ''));
      const deleted = store.deleteProject(id);
      if (!deleted) return sendJson(res, 404, { error: 'Project not found.' });
      await flushMongoPersistence('deleteProject');
      return sendJson(res, 200, { deleted: true, id });
    },

    listCertificates(req, res) {
      return sendJson(res, 200, { certificates: store.getCertificates() });
    },

    async upsertCertificate(req, res) {
      const body = await readJsonBody(req);
      const title = sanitizeText(body?.title, 180);
      const issuer = sanitizeText(body?.issuer, 180);
      if (!title || !issuer) {
        return sendJson(res, 400, { error: 'Certificate title and issuer are required.' });
      }
      const saved = store.upsertCertificate({
        id: body.id,
        title,
        issuer,
        issueDate: sanitizeText(body?.issueDate || '', 40),
        credentialId: sanitizeText(body?.credentialId || '', 120),
        credentialUrl: sanitizeText(body?.credentialUrl || '', 400),
        skillsCovered: sanitizeText(body?.skillsCovered || '', 400),
        imageUrl: sanitizeText(body?.imageUrl || '', 2000000),
        downloadUrl: sanitizeText(body?.downloadUrl || '', 2000000),
        status: body?.status ? sanitizeText(body.status, 40) : undefined,
        published: typeof body?.published === 'boolean' ? body.published : undefined
      });
      await flushMongoPersistence('upsertCertificate');
      return sendJson(res, 200, { certificate: saved, certificates: store.getCertificates() });
    },

    async deleteCertificate(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/certificates/', ''));
      const ok = store.deleteCertificate(id);
      if (!ok) return sendJson(res, 404, { error: 'Certificate not found.' });
      await flushMongoPersistence('deleteCertificate');
      return sendJson(res, 200, { deleted: true, id, certificates: store.getCertificates() });
    },

    listSkills(req, res) {
      return sendJson(res, 200, { skills: store.getSkills() });
    },

    async upsertSkillCategory(req, res) {
      const body = await readJsonBody(req);
      const category = sanitizeText(body?.category, 80);
      if (!category) return sendJson(res, 400, { error: 'Skill category name is required.' });
      const saved = store.upsertSkillCategory({
        id: body.id,
        category,
        description: sanitizeText(body?.description || '', 300),
        displayOrder: Number.isFinite(Number(body?.displayOrder)) ? Number(body.displayOrder) : undefined,
        items: Array.isArray(body?.items)
          ? body.items.map(item => ({
              name: sanitizeText(item.name, 80),
              logoKey: sanitizeText(item.logoKey || 'code', 40),
              note: sanitizeText(item.note || '', 240)
            })).filter(i => i.name)
          : []
      });
      await flushMongoPersistence('upsertSkillCategory');
      return sendJson(res, 200, { skillCategory: saved, skills: store.getSkills() });
    },

    async deleteSkillCategory(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/skills/', ''));
      const ok = store.deleteSkillCategory(id);
      if (!ok) return sendJson(res, 404, { error: 'Skill category not found.' });
      await flushMongoPersistence('deleteSkillCategory');
      return sendJson(res, 200, { deleted: true, id, skills: store.getSkills() });
    },

    listMedia(req, res) {
      return sendJson(res, 200, { media: store.getMediaList() });
    },

    async uploadMedia(req, res) {
      const body = await readJsonBody(req);
      const check = validateMediaUpload(body);
      if (!check.valid) {
        return sendJson(res, 400, { error: 'Invalid media upload', details: check.errors });
      }
      const persisted = await persistMediaUpload(body, config);
      const record = store.addMediaRecord({
        filename: persisted.filename,
        originalName: sanitizeText(body.filename, 120),
        mimeType: body.mimeType,
        sizeBytes: persisted.sizeBytes,
        url: persisted.url,
        role: sanitizeText(body.role || (body.mimeType === 'application/pdf' ? 'resume' : 'general'), 40),
        folder: sanitizeText(persisted.assetFolder || '', 120),
        storage: sanitizeText(persisted.storage || 'local', 40),
        alt: sanitizeText(body.alt || 'Uploaded portfolio media', 240)
      });
      if (body.setAsHeroPortrait) {
        store.updateProfile({
          photoUrl: record.url,
          portrait: {
            ...store.getProfile().portrait,
            url: record.url,
            alt: record.alt,
            isTemporaryStandIn: Boolean(body.isTemporaryStandIn)
          }
        });
        if (typeof store.onPersistMongo === 'function') {
          try {
            await store.onPersistMongo(store.state);
          } catch (_e) {}
        }
      }
      return sendJson(res, 201, {
        media: record,
        profile: store.getProfile(),
        storage: persisted.storage,
        cloudinaryAssetFolder: persisted.assetFolder,
        cloudinaryUrl: persisted.cloudinaryUrl,
        cloudinaryDeliveryBlocked: Boolean(persisted.cloudinaryDeliveryBlocked)
      });
    },

    listMessages(req, res) {
      return sendJson(res, 200, { messages: store.getMessagesAdmin() });
    },

    async updateMessageStatus(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/messages/', ''));
      const body = await readJsonBody(req);
      const updated = store.updateMessageStatus(id, body?.status);
      if (!updated) return sendJson(res, 404, { error: 'Message not found.' });
      await flushMongoPersistence('updateMessageStatus');
      return sendJson(res, 200, { message: updated });
    },

    async deleteMessage(req, res, pathname) {
      const id = decodeURIComponent(pathname.replace('/api/admin/messages/', ''));
      const ok = store.deleteMessage(id);
      if (!ok) return sendJson(res, 404, { error: 'Message not found.' });
      await flushMongoPersistence('deleteMessage');
      return sendJson(res, 200, { deleted: true, id });
    },

    getSettings(req, res) {
      return sendJson(res, 200, { settings: store.getSettings() });
    },

    async updateSettings(req, res) {
      const body = await readJsonBody(req);
      const current = store.getSettings() || {};

      // 1. Server-side validation for color fields (#RGB or #RRGGBB)
      const HEX_COLOR_REGEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
      const colorFields = ['accentColor', 'bgBase', 'bgSurface'];
      for (const field of colorFields) {
        if (body[field] !== undefined && body[field] !== null && String(body[field]).trim() !== '') {
          const val = String(body[field]).trim();
          if (!HEX_COLOR_REGEX.test(val)) {
            return sendJson(res, 400, {
              error: `Invalid hex color for ${field}. Value must be in #RGB or #RRGGBB format (e.g. #dfb740).`
            });
          }
        }
      }

      // 2. Server-side validation for canonicalUrl (valid HTTP/HTTPS or empty)
      if (body.canonicalUrl !== undefined && body.canonicalUrl !== null && String(body.canonicalUrl).trim() !== '') {
        const urlVal = String(body.canonicalUrl).trim();
        let valid = false;
        try {
          const parsed = new URL(urlVal);
          valid = parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch (_e) {
          valid = false;
        }
        if (!valid) {
          return sendJson(res, 400, {
            error: 'Canonical URL must be a valid HTTP or HTTPS URL (e.g. https://ayushprajapati.dev).'
          });
        }
      }

      // 3. Server-side validation for ogImage (root-relative /path or HTTP/HTTPS URL, rejecting javascript:/data:)
      if (body.ogImage !== undefined && body.ogImage !== null && String(body.ogImage).trim() !== '') {
        const ogVal = String(body.ogImage).trim();
        const isRelative = ogVal.startsWith('/') && !ogVal.startsWith('//');
        let isHttp = false;
        if (!isRelative) {
          try {
            const parsed = new URL(ogVal);
            isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
          } catch (_e) {
            isHttp = false;
          }
        }
        if (!isRelative && !isHttp) {
          return sendJson(res, 400, {
            error: 'OpenGraph image must be a valid root-relative path (e.g. /og-image.png) or an HTTP/HTTPS URL.'
          });
        }
      }

      // 4. Server-side validation for contactEmail (optional or valid format)
      if (body.contactEmail !== undefined && body.contactEmail !== null && String(body.contactEmail).trim() !== '') {
        const emailVal = String(body.contactEmail).trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          return sendJson(res, 400, {
            error: 'Please enter a valid email address for contactEmail.'
          });
        }
      }

      const updated = store.updateSettings({
        // Site Settings
        siteTitle: body.siteTitle !== undefined ? sanitizeText(body.siteTitle, 140) : current.siteTitle,
        siteName: body.siteName !== undefined ? sanitizeText(body.siteName, 80) : current.siteName,
        contactEmail: body.contactEmail !== undefined ? sanitizeText(body.contactEmail, 120) : current.contactEmail,
        contactPhone: body.contactPhone !== undefined ? sanitizeText(body.contactPhone, 50) : current.contactPhone,
        contactNote: body.contactNote !== undefined ? sanitizeText(body.contactNote, 1000) : current.contactNote,
        copyrightText: body.copyrightText !== undefined ? sanitizeText(body.copyrightText, 140) : current.copyrightText,
        maintenanceMode: body.maintenanceMode !== undefined ? Boolean(body.maintenanceMode) : (current.maintenanceMode || false),

        // Appearance Settings
        themeMode: body.themeMode !== undefined ? sanitizeText(body.themeMode, 30) : current.themeMode,
        accentColor: body.accentColor !== undefined ? sanitizeText(body.accentColor, 30) : current.accentColor,
        bgBase: body.bgBase !== undefined ? sanitizeText(body.bgBase, 30) : current.bgBase,
        bgSurface: body.bgSurface !== undefined ? sanitizeText(body.bgSurface, 30) : current.bgSurface,
        fontHeading: body.fontHeading !== undefined ? sanitizeText(body.fontHeading, 60) : current.fontHeading,
        fontBody: body.fontBody !== undefined ? sanitizeText(body.fontBody, 60) : current.fontBody,
        glowIntensity: body.glowIntensity !== undefined ? sanitizeText(body.glowIntensity, 30) : current.glowIntensity,
        particlesEnabled: body.particlesEnabled !== undefined ? Boolean(body.particlesEnabled) : (current.particlesEnabled !== undefined ? current.particlesEnabled : true),
        showLeetCodeCard: body.showLeetCodeCard !== undefined ? Boolean(body.showLeetCodeCard) : (current.showLeetCodeCard !== undefined ? current.showLeetCodeCard : true),

        // SEO Settings
        seoTitle: body.seoTitle !== undefined ? sanitizeText(body.seoTitle, 140) : current.seoTitle,
        seoDescription: body.seoDescription !== undefined ? sanitizeText(body.seoDescription, 320) : current.seoDescription,
        seoKeywords: body.seoKeywords !== undefined ? sanitizeText(body.seoKeywords, 300) : current.seoKeywords,
        ogTitle: body.ogTitle !== undefined ? sanitizeText(body.ogTitle, 140) : current.ogTitle,
        ogDescription: body.ogDescription !== undefined ? sanitizeText(body.ogDescription, 320) : current.ogDescription,
        ogImage: body.ogImage !== undefined ? sanitizeText(body.ogImage, 500) : current.ogImage,
        canonicalUrl: body.canonicalUrl !== undefined ? sanitizeText(body.canonicalUrl, 500) : current.canonicalUrl,
        robotsIndex: body.robotsIndex !== undefined ? sanitizeText(body.robotsIndex, 50) : current.robotsIndex,
        author: body.author !== undefined ? sanitizeText(body.author, 100) : current.author,

        // Private Admin Workspace State (persisted in DB, excluded from public allowlist)
        ...(body.adminWorkspace && typeof body.adminWorkspace === 'object'
          ? {
              adminWorkspace: {
                ...(current.adminWorkspace || {}),
                ...body.adminWorkspace
              }
            }
          : {})
      });
      await flushMongoPersistence('updateSettings');
      return sendJson(res, 200, { settings: updated });
    },

    async removeBackground(req, res) {
      try {
        const body = await readJsonBody(req);
        const image = body?.image;
        if (!image || typeof image !== 'string') {
          return sendJson(res, 400, { error: 'Image data URL or file path is required.' });
        }

        const uploadsDir = config.uploadsDir || path.resolve(__dirname, '../../uploads');
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        const outFilename = `hero_cutout_${Date.now()}_${Math.floor(Math.random() * 1000)}.webp`;
        const outFilePath = path.join(uploadsDir, outFilename);

        const scriptPath = path.join(__dirname, '../../scripts/remove_bg.py');
        if (!fs.existsSync(scriptPath)) {
          return sendJson(res, 501, { error: 'Python background removal script is not configured on this server.' });
        }
        const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';

        let child;
        try {
          child = execFile(pythonCmd, [scriptPath, '-', outFilePath], { maxBuffer: 40 * 1024 * 1024 }, async (err, stdout, stderr) => {
            if (err) {
              console.error('[RemoveBg] Execution error:', err.message || err, stderr);
              return sendJson(res, 500, { error: 'Failed to process image background removal. Please upload a transparent PNG directly.' });
            }
            const cleanOutput = stdout.trim();
            // Fallback: If python printed base64 to stdout, write it to outFilePath
            if (!fs.existsSync(outFilePath) && cleanOutput.startsWith('data:image/')) {
              const match = cleanOutput.match(/^data:image\/[a-zA-Z0-9+]+;base64,(.+)$/);
              if (match) {
                fs.writeFileSync(outFilePath, Buffer.from(match[1], 'base64'));
              }
            }

            const uploadedCutout = await uploadExistingFileToCloudinary(outFilePath, {
              mimeType: 'image/webp',
              role: 'profile',
              config
            });
            const finalCutoutUrl = uploadedCutout.url || `/uploads/${outFilename}`;
            if (body.setAsHeroPortrait !== false) {
              store.updateProfile({
                photoUrl: finalCutoutUrl,
                portrait: {
                  ...(store.getProfile().portrait || {}),
                  url: finalCutoutUrl,
                  isTemporaryStandIn: false
                }
              });
              if (typeof store.onPersistMongo === 'function') {
                try {
                  await store.onPersistMongo(store.state);
                } catch (syncErr) {
                  console.warn('[AdminController] Mongo persistence warning during removeBackground:', syncErr.message);
                }
              }
            }

            return sendJson(res, 200, {
              success: true,
              url: finalCutoutUrl,
              image: finalCutoutUrl,
              storage: uploadedCutout.storage,
              cloudinaryAssetFolder: uploadedCutout.assetFolder,
              profile: store.getProfile()
            });
          });

          child.on('error', (spawnErr) => {
            console.error('[RemoveBg] Process spawn error:', spawnErr.message);
            if (!res.headersSent) {
              sendJson(res, 500, { error: 'Python runtime is unavailable for background removal. Please upload a PNG with transparency.' });
            }
          });

          if (child.stdin) {
            child.stdin.on('error', (stdinErr) => {
              console.warn('[RemoveBg] stdin error:', stdinErr.message);
            });
            child.stdin.write(image);
            child.stdin.end();
          }
        } catch (execErr) {
          console.error('[RemoveBg] Spawn invocation error:', execErr.message);
          return sendJson(res, 500, { error: 'Unable to start background removal process.' });
        }
      } catch (err) {
        console.error('[RemoveBg] Exception:', err);
        return sendJson(res, 500, { error: err.message });
      }
    },

    async syncPortfolio(req, res) {
      const body = await readJsonBody(req);
      const synced = store.syncPortfolioState(body || {});
      if (typeof store.onPersistMongo === 'function') {
        try {
          await store.onPersistMongo(store.state);
        } catch (syncErr) {
          console.warn('[AdminController] Mongo persistence warning:', syncErr.message);
        }
      }
      return sendJson(res, 200, { synced: true, state: synced });
    }
  };
}

module.exports = { createAdminController };
