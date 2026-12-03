const http = require('http');
const fs = require('fs');
const path = require('path');
const { getEnvConfig } = require('./config/env');
const { PortfolioDataStore } = require('./repositories/portfolioRepository');
const { MemoryRateLimiter } = require('./middleware/rateLimitMiddleware');
const { setSecurityHeaders } = require('./middleware/securityMiddleware');
const { sendJson, escapeHtml } = require('./utils/httpUtils');
const { createPublicController } = require('./controllers/publicController');
const { createAuthController } = require('./controllers/authController');
const { createAdminController } = require('./controllers/adminController');
const { dispatchApiRoutes } = require('./routes');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8'
};

const CRAWLER_REGEX = /(facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|googlebot|bingbot|applebot|duckduckbot|yandexbot|baiduspider)/i;

function injectSocialOpenGraph(html, { title, description, image, url }) {
  let modified = html;
  const safeTitle = escapeHtml(title || 'Ayush Prajapati | Full-Stack & Systems Engineer');
  const safeDesc = escapeHtml(description || 'Portfolio of Ayush Prajapati: Full-Stack Developer specializing in MERN, Cloud & AI Systems.');
  const safeImage = escapeHtml(image || '/images/ayush-hero-portrait.webp');
  const safeUrl = escapeHtml(url || 'https://ayushprajapati.dev');

  if (/<title>.*<\/title>/i.test(modified)) {
    modified = modified.replace(/<title>.*<\/title>/i, () => `<title>${safeTitle}</title>`);
  }

  // Strip conflicting static meta tags before injecting dynamic CMS values
  const conflictingMetaRegex = /<meta\s+[^>]*?(?:property=["']og:(?:title|description|image|url|type)["']|name=["'](?:twitter:(?:card|title|description|image)|description)["'])[^>]*?\/?>\s*/gi;
  modified = modified.replace(conflictingMetaRegex, '');

  const ogTags = [
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
    `<meta name="description" content="${safeDesc}" />`
  ].join('\n    ');

  if (modified.includes('</head>')) {
    modified = modified.replace('</head>', () => `    ${ogTags}\n  </head>`);
  }
  return modified;
}

function createPortfolioServer(customOptions = {}) {
  const envConfig = getEnvConfig();
  const config = { ...envConfig, ...customOptions };
  if (
    config.nodeEnv === 'production' &&
    !customOptions.sessionSecret &&
    (!envConfig.sessionSecretExplicit || String(config.sessionSecret || '').length < 16)
  ) {
    throw new Error('Production startup aborted: SESSION_SECRET or JWT_SECRET (minimum 16 characters) must be configured.');
  }

  const dbPath = customOptions.dataFilePath || path.join(config.dataDir, 'portfolio.json');
  const store = new PortfolioDataStore(dbPath, config.uploadsDir);
  const loginLimiter = new MemoryRateLimiter(config.loginWindowMs, config.loginMaxAttempts);
  const contactLimiter = new MemoryRateLimiter(config.contactWindowMs, config.contactMaxAttempts);
  const aiPublicLimiter = new MemoryRateLimiter(config.aiWindowMs, config.aiMaxAttempts);

  const controllers = {
    publicController: createPublicController({ store, contactLimiter, aiPublicLimiter, config }),
    authController: createAuthController({ store, config, loginLimiter }),
    adminController: createAdminController({ store, config })
  };

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(req, res, config);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }

    try {
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      } catch (_urlErr) {
        return sendJson(res, 400, { error: 'Invalid request URL or Host header.' });
      }
      const pathname = parsedUrl.pathname;
      const clientDistDir = config.clientDistDir || path.resolve(__dirname, '../../client/dist');

      // Static uploads serving with path-traversal protection and dist fallback for built-in cutouts
      if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
        const safeBase = path.basename(pathname);
        if (!safeBase || safeBase === 'uploads' || safeBase.includes('..')) {
          return sendJson(res, 404, { error: 'Asset not found' });
        }
        const candidates = [
          path.join(config.uploadsDir, safeBase),
          path.resolve(__dirname, '../uploads', safeBase),
          path.join(clientDistDir, 'uploads', safeBase),
          path.resolve(__dirname, '../../client/public/uploads', safeBase)
        ];
        const filePath = candidates.find((p) => {
          try {
            return fs.existsSync(p) && fs.statSync(p).isFile();
          } catch (_e) {
            return false;
          }
        });
        if (!filePath) {
          return sendJson(res, 404, { error: 'Asset not found' });
        }
        const ext = path.extname(safeBase).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        return fs.createReadStream(filePath).pipe(res);
      }

      const handled = await dispatchApiRoutes(req, res, pathname, parsedUrl, controllers, config);
      if (handled) return;

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: `API endpoint ${req.method} ${pathname} not found.` });
      }

      // Production SPA & Static Assets Serving with Social OpenGraph Pre-Injection
      if (req.method === 'GET') {
        const indexHtmlPath = path.join(clientDistDir, 'index.html');

        if (fs.existsSync(clientDistDir)) {
          // Check for direct static file in dist
          const sanitizedRelative = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
          const potentialFilePath = path.join(clientDistDir, sanitizedRelative);

          if (fs.existsSync(potentialFilePath) && fs.statSync(potentialFilePath).isFile()) {
            const ext = path.extname(potentialFilePath).toLowerCase();
            const mime = MIME_TYPES[ext] || 'application/octet-stream';
            res.statusCode = 200;
            res.setHeader('Content-Type', mime);
            const isFingerprintedAsset = pathname.startsWith('/assets/') && /-[a-zA-Z0-9_-]{8,}\.[a-z0-9]+$/i.test(pathname);
            if (ext === '.html') {
              res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            } else if (isFingerprintedAsset) {
              // Fingerprinted bundle assets generated by Vite
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              // Non-fingerprinted static images, uploads, and assets (/images/*, /favicon.svg, etc.)
              res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
            }
            return fs.createReadStream(potentialFilePath).pipe(res);
          }

          // SPA Fallback / Social Crawler Injection for routes
          if (fs.existsSync(indexHtmlPath)) {
            let html = fs.readFileSync(indexHtmlPath, 'utf8');
            const userAgent = req.headers['user-agent'] || '';
            const isCrawler = CRAWLER_REGEX.test(userAgent);

            if (isCrawler) {
              const liveSettings = typeof store.getPublicSettings === 'function' ? (store.getPublicSettings() || {}) : {};
              const liveProfile = typeof store.getProfile === 'function' ? (store.getProfile() || {}) : {};
              const brandAuthor = liveProfile.displayName || liveProfile.name || liveSettings.siteName || 'Ayush Prajapati';
              let title = liveSettings.seoTitle || liveSettings.ogTitle || liveSettings.siteTitle || `${brandAuthor} | Full-Stack & Systems Engineer`;
              let description = liveSettings.seoDescription || liveSettings.ogDescription || `Portfolio of ${brandAuthor}: Full-Stack Developer specializing in MERN, Cloud & AI Systems.`;
              let image = liveSettings.ogImage || '/images/ayush-hero-portrait.webp';

              if (pathname.startsWith('/projects/')) {
                const slug = pathname.replace(/^\/projects\//, '').split('/')[0];
                const project = store.getPublicProjectBySlug(slug);
                if (project) {
                  title = `${project.title} | ${brandAuthor} Portfolio`;
                  description = project.shortDescription || project.summary || description;
                  image = project.coverImage || project.thumbnail || image;
                }
              }

              const proto = String(req.headers['x-forwarded-proto'] || (config.nodeEnv === 'production' ? 'https' : 'http')).split(',')[0].trim();
              const canonicalBase = typeof liveSettings.canonicalUrl === 'string' && /^https?:\/\//i.test(liveSettings.canonicalUrl.trim())
                ? liveSettings.canonicalUrl.trim().replace(/\/+$/, '')
                : `${proto}://${req.headers.host || 'localhost'}`;

              html = injectSocialOpenGraph(html, {
                title,
                description,
                image,
                url: `${canonicalBase}${pathname}`
              });
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            return res.end(html);
          }
        }
      }

      return sendJson(res, 404, { error: `Route ${req.method} ${pathname} not found.` });
    } catch (err) {
      const status = err.statusCode || 500;
      const safeMessage = status < 500 ? err.message : 'An unexpected server error occurred.';
      return sendJson(res, status, { error: safeMessage });
    }
  });

  return { server, store, config, loginLimiter, contactLimiter };
}

module.exports = { createPortfolioServer };
