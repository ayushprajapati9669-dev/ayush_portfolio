const { readJsonBody, sendJson, safeDecodeURIComponent, getClientIp, escapeXml } = require('../utils/httpUtils');
const { validateContactInput } = require('../validators/portfolioValidators');
const { getLeetCodeMetrics, extractLeetCodeUsername } = require('../services/leetcodeService');
const analyticsService = require('../services/analyticsService');
const { generateAiAnswer, polishPublicContactDraft } = require('../services/aiAssistantService');
const {
  resolveOwnerEmail,
  resolveEmailProvider,
  sendEmail,
  buildNewContactAlertTemplate
} = require('../services/emailService');
const { resolvePublicOrigin, buildRobotsTxt } = require('../services/seoService');

function checkPublicAiLimit(req, res, aiPublicLimiter, config) {
  if (!aiPublicLimiter) return true;
  const clientIp = getClientIp(req, config);
  const limitCheck = aiPublicLimiter.check(clientIp);
  if (!limitCheck.allowed) {
    sendJson(res, 429, {
      success: false,
      error: 'Too many AI requests from this address. Please wait a bit before trying again.'
    });
    return false;
  }
  return true;
}

const REGION_DISPLAY =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function extractClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '';
  const cfIp = typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'].trim() : '';
  const realIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
  const raw = cfIp || firstForwarded || realIp || req.socket?.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

