const {
  Project,
  Certificate,
  SkillCategory,
  Message,
  Profile,
  Setting,
  Resume,
  User,
  Analytics,
  Media,
  PortfolioState
} = require('../models');
const {
  stripObsoleteProfileFields,
  stripObsoleteUiLabels,
  stripObsoleteSettingsCopy,
  normalizeDecommissionedAssets
} = require('../repositories/portfolioRepository');
const { sanitizeParticleSlides } = require('../validators/portfolioValidators');
const analyticsService = require('../services/analyticsService');

let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (_err) {
  mongoose = null;
}

function stripMongoInternalFields(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const copy = { ...doc };
  delete copy._id;
  delete copy.__v;
  return copy;
}

async function bulkSyncCollection(Model, items, idKey = 'id', { uniqueField = null } = {}) {
  if (!Model || !Array.isArray(items)) return;
  const validItems = items.filter((item) => item && item[idKey]);
  const currentIds = validItems.map((item) => item[idKey]);

  // 1. Delete removed records BEFORE upserts so unique indexes (like slug) are freed first
  await Model.deleteMany({ [idKey]: { $nin: currentIds } });

  if (validItems.length === 0) return;

  // 2. Prevent E11000 unique-field collisions when items swap or reuse unique field values (e.g., Project.slug)
  if (uniqueField) {
    const incomingUniqueValues = validItems
      .map((item) => item[uniqueField])
      .filter((val) => typeof val === 'string' && val.length > 0);

    if (incomingUniqueValues.length > 0) {
      const existingDocs = await Model.find(
        {
          $or: [
            { [idKey]: { $in: currentIds } },
            { [uniqueField]: { $in: incomingUniqueValues } }
          ]
        },
        { [idKey]: 1, [uniqueField]: 1 }
      ).lean();

      const incomingById = new Map(validItems.map((item) => [item[idKey], item[uniqueField]]));
      const conflictIds = [];

      for (const existing of existingDocs) {
        const existingVal = existing[uniqueField];
        if (!existingVal) continue;
        // Another record (or a record changing its slug) currently holds a slug that will be assigned in this batch
        const holderIncomingVal = incomingById.get(existing[idKey]);
        if (incomingUniqueValues.includes(existingVal) && holderIncomingVal !== existingVal) {
          conflictIds.push(existing[idKey]);
        }
      }

      if (conflictIds.length > 0) {
        await Model.updateMany(
          { [idKey]: { $in: conflictIds } },
          { $unset: { [uniqueField]: 1 } }
        );
      }
    }
  }

  const ops = validItems.map((item) => {
    const copy = stripMongoInternalFields(item);
    return {
      updateOne: {
        filter: { [idKey]: item[idKey] },
        update: { $set: copy },
        upsert: true
      }
    };
  });
  await Model.bulkWrite(ops, { ordered: false });
}

/**
 * Persist store state changes to MongoDB Atlas collections.
 * High-performance atomic bulk writes directly to MongoDB database.
 */
async function syncStoreToMongoCollections(state) {
  if (!mongoose || mongoose.connection.readyState !== 1) return;

  try {
    // 1-5. Bulk write relational collections in parallel
    const hydratedCollections = {
      projects: true,
      certificates: true,
      skills: true,
      messages: true,
      resumes: true,
      media: true
    };
    await Promise.all([
      bulkSyncCollection(Project, state.projects || [], 'id', { uniqueField: 'slug' }),
      bulkSyncCollection(Certificate, state.certificates || []),
      bulkSyncCollection(SkillCategory, state.skills || []),
      bulkSyncCollection(Message, state.messages || []),
      bulkSyncCollection(Resume, state.resumes || []),
      bulkSyncCollection(Media, state.media || [])
    ]);

    // 5. Admin Users collection
    if (Array.isArray(state.users) && state.users.length > 0) {
      const userOps = state.users.map(u => {
        const copy = { ...u };
        delete copy._id;
        delete copy.__v;
        return {
          updateOne: {
            filter: { username: u.username },
            update: { $set: copy },
            upsert: true
          }
        };
      });
      await User.bulkWrite(userOps, { ordered: false });
    }

    // 6. Profiles singleton
    if (state.profile) {
      const copy = JSON.parse(JSON.stringify(state.profile));
      delete copy._id;
      delete copy.__v;
      stripObsoleteProfileFields(copy);
      await Profile.findOneAndUpdate(
        {},
        {
          $set: copy,
          $unset: {
            footerTagline: '',
            headerSubtitle: '',
            heroDescription: ''
          }
        },
        { upsert: true, new: true }
      );
    }

    // 7. Settings singleton (includes theme, trash, mediaLibrary, templates, logs, hydration marker)
    if (state.settings || state.uiLabels) {
      const copy = {
        ...(state.settings || {}),
        uiLabels: { ...(state.uiLabels || {}) },
        hydratedCollections
      };
      delete copy._id;
      delete copy.__v;
      stripObsoleteSettingsCopy(copy);
      stripObsoleteUiLabels(copy.uiLabels);
      await Setting.findOneAndUpdate(
        {},
        { $set: copy },
        { upsert: true, new: true, strict: false }
      );
    }

    // 9. Legacy singleton update (for backward compatibility)
    if (PortfolioState) {
      await PortfolioState.findOneAndUpdate(
        { singletonKey: 'main_portfolio' },
        {
          $set: {
            profile: state.profile,
            projects: state.projects || [],
            skills: state.skills || [],
            certificates: state.certificates || [],
            resumes: state.resumes || [],
            media: state.media || [],
            messages: state.messages || [],
            settings: state.settings || {},
            uiLabels: state.uiLabels || {},
            hydratedCollections,
            adminConfig: {
              username: state.users?.[0]?.username || 'ayushprajapati9669@gmail.com',
              passwordHash: state.users?.[0]?.passwordHash || ''
            }
          }
        },
        { upsert: true }
      );
    }
  } catch (err) {
    console.warn('[Argon Portfolio Server] [MongoDB Sync Warning]:', err.message);
  }
}

