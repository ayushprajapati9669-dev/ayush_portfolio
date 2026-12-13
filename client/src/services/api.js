const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');

export function buildApiUrl(pathname) {
  const path = typeof pathname === 'string' && pathname.startsWith('/') ? pathname : `/${pathname || ''}`;
  return API_BASE ? `${API_BASE}${path}` : path;
}

/**
 * Resolves the effective API origin for display/copy snippets (Admin API docs, cURL examples).
 */
export function getApiBaseUrl() {
  if (API_BASE) return API_BASE;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://ayushprajapati.dev';
}

/**
 * Prefixes server-stored relative `/uploads/...` URLs with `VITE_API_BASE` on split frontend/backend deployments.
 */
export function resolveMediaUrl(url) {
  if (typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (trimmed.startsWith('/uploads/') && API_BASE) {
    return `${API_BASE}${trimmed}`;
  }
  return url;
}
const SESSION_STORAGE_KEY = 'ayush_modern_portfolio_admin_session_v4';

let csrfTokenMemory = null;
let pendingSessionRefresh = null;

export function setCsrfToken(token) {
  csrfTokenMemory = token || null;
}

function isSignedToken(value) {
  return typeof value === 'string' && value.includes('.') && value.split('.').length === 2;
}

function getActiveSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_e) {}
  return null;
}

function resolveBearerToken(preferredToken, session) {
  if (isSignedToken(preferredToken)) return preferredToken;
  if (isSignedToken(session?.token)) return session.token;
  return null;
}

function resolveCsrfToken(preferredToken, session) {
  if (csrfTokenMemory && !isSignedToken(csrfTokenMemory)) return csrfTokenMemory;
  if (session?.csrfToken && !isSignedToken(session.csrfToken)) return session.csrfToken;
  if (preferredToken && !isSignedToken(preferredToken)) return preferredToken;
  return null;
}

export async function refreshSessionFromServer() {
  if (pendingSessionRefresh) {
    return pendingSessionRefresh;
  }

  pendingSessionRefresh = (async () => {
    const existing = getActiveSession();
    const bearer = resolveBearerToken(null, existing);
    try {
      const res = await fetch(`${API_BASE}/api/auth/session`, {
        method: 'GET',
        credentials: 'include',
        headers: bearer ? { 'Authorization': `Bearer ${bearer}` } : {}
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.authenticated && data?.csrfToken) {
        setCsrfToken(data.csrfToken);
        const nextSession = {
          ...(existing || {}),
          username: data.user?.username || existing?.username || 'admin',
          role: data.user?.role || existing?.role || 'admin',
          csrfToken: data.csrfToken,
          exp: existing?.exp && Date.now() < existing.exp ? existing.exp : Date.now() + 12 * 3600 * 1000
        };
        try {
          sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
        } catch (_e) {}
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('argon-auth-updated', { detail: { session: nextSession } }));
        }
        return data.csrfToken;
      }

      if (res.ok && data?.authenticated === false) {
        setCsrfToken(null);
        try {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } catch (_e) {}
        if (typeof window !== 'undefined' && existing) {
          window.dispatchEvent(new CustomEvent('argon-auth-expired'));
        }
      }
      return null;
    } catch (_err) {
      return null;
    } finally {
      pendingSessionRefresh = null;
    }
  })();

  return pendingSessionRefresh;
}

export async function apiRequest(pathname, options = {}) {
  const session = getActiveSession();
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const requiresCsrf = isMutating && (pathname.startsWith('/api/admin') || pathname === '/api/portfolio/sync' || pathname === '/api/auth/password');

  let bearerToken = resolveBearerToken(null, session);
  let csrf = resolveCsrfToken(null, session);

  if (requiresCsrf && !csrf) {
    csrf = await refreshSessionFromServer();
    bearerToken = resolveBearerToken(null, getActiveSession());
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(bearerToken ? { 'Authorization': `Bearer ${bearerToken}` } : {}),
    ...(options.headers || {})
  };
  if (csrf && isMutating) {
    headers['X-CSRF-Token'] = csrf;
  }

  const response = await fetch(`${API_BASE}${pathname}`, {
    ...options,
    cache: options.cache || (method === 'GET' ? 'no-store' : undefined),
    credentials: 'include',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));

  // Auto-recover transparently when another tab or older session left a stale CSRF token
  if (response.status === 403 && !options._csrfRetried && requiresCsrf && /csrf/i.test(data.error || '')) {
    const freshCsrf = await refreshSessionFromServer();
    if (freshCsrf) {
      return apiRequest(pathname, { ...options, _csrfRetried: true });
    }
  }

  if (response.status === 401 && pathname !== '/api/auth/login') {
    setCsrfToken(null);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_e) {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('argon-auth-expired'));
    }
  }

  if (!response.ok) {
    const err = new Error(data.error || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.details = data.details || [];
    throw err;
  }
  return data;
}

