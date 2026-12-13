const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { readJsonBody, sendJson, safeDecodeURIComponent } = require('../utils/httpUtils');
const {
  sanitizeText,
  isValidUrlOrEmpty,
  validateProjectInput,
  validateMediaUpload,
  sanitizeParticleSlides,
  validateSettingsPatch
} = require('../validators/portfolioValidators');
const { persistMediaUpload, uploadExistingFileToCloudinary } = require('../services/mediaService');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const analyticsService = require('../services/analyticsService');
const { generateCaseStudyDraft, runAdminAiAssist } = require('../services/aiAssistantService');
const { isGeminiConfigured, resolveGeminiConfig } = require('../services/geminiClient');
const {
  isValidEmailAddress,
  resolveOwnerEmail,
  getEmailCapabilities,
  sendEmail,
  buildInquiryReplyEmailTemplate
} = require('../services/emailService');

const BG_REMOVAL_SCRIPT_PATH = path.join(__dirname, '../../scripts/remove_bg.py');
let cachedBgCapability = null;
let cachedBgCapabilityAt = 0;
let pendingBgCapabilityCheck = null;

async function detectBackgroundRemovalCapability(force = false) {
  const now = Date.now();
  const ttlMs = cachedBgCapability?.available ? 5 * 60 * 1000 : 60 * 1000;
  if (!force && cachedBgCapability && now - cachedBgCapabilityAt < ttlMs) {
    return cachedBgCapability;
  }
  if (!force && pendingBgCapabilityCheck) {
    return pendingBgCapabilityCheck;
  }

  pendingBgCapabilityCheck = (async () => {
    if (!fs.existsSync(BG_REMOVAL_SCRIPT_PATH)) {
      cachedBgCapability = {
        available: false,
        reason: 'Background removal script is not configured on this server.'
      };
      cachedBgCapabilityAt = Date.now();
      return cachedBgCapability;
    }

    const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
    for (const pythonCmd of candidates) {
      const ok = await new Promise((resolve) => {
        execFile(pythonCmd, ['-c', 'import rembg; print("ok")'], { timeout: 6000 }, (err, stdout) => {
          resolve(!err && String(stdout || '').includes('ok'));
        });
      });
      if (ok) {
        cachedBgCapability = {
          available: true,
          pythonCmd,
          reason: ''
        };
        cachedBgCapabilityAt = Date.now();
        return cachedBgCapability;
      }
    }

    cachedBgCapability = {
      available: false,
      reason: 'Python rembg dependency is not installed in this runtime. Upload a transparent PNG instead.'
    };
    cachedBgCapabilityAt = Date.now();
    return cachedBgCapability;
  })().finally(() => {
    pendingBgCapabilityCheck = null;
  });

  return pendingBgCapabilityCheck;
}

