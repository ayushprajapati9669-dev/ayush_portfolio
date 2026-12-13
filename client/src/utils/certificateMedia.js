import { resolveMediaUrl } from '../services/api';

const LEGACY_REMOVED_CERT_IMG = '/images/apna-college-delta-certificate.webp';

/**
 * Returns true if the URL or data URI refers to a PDF document.
 */
export function isPdfUrl(value) {
  const str = String(value || '').trim();
  if (!str) return false;
  if (/^data:application\/pdf/i.test(str)) return true;
  const cleanPath = str.split('#')[0].split('?')[0].toLowerCase();
  return cleanPath.endsWith('.pdf');
}

/**
 * Checks whether a string is a valid HTTP(S), /uploads/, or inline image/PDF asset reference.
 */
export function isValidCertificateAssetUrl(value) {
  const str = String(value || '').trim();
  if (!str) return false;
  if (str.startsWith('/uploads/') || str.startsWith('/images/')) return true;
  if (/^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf)(?:;[a-zA-Z0-9=+-]+)*;base64,/i.test(str)) {
    return true;
  }
  return /^https?:\/\//i.test(str);
}

/**
 * For Cloudinary-hosted PDFs (`.../image/upload/.../*.pdf`), derives a crisp Page-1 image URL
 * so certificate cards and mobile viewports can render an authentic visual preview.
 */
export function deriveCloudinaryPdfPreviewUrl(pdfUrl, width = 1200) {
  const raw = String(pdfUrl || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return '';
  try {
    const parsed = new URL(raw);
    if (!parsed.hostname.includes('res.cloudinary.com')) return '';
    const marker = '/image/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return '';
    const before = parsed.pathname.slice(0, idx + marker.length);
    let rest = parsed.pathname.slice(idx + marker.length);
    if (!/\.pdf$/i.test(rest)) return '';
    rest = rest.replace(/\.pdf$/i, '.jpg');
    const transform = `pg_1,w_${width},c_limit,f_auto,q_auto`;
    if (!/(?:^|\/)pg_\d+/.test(rest)) {
      rest = `${transform}/${rest}`;
    }
    return `${parsed.origin}${before}${rest}`;
  } catch (_err) {
    return '';
  }
}

/**
 * Infers a clean download extension matching the underlying certificate file type.
 */
export function inferCertificateFileExtension(url, isPdf = false) {
  if (isPdf || isPdfUrl(url)) return 'pdf';
  const clean = String(url || '').split('#')[0].split('?')[0].toLowerCase();
  if (clean.endsWith('.webp')) return 'webp';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.jpeg')) return 'jpeg';
  return 'jpg';
}

function cleanLegacyImageRef(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  return trimmed && trimmed !== LEGACY_REMOVED_CERT_IMG ? trimmed : '';
}

/**
 * Normalizes any certificate record (legacy image cert, Cloudinary PDF, local `/uploads/` PDF,
 * custom cover + PDF, or direct pasted `.pdf` link) into consistent display & download fields.
 */
export function resolveCertificateMedia(cert = {}) {
  const rawFileUrl = cleanLegacyImageRef(cert.fileUrl);
  const rawDownloadUrl = cleanLegacyImageRef(cert.downloadUrl);
  const rawImageUrl = cleanLegacyImageRef(cert.imageUrl);

  const isPdf =
    String(cert.fileType || '').toLowerCase() === 'pdf' ||
    isPdfUrl(rawFileUrl) ||
    isPdfUrl(rawDownloadUrl) ||
    isPdfUrl(rawImageUrl);

  const pdfUrl = isPdf
    ? rawFileUrl ||
      (isPdfUrl(rawDownloadUrl) ? rawDownloadUrl : '') ||
      (isPdfUrl(rawImageUrl) ? rawImageUrl : '')
    : '';

  const explicitImageUrl = rawImageUrl && !isPdfUrl(rawImageUrl) ? rawImageUrl : '';
  const previewImageUrl = explicitImageUrl || (pdfUrl ? deriveCloudinaryPdfPreviewUrl(pdfUrl) : '');
  const downloadUrl = rawDownloadUrl || pdfUrl || explicitImageUrl || '';
  const ext = inferCertificateFileExtension(downloadUrl || pdfUrl || explicitImageUrl, isPdf);
  const baseSlug = String(cert.title || 'Certificate')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '') || 'Certificate';

  const downloadFileName =
    (cert.fileName && cert.fileName.toLowerCase().endsWith(`.${ext}`) ? cert.fileName : '') ||
    `${baseSlug}.${ext}`;

  return {
    isPdf,
    pdfUrl: resolveMediaUrl(pdfUrl),
    previewImageUrl: resolveMediaUrl(previewImageUrl),
    downloadUrl: resolveMediaUrl(downloadUrl),
    downloadFileName,
    fileName: cert.fileName || downloadFileName,
    hasMedia: Boolean(pdfUrl || previewImageUrl || downloadUrl)
  };
}

export default resolveCertificateMedia;
