const { getEnvConfig } = require('../config/env');

function sanitizeText(val, maxLen = 2000) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/\0/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .trim()
    .slice(0, maxLen);
}

function validateInlineImageDataUrl(url, label = 'Image') {
  if (!url || typeof url !== 'string' || !url.startsWith('data:image/')) {
    return null;
  }
  const match = url.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    return `${label} data URL must be base64-encoded.`;
  }
  const maxBytes = getEnvConfig().maxUploadBytes || 5 * 1024 * 1024;
  const decodedBytes = Buffer.from(match[2], 'base64').length;
  if (decodedBytes > maxBytes) {
    return `${label} exceeds ${formatByteLimit(maxBytes)} upload limit.`;
  }
  return null;
}

function isValidUrlOrEmpty(val) {
  if (!val) return true;
  if (typeof val !== 'string') return false;
  if (val.startsWith('/uploads/') || val.startsWith('/images/') || val.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_e) {
    return false;
  }
}

function validateContactInput(body) {
  const errors = [];
  const name = sanitizeText(body?.name, 120);
  const email = sanitizeText(body?.email, 160);
  const subject = sanitizeText(body?.subject, 200);
  const message = sanitizeText(body?.message, 4000);

  if (!name || name.length < 2) errors.push('Name must be at least 2 characters.');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('A valid email address is required.');
  if (!subject || subject.length < 3) errors.push('Subject must be at least 3 characters.');
  if (!message || message.length < 10) errors.push('Message must be at least 10 characters.');

  return {
    valid: errors.length === 0,
    errors,
    data: { name, email, subject, message }
  };
}