export async function syncStateToMongoBackend(appState, sessionToken, _retried = false) {
  let session = getActiveSession();
  let bearerToken = resolveBearerToken(sessionToken, session);
  let csrf = resolveCsrfToken(sessionToken, session);

  if (!csrf) {
    csrf = await refreshSessionFromServer();
    session = getActiveSession();
    bearerToken = resolveBearerToken(sessionToken, session);
  }

  try {
    const res = await fetch(`${API_BASE}/api/portfolio/sync`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(bearerToken ? { 'Authorization': `Bearer ${bearerToken}` } : {})
      },
      body: JSON.stringify(appState)
    });
    const data = await res.json().catch(() => ({}));

    if (res.status === 403 && !_retried && /csrf/i.test(data.error || '')) {
      const freshCsrf = await refreshSessionFromServer();
      if (freshCsrf) {
        return syncStateToMongoBackend(appState, freshCsrf, true);
      }
    }

    if (res.status === 401) {
      setCsrfToken(null);
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch (_e) {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('argon-auth-expired'));
      }
    }

    if (!res.ok) {
      const msg = data.error || `Sync failed (${res.status})`;
      console.warn('[Argon Portfolio] Backend sync failed:', res.status, msg);
      return { ok: false, status: res.status, error: msg };
    }

    // Broadcast state update event across all browser tabs for real-time reactivity
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('argon_portfolio_channel');
        bc.postMessage({ type: 'PORTFOLIO_STATE_UPDATED', timestamp: Date.now() });
        bc.close();
      }
      localStorage.setItem('portfolio_last_synced', String(Date.now()));
    } catch (_bcErr) {}

    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Argon Portfolio] Backend sync warning:', err.message);
    return { ok: false, error: err.message || 'Network error while saving changes.' };
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file payload'));
    reader.readAsDataURL(file);
  });
}

function normalizeUploadOptions(optionsOrSettings = {}, defaultRole = 'general') {
  if (!optionsOrSettings || typeof optionsOrSettings !== 'object' || 'siteTitle' in optionsOrSettings || 'themeMode' in optionsOrSettings) {
    return { role: defaultRole };
  }
  return {
    role: optionsOrSettings.role || defaultRole,
    folder: optionsOrSettings.folder || '',
    filename: optionsOrSettings.filename || '',
    mimeType: optionsOrSettings.mimeType || '',
    alt: optionsOrSettings.alt || ''
  };
}

function inferMimeFromDataUrl(dataUrl, fallback = 'image/png') {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,/i);
  if (!match) return fallback;
  const raw = match[1].toLowerCase();
  return raw === 'image/jpg' ? 'image/jpeg' : raw;
}