/**
 * Connect to MongoDB Atlas.
 * Loads existing live data FROM database collections into the store.
 */
async function connectMongoDB(mongoUri, store, options = {}) {
  const allowFallback =
    options.allowFileFallback !== undefined
      ? Boolean(options.allowFileFallback)
      : String(process.env.ALLOW_FILE_DB_FALLBACK || 'true').toLowerCase() === 'true';

  if (!mongoose) {
    if (!allowFallback) {
      throw new Error('Mongoose driver is unavailable while ALLOW_FILE_DB_FALLBACK=false.');
    }
    console.log('[Argon Portfolio Server] Mongoose is not available. Using local JSON store.');
    return null;
  }

  const uri = mongoUri !== undefined ? mongoUri : process.env.MONGODB_URI;
  if (!uri) {
    if (!allowFallback) {
      throw new Error('MONGODB_URI is required when ALLOW_FILE_DB_FALLBACK=false.');
    }
    console.log('[Argon Portfolio Server] No MONGODB_URI configured. Using local JSON store.');
    return null;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: options.serverSelectionTimeoutMS || 15000
    });

    console.log('[Argon Portfolio Server] [MongoDB] Successfully connected to database.');
    await analyticsService.initMongoSync();
    if (store) {
      store.mode = 'mongodb-connected';

      try {
        // Load live collections from MongoDB
        const [
          existingProjects,
          existingCerts,
          existingMessages,
          existingProfile,
          existingSkills,
          existingResumes,
          existingMedia,
          existingSettings,
          legacySingleton,
          existingUsers
        ] = await Promise.all([
          Project.find({}).lean(),
          Certificate.find({}).lean(),
          Message.find({}).lean(),
          Profile.findOne({}).lean(),
          SkillCategory.find({}).lean(),
          Resume.find({}).lean(),
          Media ? Media.find({}).lean() : Promise.resolve([]),
          Setting.findOne({}).lean(),
          PortfolioState ? PortfolioState.findOne({ singletonKey: 'main_portfolio' }).lean() : Promise.resolve(null),
          User.find({}).lean()
        ]);

        const hydratedFlags =
          (existingSettings?.hydratedCollections && typeof existingSettings.hydratedCollections === 'object'
            ? existingSettings.hydratedCollections
            : null) ||
          (legacySingleton?.hydratedCollections && typeof legacySingleton.hydratedCollections === 'object'
            ? legacySingleton.hydratedCollections
            : null) ||
          {};

        // Distinguish a brand-new empty DB from an initialized DB where a collection was intentionally emptied
        const isDatabaseInitialized = Boolean(
          existingProfile ||
          existingSettings ||
          legacySingleton ||
          (existingUsers && existingUsers.length > 0) ||
          (existingProjects && existingProjects.length > 0) ||
          (existingCerts && existingCerts.length > 0) ||
          (existingMessages && existingMessages.length > 0) ||
          (existingSkills && existingSkills.length > 0) ||
          (existingResumes && existingResumes.length > 0) ||
          (existingMedia && existingMedia.length > 0)
        );

        let needSync = false;

        if (isDatabaseInitialized) {
          store.state.projects = (existingProjects || []).map(stripMongoInternalFields);
          store.state.certificates = (existingCerts || []).map(stripMongoInternalFields);
          store.state.messages = (existingMessages || []).map(stripMongoInternalFields);
          store.state.skills = (existingSkills || []).map(stripMongoInternalFields);
          store.state.resumes = (existingResumes || []).map(stripMongoInternalFields);

          if ((existingMedia && existingMedia.length > 0) || hydratedFlags.media === true) {
            store.state.media = (existingMedia || []).map(stripMongoInternalFields);
          } else if (Array.isArray(store.state.media) && store.state.media.length > 0) {
            // First-time migration to Media collection without losing existing JSON media items
            needSync = true;
          } else {
            store.state.media = [];
          }
        } else {
          // Brand-new empty MongoDB instance: seed from initial store state
          needSync = true;
        }

        if (existingProfile) {
          store.state.profile = stripMongoInternalFields(existingProfile);
        }

        if (existingSettings) {
          const copy = stripMongoInternalFields(existingSettings);
          delete copy.hydratedCollections;
          if (copy.uiLabels && typeof copy.uiLabels === 'object') {
            store.state.uiLabels = { ...(store.state.uiLabels || {}), ...copy.uiLabels };
            delete copy.uiLabels;
          }
          store.state.settings = { ...(store.state.settings || {}), ...copy };
        }

        if (legacySingleton?.uiLabels && typeof legacySingleton.uiLabels === 'object') {
          store.state.uiLabels = { ...(store.state.uiLabels || {}), ...legacySingleton.uiLabels };
        }

        if (existingUsers && existingUsers.length > 0) {
          store.state.users = existingUsers.map(stripMongoInternalFields);
        }

        // Convert any inline base64 strings from MongoDB projects into /uploads/ assets instead of overwriting user uploads
        if (Array.isArray(store.state.projects)) {
          store.state.projects.forEach(p => {
            if (p.thumbnailUrl && p.thumbnailUrl.startsWith('data:image')) {
              p.thumbnailUrl = store._saveBase64ToUploads(p.thumbnailUrl, 'project_thumb');
              needSync = true;
            }
          });
        }
        // Convert any inline base64 strings from MongoDB certificates into /uploads/ assets
        if (Array.isArray(store.state.certificates)) {
          store.state.certificates.forEach(c => {
            if (c.imageUrl && c.imageUrl.startsWith('data:image')) {
              c.imageUrl = store._saveBase64ToUploads(c.imageUrl, 'cert_img');
              needSync = true;
            }
          });
        }
        if (normalizeDecommissionedAssets(store.state)) {
          needSync = true;
        }
        if (store.state.profile) {
          if (stripObsoleteProfileFields(store.state.profile)) {
            needSync = true;
          }
          if (typeof store.state.profile.resumeUrl === 'string' && store.state.profile.resumeUrl.startsWith('data:application/pdf')) {
            store.state.profile.resumeUrl = store._saveBase64ToUploads(store.state.profile.resumeUrl, 'resume');
            needSync = true;
          }
          const normalizedSlides = sanitizeParticleSlides(store.state.profile.particleSlides, { fallbackToDefault: true }).slides;
          if (JSON.stringify(store.state.profile.particleSlides) !== JSON.stringify(normalizedSlides)) {
            store.state.profile.particleSlides = normalizedSlides;
            needSync = true;
          }
          if (typeof store._normalizeLearningJourney === 'function' && Array.isArray(store.state.profile.learningJourney)) {
            const normalizedJourney = store._normalizeLearningJourney(store.state.profile.learningJourney);
            if (normalizedJourney.mutated) {
              store.state.profile.learningJourney = normalizedJourney.list;
              needSync = true;
            }
          }
        }
        if (store.state.uiLabels && stripObsoleteUiLabels(store.state.uiLabels)) {
          needSync = true;
        }
        if (store.state.settings && stripObsoleteSettingsCopy(store.state.settings)) {
          needSync = true;
        }
        if (needSync) {
          await syncStoreToMongoCollections(store.state);
        }

        // Serialize Mongo persistence calls cleanly so overlapping mutations never race
        let mongoSyncQueue = Promise.resolve();
        store.onPersistMongo = (state) => {
          const snapshot = state;
          mongoSyncQueue = mongoSyncQueue
            .catch(() => {})
            .then(() => syncStoreToMongoCollections(snapshot));
          return mongoSyncQueue;
        };

        // Save loaded state locally
        store._persist();
      } catch (syncErr) {
        console.warn('[Argon Portfolio Server] [MongoDB] Initial load warning:', syncErr.message);
      }
    }

    return mongoose.connection;
  } catch (err) {
    if (!allowFallback) {
      console.error(`[Argon Portfolio Server] [MongoDB] Fatal connection error (${err.message}). File fallback disabled (ALLOW_FILE_DB_FALLBACK=false).`);
      throw err;
    }
    console.warn(`[Argon Portfolio Server] [MongoDB] Connection warning (${err.message}). Falling back to local JSON document store.`);
    if (store) {
      store.mode = 'json-document-store';
    }
    return null;
  }
}

module.exports = {
  connectMongoDB,
  syncStoreToMongoCollections,
  bulkSyncCollection
};