function validateProjectInput(body, isPartial = false, { allowTrash = false } = {}) {
  const errors = [];
  const data = {};

  if (!isPartial || body.title !== undefined) {
    data.title = sanitizeText(body?.title, 160);
    if (!data.title || data.title.length < 3) errors.push('Project title must be at least 3 characters.');
  }

  if (!isPartial || body.slug !== undefined) {
    const rawSlug = sanitizeText(body?.slug || body?.title || '', 160)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    data.slug = rawSlug;
    if (!data.slug || data.slug.length < 3) errors.push('Project slug must be at least 3 characters (alphanumeric and hyphens).');
  }

  if (!isPartial || body.category !== undefined) {
    data.category = sanitizeText(body?.category || 'Full-Stack Web App', 80);
  }

  if (!isPartial || body.shortDescription !== undefined) {
    data.shortDescription = sanitizeText(body?.shortDescription, 500);
    if (!data.shortDescription || data.shortDescription.length < 10) {
      errors.push('Short description must be at least 10 characters.');
    }
  }

  if (body.problemContext !== undefined) data.problemContext = sanitizeText(body.problemContext, 5000);
  if (body.approachArchitecture !== undefined) data.approachArchitecture = sanitizeText(body.approachArchitecture, 5000);
  if (body.lessonsLearned !== undefined) data.lessonsLearned = sanitizeText(body.lessonsLearned, 5000);
  if (body.disclaimer !== undefined) data.disclaimer = sanitizeText(body.disclaimer, 1000);
  if (body.thumbnailType !== undefined) data.thumbnailType = sanitizeText(body.thumbnailType, 80);
  if (body.thumbnailUrl !== undefined) {
    const rawThumb = typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl.trim() : '';
    if (rawThumb.startsWith('data:image/')) {
      const sizeErr = validateInlineImageDataUrl(rawThumb, 'Thumbnail image');
      if (sizeErr) errors.push(sizeErr);
      data.thumbnailUrl = rawThumb;
    } else {
      const url = sanitizeText(rawThumb, 500);
      if (!isValidUrlOrEmpty(url)) errors.push('Thumbnail URL must be a valid URL or /uploads/ path.');
      data.thumbnailUrl = url;
    }
  }

  if (body.galleryImages !== undefined) {
    if (!Array.isArray(body.galleryImages)) {
      errors.push('Gallery images must be an array.');
    } else {
      if (body.galleryImages.length > 5) {
        errors.push('Gallery images array cannot exceed 5 items.');
      }
      const cleanedGallery = body.galleryImages
        .slice(0, 5)
        .map((s) => {
          const str = String(s || '').trim();
          if (str.startsWith('data:image/')) {
            const sizeErr = validateInlineImageDataUrl(str, 'Gallery image');
            if (sizeErr) errors.push(sizeErr);
            return str;
          }
          return sanitizeText(str, 500);
        })
        .filter(Boolean);
      if (cleanedGallery.some(url => !isValidUrlOrEmpty(url))) {
        errors.push('Each gallery image must be a valid http(s) URL, /uploads/, /images/, or image data URL.');
      }
      data.galleryImages = cleanedGallery;
    }
  }

  if (body.githubUrl !== undefined) {
    const url = sanitizeText(body.githubUrl, 400);
    if (!isValidUrlOrEmpty(url)) errors.push('GitHub URL must be a valid http(s) URL or empty.');
    data.githubUrl = url;
  }

  if (body.liveDemoUrl !== undefined) {
    const url = sanitizeText(body.liveDemoUrl, 400);
    if (!isValidUrlOrEmpty(url)) errors.push('Live demo URL must be a valid http(s) URL or empty.');
    data.liveDemoUrl = url;
  }

  if (body.implementedFeatures !== undefined) {
    if (Array.isArray(body.implementedFeatures)) {
      data.implementedFeatures = body.implementedFeatures.map(f => sanitizeText(String(f), 300)).filter(Boolean);
    } else if (typeof body.implementedFeatures === 'string') {
      data.implementedFeatures = body.implementedFeatures.split('\n').map(f => sanitizeText(f, 300)).filter(Boolean);
    }
  }

  if (body.technologies !== undefined) {
    if (Array.isArray(body.technologies)) {
      data.technologies = body.technologies.map(t => sanitizeText(String(t), 60)).filter(Boolean);
    } else if (typeof body.technologies === 'string') {
      data.technologies = body.technologies.split(',').map(t => sanitizeText(t, 60)).filter(Boolean);
    }
  }

  if (body.featured !== undefined) data.featured = Boolean(body.featured);
  if (body.status !== undefined) {
    const allowedStatuses = allowTrash
      ? ['draft', 'published', 'archived', 'trash']
      : ['draft', 'published', 'archived'];
    if (!allowedStatuses.includes(body.status)) {
      errors.push(`Project status must be ${allowedStatuses.map((status) => `"${status}"`).join(' or ')}.`);
    } else {
      data.status = body.status;
    }
  }
  if (body.previousStatus !== undefined && ['draft', 'published', 'archived'].includes(body.previousStatus)) {
    data.previousStatus = body.previousStatus;
  }
  if (body.displayOrder !== undefined) {
    const num = Number(body.displayOrder);
    if (!Number.isFinite(num)) errors.push('displayOrder must be a number.');
    else data.displayOrder = num;
  }

  if (body.caseStudy !== undefined) {
    if (!body.caseStudy || typeof body.caseStudy !== 'object') {
      data.caseStudy = null;
    } else {
      const cs = body.caseStudy;
      const normalizeCaseImageList = (list, label) => {
        if (!Array.isArray(list)) return [];
        return list.slice(0, 5).map((item) => {
          const str = String(item || '').trim();
          if (str.startsWith('data:image/')) {
            const sizeErr = validateInlineImageDataUrl(str, label);
            if (sizeErr) errors.push(sizeErr);
            return str;
          }
          return sanitizeText(str, 500);
        }).filter(Boolean);
      };
      const rawArch = typeof cs.architectureDiagramUrl === 'string' ? cs.architectureDiagramUrl.trim() : '';
      let archUrl = '';
      if (rawArch.startsWith('data:image/')) {
        const sizeErr = validateInlineImageDataUrl(rawArch, 'Architecture diagram');
        if (sizeErr) errors.push(sizeErr);
        archUrl = rawArch;
      } else {
        archUrl = sanitizeText(rawArch, 500);
      }
      const caseStudyData = {
        problem: sanitizeText(cs.problem, 5000),
        approach: sanitizeText(cs.approach, 5000),
        techDecisions: sanitizeText(cs.techDecisions, 5000),
        learnings: sanitizeText(cs.learnings, 5000),
        architectureDiagramUrl: archUrl,
        beforeScreenshots: normalizeCaseImageList(cs.beforeScreenshots, 'Before screenshot'),
        afterScreenshots: normalizeCaseImageList(cs.afterScreenshots, 'After screenshot'),
        result: {
          summary: sanitizeText(cs.result?.summary, 5000),
          metrics: Array.isArray(cs.result?.metrics)
            ? cs.result.metrics.slice(0, 10).map(m => ({
                label: sanitizeText(m?.label, 100),
                value: sanitizeText(m?.value, 100)
              })).filter(m => m.label || m.value)
            : []
        }
      };

      // Ensure diagram/screenshots URLs and array sizes stay valid
      if (caseStudyData.architectureDiagramUrl && !isValidUrlOrEmpty(caseStudyData.architectureDiagramUrl)) {
        errors.push('Architecture diagram URL must be a valid http(s) URL, /uploads/, /images/, or image data URL.');
      }
      if (Array.isArray(cs.beforeScreenshots) && cs.beforeScreenshots.length > 5) {
        errors.push('Before screenshots array cannot exceed 5 items.');
      }
      if (Array.isArray(cs.afterScreenshots) && cs.afterScreenshots.length > 5) {
        errors.push('After screenshots array cannot exceed 5 items.');
      }
      if ([...caseStudyData.beforeScreenshots, ...caseStudyData.afterScreenshots].some(url => !isValidUrlOrEmpty(url))) {
        errors.push('Case study screenshots must be valid http(s) URLs, /uploads/, /images/, or image data URLs.');
      }

      data.caseStudy = caseStudyData;
    }
  }

  return { valid: errors.length === 0, errors, data };
}

