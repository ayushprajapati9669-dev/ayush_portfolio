import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { getDefaultPortfolioState, STORAGE_KEY, SESSION_KEY } from '../../services/defaultPortfolioState';
import { apiRequest, resolveMediaUrl, syncStateToMongoBackend } from '../../services/api';
import { applyThemeTokensToRoot } from '../../utils/themeTokens';
import { runOnIdle, cancelIdle } from '../../utils/idle';

const PortfolioContext = createContext(null);

function isDeepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) return true;
  if (a == null || b == null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;

  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!isDeepEqual(a[key], b[key])) return false;
  }
  return true;
}

function loadInitialPortfolioState() {
  const defaults = getDefaultPortfolioState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: defaults, fromCache: false };
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.profile) return { state: defaults, fromCache: false };
      // Auto-purge deleted local asset refs, legacy stand-in images, and bloated base64 resumes from client localStorage
      const verifiedPortraitUrl = 'https://res.cloudinary.com/drbehqnnv/image/upload/v1796497360/dlkznkc2tzfhjyimtrcs.webp';
      const verifiedResumeUrl = 'https://res.cloudinary.com/drbehqnnv/image/upload/v1796208013/nxpjpjapizzcl3xh6qs9.pdf';
      const verifiedResumePreviewUrl = 'https://res.cloudinary.com/drbehqnnv/image/upload/pg_1/v1796208013/nxpjpjapizzcl3xh6qs9.jpg';
      const isLegacyCeiling = (u) =>
        !u ||
        (typeof u === 'string' &&
          (u.startsWith('data:image/webp;base64,UklGRt5SAABXRUJQV') ||
            u === '/images/ayush-portrait-new.jpg' ||
            u === '/images/ayush-portrait-new.webp' ||
            u === '/images/ayush-hero-portrait.png' ||
            u === '/images/ayush-hero-portrait.webp' ||
            u === '/images/ayush-hero-portrait.jpg' ||
            u === '/uploads/portrait_transparent.png' ||
            u.includes('hero_cutout_1794562459704_847')));
      if (parsed.profile.photoUrl && isLegacyCeiling(parsed.profile.photoUrl)) {
        parsed.profile.photoUrl = verifiedPortraitUrl;
      }
      if (parsed.profile.portrait && isLegacyCeiling(parsed.profile.portrait.url)) {
        parsed.profile.portrait.url = verifiedPortraitUrl;
        parsed.profile.portrait.isTemporaryStandIn = false;
      }
      if (
        typeof parsed.profile.resumeUrl === 'string' &&
        (parsed.profile.resumeUrl.startsWith('data:application/pdf') || parsed.profile.resumeUrl === '/images/Ayush_Prajapati_Resume.pdf')
      ) {
        parsed.profile.resumeUrl = verifiedResumeUrl;
      }
      if (parsed.profile.resumePreviewUrl === '/images/ayush-resume-preview.jpg') {
        parsed.profile.resumePreviewUrl = verifiedResumePreviewUrl;
      }
      if (Array.isArray(parsed.resumes)) {
        parsed.resumes.forEach((r) => {
          if (
            r &&
            typeof r.fileUrl === 'string' &&
            (r.fileUrl.startsWith('data:application/pdf') || r.fileUrl === '/images/Ayush_Prajapati_Resume.pdf')
          ) {
            r.fileUrl = verifiedResumeUrl;
          }
        });
      }

      let storageNeedsUpdate = false;

      // Keep public cache strictly free of dummy reference certs or draft leaks when not in Admin CMS
      const isAdminPath = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
      if (Array.isArray(parsed.certificates) && !isAdminPath) {
        const cleanCerts = parsed.certificates.filter(
          (c) =>
            c &&
            typeof c === 'object' &&
            c.id &&
            !/^cert[1-5]$/i.test(String(c.id)) &&
            c.published === true &&
            ['verified', 'accredited', 'published'].includes(String(c.status || '').toLowerCase())
        );
        if (cleanCerts.length !== parsed.certificates.length) {
          parsed.certificates = cleanCerts;
          storageNeedsUpdate = true;
        }
      }

      if (parsed.adminConfig) {
        delete parsed.adminConfig;
        storageNeedsUpdate = true;
      }

      for (const obsoleteKey of ['footerTagline', 'headerSubtitle', 'heroDescription']) {
        if (Object.prototype.hasOwnProperty.call(parsed.profile, obsoleteKey)) {
          delete parsed.profile[obsoleteKey];
          storageNeedsUpdate = true;
        }
      }
      if (parsed.profile.education && Object.prototype.hasOwnProperty.call(parsed.profile.education, 'stage')) {
        delete parsed.profile.education.stage;
        storageNeedsUpdate = true;
      }
      if (
        parsed.uiLabels &&
        Object.prototype.hasOwnProperty.call(parsed.uiLabels, 'homeBannerSubtext')
      ) {
        delete parsed.uiLabels.homeBannerSubtext;
        storageNeedsUpdate = true;
      }
      if (
        parsed.settings &&
        typeof parsed.settings.contactNote === 'string' &&
        /validated on the server|persisted directly to the portfolio database|review in the Admin CMS/i.test(parsed.settings.contactNote)
      ) {
        parsed.settings.contactNote = '';
        storageNeedsUpdate = true;
      }

      if (storageNeedsUpdate) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        } catch (_e) {}
      }
      return {
        state: {
          ...defaults,
          ...parsed,
          projects: Array.isArray(parsed.projects) ? parsed.projects : defaults.projects,
          skills: Array.isArray(parsed.skills) && parsed.skills.length > 0 ? parsed.skills : defaults.skills,
          certificates: Array.isArray(parsed.certificates) ? parsed.certificates : defaults.certificates,
          uiLabels: { ...defaults.uiLabels, ...(parsed.uiLabels || {}) },
          settings: { ...defaults.settings, ...(parsed.settings || {}) }
        },
        fromCache: true
      };
    } catch (_err) {
      return { state: defaults, fromCache: false };
    }
}

