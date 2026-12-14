import React, { Suspense, useState, useEffect, useRef } from 'react';
import { ThemeProvider, usePortfolio } from './providers/ThemeProvider';
import { AuthProvider } from './providers/AuthProvider';
import { SmoothScrollProvider } from '../components/common/SmoothScrollProvider';
import { Header } from '../components/layout/Header';
import { BackgroundLayers } from '../components/layout/BackgroundLayers';
const Footer = React.lazy(() =>
  import('../components/layout/Footer').then((m) => ({ default: m.Footer }))
);
import { Toast } from '../components/ui/Toast';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { TelemetryTracker } from '../components/common/TelemetryTracker';
import { AppRouter } from './router';
import { runOnIdle, cancelIdle } from '../utils/idle';

// Lazy-load secondary overlay modals to prevent dead bundle evaluation on initial boot
const CertificateLightboxModal = React.lazy(() =>
  import('../components/ui/CertificateLightboxModal').then((m) => ({ default: m.CertificateLightboxModal }))
);
const ResumeModal = React.lazy(() =>
  import('../components/ui/ResumeModal').then((m) => ({ default: m.ResumeModal }))
);
const DeveloperCliDrawer = React.lazy(() =>
  import('../components/ui/DeveloperCliDrawer').then((m) => ({ default: m.DeveloperCliDrawer }))
);
const AskAyushAiWidget = React.lazy(() =>
  import('../components/ui/AskAyushAiWidget').then((m) => ({ default: m.AskAyushAiWidget }))
);
const SoundscapeStudio = React.lazy(() =>
  import('../components/ui/SoundscapeStudio').then((m) => ({ default: m.SoundscapeStudio }))
);

function LazyModals() {
  const { resumeModalOpen, activeCertLightbox } = usePortfolio();
  const [loadIdleOverlays, setLoadIdleOverlays] = useState(() => {
    if (typeof window !== 'undefined' && (window.__earlyUserInteraction || window.scrollY > 0)) {
      return true;
    }
    return false;
  });

  useEffect(() => {
    const handleImmediateOverlays = () => setLoadIdleOverlays(true);
    const handleEarlyAskAi = (e) => {
      if (typeof window !== 'undefined' && e?.detail) {
        window.__pendingAskAiDetail = e.detail;
      }
      setLoadIdleOverlays(true);
    };
    window.addEventListener('ams-open-terminal', handleImmediateOverlays);
    window.addEventListener('ams-open-shortcuts', handleImmediateOverlays);
    window.addEventListener('ams-open-ask-ai', handleEarlyAskAi);
    return () => {
      window.removeEventListener('ams-open-terminal', handleImmediateOverlays);
      window.removeEventListener('ams-open-shortcuts', handleImmediateOverlays);
      window.removeEventListener('ams-open-ask-ai', handleEarlyAskAi);
    };
  }, []);

  useEffect(() => {
    if (loadIdleOverlays) return;

    if (typeof window !== 'undefined' && (window.__earlyUserInteraction || window.scrollY > 0)) {
      setLoadIdleOverlays(true);
      return;
    }

    let idleHandle = null;
    const interactionEvents = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'];
    const activate = () => {
      if (typeof window !== 'undefined') {
        window.__earlyUserInteraction = true;
      }
      setLoadIdleOverlays(true);
      cleanupActivation();
    };
    const activateOnRealMove = (e) => {
      if (e && !(e.clientX > 0 || e.clientY > 0)) return;
      activate();
    };
    const cleanupActivation = () => {
      interactionEvents.forEach((evt) => window.removeEventListener(evt, activate));
      window.removeEventListener('mousemove', activateOnRealMove);
    };

    interactionEvents.forEach((evt) => window.addEventListener(evt, activate, { passive: true, once: true }));
    window.addEventListener('mousemove', activateOnRealMove, { passive: true });

    const timer = setTimeout(() => {
      idleHandle = runOnIdle(activate, { timeout: 2000 });
    }, 8500);

    return () => {
      clearTimeout(timer);
      cancelIdle(idleHandle);
      cleanupActivation();
    };
  }, [loadIdleOverlays]);

  return (
    <Suspense fallback={null}>
      {activeCertLightbox && <CertificateLightboxModal />}
      {resumeModalOpen && <ResumeModal />}
      {loadIdleOverlays && (
        <>
          <DeveloperCliDrawer />
          <AskAyushAiWidget />
          <SoundscapeStudio />
        </>
      )}
    </Suspense>
  );
}