function formatByteLimit(bytes) {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)}MB`;
  }
  return `${Math.max(1, Math.ceil(bytes / 1024))}KB`;
}

function validateMediaUpload(payload, { maxBytes = 5 * 1024 * 1024 } = {}) {
  const errors = [];
  let oversized = false;
  const safeMaxBytes = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 5 * 1024 * 1024;
  const allowedMimes = ['image/png', 'image/webp', 'image/jpeg', 'application/pdf'];
  const filename = String(payload?.filename || '').trim();
  const mimeType = String(payload?.mimeType || '').trim().toLowerCase();
  const base64Data = String(payload?.base64Data || '').trim();

  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    errors.push('Invalid or unsafe filename.');
  }
  if (!allowedMimes.includes(mimeType)) {
    errors.push('Unsupported file type. Only PNG, WebP, JPEG images and PDF documents are allowed.');
  }
  if (!base64Data) {
    errors.push('File payload is required.');
  } else {
    const rawBase64 = mimeType === 'application/pdf'
      ? base64Data.replace(/^data:application\/pdf(?:;[a-zA-Z0-9=+-]+)*;base64,/, '')
      : base64Data.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const buf = Buffer.from(rawBase64, 'base64');
    if (buf.length > safeMaxBytes) {
      oversized = true;
      errors.push(`File size exceeds ${formatByteLimit(safeMaxBytes)} limit.`);
    }
    // Verify magic bytes so client MIME spoofing is rejected
    const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    const isJpeg = buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    const isWebp = buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    const isPdf = buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-';

    if (mimeType === 'application/pdf') {
      if (!isPdf) {
        errors.push('File binary header does not match a valid PDF document.');
      }
    } else if (!isPng && !isJpeg && !isWebp) {
      errors.push('File binary header does not match a valid PNG, JPEG, or WebP image.');
    }
  }

  return { valid: errors.length === 0, errors, oversized };
}

const MAX_PARTICLE_SLIDES = 8;
const DEFAULT_PARTICLE_SLIDES = Object.freeze([
  { line1: 'AYUSH', line2: 'PRAJAPATI' },
  { line1: 'FULL STACK', line2: 'ENGINEER' },
  { line1: 'AI / ML', line2: 'LEARNER' }
]);

/**
 * Normalizes and validates Home interactive particle morphing slides.
 * Enforces uppercase typography, bounded length, and at least one non-empty slide.
 */
function sanitizeParticleSlides(inputSlides, { fallbackToDefault = false } = {}) {
  if (!Array.isArray(inputSlides)) {
    if (fallbackToDefault) {
      return { valid: true, error: null, slides: DEFAULT_PARTICLE_SLIDES.map((s) => ({ ...s })) };
    }
    return { valid: false, error: 'particleSlides must be an array.', slides: [] };
  }

  if (!fallbackToDefault && inputSlides.length > MAX_PARTICLE_SLIDES) {
    return {
      valid: false,
      error: `Particle card cannot exceed ${MAX_PARTICLE_SLIDES} slides.`,
      slides: []
    };
  }

  const normalized = [];
  for (const item of inputSlides.slice(0, MAX_PARTICLE_SLIDES)) {
    if (!item || typeof item !== 'object') continue;
    let line1 = sanitizeText(String(item.line1 || ''), 24).replace(/[\r\n\t]+/g, ' ').toUpperCase();
    let line2 = sanitizeText(String(item.line2 || ''), 24).replace(/[\r\n\t]+/g, ' ').toUpperCase();
    if (!line1 && line2) {
      line1 = line2;
      line2 = '';
    }
    if (line1) {
      normalized.push({ line1, line2 });
    }
  }

  if (normalized.length === 0) {
    if (fallbackToDefault) {
      return { valid: true, error: null, slides: DEFAULT_PARTICLE_SLIDES.map((s) => ({ ...s })) };
    }
    return {
      valid: false,
      error: 'At least one particle slide with text is required.',
      slides: []
    };
  }

  return { valid: true, error: null, slides: normalized };
}

const DEFAULT_HOME_INTRO_EYEBROW = '01 · ABOUT & EDUCATION';
const DEFAULT_HOME_INTRO_HEADING = 'Technology is the starting point. *People are the point.*';
const LEGACY_HOME_INTRO_HEADING = 'Full-Stack MERN Developer & B.Tech CSE Undergraduate at SISTec, Bhopal.';

const DEFAULT_SKILLS_HEADING = 'Skills & *Tech Stack*';
const LEGACY_SKILLS_HEADING = 'Interactive Skills & Tech Stack';

function sanitizeUiLabelsPatch(rawLabels) {
  if (!rawLabels || typeof rawLabels !== 'object' || Array.isArray(rawLabels)) {
    return {};
  }
  const clean = {};
  for (const [key, val] of Object.entries(rawLabels)) {
    if (key === 'homeBannerSubtext') continue;
    if (typeof val !== 'string') continue;
    const maxLen = /(?:Description|Desc)$/i.test(key) ? 600 : 240;
    const sanitized = sanitizeText(val, maxLen);
    if (key === 'homeIntroHeading') {
      clean[key] = !sanitized || sanitized === LEGACY_HOME_INTRO_HEADING
        ? DEFAULT_HOME_INTRO_HEADING
        : sanitized;
    } else if (key === 'homeIntroEyebrow') {
      clean[key] = sanitized || DEFAULT_HOME_INTRO_EYEBROW;
    } else if (key === 'homeSkillsHeading') {
      clean[key] = !sanitized || sanitized === LEGACY_SKILLS_HEADING
        ? DEFAULT_SKILLS_HEADING
        : sanitized;
    } else {
      clean[key] = sanitized;
    }
  }
  return clean;
}

function validateSettingsPatch(body = {}, current = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Settings payload must be an object.', data: null };
  }

  const HEX_COLOR_REGEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
  for (const field of ['accentColor', 'bgBase', 'bgSurface']) {
    if (body[field] !== undefined && body[field] !== null && String(body[field]).trim() !== '') {
      const val = String(body[field]).trim();
      if (!HEX_COLOR_REGEX.test(val)) {
        return {
          valid: false,
          error: `Invalid hex color for ${field}. Value must be in #RGB or #RRGGBB format (e.g. #dfb740).`,
          data: null
        };
      }
    }
  }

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
      return {
        valid: false,
        error: 'Canonical URL must be a valid HTTP or HTTPS URL (e.g. https://ayushprajapati.dev).',
        data: null
      };
    }
  }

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
      return {
        valid: false,
        error: 'OpenGraph image must be a valid root-relative path (e.g. /og-image.png) or an HTTP/HTTPS URL.',
        data: null
      };
    }
  }

  if (body.contactEmail !== undefined && body.contactEmail !== null && String(body.contactEmail).trim() !== '') {
    const emailVal = String(body.contactEmail).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      return {
        valid: false,
        error: 'Please enter a valid email address for contactEmail.',
        data: null
      };
    }
  }

  const data = {
    siteTitle: body.siteTitle !== undefined ? sanitizeText(body.siteTitle, 140) : current.siteTitle,
    siteName: body.siteName !== undefined ? sanitizeText(body.siteName, 80) : current.siteName,
    contactEmail: body.contactEmail !== undefined ? sanitizeText(body.contactEmail, 120) : current.contactEmail,
    contactPhone: body.contactPhone !== undefined ? sanitizeText(body.contactPhone, 50) : current.contactPhone,
    contactNote: body.contactNote !== undefined ? sanitizeText(body.contactNote, 1000) : current.contactNote,
    copyrightText: body.copyrightText !== undefined ? sanitizeText(body.copyrightText, 140) : current.copyrightText,
    maintenanceMode: body.maintenanceMode !== undefined ? Boolean(body.maintenanceMode) : (current.maintenanceMode || false),

    themeMode: body.themeMode !== undefined ? sanitizeText(body.themeMode, 30) : current.themeMode,
    accentColor: body.accentColor !== undefined ? sanitizeText(body.accentColor, 30) : current.accentColor,
    bgBase: body.bgBase !== undefined ? sanitizeText(body.bgBase, 30) : current.bgBase,
    bgSurface: body.bgSurface !== undefined ? sanitizeText(body.bgSurface, 30) : current.bgSurface,
    fontHeading: body.fontHeading !== undefined ? sanitizeText(body.fontHeading, 60) : current.fontHeading,
    fontBody: body.fontBody !== undefined ? sanitizeText(body.fontBody, 60) : current.fontBody,
    glowIntensity: body.glowIntensity !== undefined ? sanitizeText(body.glowIntensity, 30) : current.glowIntensity,
    particlesEnabled: body.particlesEnabled !== undefined ? Boolean(body.particlesEnabled) : (current.particlesEnabled !== undefined ? current.particlesEnabled : true),
    showLeetCodeCard: body.showLeetCodeCard !== undefined ? Boolean(body.showLeetCodeCard) : (current.showLeetCodeCard !== undefined ? current.showLeetCodeCard : true),

    seoTitle: body.seoTitle !== undefined ? sanitizeText(body.seoTitle, 140) : current.seoTitle,
    seoDescription: body.seoDescription !== undefined ? sanitizeText(body.seoDescription, 320) : current.seoDescription,
    seoKeywords: body.seoKeywords !== undefined ? sanitizeText(body.seoKeywords, 300) : current.seoKeywords,
    ogTitle: body.ogTitle !== undefined ? sanitizeText(body.ogTitle, 140) : current.ogTitle,
    ogDescription: body.ogDescription !== undefined ? sanitizeText(body.ogDescription, 320) : current.ogDescription,
    ogImage: body.ogImage !== undefined ? sanitizeText(body.ogImage, 500) : current.ogImage,
    canonicalUrl: body.canonicalUrl !== undefined ? sanitizeText(body.canonicalUrl, 500) : current.canonicalUrl,
    robotsIndex: body.robotsIndex !== undefined ? sanitizeText(body.robotsIndex, 50) : current.robotsIndex,
    author: body.author !== undefined ? sanitizeText(body.author, 100) : current.author,

    ...(body.adminWorkspace && typeof body.adminWorkspace === 'object'
      ? {
          adminWorkspace: {
            ...(current.adminWorkspace || {}),
            ...body.adminWorkspace
          }
        }
      : {})
  };

  return { valid: true, error: null, data };
}

