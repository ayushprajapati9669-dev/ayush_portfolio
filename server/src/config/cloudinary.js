const path = require('path');

let cloudinaryLib = null;
try {
  cloudinaryLib = require('cloudinary').v2;
} catch (_err) {
  cloudinaryLib = null;
}

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_cloud_name',
  'your_api_key',
  'your_api_secret',
  'changeme',
  'replace_me'
]);

const CLOUDINARY_FOLDER_ROOT = 'argon-portfolio';

const ROLE_FOLDER_MAP = {
  profile: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  hero: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  hero_portrait: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  hero_cutout: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  portrait: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  resume: `${CLOUDINARY_FOLDER_ROOT}/profile`,
  project: `${CLOUDINARY_FOLDER_ROOT}/projects`,
  projects: `${CLOUDINARY_FOLDER_ROOT}/projects`,
  project_thumb: `${CLOUDINARY_FOLDER_ROOT}/projects`,
  project_gallery: `${CLOUDINARY_FOLDER_ROOT}/projects`,
  certificate: `${CLOUDINARY_FOLDER_ROOT}/certificates`,
  certificates: `${CLOUDINARY_FOLDER_ROOT}/certificates`,
  milestone: `${CLOUDINARY_FOLDER_ROOT}/milestones`,
  milestones: `${CLOUDINARY_FOLDER_ROOT}/milestones`
};

function cleanCredential(value) {
  const trimmed = String(value || '').trim();
  return PLACEHOLDER_VALUES.has(trimmed.toLowerCase()) ? '' : trimmed;
}

function resolveCloudinaryCredentials(customConfig = {}) {
  return {
    cloudName: cleanCredential(customConfig.cloudinaryCloudName ?? process.env.CLOUDINARY_CLOUD_NAME),
    apiKey: cleanCredential(customConfig.cloudinaryApiKey ?? process.env.CLOUDINARY_API_KEY),
    apiSecret: cleanCredential(customConfig.cloudinaryApiSecret ?? process.env.CLOUDINARY_API_SECRET)
  };
}

function isCloudinaryConfigured(customConfig = {}) {
  const { cloudName, apiKey, apiSecret } = resolveCloudinaryCredentials(customConfig);
  return Boolean(cloudinaryLib && cloudName && apiKey && apiSecret);
}

function resolveCloudinaryFolder(role = '', explicitFolder = '') {
  const custom = String(explicitFolder || '').trim().replace(/^\/+|\/+$/g, '');
  if (custom) {
    return custom.startsWith(`${CLOUDINARY_FOLDER_ROOT}/`) || custom === CLOUDINARY_FOLDER_ROOT
      ? custom
      : `${CLOUDINARY_FOLDER_ROOT}/${custom}`;
  }
  const normalizedRole = String(role || '').trim().toLowerCase();
  return ROLE_FOLDER_MAP[normalizedRole] || CLOUDINARY_FOLDER_ROOT;
}

async function uploadToCloudinary(fileBufferOrBase64, folderOrOptions = {}) {
  const options = typeof folderOrOptions === 'string'
    ? { folder: folderOrOptions }
    : (folderOrOptions || {});

  const creds = resolveCloudinaryCredentials(options.config || {});
  if (!cloudinaryLib || !creds.cloudName || !creds.apiKey || !creds.apiSecret) {
    return null;
  }

  cloudinaryLib.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret
  });

  const targetFolder = resolveCloudinaryFolder(options.role, options.folder);
  const uploadOpts = {
    asset_folder: targetFolder,
    resource_type: options.resourceType || 'auto',
    use_filename: true,
    unique_filename: true
  };

  if (options.displayName) {
    const cleanName = path.parse(String(options.displayName)).name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    if (cleanName) uploadOpts.display_name = cleanName;
  }
  if (options.publicId) {
    uploadOpts.public_id = String(options.publicId).replace(/[^a-zA-Z0-9/_-]/g, '_');
  }

  return await cloudinaryLib.uploader.upload(fileBufferOrBase64, uploadOpts);
}

module.exports = {
  cloudinary: cloudinaryLib,
  CLOUDINARY_FOLDER_ROOT,
  resolveCloudinaryCredentials,
  resolveCloudinaryFolder,
  isCloudinaryConfigured,
  uploadToCloudinary
};