function isLoopbackIp(ip = '') {
  return !ip || ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function resolveCountryFromHeaders(req, clientIp) {
  const rawCountry =
    req.headers['cf-ipcountry'] ||
    req.headers['x-vercel-ip-country'] ||
    req.headers['x-country-code'] ||
    req.headers['x-geo-country'] ||
    '';
  const code = String(rawCountry || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') {
    try {
      const name = REGION_DISPLAY?.of(code);
      if (name) return name;
    } catch (_err) {
      // Ignore unrecognized ISO code and fall back to uppercase code
    }
    return code;
  }

  return isLoopbackIp(clientIp) ? 'Localhost' : 'Unknown';
}

function resolveCityFromHeaders(req, country) {
  const rawCity =
    req.headers['x-vercel-ip-city'] ||
    req.headers['cf-ipcity'] ||
    req.headers['x-geo-city'] ||
    '';
  const trimmed = String(rawCity || '').trim();
  if (trimmed) {
    try {
      return decodeURIComponent(trimmed).slice(0, 80);
    } catch (_err) {
      return trimmed.slice(0, 80);
    }
  }
  return country === 'Localhost' ? 'Local Dev' : '';
}

function buildTelemetryPayload(req, body = {}, store) {
  const payload = body && typeof body === 'object' ? { ...body } : {};
  const clientIp = extractClientIp(req);
  const country = resolveCountryFromHeaders(req, clientIp);
  const city = resolveCityFromHeaders(req, country);
  const userAgent = String(req.headers['user-agent'] || '').trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();

  const cleanPath =
    (typeof payload.path === 'string' && payload.path.trim() ? payload.path.trim() : '/')
      .split('?')[0]
      .split('#')[0] || '/';

  if (payload.type === 'project_view') {
    const rawSlug = cleanPath.startsWith('/projects/')
      ? cleanPath.replace('/projects/', '').split('/')[0]
      : '';
    let slug = '';
    try {
      slug = rawSlug ? decodeURIComponent(rawSlug) : '';
    } catch (_err) {
      slug = rawSlug;
    }
    const project =
      slug && typeof store?.getPublicProjectBySlug === 'function'
        ? store.getPublicProjectBySlug(slug)
        : null;

    if (project) {
      payload.projectSlug = project.slug;
      payload.projectTitle = project.title;
      payload.title = project.title;
    } else {
      payload.invalidProject = true;
    }
  }

  return {
    ...payload,
    path: cleanPath,
    country,
    city,
    userAgent,
    ip: clientIp,
    host
  };
}

function createPublicController({ store, contactLimiter, aiPublicLimiter, config = {} }) {
  return {
    getHealth(req, res) {
      return sendJson(res, 200, {
        status: 'ok',
        storageEngine: store.mode,
        adminConfigured: store.hasAnyAdmin(),
        timestamp: new Date().toISOString()
      });
    },

    getBootstrap(req, res) {
      const SAFE_PUBLIC_SETTINGS_KEYS = [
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
      let publicSettings = {};
      try {
        if (typeof store.getPublicSettings === 'function') {
          const raw = store.getPublicSettings() || {};
          for (const key of SAFE_PUBLIC_SETTINGS_KEYS) {
            if (raw[key] !== undefined) {
              publicSettings[key] = raw[key];
            }
          }
        }
      } catch (_err) {
        // Fail closed safely: return empty settings without logging or exposing secrets
        publicSettings = {};
      }

      return sendJson(res, 200, {
        profile: store.getProfile(),
        projects: store.getPublicProjects(),
        skills: store.getSkills(),
        certificates: typeof store.getPublicCertificates === 'function' ? store.getPublicCertificates() : store.getCertificates(),
        resumes: store.getResumes ? store.getResumes() : (store.state.resumes || []),
        settings: publicSettings,
        uiLabels: store.state.uiLabels || {}
      });
    },

    getSettings(req, res) {
      let publicSettings = {};
      try {
        if (typeof store.getPublicSettings === 'function') {
          publicSettings = store.getPublicSettings() || {};
        }
      } catch (_err) {
        publicSettings = {};
      }
      return sendJson(res, 200, { settings: publicSettings });
    },

    getProfile(req, res) {
      return sendJson(res, 200, { profile: store.getProfile() });
    },

    getSkills(req, res) {
      return sendJson(res, 200, { skills: store.getSkills() });
    },

    getCertificates(req, res) {
      const certs = typeof store.getPublicCertificates === 'function' ? store.getPublicCertificates() : store.getCertificates();
      return sendJson(res, 200, { certificates: certs });
    },

    getProjects(req, res, parsedUrl) {
      const category = parsedUrl.searchParams.get('category');
      return sendJson(res, 200, { projects: store.getPublicProjects(category) });
    },

    getProjectBySlug(req, res, pathname) {
      const slug = safeDecodeURIComponent(pathname.replace('/api/public/projects/', ''));
      const project = store.getPublicProjectBySlug(slug);
      if (!project) {
        return sendJson(res, 404, { error: 'Published project case study not found.' });
      }
      return sendJson(res, 200, { project });
    },

    async getLeetCodeStats(req, res) {
      try {
        const profile = store.getProfile() || {};
        const lcHandle = extractLeetCodeUsername(profile?.socialLinks?.leetcode, 'ayush7162');
        const stats = await getLeetCodeMetrics(lcHandle);
        res.setHeader('Cache-Control', 'public, max-age=600');
        return sendJson(res, 200, { success: true, stats });
      } catch (err) {
        return sendJson(res, 500, { success: false, error: err.message });
      }
    },

    async postTelemetry(req, res) {
      try {
        const body = await readJsonBody(req);
        const telemetryPayload = buildTelemetryPayload(req, body, store);
        const event = analyticsService.recordEvent(telemetryPayload);
        return sendJson(res, 200, { success: true, event });
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
    },

    async postAskAi(req, res) {
      if (!checkPublicAiLimit(req, res, aiPublicLimiter, config)) return;
      try {
        const body = await readJsonBody(req);
        const rawQuestion = typeof body?.question === 'string'
          ? body.question
          : typeof body?.message === 'string'
            ? body.message
            : '';
        const question = rawQuestion.trim().slice(0, 500);
        const profile = store.getProfile() || {};
        const lcHandle = extractLeetCodeUsername(profile?.socialLinks?.leetcode, 'ayush7162');
        const leetcodeStats = await Promise.race([
          getLeetCodeMetrics(lcHandle).catch(() => null),
          new Promise((resolve) => setTimeout(() => resolve(null), 2500))
        ]);
        const publishedMilestones = (Array.isArray(profile.learningJourney) ? profile.learningJourney : []).filter(
          (m) => m && m.published !== false && m.status !== 'draft' && m.status !== 'archived' && m.status !== 'trash'
        );
        const answerData = await generateAiAnswer(
          question,
          {
            profile,
            projects: store.getPublicProjects(),
            skills: store.getSkills(),
            certificates: typeof store.getPublicCertificates === 'function'
              ? store.getPublicCertificates()
              : store.getCertificates(),
            milestones: publishedMilestones
          },
          {
            projectSlug: typeof body?.projectSlug === 'string' ? body.projectSlug.trim() : '',
            history: Array.isArray(body?.history) ? body.history : [],
            leetcodeStats,
            config
          }
        );
        analyticsService.recordEvent(
          buildTelemetryPayload(
            req,
            {
              type: 'chat_query',
              path: '/ai-chat',
              title: `Query: ${(question || 'overview').slice(0, 40)}`
            },
            store
          )
        );
        return sendJson(res, 200, { success: true, ...answerData });
      } catch (err) {
        const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
        const message = status < 500 ? (err.message || 'Invalid AI request.') : 'AI assistant is temporarily unavailable. Please try again.';
        return sendJson(res, status, { success: false, error: message });
      }
    },

    async postPolishContact(req, res) {
      if (!checkPublicAiLimit(req, res, aiPublicLimiter, config)) return;
      try {
        const body = await readJsonBody(req);
        const notes = typeof body?.notes === 'string'
          ? body.notes.trim()
          : typeof body?.message === 'string'
            ? body.message.trim()
            : '';
        if (notes.length < 4) {
          return sendJson(res, 400, {
            success: false,
            error: 'Write at least 4 characters of notes for AI to polish.'
          });
        }
        const profile = store.getProfile() || {};
        const draft = await polishPublicContactDraft(
          {
            notes,
            subject: typeof body?.subject === 'string' ? body.subject.trim() : '',
            name: typeof body?.name === 'string' ? body.name.trim() : '',
            recipientName: profile.name || profile.displayName || ''
          },
          config
        );
        return sendJson(res, 200, { success: true, ...draft });
      } catch (err) {
        const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
        const message = status < 500 ? (err.message || 'Invalid contact polish request.') : 'Unable to polish draft right now.';
        return sendJson(res, status, { success: false, error: message });
      }
    },

    async handleLiveApiSandbox(req, res, pathname, parsedUrl) {
      const startTime = Date.now();

      analyticsService.recordEvent(
        buildTelemetryPayload(
          req,
          {
            type: 'api_sandbox',
            path: pathname,
            title: `Sandbox API Execution: ${pathname}`
          },
          store
        )
      );

      // Simulation latency to reflect real microservices
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 25) + 35));
      const latencyMs = Date.now() - startTime;

      res.setHeader('X-Response-Time', `${latencyMs}ms`);
      res.setHeader('X-RateLimit-Limit', '120');
      res.setHeader('X-RateLimit-Remaining', '118');
      res.setHeader('X-Cache-Status', 'HIT - Redis v7.2-Cluster');

      // 1. Property search
      if (pathname === '/api/v1/properties/search') {
        const city = parsedUrl?.searchParams?.get('city') || 'bhopal';
        const guests = parsedUrl?.searchParams?.get('guests') || '2';
        return sendJson(res, 200, {
          status: 'success',
          code: 200,
          latency: `${latencyMs}ms`,
          query: { city, guests },
          pagination: { totalResults: 28, page: 1, pageSize: 5 },
          data: [
            {
              id: 'prop-101',
              title: 'Lakeview Heritage Villa & Pool',
              city: 'Bhopal',
              pricePerNightINR: 4850,
              rating: 4.94,
              reviewsCount: 128,
              amenities: ['High-speed Wi-Fi', 'Solar Heated Pool', 'Kitchenette', 'EV Charger'],
              instantBook: true,
              cacheHit: true
            },
            {
              id: 'prop-102',
              title: 'Upper Lake Sunset Loft',
              city: 'Bhopal',
              pricePerNightINR: 3200,
              rating: 4.88,
              reviewsCount: 84,
              amenities: ['Lake View Balcony', 'Workspace Desk', 'AC'],
              instantBook: true,
              cacheHit: true
            }
          ]
        });
      }

      // 2. Demo Auth Session
      if (pathname === '/api/v1/auth/demo-session' && req.method === 'POST') {
        return sendJson(res, 201, {
          status: 'success',
          code: 201,
          latency: `${latencyMs}ms`,
          tokenType: 'Bearer',
          accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo_recruiter_session_active.hash',
          expiresIn: 3600,
          user: {
            id: 'recruiter-demo-01',
            role: 'Guest Inspector',
            permissions: ['read:all', 'test:sandbox', 'view:telemetry']
          }
        });
      }

      // 3. Agentic workspace status
      if (pathname === '/api/v1/agent/status') {
        return sendJson(res, 200, {
          status: 'active',
          code: 200,
          latency: `${latencyMs}ms`,
          activeNodes: 4,
          taskQueueLength: 0,
          memoryUsageMb: 84.2,
          lastSync: new Date().toISOString()
        });
      }

      // Default sandbox endpoint
      return sendJson(res, 200, {
        status: 'success',
        code: 200,
        latency: `${latencyMs}ms`,
        path: pathname,
        message: 'Sandbox query executed successfully against simulated microservice cluster.'
      });
    },

    async submitContact(req, res) {
      const clientIp = getClientIp(req, config);
      const limitCheck = contactLimiter.check(clientIp);
      if (!limitCheck.allowed) {
        return sendJson(res, 429, {
          error: 'Too many contact submissions from this address. Please try again later.'
        });
      }
      const body = await readJsonBody(req);
      const validation = validateContactInput(body);
      if (!validation.valid) {
        return sendJson(res, 400, { error: 'Validation failed', details: validation.errors });
      }
      const saved = store.createMessage(validation.data);
      const profile = store.getProfile() || {};
      const settings = typeof store.getPublicSettings === 'function' ? (store.getPublicSettings() || {}) : {};
      const profileName = (profile.displayName || profile.name || 'The portfolio owner').trim();

      let ownerNotified = false;
      const ownerEmail = resolveOwnerEmail(config, store);
      const emailProvider = resolveEmailProvider(config);
      if (ownerEmail && emailProvider) {
        const firstClientOrigin = String(config.clientOrigin || '').split(',')[0].trim().replace(/\/+$/, '');
        const configuredSiteUrl = typeof config.publicSiteUrl === 'string'
          ? config.publicSiteUrl.trim().replace(/\/+$/, '')
          : '';
        const canonicalBase = typeof settings.canonicalUrl === 'string' && /^https?:\/\//i.test(settings.canonicalUrl.trim())
          ? settings.canonicalUrl.trim().replace(/\/+$/, '')
          : (/^https?:\/\//i.test(configuredSiteUrl) ? configuredSiteUrl : firstClientOrigin);
        const adminInboxUrl = /^https?:\/\//i.test(canonicalBase) ? `${canonicalBase}/admin?tab=messages` : '';
        const template = buildNewContactAlertTemplate({
          senderName: saved.name,
          senderEmail: saved.email,
          subject: saved.subject,
          message: saved.message,
          receivedAt: saved.createdAt,
          adminInboxUrl,
          brandName: settings.siteName || profileName
        });
        try {
          await sendEmail(
            {
              to: ownerEmail,
              toName: profileName,
              subject: template.subject,
              text: template.text,
              html: template.html,
              replyTo: saved.email
            },
            { config, store }
          );
          ownerNotified = true;
        } catch (notifyErr) {
          console.warn('[Contact] Owner email notification skipped/failed:', notifyErr.message);
        }
      }

      return sendJson(res, 201, {
        message: `Thank you! Your message has been sent successfully. ${profileName} will review it shortly.`,
        deliveryMode: 'database-persisted',
        ownerNotified,
        record: {
          id: saved.id,
          createdAt: saved.createdAt
        }
      });
    },

    getRobotsTxt(req, res) {
      const publicSettings = typeof store.getPublicSettings === 'function' ? (store.getPublicSettings() || {}) : {};
      const origin = resolvePublicOrigin(req, publicSettings, config);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.end(buildRobotsTxt(origin));
    },

    getSitemap(req, res) {
      const publicSettings = typeof store.getPublicSettings === 'function' ? (store.getPublicSettings() || {}) : {};
      const origin = resolvePublicOrigin(req, publicSettings, config);

      const now = new Date().toISOString().split('T')[0];
      const projects = store.getPublicProjects() || [];
      const profile = store.getProfile() || {};
      const lastModDate = profile.updatedAt ? new Date(profile.updatedAt).toISOString().split('T')[0] : now;

      const staticPages = [
        { path: '', changefreq: 'daily', priority: '1.0' },
        { path: 'about', changefreq: 'weekly', priority: '0.8' },
        { path: 'journey', changefreq: 'weekly', priority: '0.8' },
        { path: 'skills', changefreq: 'weekly', priority: '0.8' },
        { path: 'projects', changefreq: 'daily', priority: '0.9' },
        { path: 'certificates', changefreq: 'weekly', priority: '0.8' },
        { path: 'contact', changefreq: 'monthly', priority: '0.7' }
      ];

      const staticUrls = staticPages.map((page) => {
        const loc = escapeXml(page.path ? `${origin}/${page.path}` : `${origin}/`);
        return `  <url>
    <loc>${loc}</loc>
    <lastmod>${escapeXml(lastModDate)}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`;
      });

      const projectUrls = projects.map((p) => {
        const slug = p.slug || p.id;
        const pMod = p.updatedAt ? new Date(p.updatedAt).toISOString().split('T')[0] : lastModDate;
        return `  <url>
    <loc>${escapeXml(`${origin}/projects/${encodeURIComponent(slug)}`)}</loc>
    <lastmod>${escapeXml(pMod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`;
      });

      const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticUrls.join('\n')}
${projectUrls.join('\n')}
</urlset>`;

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.end(sitemapXml);
    }
  };
}

module.exports = { createPublicController };
