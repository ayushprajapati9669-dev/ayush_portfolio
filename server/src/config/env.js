const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function loadDotEnvFile() {
  const rootEnv = path.join(__dirname, '../../../.env');
  const serverEnv = path.join(__dirname, '../../.env');
  try {
    const dotenv = require('dotenv');
    if (fs.existsSync(serverEnv)) {
      dotenv.config({ path: serverEnv });
    }
    if (fs.existsSync(rootEnv)) {
      dotenv.config({ path: rootEnv });
    }
  } catch (_e) {
    // Native fallback loader
    for (const p of [serverEnv, rootEnv]) {
      if (fs.existsSync(p)) {
        const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx > 0) {
            const key = trimmed.slice(0, eqIdx).trim();
            const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
            if (!process.env[key]) process.env[key] = val;
          }
        }
      }
    }
  }
}

loadDotEnvFile();

function normalizeSameSite(rawValue) {
  const cleaned = String(rawValue || 'Strict').trim().toLowerCase();
  if (cleaned === 'none') return 'None';
  if (cleaned === 'lax') return 'Lax';
  return 'Strict';
}

function getEnvConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const rawSessionSecret = (process.env.SESSION_SECRET || process.env.JWT_SECRET || '').trim();
  const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAMESITE);
  const hasExplicitCookieSecure = process.env.COOKIE_SECURE !== undefined && process.env.COOKIE_SECURE !== '';
  const cookieSecure = hasExplicitCookieSecure
    ? process.env.COOKIE_SECURE.toLowerCase() === 'true'
    : (nodeEnv === 'production' || cookieSameSite === 'None');
  if (cookieSameSite === 'None' && !cookieSecure) {
    console.warn('[env] COOKIE_SAMESITE=None requires HTTPS (COOKIE_SECURE=true) in modern browsers.');
  }
  const hasExplicitTrustProxy = process.env.TRUST_PROXY !== undefined && process.env.TRUST_PROXY !== '';
  const trustProxy = hasExplicitTrustProxy
    ? process.env.TRUST_PROXY.toLowerCase() === 'true'
    : nodeEnv === 'production';

  const parsedPort = parseInt(process.env.PORT || '5000', 10);
  const safePort = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort !== 6000 ? parsedPort : 5000;
  if (parsedPort === 6000) {
    console.warn('[env] PORT=6000 is an unsafe X11 port blocked by browsers and fetch; falling back to PORT=5000.');
  }

  const parsedMaxUploadBytes = parseInt(process.env.MAX_UPLOAD_BYTES || '5242880', 10);
  const maxUploadBytes = Number.isFinite(parsedMaxUploadBytes) && parsedMaxUploadBytes > 0
    ? parsedMaxUploadBytes
    : 5242880;
  // Accommodate base64 expansion (~4/3x binary) plus JSON envelope fields
  const maxJsonBodyBytes = Math.max(1024 * 1024, Math.ceil((maxUploadBytes * 4) / 3) + 256 * 1024);

  const smtpUser = (process.env.SMTP_USER || '').trim();
  const rawSmtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpHost = rawSmtpHost || (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
  const parsedSmtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
  const smtpPort = Number.isFinite(parsedSmtpPort) && parsedSmtpPort > 0 ? parsedSmtpPort : 587;
  const hasExplicitSmtpSecure = process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== '';
  const smtpSecure = hasExplicitSmtpSecure
    ? process.env.SMTP_SECURE.toLowerCase() === 'true'
    : smtpPort === 465;

  return {
    nodeEnv,
    port: safePort,
    clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5174',
    publicSiteUrl: (process.env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, ''),
    mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ayush_portfolio',
    allowFileFallback: (process.env.ALLOW_FILE_DB_FALLBACK || 'true').toLowerCase() === 'true',
    allowLocalUploadFallback: (process.env.ALLOW_LOCAL_UPLOAD_FALLBACK || '').toLowerCase() === 'true',
    sessionSecretExplicit: rawSessionSecret.length >= 16,
    sessionSecret: rawSessionSecret || crypto.randomBytes(32).toString('hex'),
    trustProxy,
    cookieSecure,
    cookieSameSite,
    sessionTtlMs: parseInt(process.env.SESSION_TTL_HOURS || '12', 10) * 3600 * 1000,
    loginWindowMs: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || '900000', 10),
    loginMaxAttempts: parseInt(process.env.LOGIN_RATE_LIMIT_MAX || '5', 10),
    otpWindowMs: parseInt(process.env.OTP_RATE_LIMIT_WINDOW_MS || '900000', 10),
    otpMaxAttempts: parseInt(process.env.OTP_RATE_LIMIT_MAX || '5', 10),
    contactWindowMs: parseInt(process.env.CONTACT_RATE_LIMIT_WINDOW_MS || '3600000', 10),
    contactMaxAttempts: parseInt(process.env.CONTACT_RATE_LIMIT_MAX || '5', 10),
    maxUploadBytes,
    maxJsonBodyBytes,
    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
    adminEmail: (process.env.ADMIN_EMAIL || '').trim(),
    emailProvider: (process.env.EMAIL_PROVIDER || 'auto').trim().toLowerCase(),
    mailFrom: (process.env.MAIL_FROM || '').trim(),
    mailFromName: (process.env.MAIL_FROM_NAME || '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass: (process.env.SMTP_PASS || '').trim(),
    dataDir: process.env.DATA_DIR || path.join(__dirname, '../../data'),
    uploadsDir: process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads'),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    aiWindowMs: parseInt(process.env.AI_RATE_LIMIT_WINDOW_MS || '900000', 10),
    aiMaxAttempts: parseInt(process.env.AI_RATE_LIMIT_MAX || '25', 10)
  };
}

module.exports = { getEnvConfig, loadDotEnvFile };