function validateSkillsCollection(skills) {
  if (!Array.isArray(skills)) {
    return { valid: false, error: 'Skills payload must be an array.', data: null };
  }
  const cleaned = skills
    .filter((cat) => cat && typeof cat === 'object' && !Array.isArray(cat))
    .map((cat, idx) => {
      const items = Array.isArray(cat.items)
        ? cat.items
            .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
            .map((item) => ({
              ...item,
              ...(item.id !== undefined ? { id: sanitizeText(String(item.id), 80) } : {}),
              name: sanitizeText(String(item.name || ''), 80),
              ...(item.icon !== undefined ? { icon: sanitizeText(String(item.icon), 120) } : {}),
              ...(item.level !== undefined ? { level: sanitizeText(String(item.level), 40) } : {}),
              ...(item.note !== undefined ? { note: sanitizeText(String(item.note), 240) } : {}),
              isVisible: item.isVisible !== false
            }))
            .filter((item) => item.name)
        : [];
      return {
        ...cat,
        id: sanitizeText(String(cat.id || ''), 80) || `cat-${idx + 1}`,
        ...(cat.category !== undefined ? { category: sanitizeText(String(cat.category), 100) } : {}),
        ...(cat.title !== undefined ? { title: sanitizeText(String(cat.title), 100) } : {}),
        ...(cat.name !== undefined ? { name: sanitizeText(String(cat.name), 100) } : {}),
        isVisible: cat.isVisible !== false,
        ...(cat.displayOrder !== undefined && Number.isFinite(Number(cat.displayOrder))
          ? { displayOrder: Number(cat.displayOrder) }
          : {}),
        items
      };
    })
    .filter((cat) => cat.category || cat.title || cat.name || cat.items.length > 0);
  return { valid: true, error: null, data: cleaned };
}

