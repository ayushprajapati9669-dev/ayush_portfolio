import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { HomePage } from '../pages/Home/Home';
import { useScrollAnimation } from '../hooks/useScrollAnimation';
import { prefetchRoute, routeLoaders } from '../utils/routePrefetch';

// Route-level code splitting for top-tier Lighthouse performance
const ProjectsPage = React.lazy(() => routeLoaders['/projects']().then(m => ({ default: m.ProjectsPage })));
const ProjectDetailPage = React.lazy(() => routeLoaders['/projects/']().then(m => ({ default: m.ProjectDetailPage })));
const AboutPage = React.lazy(() => routeLoaders['/about']().then(m => ({ default: m.AboutPage })));
const JourneyPage = React.lazy(() => routeLoaders['/journey']().then(m => ({ default: m.JourneyPage })));
const SkillsPage = React.lazy(() => routeLoaders['/skills']().then(m => ({ default: m.SkillsPage })));
const CertificatesPage = React.lazy(() => routeLoaders['/certificates']().then(m => ({ default: m.CertificatesPage })));
const ContactPage = React.lazy(() => routeLoaders['/contact']().then(m => ({ default: m.ContactPage })));
const AdminPage = React.lazy(() => routeLoaders['/admin']().then(m => ({ default: m.AdminPage })));

// Preload only the matching lazy route chunk in parallel so initial render never hits a secondary waterfall
if (typeof window !== 'undefined') {
  prefetchRoute(window.location.pathname || '/');
}
const NotFoundPage = React.lazy(() => import('../pages/NotFound/NotFound').then(m => ({ default: m.NotFoundPage })));

function RouteFallback() {
  const [showIndicator, setShowIndicator] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setShowIndicator(true), 160);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-[75vh] flex flex-col items-center justify-center gap-4">
      {showIndicator && (
        <>
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div className="w-10 h-10 rounded-full border-2 border-white/10 border-t-amber-400 animate-spin" />
            <span className="font-mono text-[10px] font-bold text-amber-300">AP</span>
          </div>
          <p className="font-mono text-xs text-slate-400 tracking-widest uppercase">Loading section...</p>
        </>
      )}
    </div>
  );
}

// Global flag: skip transition on the initial page load so FCP/LCP paint immediately with 0 delay
let initialPageLoaded = false;

function PageTransition({ children }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!initialPageLoaded) {
      initialPageLoaded = true;
      return;
    }
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !containerRef.current) return;

    import('gsap').then(({ default: gsap }) => {
      if (!containerRef.current) return;
      gsap.fromTo(
        containerRef.current,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', clearProps: 'all' }
      );
    });
  }, []);

  return (
    <div ref={containerRef} className="w-full flex-1 flex flex-col">
      {children}
    </div>
  );
}

export function AppRouter() {
  const location = useLocation();
  useScrollAnimation(location.pathname);

  // Group admin routes so admin internal tab switching does not trigger full page unmount
  const isAdminRoute = location.pathname.startsWith('/admin') || location.pathname.startsWith('/login');

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes location={location} key={isAdminRoute ? 'admin-root' : location.pathname}>
        <Route path="/" element={<PageTransition><HomePage /></PageTransition>} />
        <Route path="/about" element={<PageTransition><AboutPage /></PageTransition>} />
        <Route path="/journey" element={<PageTransition><JourneyPage /></PageTransition>} />
        <Route path="/achievements" element={<PageTransition><JourneyPage /></PageTransition>} />
        <Route path="/skills" element={<PageTransition><SkillsPage /></PageTransition>} />
        <Route path="/projects" element={<PageTransition><ProjectsPage viewMode="projects" /></PageTransition>} />
        <Route path="/projects/:slug" element={<PageTransition><ProjectDetailPage /></PageTransition>} />
        <Route path="/certificates" element={<PageTransition><CertificatesPage /></PageTransition>} />
        <Route path="/contact" element={<PageTransition><ContactPage /></PageTransition>} />
        <Route path="/connect" element={<PageTransition><ContactPage /></PageTransition>} />
        <Route path="/hire" element={<PageTransition><ContactPage /></PageTransition>} />
        <Route path="/login" element={<AdminPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/guide" element={<AdminPage />} />
        <Route path="/admin/api-docs" element={<AdminPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<PageTransition><NotFoundPage /></PageTransition>} />
      </Routes>
    </Suspense>
  );
}

export default AppRouter;
