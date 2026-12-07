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

function shouldAllowLocalFallback(config = {}) {
  if (config.allowLocalUploadFallback === true || process.env.ALLOW_LOCAL_UPLOAD_FALLBACK === 'true') {
    return true;
  }
  const envMode = String(config.nodeEnv || process.env.NODE_ENV || 'development').trim().toLowerCase();
  return envMode !== 'production';
}

async function cleanupTempFile(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (_err) {
    // Ignore missing/already removed temp files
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
  const allowLocalFallback = shouldAllowLocalFallback(config);
  if (!isCloudinaryConfigured(config)) {
    if (!allowLocalFallback) {
      const err = new Error('Cloudinary media storage is required in production. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
      err.statusCode = 503;
      throw err;
    }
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
          if (!allowLocalFallback) {
            const aclErr = new Error('Uploaded PDF could not be verified as publicly readable on Cloudinary in production.');
            aclErr.statusCode = 502;
            throw aclErr;
          }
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
    if (!allowLocalFallback) {
      const err = new Error('Cloudinary did not return a secure media URL in production.');
      err.statusCode = 502;
      throw err;
    }
  } catch (err) {
    if (!allowLocalFallback) {
      if (!err.statusCode) err.statusCode = 502;
      throw err;
    }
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
  const normalizedRole = String(payload.role || '').trim().toLowerCase();
  const prefix = mimeType === 'application/pdf'
    ? (normalizedRole.includes('cert') ? 'certificate' : 'resume')
    : 'asset';
  const safeFilename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const allowLocalFallback = shouldAllowLocalFallback(config);

  if (!isCloudinaryConfigured(config) && !allowLocalFallback) {
    const err = new Error('Cloudinary media storage is required in production. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
    err.statusCode = 503;
    throw err;
  }

  const rawBase64 = mimeType === 'application/pdf'
    ? String(payload.base64Data || '').replace(/^data:application\/pdf(?:;[a-zA-Z0-9=+-]+)*;base64,/, '')
    : String(payload.base64Data || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buf = Buffer.from(rawBase64, 'base64');

  let localFilePath = '';
  let localUrl = '';
  if (allowLocalFallback) {
    const uploadsDir = config.uploadsDir || path.resolve(__dirname, '../../uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    localFilePath = path.join(uploadsDir, safeFilename);
    fs.writeFileSync(localFilePath, buf);
    localUrl = `/uploads/${safeFilename}`;
  }

  const dataUri = String(payload.base64Data || '').startsWith('data:')
    ? payload.base64Data
    : `data:${mimeType};base64,${rawBase64}`;

  try {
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

    if (uploadResult.storage === 'cloudinary' && localFilePath) {
      await cleanupTempFile(localFilePath);
    }

    return {
      filename: safeFilename,
      sizeBytes: buf.length,
      ...uploadResult
    };
  } catch (err) {
    if (localFilePath) {
      await cleanupTempFile(localFilePath);
    }
    throw err;
  }
}

async function uploadExistingFileToCloudinary(filePath, options = {}) {
  const config = options.config || {};
  const allowLocalFallback = shouldAllowLocalFallback(config);
  const buf = fs.readFileSync(filePath);
  const localUrl = allowLocalFallback ? `/uploads/${path.basename(filePath)}` : '';
  const result = await uploadBufferOrDataUriToCloudinary({
    buffer: buf,
    mimeType: options.mimeType || 'image/webp',
    role: options.role || 'profile',
    folder: options.folder,
    displayName: path.basename(filePath),
    config,
    localUrl
  });
  if (result.storage === 'cloudinary') {
    await cleanupTempFile(filePath);
  }
  return result;
}

module.exports = {
  persistMediaUpload,
  uploadExistingFileToCloudinary
};
