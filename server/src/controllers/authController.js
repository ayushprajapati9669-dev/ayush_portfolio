const crypto = require('crypto');
const { readJsonBody, sendJson, getClientIp } = require('../utils/httpUtils');
const { sanitizeText } = require('../validators/portfolioValidators');
const { hashPassword, verifyPassword, createSignedToken, generateCsrfToken } = require('../services/cryptoService');
const { getAuthSession } = require('../middleware/authMiddleware');

function timingSafeKeyEquals(a, b) {
  const digestA = crypto.createHash('sha256').update(String(a || '')).digest();
  const digestB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(digestA, digestB);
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

function createAuthController({ store, config, loginLimiter }) {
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

    async resetPassword(req, res) {
      const configuredRecoveryKey = String(config.adminRecoveryKey || '').trim();
      if (configuredRecoveryKey.length < 16) {
        return sendJson(res, 503, {
          error: 'Web password recovery is disabled. Set a strong ADMIN_RECOVERY_KEY on the server or run `npm run setup:admin`.'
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
      const usernameOrEmail = sanitizeText(body?.username || body?.email || body?.usernameOrEmail, 100);
      const recoveryKey = typeof body?.recoveryKey === 'string' ? body.recoveryKey.trim() : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      if (!usernameOrEmail) {
        return sendJson(res, 400, { error: 'Admin username or registered email is required.' });
      }
      if (!recoveryKey) {
        return sendJson(res, 400, { error: 'Master recovery key is required.' });
      }
      if (!newPassword || newPassword.length < 10) {
        return sendJson(res, 400, { error: 'New password must be at least 10 characters long.' });
      }

      const isMatch = timingSafeKeyEquals(recoveryKey, configuredRecoveryKey);
      const adminUser = store.findAdminByUsername(usernameOrEmail);
      if (!isMatch || !adminUser) {
        return sendJson(res, 403, { error: 'Invalid recovery credentials.' });
      }

      try {
        await persistAdminPasswordChange({ store, adminUser, newPassword });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }

      loginLimiter.resetKey(clientIp);
      return sendJson(res, 200, {
        ok: true,
        message: 'Password reset successfully. You can now sign in with your new password.'
      });
    },

    session(req, res) {
      const session = getAuthSession(req, config);
      if (!session) {
        return sendJson(res, 200, { authenticated: false, adminConfigured: store.hasAnyAdmin() });
      }
      return sendJson(res, 200, {
        authenticated: true,
        user: { username: session.sub, role: session.role },
        csrfToken: session.csrfToken,
        adminConfigured: true
      });
    }
  };
}

module.exports = { createAuthController };