export async function uploadDataUrlAsset(dataUrl, options = {}) {
  const opts = normalizeUploadOptions(options, options.role || 'general');
  const mimeType = (opts.mimeType === 'image/jpg' ? 'image/jpeg' : opts.mimeType) || inferMimeFromDataUrl(dataUrl);
  const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : 'png';
  const filename = String(opts.filename || `${opts.role || 'asset'}-${Date.now()}.${ext}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);

  const res = await apiRequest('/api/admin/media', {
    method: 'POST',
    body: {
      filename,
      mimeType,
      base64Data: dataUrl,
      role: opts.role,
      folder: opts.folder || undefined,
      alt: opts.alt || filename
    }
  });

  const url = res?.media?.url || '';
  return {
    url,
    fileUrl: url,
    storage: res?.storage || res?.media?.storage || 'local',
    cloudinaryAssetFolder: res?.cloudinaryAssetFolder || res?.media?.folder || '',
    cloudinaryUrl: res?.cloudinaryUrl || '',
    cloudinaryDeliveryBlocked: Boolean(res?.cloudinaryDeliveryBlocked),
    media: res?.media || null
  };
}

async function uploadFileUrl(file, optionsOrSettings = {}, defaultRole = 'general', fallbackMime = '') {
  if (!file) return '';
  const dataUrl = await fileToDataUrl(file);
  const opts = normalizeUploadOptions(optionsOrSettings, defaultRole);
  const detectedMime = file.type === 'image/jpg' ? 'image/jpeg' : (file.type || fallbackMime || inferMimeFromDataUrl(dataUrl));
  const uploaded = await uploadDataUrlAsset(dataUrl, {
    ...opts,
    filename: file.name,
    mimeType: detectedMime
  });
  if (!uploaded?.url) {
    throw new Error('Server did not return an uploaded asset URL.');
  }
  return uploaded.url;
}

export async function uploadImageViaCloudinary(file, optionsOrSettings = {}) {
  return uploadFileUrl(file, optionsOrSettings, 'general');
}

export async function uploadCertificateFile(file, optionsOrSettings = {}) {
  if (!file) return null;
  const dataUrl = await fileToDataUrl(file);
  const opts = normalizeUploadOptions(optionsOrSettings, 'certificates');
  const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
  const detectedMime = isPdf
    ? 'application/pdf'
    : (file.type === 'image/jpg' ? 'image/jpeg' : (file.type || inferMimeFromDataUrl(dataUrl)));
  const uploaded = await uploadDataUrlAsset(dataUrl, {
    ...opts,
    role: opts.role || 'certificates',
    filename: file.name,
    mimeType: detectedMime
  });
  if (!uploaded?.url) {
    throw new Error('Server did not return an uploaded certificate asset URL.');
  }
  return {
    ...uploaded,
    fileUrl: uploaded.url,
    fileName: file.name,
    fileType: isPdf ? 'pdf' : 'image'
  };
}

export async function uploadResumeFile(file, optionsOrSettings = {}) {
  if (!file) return null;
  const dataUrl = await fileToDataUrl(file);
  const opts = normalizeUploadOptions(optionsOrSettings, 'resume');
  const uploaded = await uploadDataUrlAsset(dataUrl, {
    ...opts,
    filename: file.name,
    mimeType: file.type || 'application/pdf'
  });
  if (!uploaded?.url) {
    throw new Error('Server did not return an uploaded resume URL.');
  }
  return {
    fileUrl: uploaded.url,
    fileName: file.name,
    fileType: file.type || 'application/pdf',
    sizeBytes: file.size || 0,
    storage: uploaded.storage,
    cloudinaryAssetFolder: uploaded.cloudinaryAssetFolder,
    cloudinaryUrl: uploaded.cloudinaryUrl,
    cloudinaryDeliveryBlocked: uploaded.cloudinaryDeliveryBlocked
  };
}

export async function removeImageBackground(imageDataUrl) {
  return apiRequest('/api/admin/remove-background', {
    method: 'POST',
    body: { image: imageDataUrl }
  });
}

export async function askPortfolioAi({ question, projectSlug = '', history = [] }) {
  const res = await fetch(`${API_BASE}/api/public/ask-ai`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, projectSlug, history })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `AI request failed (${res.status})`);
  }
  return data;
}

export async function polishPublicInquiry({ notes, subject = '', name = '' }) {
  const res = await fetch(`${API_BASE}/api/public/ai/contact-polish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes, subject, name })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Unable to polish draft (${res.status})`);
  }
  return data;
}

export async function adminAiAssist(action, payload = {}) {
  return apiRequest('/api/admin/ai/assist', {
    method: 'POST',
    body: { action, payload }
  });
}

export async function getAdminAiStatus() {
  return apiRequest('/api/admin/ai/status');
}

export async function getAdminSummary() {
  return apiRequest('/api/admin/summary');
}

export async function requestPasswordResetOtp(usernameOrEmail) {
  return apiRequest('/api/auth/forgot-password/request', {
    method: 'POST',
    body: { usernameOrEmail }
  });
}

export async function verifyPasswordResetOtp({ usernameOrEmail, otp, newPassword }) {
  return apiRequest('/api/auth/forgot-password/verify', {
    method: 'POST',
    body: { usernameOrEmail, otp, newPassword }
  });
}

export async function sendAdminMessageReply(messageId, { subject, replyText, sendEmail = true, sendCopyToSelf = false }) {
  return apiRequest(`/api/admin/messages/${encodeURIComponent(messageId)}/reply`, {
    method: 'POST',
    body: {
      subject,
      replyText,
      sendEmail,
      sendCopyToSelf
    }
  });
}