export function ThemeProvider({ children }) {
  const [initialBootstrap] = useState(() => loadInitialPortfolioState());
  const [appState, setAppState] = useState(initialBootstrap.state);
  const [hasHydrated, setHasHydrated] = useState(initialBootstrap.fromCache);

  const [toastData, setToastData] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false, title: '', desc: '', onConfirm: null, confirmText: '' });
  const [resumeModalOpen, setResumeModalOpen] = useState(false);
  const [activeCertLightbox, setActiveCertLightbox] = useState(null);
  const latestRequestIdRef = useRef(0);
  const inFlightRefreshRef = useRef(null);
  const lastFetchedAtRef = useRef(0);

  const showToast = useCallback((msg, type = null) => {
    if (!msg) {
      setToastData(null);
      return;
    }
    let detectedType = type;
    if (!detectedType) {
      const lower = String(msg).toLowerCase();
      if (lower.includes('error') || lower.includes('fail') || lower.includes('invalid') || lower.includes('warning') || lower.includes('required')) {
        detectedType = 'error';
      } else if (lower.includes('delete') || lower.includes('remove')) {
        detectedType = 'info';
      } else if (
        lower.includes('success') ||
        lower.includes('saved') ||
        lower.includes('updated') ||
        lower.includes('sent') ||
        lower.includes('created') ||
        lower.includes('ready') ||
        lower.includes('verified') ||
        lower.includes('added') ||
        lower.includes('welcome') ||
        lower.includes('copied')
      ) {
        detectedType = 'success';
      } else {
        detectedType = 'info';
      }
    }
    setToastData({ message: msg, type: detectedType });
  }, []);

  const hideToast = useCallback(() => {
    setToastData(null);
  }, []);

  useEffect(() => {
    if (!toastData) return undefined;
    const t = setTimeout(() => setToastData(null), 4000);
    return () => clearTimeout(t);
  }, [toastData]);

  // Dynamic document title fallback is handled by <SEO /> per route; ThemeProvider keeps CSS tokens synced.

  // Dynamic CSS Variables and Appearance Tokens synchronization
  useEffect(() => {
    applyThemeTokensToRoot(appState.settings || {});
  }, [appState.settings]);

  // Primary loader & revalidator from backend (authoritative admin bootstrap on /admin when signed in, public bootstrap otherwise)
  const refreshFromBackend = useCallback(({ admin = false, force = false } = {}) => {
    const isAdminRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
    const shouldForce = Boolean(force || admin);
    const now = Date.now();
    if (!shouldForce && inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }
    if (!shouldForce && lastFetchedAtRef.current > 0 && now - lastFetchedAtRef.current < 20000) {
      return Promise.resolve(null);
    }

    const requestId = ++latestRequestIdRef.current;
    let hasSession = false;
    try {
      const rawSession = sessionStorage.getItem(SESSION_KEY);
      if (rawSession) {
        const parsedSession = JSON.parse(rawSession);
        hasSession = Boolean(parsedSession && (!parsedSession.exp || Date.now() <= parsedSession.exp));
      }
    } catch (_err) {}

    const shouldUseAdminBootstrap = (admin || isAdminRoute) && hasSession;
    const fetchPromise = shouldUseAdminBootstrap
      ? apiRequest('/api/admin/bootstrap').then((data) => ({ data, isAdminData: true })).catch(() =>
          apiRequest('/api/public/bootstrap').then((data) => ({ data, isAdminData: false }))
        )
      : apiRequest('/api/public/bootstrap').then((data) => ({ data, isAdminData: false }));

    const wrappedPromise = fetchPromise
      .then(({ data: res, isAdminData }) => {
        lastFetchedAtRef.current = Date.now();
        if (requestId !== latestRequestIdRef.current) {
          return null;
        }

        if (res && res.profile) {
          setAppState((prev) => {
            if (requestId !== latestRequestIdRef.current) {
              return prev;
            }

            const defaults = getDefaultPortfolioState();
            const resolvedProjects = Array.isArray(res.projects) ? res.projects : (prev.projects || []);
            const resolvedCertificates = Array.isArray(res.certificates) ? res.certificates : [];
            const resolvedMessages = isAdminData
              ? (Array.isArray(res.messages) ? res.messages : (prev.messages || []))
              : (isAdminRoute && hasSession ? (prev.messages || []) : []);

            const next = {
              ...prev,
              profile: { ...(defaults.profile || {}), ...res.profile },
              projects: resolvedProjects,
              skills: Array.isArray(res.skills) ? res.skills : (prev.skills || []),
              certificates: resolvedCertificates,
              resumes: Array.isArray(res.resumes) ? res.resumes : (prev.resumes || []),
              messages: resolvedMessages,
              settings: { ...(defaults.settings || {}), ...(res.settings || {}) },
              uiLabels: { ...(defaults.uiLabels || {}), ...(res.uiLabels || {}) }
            };

            const isUnchanged =
              isDeepEqual(prev.profile, next.profile) &&
              isDeepEqual(prev.projects, next.projects) &&
              isDeepEqual(prev.skills, next.skills) &&
              isDeepEqual(prev.certificates, next.certificates) &&
              isDeepEqual(prev.resumes, next.resumes) &&
              isDeepEqual(prev.messages, next.messages) &&
              isDeepEqual(prev.settings, next.settings) &&
              isDeepEqual(prev.uiLabels, next.uiLabels);

            if (isUnchanged) {
              return prev;
            }

            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            } catch (_e) {}

            return next;
          });
        }
      })
      .catch(() => {
        // Fallback to offline cache
      })
      .finally(() => {
        setHasHydrated((prev) => (prev ? prev : true));
        if (inFlightRefreshRef.current === wrappedPromise) {
          inFlightRefreshRef.current = null;
        }
      });

    inFlightRefreshRef.current = wrappedPromise;
    return wrappedPromise;
  }, []);

  // Revalidate immediately on idle after first mount (non-blocking for LCP, removes multi-second stale cache delay)
  useEffect(() => {
    const idleHandle = runOnIdle(() => {
      refreshFromBackend({ force: true });
    }, { timeout: 80 });

    return () => {
      cancelIdle(idleHandle);
    };
  }, [refreshFromBackend]);

  // Real-time synchronization across browser tabs via BroadcastChannel & storage events
  useEffect(() => {
    let bc = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('argon_portfolio_channel');
        bc.onmessage = (event) => {
          if (event.data?.type === 'PORTFOLIO_STATE_UPDATED') {
            refreshFromBackend({ force: true });
          }
        };
      } catch (_e) {}
    }

    const handleStorageChange = (e) => {
      if (e.key === 'portfolio_last_synced') {
        refreshFromBackend({ force: true });
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshFromBackend();
      }
    };

    const handleWindowFocus = () => {
      refreshFromBackend();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshFromBackend]);

  const appStateRef = useRef(appState);
  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  const updateAppState = useCallback(async (updater, sessionToken = null) => {
    // Invalidate any in-flight revalidation requests so stale responses cannot overwrite this new state
    latestRequestIdRef.current++;
    const prev = appStateRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    appStateRef.current = next;
    setAppState(next);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_err) {
      // Ignore storage quota errors
    }

    const broadcastSync = () => {
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('argon_portfolio_channel');
          bc.postMessage({ type: 'PORTFOLIO_STATE_UPDATED', timestamp: Date.now() });
          bc.close();
        }
        localStorage.setItem('portfolio_last_synced', String(Date.now()));
      } catch (_err) {}
    };

    if (sessionToken) {
      const syncResult = await syncStateToMongoBackend(next, sessionToken);
      if (!syncResult?.ok) {
        // Roll back unpersisted optimistic state so UI always reflects persisted DB truth
        appStateRef.current = prev;
        setAppState(prev);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(prev));
        } catch (_err) {}
        showToast(syncResult?.error || 'Could not save changes to database. Please sign in and retry.', 'error');
        return syncResult;
      }
      if (syncResult.state && typeof syncResult.state === 'object') {
        const syncedState = {
          ...next,
          ...syncResult.state,
          profile: syncResult.state.profile || next.profile,
          settings: syncResult.state.settings || next.settings,
          uiLabels: syncResult.state.uiLabels || next.uiLabels
        };
        appStateRef.current = syncedState;
        setAppState(syncedState);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(syncedState));
        } catch (_err) {}
      }
      broadcastSync();
      return { ok: true, ...syncResult };
    }

    broadcastSync();
    return { ok: true };
  }, [showToast]);

  const openConfirmModal = useCallback((title, desc, onConfirm, confirmText = '') => {
    setConfirmState({ open: true, title, desc, onConfirm, confirmText });
  }, []);

  const closeConfirmModal = useCallback(() => {
    setConfirmState({ open: false, title: '', desc: '', onConfirm: null, confirmText: '' });
  }, []);

  const downloadOrPrintResume = useCallback(() => {
    const activeResume = (appState.resumes || []).find((r) => r.isActive) || (appState.resumes || [])[0];
    const rawHref = appState.profile?.resumeUrl || activeResume?.fileUrl || '';
    const pdfHref = resolveMediaUrl(rawHref === '/images/Ayush_Prajapati_Resume.pdf' ? '' : rawHref);
    const fileName = activeResume?.fileName || 'Ayush_Prajapati_Resume.pdf';

    if (!pdfHref || !pdfHref.trim()) {
      showToast('No resume uploaded yet.');
      return;
    }

    if (pdfHref.startsWith('data:')) {
      const a = document.createElement('a');
      a.href = pdfHref;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Downloading resume...');
      return;
    }

    try {
      const w = window.open(pdfHref, '_blank');
      if (!w) {
        window.location.href = pdfHref;
      }
    } catch (_err) {
      window.location.href = pdfHref;
    }
  }, [appState.resumes, appState.profile?.resumeUrl, showToast]);

  const openCertificateLightbox = useCallback((certOrId) => {
    setActiveCertLightbox(certOrId);
  }, []);

  const closeCertificateLightbox = useCallback(() => {
    setActiveCertLightbox(null);
  }, []);

  const openResumeModal = useCallback(() => setResumeModalOpen(true), []);
  const closeResumeModal = useCallback(() => setResumeModalOpen(false), []);

  const contextValue = useMemo(
    () => ({
      appState,
      isHydrating: !hasHydrated,
      hasHydrated,
      updateAppState,
      refreshFromBackend,
      toastData,
      showToast,
      hideToast,
      confirmState,
      openConfirmModal,
      closeConfirmModal,
      resumeModalOpen,
      openResumeModal,
      closeResumeModal,
      downloadOrPrintResume,
      activeCertLightbox,
      setActiveCertLightbox,
      openCertificateLightbox,
      closeCertificateLightbox
    }),
    [
      appState,
      hasHydrated,
      updateAppState,
      refreshFromBackend,
      toastData,
      showToast,
      hideToast,
      confirmState,
      openConfirmModal,
      closeConfirmModal,
      resumeModalOpen,
      openResumeModal,
      closeResumeModal,
      downloadOrPrintResume,
      activeCertLightbox,
      openCertificateLightbox,
      closeCertificateLightbox
    ]
  );

  return (
    <PortfolioContext.Provider value={contextValue}>
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio must be used within ThemeProvider');
  }
  return ctx;
}
