#!/usr/bin/env node
/**
 * Secure Admin Bootstrap Script
 * Usage:
 *   ADMIN_USERNAME=ayush ADMIN_PASSWORD="YourStrongPassword123!" node server/scripts/setup-admin.js
 * Or pass as CLI flags:
 *   node server/scripts/setup-admin.js --username ayush --password "YourStrongPassword123!"
 *
 * Security policy: Refuses to create a hardcoded or weak password (< 10 chars).
 */
const path = require('path');
const mongoose = require('mongoose');
const { getEnvConfig } = require('../src/config/env');
const { PortfolioDataStore } = require('../src/repositories/portfolioRepository');
const { hashPassword } = require('../src/services/cryptoService');
const { User, PortfolioState } = require('../src/models');

function parseArgs() {
  const args = process.argv.slice(2);
  let username = process.env.ADMIN_USERNAME || '';
  let password = process.env.ADMIN_PASSWORD || '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--username' && args[i + 1]) username = args[++i];
    if (args[i] === '--password' && args[i + 1]) password = args[++i];
  }
  return { username: username.trim(), password };
}

async function main() {
  const { username, password } = parseArgs();
  if (!username || username.length < 3) {
    console.error('Error: ADMIN_USERNAME (or --username) of at least 3 characters is required.');
    process.exit(1);
  }
  if (!password || password.length < 10) {
    console.error('Error: ADMIN_PASSWORD (or --password) of at least 10 characters is required. No default password is created.');
    process.exit(1);
  }
  const config = getEnvConfig();
  const store = new PortfolioDataStore(path.join(config.dataDir, 'portfolio.json'));
  const passwordHash = hashPassword(password);
  const result = store.upsertAdminUser(username, passwordHash);
  const storedUser = store.findAdminByUsername(result.username);
  console.log(`Admin account "${result.username}" configured in local store with scrypt password hashing.`);

  const rawUri = String(config.mongoUri || '').trim();
  const hasCustomMongoUri = Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
  if (rawUri && (hasCustomMongoUri || !config.allowFileFallback)) {
    try {
      await mongoose.connect(rawUri, { serverSelectionTimeoutMS: 8000 });
      await User.updateOne(
        { username: storedUser.username },
        {
          $set: {
            id: storedUser.id,
            username: storedUser.username,
            passwordHash,
            role: storedUser.role || 'admin',
            updatedAt: new Date().toISOString()
          }
        },
        { upsert: true }
      );
      if (PortfolioState) {
        await PortfolioState.updateMany(
          { singletonKey: 'main_portfolio' },
          {
            $set: {
              'adminConfig.username': storedUser.username,
              'adminConfig.passwordHash': passwordHash
            }
          }
        );
      }
      console.log(`Admin account "${storedUser.username}" synchronized to MongoDB users collection.`);
    } catch (err) {
      if (!config.allowFileFallback) {
        console.error('Error synchronizing admin user to MongoDB:', err.message);
        process.exitCode = 1;
      } else {
        console.warn('Notice: MongoDB unavailable during setup:admin; local JSON updated only:', err.message);
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect().catch(() => {});
      }
    }
  }
}

main().catch((err) => {
  console.error('Failed to configure admin account:', err.message || err);
  process.exit(1);
});