function createAdminController({ store, config }) {
  async function getCapabilitiesPayload() {
    const backgroundRemoval = await detectBackgroundRemovalCapability();
    return {
      backgroundRemoval: {
        available: Boolean(backgroundRemoval.available),
        reason: backgroundRemoval.reason || ''
      },
      cloudinary: isCloudinaryConfigured(config),
      aiConfigured: isGeminiConfigured(config),
      email: getEmailCapabilities(config, store)
    };
  }

  async function flushMongoPersistence(context = 'mutation') {
    try {
      if (typeof store.flushMongo === 'function') {
        await store.flushMongo();
      } else if (typeof store.onPersistMongo === 'function') {
        await store.onPersistMongo(store.state);
      }
    } catch (err) {
      console.warn(`[AdminController] Mongo persistence warning (${context}):`, err.message);
    }
  }

  return {
    async getSummary(req, res) {
      const capabilities = await getCapabilitiesPayload();
      return sendJson(res, 200, {
        summary: store.getAdminSummary(),
        capabilities
      });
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

    async getAiStatus(req, res) {
      const resolved = resolveGeminiConfig(config);
      const configured = isGeminiConfigured(config);
      const capabilities = await getCapabilitiesPayload();
      return sendJson(res, 200, {
        success: true,
        aiConfigured: configured,
        model: configured ? resolved.model : 'local-smart-fallback',
        mode: configured ? 'gemini' : 'local-fallback',
        capabilities
      });
    },

    async postAdminAiAssist(req, res) {
      try {
        const body = await readJsonBody(req, config.maxJsonBodyBytes);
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
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
      const draft = await generateCaseStudyDraft({ ...(body || {}), portfolioState: store.state || {} }, config);
      return sendJson(res, 200, { success: true, draft });
    },

    async updateProfile(req, res) {
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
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
      const idOrSlug = safeDecodeURIComponent(pathname.replace('/api/admin/projects/preview/', ''));
      const proj = store.getProjectByIdOrSlugAdmin(idOrSlug);
      if (!proj) return sendJson(res, 404, { error: 'Project not found for preview.' });
      return sendJson(res, 200, { project: proj, previewMode: true });
    },

    async createProject(req, res) {
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
      const validation = validateProjectInput(body, false);
      if (!validation.valid) {
        return sendJson(res, 400, { error: 'Project validation failed', details: validation.errors });
      }
      const created = store.createProject(validation.data);
      await flushMongoPersistence('createProject');
      return sendJson(res, 201, { project: created });
    },

    async updateProject(req, res, pathname) {
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/projects/', ''));
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
      const validation = validateProjectInput(body, true, { allowTrash: true });
      if (!validation.valid) {
        return sendJson(res, 400, { error: 'Project validation failed', details: validation.errors });
      }
      const updated = store.updateProject(id, validation.data);
      if (!updated) return sendJson(res, 404, { error: 'Project not found.' });
      await flushMongoPersistence('updateProject');
      return sendJson(res, 200, { project: updated });
    },

    async deleteProject(req, res, pathname) {
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/projects/', ''));
      const deleted = store.deleteProject(id);
      if (!deleted) return sendJson(res, 404, { error: 'Project not found.' });
      await flushMongoPersistence('deleteProject');
      return sendJson(res, 200, { deleted: true, id });
    },

    listCertificates(req, res) {
      return sendJson(res, 200, { certificates: store.getCertificates() });
    },

    async upsertCertificate(req, res) {
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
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
        category: body?.category !== undefined ? sanitizeText(body.category, 80) : undefined,
        credentialId: sanitizeText(body?.credentialId || '', 120),
        credentialUrl: sanitizeText(body?.credentialUrl || '', 400),
        skillsCovered: sanitizeText(body?.skillsCovered || '', 400),
        description: body?.description !== undefined ? sanitizeText(body.description, 2000) : undefined,
        imageUrl: sanitizeText(body?.imageUrl || '', 2000000),
        fileUrl: body?.fileUrl !== undefined ? sanitizeText(body.fileUrl, 2000000) : undefined,
        fileType: body?.fileType !== undefined ? sanitizeText(body.fileType, 20).toLowerCase() : undefined,
        fileName: body?.fileName !== undefined ? sanitizeText(body.fileName, 180) : undefined,
        downloadUrl: sanitizeText(body?.downloadUrl || '', 2000000),
        featured: typeof body?.featured === 'boolean' ? body.featured : undefined,
        status: body?.status ? sanitizeText(body.status, 40) : undefined,
        published: typeof body?.published === 'boolean' ? body.published : undefined
      });
      await flushMongoPersistence('upsertCertificate');
      return sendJson(res, 200, { certificate: saved, certificates: store.getCertificates() });
    },

    async deleteCertificate(req, res, pathname) {
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/certificates/', ''));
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
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/skills/', ''));
      const ok = store.deleteSkillCategory(id);
      if (!ok) return sendJson(res, 404, { error: 'Skill category not found.' });
      await flushMongoPersistence('deleteSkillCategory');
      return sendJson(res, 200, { deleted: true, id, skills: store.getSkills() });
    },

    listMedia(req, res) {
      return sendJson(res, 200, { media: store.getMediaList() });
    },

    async uploadMedia(req, res) {
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
      const check = validateMediaUpload(body, { maxBytes: config.maxUploadBytes });
      if (!check.valid) {
        const statusCode = check.oversized && check.errors.length === 1 ? 413 : 400;
        return sendJson(res, statusCode, { error: 'Invalid media upload', details: check.errors });
      }
      let persisted;
      try {
        persisted = await persistMediaUpload(body, config);
      } catch (uploadErr) {
        return sendJson(res, uploadErr?.statusCode || 500, {
          error: uploadErr?.message || 'Failed to upload media asset.'
        });
      }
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
      }
      await flushMongoPersistence('uploadMedia');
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

    async replyToMessage(req, res, pathname) {
      const id = safeDecodeURIComponent(
        pathname.replace('/api/admin/messages/', '').replace(/\/reply$/, '')
      );
      const targetMsg = store.getMessageByIdAdmin(id);
      if (!targetMsg) {
        return sendJson(res, 404, { error: 'Message not found.' });
      }

      const body = await readJsonBody(req);
      const replyText = sanitizeText(body?.replyText ?? body?.text ?? '', 8000);
      if (!replyText) {
        return sendJson(res, 400, { error: 'Reply message text is required.' });
      }

      const defaultSubject = `Re: ${targetMsg.subject || 'Your Portfolio Inquiry'}`;
      const replySubject = sanitizeText(body?.subject || defaultSubject, 200) || defaultSubject;
      const sendEmailFlag = body?.sendEmail !== false;
      const sendCopyToSelf = Boolean(body?.sendCopyToSelf);

      const profile = store.getProfile() || {};
      const settings = store.getSettings() || {};
      const senderName = sanitizeText(
        profile.displayName || profile.name || settings.siteName || 'Ayush Prajapati',
        100
      ) || 'Ayush Prajapati';
      const brandName = sanitizeText(settings.siteName || senderName, 100);
      const ownerEmail = resolveOwnerEmail(config, store);

      let deliveryMeta = null;
      if (sendEmailFlag) {
        if (!isValidEmailAddress(targetMsg.email)) {
          return sendJson(res, 400, {
            error: 'This inquiry does not have a valid recipient email address.'
          });
        }

        const portfolioUrl = typeof settings.canonicalUrl === 'string' && /^https?:\/\//i.test(settings.canonicalUrl.trim())
          ? settings.canonicalUrl.trim().replace(/\/+$/, '')
          : '';
        const template = buildInquiryReplyEmailTemplate({
          recipientName: targetMsg.name,
          originalSubject: targetMsg.subject,
          originalMessage: targetMsg.message,
          replySubject,
          replyText,
          senderName,
          brandName,
          portfolioUrl
        });

        const shouldBccOwner =
          sendCopyToSelf &&
          ownerEmail &&
          ownerEmail.toLowerCase() !== String(targetMsg.email || '').trim().toLowerCase();

        try {
          deliveryMeta = await sendEmail(
            {
              to: targetMsg.email,
              toName: targetMsg.name,
              subject: template.subject,
              text: template.text,
              html: template.html,
              replyTo: ownerEmail,
              bcc: shouldBccOwner ? [ownerEmail] : null
            },
            { config, store }
          );
        } catch (err) {
          return sendJson(res, err?.statusCode || 502, {
            error: err?.message || 'Failed to deliver email reply to visitor.'
          });
        }
      }

      const nowIso = new Date().toISOString();
      const nowDate = new Date();
      const replyEntry = {
        id: `reply-${Date.now()}`,
        sender: sendEmailFlag ? `${senderName} (Email)` : `${senderName} (Note)`,
        subject: replySubject,
        text: replyText,
        sentViaEmail: Boolean(sendEmailFlag),
        recipientEmail: sendEmailFlag ? targetMsg.email : '',
        ccOwner: Boolean(sendEmailFlag && sendCopyToSelf && ownerEmail),
        emailProvider: deliveryMeta?.provider || null,
        emailMessageId: deliveryMeta?.messageId || null,
        sentAt: nowIso,
        time: nowDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: nowDate.toLocaleDateString()
      };

      const nextStatus = sendEmailFlag
        ? 'replied'
        : (targetMsg.status === 'replied' ? 'replied' : 'read');
      const updated = store.appendMessageReply(id, replyEntry, { nextStatus });
      if (!updated) {
        return sendJson(res, 404, { error: 'Message not found.' });
      }
      await flushMongoPersistence('replyToMessage');

      return sendJson(res, 200, {
        ok: true,
        emailSent: Boolean(sendEmailFlag),
        copySentToOwner: Boolean(replyEntry.ccOwner),
        provider: deliveryMeta?.provider || null,
        message: updated,
        reply: replyEntry
      });
    },

    async updateMessageStatus(req, res, pathname) {
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/messages/', ''));
      const body = await readJsonBody(req);
      const updated = store.updateMessageStatus(id, body?.status);
      if (!updated) return sendJson(res, 404, { error: 'Message not found.' });
      await flushMongoPersistence('updateMessageStatus');
      return sendJson(res, 200, { message: updated });
    },

    async deleteMessage(req, res, pathname) {
      const id = safeDecodeURIComponent(pathname.replace('/api/admin/messages/', ''));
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
      const check = validateSettingsPatch(body || {}, current);
      if (!check.valid) {
        return sendJson(res, 400, { error: check.error });
      }
      const updated = store.updateSettings(check.data);
      await flushMongoPersistence('updateSettings');
      return sendJson(res, 200, { settings: updated });
    },

    async removeBackground(req, res) {
      let responded = false;
      const replyOnce = (status, payload) => {
        if (responded || res.headersSent || res.writableEnded) return;
        responded = true;
        return sendJson(res, status, payload);
      };

      try {
        const body = await readJsonBody(req, config.maxJsonBodyBytes);
        const image = body?.image;
        if (!image || typeof image !== 'string') {
          return replyOnce(400, { error: 'Image data URL or file path is required.' });
        }
        if (image.startsWith('data:image/')) {
          const b64Part = image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
          const binaryBytes = Buffer.from(b64Part, 'base64').length;
          if (binaryBytes > config.maxUploadBytes) {
            return replyOnce(413, {
              error: `Image payload exceeds maximum upload size (${Math.round((config.maxUploadBytes / (1024 * 1024)) * 10) / 10}MB).`
            });
          }
        }

        const capability = await detectBackgroundRemovalCapability();
        if (!capability.available || !capability.pythonCmd) {
          return replyOnce(503, {
            success: false,
            available: false,
            code: 'BG_REMOVAL_UNAVAILABLE',
            error: capability.reason || 'AI background removal is unavailable on this server. Upload a transparent PNG directly.'
          });
        }

        const uploadsDir = config.uploadsDir || path.resolve(__dirname, '../../uploads');
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        const outFilename = `hero_cutout_${Date.now()}_${Math.floor(Math.random() * 1000)}.webp`;
        const outFilePath = path.join(uploadsDir, outFilename);
        const scriptPath = BG_REMOVAL_SCRIPT_PATH;

        let child;
        try {
          child = execFile(
            capability.pythonCmd,
            [scriptPath, '-', outFilePath],
            { timeout: 60000, maxBuffer: 40 * 1024 * 1024 },
            async (err, stdout, stderr) => {
              if (err) {
                console.error('[RemoveBg] Execution error:', err.message || err, stderr);
                fs.promises.unlink(outFilePath).catch(() => {});
                return replyOnce(503, {
                  success: false,
                  code: 'BG_REMOVAL_FAILED',
                  error: 'Failed to process image background removal. Please upload a transparent PNG directly.'
                });
              }
              try {
                const cleanOutput = stdout.trim();
                // Fallback: If python printed base64 to stdout, write it to outFilePath
                if (!fs.existsSync(outFilePath) && cleanOutput.startsWith('data:image/')) {
                  const match = cleanOutput.match(/^data:image\/[a-zA-Z0-9+]+;base64,(.+)$/);
                  if (match) {
                    fs.writeFileSync(outFilePath, Buffer.from(match[1], 'base64'));
                  }
                }
                if (!fs.existsSync(outFilePath)) {
                  return replyOnce(502, {
                    success: false,
                    code: 'BG_REMOVAL_FAILED',
                    error: 'Background removal produced no output image. Please upload a transparent PNG directly.'
                  });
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
                  await flushMongoPersistence('removeBackground');
                }

                return replyOnce(200, {
                  success: true,
                  url: finalCutoutUrl,
                  image: finalCutoutUrl,
                  storage: uploadedCutout.storage,
                  cloudinaryAssetFolder: uploadedCutout.assetFolder,
                  profile: store.getProfile()
                });
              } catch (postErr) {
                fs.promises.unlink(outFilePath).catch(() => {});
                return replyOnce(postErr?.statusCode || 502, {
                  success: false,
                  error: postErr?.message || 'Failed to persist cutout image.'
                });
              }
            }
          );

          child.on('error', (spawnErr) => {
            console.error('[RemoveBg] Process spawn error:', spawnErr.message);
            fs.promises.unlink(outFilePath).catch(() => {});
            replyOnce(503, {
              success: false,
              available: false,
              code: 'BG_REMOVAL_UNAVAILABLE',
              error: 'Python runtime is unavailable for background removal. Please upload a PNG with transparency.'
            });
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
          fs.promises.unlink(outFilePath).catch(() => {});
          return replyOnce(503, {
            success: false,
            code: 'BG_REMOVAL_UNAVAILABLE',
            error: 'Unable to start background removal process.'
          });
        }
      } catch (err) {
        console.error('[RemoveBg] Exception:', err);
        return replyOnce(err?.statusCode || 500, { error: err.message });
      }
    },

    async syncPortfolio(req, res) {
      const body = await readJsonBody(req, config.maxJsonBodyBytes);
      const synced = store.syncPortfolioState(body || {});
      await flushMongoPersistence('syncPortfolio');
      return sendJson(res, 200, { synced: true, state: synced });
    }
  };
}

module.exports = { createAdminController };
