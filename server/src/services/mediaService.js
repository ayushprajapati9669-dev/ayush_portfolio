const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  isCloudinaryConfigured,
  resolveCloudinaryFolder,
  uploadToCloudinary
} = require('../config/cloudinary');

const MIME_EXT_MAP = {
  'image/png': '.png',
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
  'application/pdf': '.pdf'
};

async function isHttpUrlPubliclyReadable(targetUrl) {
  if (typeof fetch !== 'function' || !targetUrl) return true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(targetUrl, { method: 'HEAD', signal: controller.signal });
    return res.ok;
  } catch (_err) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function uploadBufferOrDataUriToCloudinary({
  dataUri,
  buffer,
  mimeType,
  role,
  folder,
  displayName,
  config = {},
  localUrl = ''
}) {
  const targetFolder = resolveCloudinaryFolder(role, folder);
  if (!isCloudinaryConfigured(config)) {
    return {
      url: localUrl,
      storage: 'local',
      assetFolder: targetFolder,
      cloudinaryUrl: '',
      cloudinaryDeliveryBlocked: false
    };
  }

  const uploadInput = dataUri || `data:${mimeType};base64,${buffer.toString('base64')}`;
  try {
    const cloudRes = await uploadToCloudinary(uploadInput, {
      role,
      folder,
      displayName,
      resourceType: mimeType === 'application/pdf' ? 'auto' : 'image',
      config
    });

    if (cloudRes && cloudRes.secure_url) {
      const assetFolder = cloudRes.asset_folder || targetFolder;
      if (mimeType === 'application/pdf') {
        const readable = await isHttpUrlPubliclyReadable(cloudRes.secure_url);
        if (!readable) {
          return {
            url: localUrl || cloudRes.secure_url,
            storage: localUrl ? 'local-pdf-acl-fallback' : 'cloudinary',
            assetFolder,
            cloudinaryUrl: cloudRes.secure_url,
            cloudinaryDeliveryBlocked: true
          };
        }
      }
      return {
        url: cloudRes.secure_url,
        storage: 'cloudinary',
        assetFolder,
        cloudinaryUrl: cloudRes.secure_url,
        cloudinaryDeliveryBlocked: false
      };
    }
  } catch (err) {
    console.warn('[MediaService] Cloudinary upload fallback to local disk:', err?.message || err);
  }

  return {
    url: localUrl,
    storage: 'local',
    assetFolder: targetFolder,
    cloudinaryUrl: '',
    cloudinaryDeliveryBlocked: false
  };
}

async function persistMediaUpload(payload, config = {}) {
  const mimeType = String(payload.mimeType || 'image/jpeg').trim().toLowerCase();
  const ext = MIME_EXT_MAP[mimeType] || '.jpg';
  const prefix = mimeType === 'application/pdf' ? 'resume' : 'asset';
  const safeFilename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;

  const uploadsDir = config.uploadsDir || path.resolve(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const rawBase64 = mimeType === 'application/pdf'
    ? String(payload.base64Data || '').replace(/^data:application\/pdf(?:;[a-zA-Z0-9=+-]+)*;base64,/, '')
    : String(payload.base64Data || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buf = Buffer.from(rawBase64, 'base64');
  fs.writeFileSync(path.join(uploadsDir, safeFilename), buf);

  const localUrl = `/uploads/${safeFilename}`;
  const dataUri = String(payload.base64Data || '').startsWith('data:')
    ? payload.base64Data
    : `data:${mimeType};base64,${rawBase64}`;

  const uploadResult = await uploadBufferOrDataUriToCloudinary({
    dataUri,
    buffer: buf,
    mimeType,
    role: payload.role || (mimeType === 'application/pdf' ? 'resume' : 'general'),
    folder: payload.folder,
    displayName: payload.filename || safeFilename,
    config,
    localUrl
  });

  return {
    filename: safeFilename,
    sizeBytes: buf.length,
    ...uploadResult
  };
}

async function uploadExistingFileToCloudinary(filePath, options = {}) {
  const buf = fs.readFileSync(filePath);
  const localUrl = `/uploads/${path.basename(filePath)}`;
  return await uploadBufferOrDataUriToCloudinary({
    buffer: buf,
    mimeType: options.mimeType || 'image/webp',
    role: options.role || 'profile',
    folder: options.folder,
    displayName: path.basename(filePath),
    config: options.config || {},
    localUrl
  });
}

module.exports = {
  persistMediaUpload,
  uploadExistingFileToCloudinary
};