function validateMessagesCollection(messages) {
  if (!Array.isArray(messages)) {
    return { valid: false, error: 'Messages payload must be an array.', data: null };
  }
  const cleaned = messages
    .filter((msg) => msg && typeof msg === 'object' && !Array.isArray(msg))
    .map((msg) => ({
      ...msg,
      ...(msg.id !== undefined ? { id: sanitizeText(String(msg.id), 80) } : {}),
      ...(msg.name !== undefined ? { name: sanitizeText(String(msg.name), 120) } : {}),
      ...(msg.email !== undefined ? { email: sanitizeText(String(msg.email), 160) } : {}),
      ...(msg.subject !== undefined ? { subject: sanitizeText(String(msg.subject), 200) } : {}),
      ...(msg.message !== undefined ? { message: sanitizeText(String(msg.message), 4000) } : {}),
      status: ['unread', 'read', 'replied'].includes(msg.status) ? msg.status : 'unread'
    }))
    .filter((msg) => msg.id || msg.email || msg.message);
  return { valid: true, error: null, data: cleaned };
}

module.exports = {
  MAX_PARTICLE_SLIDES,
  DEFAULT_PARTICLE_SLIDES,
  DEFAULT_HOME_INTRO_EYEBROW,
  DEFAULT_HOME_INTRO_HEADING,
  LEGACY_HOME_INTRO_HEADING,
  DEFAULT_SKILLS_HEADING,
  LEGACY_SKILLS_HEADING,
  sanitizeUiLabelsPatch,
  sanitizeParticleSlides,
  sanitizeText,
  isValidUrlOrEmpty,
  validateContactInput,
  validateProjectInput,
  validateMediaUpload,
  validateSettingsPatch,
  validateSkillsCollection,
  validateMessagesCollection
};
