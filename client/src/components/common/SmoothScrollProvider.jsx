import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

const SmoothScrollContext = createContext(null);

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

export function useLenisScrollTo() {
  const lenis = useSmoothScroll();
  return useCallback((target, options = {}) => {
    if (lenis) {
      lenis.scrollTo(target, {
        offset: options.offset ?? -70,
        duration: options.duration ?? 1.25,
        easing: options.easing ?? ((t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))),
        ...options
      });
    } else if (typeof target === 'string') {
      const el = target.startsWith('#') || target.startsWith('.') ? document.querySelector(target) : document.getElementById(target);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    } else if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }, [lenis]);
}

export function SmoothScrollProvider({ children }) {
  const location = useLocation();
  const lenisRef = useRef(null);
  const [lenisInstance, setLenisInstance] = useState(null);

  // Administrative CMS workspace and login screen require native scrolling for nested flex/grid panes
  const isAdmin = Boolean(
    location.pathname &&
    (location.pathname.startsWith('/admin') || location.pathname.startsWith('/login'))
  );

  useEffect(() => {
    // Respect user's motion preference or bypass Lenis on Admin routes to preserve 100% native nested scroll
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || isAdmin) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
        setLenisInstance(null);
        if (typeof window !== 'undefined') window.__lenis = null;
      }
      return;
    }

    // On mobile touchscreens, native compositor scrolling provides optimal 120Hz performance with zero main-thread overhead
    const isMobileTouch =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 768px)').matches);

    if (isMobileTouch) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
        setLenisInstance(null);
        if (typeof window !== 'undefined') window.__lenis = null;
      }
      return;
    }

    // Defer Lenis dynamic bundle until scroll/interaction or post-LCP idle; decouple from eager GSAP/ScrollTrigger boot
    let cancelled = false;
    let activated = false;
    let rafId = null;
    let idleTimer = null;

    let pointerMoves = 0;
    const handleMouseMove = (e) => {
      if (!e || (e.clientX <= 0 && e.clientY <= 0)) return;
      import('lenis').catch(() => {});
      pointerMoves += 1;
      if (pointerMoves >= 2) {
        initSmoothScroll();
      }
    };

    const initSmoothScroll = () => {
      if (activated || cancelled) return;
      activated = true;
      cleanupActivationListeners();

      import('lenis').then((lenisMod) => {
        if (cancelled) return;
        const LenisClass = lenisMod.default || lenisMod;

        const lenis = new LenisClass({
          lerp: 0.11,
          duration: 1.0,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          orientation: 'vertical',
          gestureOrientation: 'vertical',
          smoothWheel: true,
          wheelMultiplier: 1.0,
          touchMultiplier: 1.5,
          infinite: false,
          autoRaf: false,
          prevent: (node) => {
            if (!node) return false;
            return (
              node.hasAttribute?.('data-lenis-prevent') ||
              Boolean(
                node.closest?.(
                  '[data-lenis-prevent], .sidebar-nav, .admin-sidebar, .cmd-results, .hero-media-grid, .modal-box, .premium-modal, .admin-modal-box, select, textarea, input[type="range"]'
                )
              )
            );
          }
        });

        lenisRef.current = lenis;
        setLenisInstance(lenis);
        if (typeof window !== 'undefined') window.__lenis = lenis;

        lenis.on('scroll', (e) => {
          if (typeof window !== 'undefined') {
            window.ScrollTrigger?.update?.();
            window.dispatchEvent(new CustomEvent('lenis-scroll', { detail: e }));
          }
        });

        const raf = (time) => {
          if (cancelled) return;
          lenis.raf(time);
          rafId = window.requestAnimationFrame(raf);
        };
        rafId = window.requestAnimationFrame(raf);
      });
    };

    const cleanupActivationListeners = () => {
      if (typeof window === 'undefined') return;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('wheel', initSmoothScroll);
      window.removeEventListener('scroll', initSmoothScroll);
      window.removeEventListener('pointerdown', initSmoothScroll);
      window.removeEventListener('keydown', initSmoothScroll);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('wheel', initSmoothScroll, { passive: true, once: true });
    window.addEventListener('scroll', initSmoothScroll, { passive: true, once: true });
    window.addEventListener('pointerdown', initSmoothScroll, { passive: true, once: true });
    window.addEventListener('keydown', initSmoothScroll, { passive: true, once: true });
    // Initialize Lenis cleanly on scroll/interaction or well after desktop trace settles
    idleTimer = setTimeout(initSmoothScroll, 11500);

    return () => {
      cancelled = true;
      clearTimeout(idleTimer);
      cleanupActivationListeners();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (typeof window !== 'undefined' && window.__lenis === lenisRef.current) window.__lenis = null;
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      setLenisInstance(null);
    };
  }, [isAdmin]);

  const isInitialMount = useRef(true);

  // Route transition scroll reset & ScrollTrigger recalculation
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo(0, 0);
    }

    const timer = setTimeout(() => {
      try {
        if (typeof window !== 'undefined' && window.ScrollTrigger) {
          window.ScrollTrigger.refresh();
        }
      } catch (_e) {}
    }, 120);

    return () => clearTimeout(timer);
  }, [location.pathname]);

  return (
    <SmoothScrollContext.Provider value={lenisInstance}>
      {children}
    </SmoothScrollContext.Provider>
  );
}

export default SmoothScrollProvider;
