import { buildApiUrl } from '../services/api';

const VISITOR_ID_KEY = 'ams_visitor_id';
const SESSION_REFERRER_KEY = 'ams_session_referrer_sent';

export function isAdminOrLoginPath(pathname = '') {
  const normalized = String(pathname || '').trim().toLowerCase();
  return (
    normalized === '/admin' ||
    normalized.startsWith('/admin/') ||
    normalized === '/login' ||
    normalized.startsWith('/login/')
  );
}

export function getVisitorId() {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof window.crypto?.randomUUID === 'function'
        ? window.crypto.randomUUID()
        : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(VISITOR_ID_KEY, generated);
    return generated;
  } catch (_err) {
    return '';
  }
}

export function consumeSessionReferrer() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  try {
    if (window.sessionStorage.getItem(SESSION_REFERRER_KEY)) {
      return '';
    }
    window.sessionStorage.setItem(SESSION_REFERRER_KEY, '1');
    const rawRef = (document.referrer || '').trim();
    if (!rawRef) return 'Direct';
    try {
      const refOrigin = new URL(rawRef).origin;
      if (refOrigin === window.location.origin) {
        return '';
      }
    } catch (_err) {
      // Preserve raw non-URL referrer text
    }
    return rawRef;
  } catch (_err) {
    return '';
  }
}

export function sendTelemetryEvent({ type = 'page_view', path = '/', title = '', referrer = '' } = {}) {
  if (typeof window === 'undefined' || isAdminOrLoginPath(path)) return;
  const visitorId = getVisitorId();
  fetch(buildApiUrl('/api/public/telemetry'), {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type,
      path,
      title,
      referrer,
      visitorId
    })
  }).catch(() => {
    // Silently ignore offline or aborted telemetry pings
  });
}
