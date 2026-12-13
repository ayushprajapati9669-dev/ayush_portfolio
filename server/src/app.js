const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { getEnvConfig } = require('./config/env');
const { PortfolioDataStore } = require('./repositories/portfolioRepository');
const { MemoryRateLimiter } = require('./middleware/rateLimitMiddleware');
const { setSecurityHeaders } = require('./middleware/securityMiddleware');
const {
  sendJson,
  escapeHtml,
  pickResponseEncoding,
  appendVaryAcceptEncoding,
  compressBufferSync
} = require('./utils/httpUtils');
const { createPublicController } = require('./controllers/publicController');
const { createAuthController } = require('./controllers/authController');
const { createAdminController } = require('./controllers/adminController');
const { dispatchApiRoutes } = require('./routes');
const analyticsService = require('./services/analyticsService');
const { CRAWLER_REGEX, resolvePublicOrigin, buildCrawlerSeoHtml } = require('./services/seoService');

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

const STATIC_ASSET_PREFIXES = ['/assets/', '/images/', '/uploads/', '/static/', '/fonts/'];
const STATIC_ASSET_EXTENSIONS = new Set([
  '.js', '.mjs', '.css', '.map', '.json', '.wasm',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.ico', '.avif',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.pdf', '.txt', '.xml', '.webmanifest',
  '.mp4', '.webm', '.mp3', '.wav'
]);

const COMPRESSIBLE_EXTS = new Set([
  '.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt', '.xml', '.webmanifest'
]);
const MAX_COMPRESSED_CACHE_ENTRIES = 120;
const compressedAssetCache = new Map();

function sendCompressedBuffer(req, res, buf, encoding) {
  if (encoding && buf.length >= 1024) {
    const compressed = compressBufferSync(buf, encoding);
    appendVaryAcceptEncoding(res);
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Length', compressed.length);
    if (req.method === 'HEAD') return res.end();
    return res.end(compressed);
  }
  res.setHeader('Content-Length', buf.length);
  if (req.method === 'HEAD') return res.end();
  return res.end(buf);
}

function isMissingStaticAssetRequest(pathname) {
  if (STATIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }
  const ext = path.extname(pathname).toLowerCase();
  return STATIC_ASSET_EXTENSIONS.has(ext);
}

const VERIFIED_FALLBACK_PORTRAIT = 'https://res.cloudinary.com/drbehqnnv/image/upload/v1796497360/dlkznkc2tzfhjyimtrcs.webp';

function isLegacyPortraitUrl(u) {
  return !u ||
    typeof u !== 'string' ||
    u.startsWith('data:image/') ||
    u === '/images/ayush-portrait-new.jpg' ||
    u === '/images/ayush-portrait-new.webp' ||
    u === '/images/ayush-hero-portrait.png' ||
    u === '/images/ayush-hero-portrait.webp' ||
    u === '/images/ayush-hero-portrait.jpg' ||
    u === '/uploads/portrait_transparent.png' ||
    u.includes('hero_cutout_1794562459704_847');
}

function buildCloudinaryPortraitSrcSet(url) {
  if (!url || !url.includes('res.cloudinary.com/') || !url.includes('/image/upload/')) return null;
  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);
  if (/^(w_|c_|f_|q_)/.test(rest.split('/')[0] || '')) return null;
  return `${prefix}w_360,c_limit,f_auto,q_auto:good/${rest} 360w, ${prefix}w_480,c_limit,f_auto,q_auto:good/${rest} 480w, ${prefix}w_640,c_limit,f_auto,q_auto:good/${rest} 640w, ${prefix}w_800,c_limit,f_auto,q_auto:good/${rest} 800w, ${url} 1200w`;
}

function injectHeroPortraitPreload(html, profile) {
  const candidate = !isLegacyPortraitUrl(profile?.portrait?.url)
    ? profile.portrait.url
    : (!isLegacyPortraitUrl(profile?.photoUrl) ? profile.photoUrl : VERIFIED_FALLBACK_PORTRAIT);
  if (!candidate || !html.includes('</head>')) return html;

  const srcSet = buildCloudinaryPortraitSrcSet(candidate);
  const tag = srcSet
    ? `<link rel="preload" as="image" href="${escapeHtml(candidate)}" imagesrcset="${escapeHtml(srcSet)}" imagesizes="(max-width: 640px) 272px, (max-width: 1000px) 340px, 540px" fetchpriority="high" />`
    : `<link rel="preload" as="image" href="${escapeHtml(candidate)}" fetchpriority="high" />`;
  return html.replace('</head>', () => `    ${tag}\n  </head>`);
}

