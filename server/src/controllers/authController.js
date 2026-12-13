const crypto = require('crypto');
const { readJsonBody, sendJson, getClientIp } = require('../utils/httpUtils');
const { sanitizeText } = require('../validators/portfolioValidators');
const { hashPassword, verifyPassword, createSignedToken, generateCsrfToken } = require('../services/cryptoService');
const { getAuthSession } = require('../middleware/authMiddleware');
const {
  resolveOwnerEmail,
  resolveEmailProvider,
  sendEmail,
  buildOtpEmailTemplate
} = require('../services/emailService');

const OTP_TTL_MS = 10 * 60 * 1000;
const DEFAULT_OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function timingSafeDigestEquals(a, b) {
  const bufA = Buffer.isBuffer(a) ? a : Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.isBuffer(b) ? b : Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashOtpCode(secret, usernameKey, otpCode) {
  return crypto
    .createHmac('sha256', String(secret || 'otp-fallback-secret'))
    .update(`${String(usernameKey || '').toLowerCase()}:${String(otpCode || '').trim()}`)
    .digest();
}

function findTargetAdminUser(store, usernameOrEmail, ownerEmail = '') {
  const clean = sanitizeText(usernameOrEmail, 120);
  if (!clean) return null;
  const direct = store.findAdminByUsername(clean);
  if (direct) return direct;

  const lower = clean.toLowerCase();
  const users = Array.isArray(store.state?.users) ? store.state.users : [];
  const byEmail = users.find((u) => u?.email && String(u.email).trim().toLowerCase() === lower);
  if (byEmail) return byEmail;

  if (ownerEmail && lower === ownerEmail.toLowerCase() && users.length > 0) {
    return users[0];
  }
  return null;
}

async function persistAdminPasswordChange({ store, adminUser, newPassword }) {
  const previousHash = adminUser.passwordHash;
  const newHash = hashPassword(newPassword);
  store.upsertAdminUser(adminUser.username, newHash);

  try {
    const mongoose = require('mongoose');
    if (mongoose.connection?.readyState === 1) {
      const User = require('../models/User');
      if (User) {
        await User.updateOne(
          { username: adminUser.username },
          {
            $set: {
              username: adminUser.username,
              passwordHash: newHash,
              role: adminUser.role || 'admin',
              updatedAt: new Date().toISOString()
            }
          },
          { upsert: true }
        );
      }
    }
    if (typeof store.flushMongo === 'function') {
      await store.flushMongo();
    }
  } catch (persistErr) {
    store.upsertAdminUser(adminUser.username, previousHash);
    if (typeof store.flushMongo === 'function') {
      await store.flushMongo().catch(() => {});
    }
    const err = new Error('Failed to persist updated password to database.');
    err.statusCode = 500;
    err.cause = persistErr;
    throw err;
  }
}

function createAuthController({ store, config, loginLimiter, otpLimiter }) {
  const otpChallenges = new Map();
  const effectiveOtpLimiter = otpLimiter || loginLimiter;
  const resendCooldownMs = Number.isFinite(Number(config.otpResendCooldownMs))
    ? Math.max(0, Number(config.otpResendCooldownMs))
    : DEFAULT_OTP_RESEND_COOLDOWN_MS;

  function pruneExpiredChallenges(now = Date.now()) {
    for (const [key, entry] of otpChallenges.entries()) {
      if (!entry || now > entry.expiresAt) {
        otpChallenges.delete(key);
      }
    }
  }

  return {
    async login(req, res) {
      const clientIp = getClientIp(req, config);
      const limitCheck = loginLimiter.check(clientIp);
      if (!limitCheck.allowed) {
        return sendJson(res, 429, {
          error: 'Too many login attempts. Please wait before trying again.'
        });
      }
      if (!store.hasAnyAdmin()) {
        return sendJson(res, 503, {
          error: 'No administrator account has been bootstrapped yet. Run `npm run setup:admin` in the terminal first.'
        });
      }
      const body = await readJsonBody(req);
      const username = sanitizeText(body?.username, 80);
      const password = typeof body?.password === 'string' ? body.password : '';
      const adminUser = store.findAdminByUsername(username);
      if (!adminUser || !verifyPassword(password, adminUser.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      store.recordAdminLogin(adminUser.username);
      loginLimiter.resetKey(clientIp);
      const csrfToken = generateCsrfToken();
      const sessionPayload = {
        sub: adminUser.username,
        role: 'admin',
        csrfToken,
        exp: Date.now() + config.sessionTtlMs
      };
      const signedSession = createSignedToken(sessionPayload, config.sessionSecret);
      const cookieFlags = [
        `argon_session=${encodeURIComponent(signedSession)}`,
        'HttpOnly',
        'Path=/',
        `SameSite=${config.cookieSameSite}`,
        `Max-Age=${Math.floor(config.sessionTtlMs / 1000)}`
      ];
      if (config.cookieSecure) cookieFlags.push('Secure');
      res.setHeader('Set-Cookie', cookieFlags.join('; '));
      return sendJson(res, 200, {
        authenticated: true,
        user: { username: adminUser.username, role: 'admin' },
        csrfToken,
        token: signedSession
      });
    },

    logout(req, res) {
      const clearFlags = [
        'argon_session=',
        'HttpOnly',
        'Path=/',
        `SameSite=${config.cookieSameSite}`,
        'Max-Age=0'
      ];
      if (config.cookieSecure) clearFlags.push('Secure');
      res.setHeader('Set-Cookie', clearFlags.join('; '));
      return sendJson(res, 200, { authenticated: false, message: 'Logged out.' });
    },

    async changePassword(req, res) {
      const session = getAuthSession(req, config);
      const csrfToken = req.headers['x-csrf-token'];
      if (!session || session.role !== 'admin') {
        return sendJson(res, 401, { error: 'Authentication required.' });
      }
      if (!csrfToken || csrfToken !== session.csrfToken) {
        return sendJson(res, 403, { error: 'Invalid or missing CSRF token.' });
      }
      const body = await readJsonBody(req);
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      const adminUser = store.findAdminByUsername(session.sub);
      if (!adminUser || !verifyPassword(currentPassword, adminUser.passwordHash)) {
        return sendJson(res, 401, { error: 'Current password is incorrect.' });
      }
      try {
        await persistAdminPasswordChange({ store, adminUser, newPassword });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
      return sendJson(res, 200, { updated: true });
    },

    async requestPasswordResetOtp(req, res) {
      const provider = resolveEmailProvider(config);
      const ownerEmail = resolveOwnerEmail(config, store);
      if (!provider || !ownerEmail) {
        return sendJson(res, 503, {
          error: 'Email OTP recovery is not configured on this server. Configure BREVO_API_KEY, SMTP credentials, or RESEND_API_KEY along with ADMIN_EMAIL (or run `npm run setup:admin`).'
        });
      }

      const clientIp = getClientIp(req, config);
      const limitCheck = effectiveOtpLimiter.check(clientIp);
      if (!limitCheck.allowed) {
        return sendJson(res, 429, {
          error: 'Too many OTP requests from this address. Please wait before trying again.'
        });
      }

      const body = await readJsonBody(req);
      const usernameOrEmail = sanitizeText(body?.username || body?.email || body?.usernameOrEmail, 120);
      if (!usernameOrEmail) {
        return sendJson(res, 400, { error: 'Admin username or registered email is required.' });
      }

      const now = Date.now();
      pruneExpiredChallenges(now);

      const adminUser = findTargetAdminUser(store, usernameOrEmail, ownerEmail);
      if (!adminUser) {
        return sendJson(res, 200, {
          ok: true,
          message: 'If a matching administrator account exists, a 6-digit verification code has been sent to the registered administrator email.',
          expiresInMinutes: 10,
          cooldownSeconds: Math.ceil(resendCooldownMs / 1000)
        });
      }

      const challengeKey = adminUser.username.toLowerCase();
      const existingChallenge = otpChallenges.get(challengeKey);
      if (existingChallenge && resendCooldownMs > 0 && now - existingChallenge.createdAt < resendCooldownMs) {
        const waitSeconds = Math.max(1, Math.ceil((resendCooldownMs - (now - existingChallenge.createdAt)) / 1000));
        return sendJson(res, 429, {
          error: `Please wait ${waitSeconds} seconds before requesting another OTP.`,
          retryAfterSeconds: waitSeconds
        });
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const challengeEntry = {
        username: adminUser.username,
        otpHash: hashOtpCode(config.sessionSecret, challengeKey, otpCode),
        createdAt: now,
        expiresAt: now + OTP_TTL_MS,
        attempts: 0
      };
      otpChallenges.set(challengeKey, challengeEntry);

      const profile = store.getProfile() || {};
      const settings = store.getSettings() || {};
      const brandName = sanitizeText(
        profile.displayName || profile.name || settings.siteName || 'Ayush Prajapati Portfolio',
        100
      );
      const template = buildOtpEmailTemplate({
        otpCode,
        username: adminUser.username,
        expiresMinutes: 10,
        brandName
      });

      try {
        await sendEmail(
          {
            to: ownerEmail,
            toName: brandName,
            subject: template.subject,
            text: template.text,
            html: template.html
          },
          { config, store }
        );
      } catch (err) {
        otpChallenges.delete(challengeKey);
        return sendJson(res, err?.statusCode || 502, {
          error: err?.message || 'Failed to send verification OTP email.'
        });
      }

      return sendJson(res, 200, {
        ok: true,
        message: 'If a matching administrator account exists, a 6-digit verification code has been sent to the registered administrator email.',
        expiresInMinutes: 10,
        cooldownSeconds: Math.ceil(resendCooldownMs / 1000)
      });
    },

    async verifyPasswordResetOtp(req, res) {
      const provider = resolveEmailProvider(config);
      const ownerEmail = resolveOwnerEmail(config, store);
      if (!provider || !ownerEmail) {
        return sendJson(res, 503, {
          error: 'Email OTP recovery is not configured on this server. Configure BREVO_API_KEY, SMTP credentials, or RESEND_API_KEY along with ADMIN_EMAIL.'
        });
      }

      const clientIp = getClientIp(req, config);
      const limitCheck = loginLimiter.check(clientIp);
      if (!limitCheck.allowed) {
        return sendJson(res, 429, {
          error: 'Too many recovery attempts. Please wait before trying again.'
        });
      }

      const body = await readJsonBody(req);
      const usernameOrEmail = sanitizeText(body?.username || body?.email || body?.usernameOrEmail, 120);
      const otpCode = String(body?.otp || body?.code || '').trim();
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      if (!usernameOrEmail) {
        return sendJson(res, 400, { error: 'Admin username or registered email is required.' });
      }
      if (!/^\d{6}$/.test(otpCode)) {
        return sendJson(res, 400, { error: 'A valid 6-digit OTP verification code is required.' });
      }
      if (!newPassword || newPassword.length < 10) {
        return sendJson(res, 400, { error: 'New password must be at least 10 characters long.' });
      }

      const now = Date.now();
      pruneExpiredChallenges(now);

      const adminUser = findTargetAdminUser(store, usernameOrEmail, ownerEmail);
      const challengeKey = adminUser ? adminUser.username.toLowerCase() : '';
      const challenge = challengeKey ? otpChallenges.get(challengeKey) : null;

      if (!adminUser || !challenge) {
        return sendJson(res, 403, { error: 'Invalid or expired OTP code. Please request a new verification code.' });
      }
      if (now > challenge.expiresAt) {
        otpChallenges.delete(challengeKey);
        return sendJson(res, 403, { error: 'Verification code has expired. Please request a new OTP.' });
      }
      if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
        otpChallenges.delete(challengeKey);
        return sendJson(res, 429, { error: 'Too many invalid OTP attempts. Please request a new OTP.' });
      }

      const submittedHash = hashOtpCode(config.sessionSecret, challengeKey, otpCode);
      if (!timingSafeDigestEquals(submittedHash, challenge.otpHash)) {
        challenge.attempts += 1;
        if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
          otpChallenges.delete(challengeKey);
          return sendJson(res, 429, { error: 'Too many invalid OTP attempts. Please request a new OTP.' });
        }
        return sendJson(res, 403, {
          error: `Invalid verification code. ${MAX_OTP_ATTEMPTS - challenge.attempts} attempt(s) remaining.`
        });
      }

      otpChallenges.delete(challengeKey);
      try {
        await persistAdminPasswordChange({ store, adminUser, newPassword });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }

      loginLimiter.resetKey(clientIp);
      effectiveOtpLimiter.resetKey(clientIp);
      return sendJson(res, 200, {
        ok: true,
        message: 'Password reset successfully. You can now sign in with your new password.'
      });
    },

    session(req, res) {
      const emailRecoveryEnabled = Boolean(resolveEmailProvider(config) && resolveOwnerEmail(config, store));
      const session = getAuthSession(req, config);
      if (!session) {
        return sendJson(res, 200, {
          authenticated: false,
          adminConfigured: store.hasAnyAdmin(),
          emailRecoveryEnabled
        });
      }
      return sendJson(res, 200, {
        authenticated: true,
        user: { username: session.sub, role: session.role },
        csrfToken: session.csrfToken,
        adminConfigured: true,
        emailRecoveryEnabled
      });
    }
  };
}

module.exports = { createAuthController };