function LazyFooter() {
  const [showFooter, setShowFooter] = useState(() => {
    if (typeof window !== 'undefined' && (
      window.location.hash ||
      window.scrollY > 50 ||
      window.__earlyUserInteraction
    )) {
      return true;
    }
    return false;
  });

  const footerSentinelRef = useRef(null);

  useEffect(() => {
    if (showFooter) return;

    if (typeof window !== 'undefined' && (
      window.scrollY > 50 ||
      window.__earlyUserInteraction
    )) {
      setShowFooter(true);
      return;
    }

    let observer = null;
    const trigger = () => {
      setShowFooter(true);
      if (observer) observer.disconnect();
      window.removeEventListener('scroll', trigger);
      window.removeEventListener('touchstart', trigger);
      window.removeEventListener('pointerdown', trigger);
      window.removeEventListener('wheel', trigger);
    };

    window.addEventListener('scroll', trigger, { passive: true, once: true });
    window.addEventListener('touchstart', trigger, { passive: true, once: true });
    window.addEventListener('pointerdown', trigger, { passive: true, once: true });
    window.addEventListener('wheel', trigger, { passive: true, once: true });

    if (footerSentinelRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            trigger();
          }
        },
        { rootMargin: '0px 0px -20px 0px' }
      );
      observer.observe(footerSentinelRef.current);
    }

    let idleHandle = null;
    const isAdminRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
    const delayMs = isAdminRoute ? 400 : 9500;
    const timer = setTimeout(() => {
      idleHandle = runOnIdle(trigger, { timeout: 1500 });
    }, delayMs);

    return () => {
      clearTimeout(timer);
      cancelIdle(idleHandle);
      if (observer) observer.disconnect();
      window.removeEventListener('scroll', trigger);
      window.removeEventListener('touchstart', trigger);
      window.removeEventListener('pointerdown', trigger);
      window.removeEventListener('wheel', trigger);
    };
  }, [showFooter]);

  if (!showFooter) return <div ref={footerSentinelRef} className="min-h-[1px]" aria-hidden="true" />;

  return (
    <Suspense fallback={null}>
      <Footer />
    </Suspense>
  );
}

function MaintenanceBanner() {
  const { appState } = usePortfolio();
  const isMaintenance = Boolean(appState.settings?.maintenanceMode);
  const isExcluded = typeof window !== 'undefined' && (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/login'));
  if (!isMaintenance || isExcluded) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="maintenance-banner bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs py-2 px-4 text-center font-mono flex items-center justify-center gap-2 z-50 sticky top-0 backdrop-blur-md"
    >
      <i className="fa-solid fa-triangle-exclamation text-amber-400" />
      <span>
        <strong>Scheduled Maintenance Mode:</strong> Portfolio updates are currently in progress. Direct inquiries remain active at {appState.settings?.contactEmail || appState.profile?.email || 'ayushprajapati9669@gmail.com'}.
      </span>
    </div>
  );
}

function AppContent() {
  return (
    <div className="min-h-screen text-alabaster selection:bg-yellow-500/30 selection:text-yellow-100 flex flex-col relative overflow-x-clip">
      <BackgroundLayers />
      <MaintenanceBanner />
      <TelemetryTracker />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-yellow-400 focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold text-black"
      >
        Skip to main content
      </a>
      <Header />
      <Toast />
      <ConfirmModal />
      <LazyModals />
      <main id="main-content" className="flex-1 min-h-screen relative z-10">
        <AppRouter />
      </main>
      <LazyFooter />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SmoothScrollProvider>
          <AppContent />
        </SmoothScrollProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