function createPortfolioServer(customOptions = {}) {
  const envConfig = getEnvConfig();
  const config = { ...envConfig, ...customOptions };
  if (customOptions.dataDir) {
    analyticsService.configureDataDir(customOptions.dataDir);
  }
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
  const otpLimiter = new MemoryRateLimiter(config.otpWindowMs || config.loginWindowMs, config.otpMaxAttempts || config.loginMaxAttempts);
  const contactLimiter = new MemoryRateLimiter(config.contactWindowMs, config.contactMaxAttempts);
  const aiPublicLimiter = new MemoryRateLimiter(config.aiWindowMs, config.aiMaxAttempts);

  const controllers = {
    publicController: createPublicController({ store, contactLimiter, aiPublicLimiter, config }),
    authController: createAuthController({ store, config, loginLimiter, otpLimiter }),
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
      if (req.method === 'GET' || req.method === 'HEAD') {
        const indexHtmlPath = path.join(clientDistDir, 'index.html');

        if (fs.existsSync(clientDistDir)) {
          // Check for direct static file in dist with strict root confinement
          const resolvedDistDir = path.resolve(clientDistDir);
          const sanitizedRelative = path.normalize(pathname).replace(/^([/\\]+|\.\.[\/\\]+)/g, '');
          const potentialFilePath = path.resolve(resolvedDistDir, sanitizedRelative);

          const isConfinedFile =
            potentialFilePath.startsWith(resolvedDistDir + path.sep) &&
            fs.existsSync(potentialFilePath) &&
            fs.statSync(potentialFilePath).isFile();

          if (isConfinedFile) {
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

            const encoding = COMPRESSIBLE_EXTS.has(ext) ? pickResponseEncoding(req) : null;
            if (encoding) {
              const stat = fs.statSync(potentialFilePath);
              if (stat.size >= 1024 && stat.size <= 2 * 1024 * 1024) {
                if (isFingerprintedAsset) {
                  const cacheKey = `${potentialFilePath}:${encoding}`;
                  let compressed = compressedAssetCache.get(cacheKey);
                  if (!compressed) {
                    compressed = compressBufferSync(fs.readFileSync(potentialFilePath), encoding);
                    if (compressedAssetCache.size >= MAX_COMPRESSED_CACHE_ENTRIES) {
                      compressedAssetCache.clear();
                    }
                    compressedAssetCache.set(cacheKey, compressed);
                  }
                  appendVaryAcceptEncoding(res);
                  res.setHeader('Content-Encoding', encoding);
                  res.setHeader('Content-Length', compressed.length);
                  if (req.method === 'HEAD') return res.end();
                  return res.end(compressed);
                }
                appendVaryAcceptEncoding(res);
                res.setHeader('Content-Encoding', encoding);
                if (req.method === 'HEAD') return res.end();
                const compressor = encoding === 'br'
                  ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
                  : zlib.createGzip({ level: 6 });
                return fs.createReadStream(potentialFilePath).pipe(compressor).pipe(res);
              }
            }

            if (req.method === 'HEAD') return res.end();
            return fs.createReadStream(potentialFilePath).pipe(res);
          }

          // Never fall through to SPA index.html for missing static assets (PDFs, images, CSS/JS, etc.)
          if (isMissingStaticAssetRequest(pathname)) {
            return sendJson(res, 404, { error: `Static asset ${pathname} not found.` });
          }

          // SPA Fallback / Social Crawler Injection for routes
          if (fs.existsSync(indexHtmlPath)) {
            let html = fs.readFileSync(indexHtmlPath, 'utf8');
            const userAgent = req.headers['user-agent'] || '';
            const isCrawler = CRAWLER_REGEX.test(userAgent);

            if (isCrawler) {
              const liveSettings = typeof store.getPublicSettings === 'function' ? (store.getPublicSettings() || {}) : {};
              const canonicalBase = resolvePublicOrigin(req, liveSettings, config);
              html = buildCrawlerSeoHtml(html, {
                pathname,
                canonicalBase,
                store,
                publicSettings: liveSettings
              });
            } else if (pathname === '/') {
              const liveProfile = typeof store.getProfile === 'function' ? (store.getProfile() || {}) : {};
              html = injectHeroPortraitPreload(html, liveProfile);
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            const encoding = pickResponseEncoding(req);
            return sendCompressedBuffer(req, res, Buffer.from(html, 'utf8'), encoding);
          }
        }
      }

      return sendJson(res, 404, { error: `Route ${req.method} ${pathname} not found.` });
    } catch (err) {
      const status = err.statusCode || 500;
      if (status === 413 && !res.headersSent) {
        res.setHeader('Connection', 'close');
      }
      const safeMessage = status < 500 ? err.message : 'An unexpected server error occurred.';
      return sendJson(res, status, { error: safeMessage });
    }
  });

  return { server, store, config, loginLimiter, contactLimiter };
}

module.exports = { createPortfolioServer };
