import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSmoothScroll } from '../common/SmoothScrollProvider';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { runOnIdle, cancelIdle } from '../../utils/idle';
const VantaBirdsBackground = React.lazy(() => import('../ui/VantaBirdsBackground').then((m) => ({ default: m.VantaBirdsBackground })));

// Deterministic cosmic starfield coordinates to ensure zero SSR/hydration mismatch
const COSMIC_STARS = [
  { id: 1,  top: '8%',  left: '14%', size: 1.5, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
  { id: 2,  top: '15%', left: '82%', size: 2,   type: 'cosmic-star-diamond', twinkle: 'twinkle-2' },
  { id: 3,  top: '22%', left: '46%', size: 1.2, type: 'cosmic-star-gold',    twinkle: 'twinkle-3' },
  { id: 4,  top: '29%', left: '8%',  size: 2.2, type: 'cosmic-star-diamond', twinkle: 'twinkle-1' },
  { id: 5,  top: '35%', left: '74%', size: 1.4, type: 'cosmic-star-gold',    twinkle: 'twinkle-2' },
  { id: 6,  top: '42%', left: '28%', size: 1.8, type: 'cosmic-star-diamond', twinkle: 'twinkle-3' },
  { id: 7,  top: '49%', left: '92%', size: 1.2, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
  { id: 8,  top: '56%', left: '19%', size: 2.4, type: 'cosmic-star-diamond', twinkle: 'twinkle-2' },
  { id: 9,  top: '63%', left: '62%', size: 1.5, type: 'cosmic-star-gold',    twinkle: 'twinkle-3' },
  { id: 10, top: '71%', left: '38%', size: 1.2, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
  { id: 11, top: '78%', left: '85%', size: 2.0, type: 'cosmic-star-diamond', twinkle: 'twinkle-2' },
  { id: 12, top: '85%', left: '12%', size: 1.6, type: 'cosmic-star-gold',    twinkle: 'twinkle-3' },
  { id: 13, top: '92%', left: '53%', size: 2.2, type: 'cosmic-star-diamond', twinkle: 'twinkle-1' },
  { id: 14, top: '12%', left: '65%', size: 1.2, type: 'cosmic-star-gold',    twinkle: 'twinkle-2' },
  { id: 15, top: '25%', left: '22%', size: 1.5, type: 'cosmic-star-diamond', twinkle: 'twinkle-3' },
  { id: 16, top: '39%', left: '88%', size: 1.8, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
  { id: 17, top: '51%', left: '4%',  size: 1.2, type: 'cosmic-star-diamond', twinkle: 'twinkle-2' },
  { id: 18, top: '67%', left: '78%', size: 2.0, type: 'cosmic-star-gold',    twinkle: 'twinkle-3' },
  { id: 19, top: '74%', left: '24%', size: 1.4, type: 'cosmic-star-diamond', twinkle: 'twinkle-1' },
  { id: 20, top: '88%', left: '70%', size: 1.6, type: 'cosmic-star-gold',    twinkle: 'twinkle-2' },
  { id: 21, top: '18%', left: '36%', size: 1.2, type: 'cosmic-star-diamond', twinkle: 'twinkle-3' },
  { id: 22, top: '32%', left: '95%', size: 1.8, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
  { id: 23, top: '46%', left: '50%', size: 1.5, type: 'cosmic-star-diamond', twinkle: 'twinkle-2' },
  { id: 24, top: '59%', left: '33%', size: 2.2, type: 'cosmic-star-gold',    twinkle: 'twinkle-3' },
  { id: 25, top: '81%', left: '44%', size: 1.2, type: 'cosmic-star-diamond', twinkle: 'twinkle-1' },
  { id: 26, top: '95%', left: '20%', size: 1.7, type: 'cosmic-star-gold',    twinkle: 'twinkle-2' },
  { id: 27, top: '6%',  left: '50%', size: 1.4, type: 'cosmic-star-diamond', twinkle: 'twinkle-3' },
  { id: 28, top: '96%', left: '88%', size: 1.9, type: 'cosmic-star-gold',    twinkle: 'twinkle-1' },
];

export function BackgroundLayers() {
  const location = useLocation();
  const isHome = location.pathname === '/';

  // Detect admin or login pages — no public background effects
  const isAdmin = Boolean(
    location.pathname &&
    (location.pathname.startsWith('/admin') || location.pathname.startsWith('/login'))
  );

  const [show3dFx, setShow3dFx] = useState(false);
  const [showLandscape, setShowLandscape] = useState(() => {
    if (typeof window === 'undefined' || isAdmin) return false;
    return window.innerWidth >= 768;
  });

  const progressBarRef = useRef(null);
  const landscapeImgRef = useRef(null);
  const horizonBreathRef = useRef(null);
  const birdsWrapRef = useRef(null);
  const goldGlowRef = useRef(null);
  const scrollProgressRef = useRef(0);
  const lastBroadcastProgressRef = useRef(-1);

  // Defer WebGL Three.js scene & mobile landscape photo until post-LCP idle / interaction
  useEffect(() => {
    if (typeof window === 'undefined' || isAdmin) {
      setShow3dFx(false);
      setShowLandscape(false);
      return;
    }

    const reduceMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobile = window.innerWidth < 768;

    let mounted = true;
    let fxTimer = null;
    let fxIdle = null;
    let landscapeIdle = null;

    if (!isMobile) {
      setShowLandscape(true);
    } else {
      landscapeIdle = setTimeout(() => {
        if (mounted) setShowLandscape(true);
      }, 9500);
    }

    if (reduceMotion) {
      setShow3dFx(false);
      return () => {
        mounted = false;
        clearTimeout(landscapeIdle);
      };
    }

    const activateFx = () => {
      if (!mounted) return;
      setShow3dFx(true);
      setShowLandscape(true);
      clearTimeout(landscapeIdle);
      cleanupListeners();
    };

    const activateFxOnRealMove = (e) => {
      if (e && !(e.clientX > 0 || e.clientY > 0)) return;
      activateFx();
    };

    const cleanupListeners = () => {
      window.removeEventListener('scroll', activateFx);
      window.removeEventListener('pointerdown', activateFx);
      window.removeEventListener('touchstart', activateFx);
      window.removeEventListener('keydown', activateFx);
      window.removeEventListener('mousemove', activateFxOnRealMove);
    };

    window.addEventListener('scroll', activateFx, { passive: true, once: true });
    window.addEventListener('pointerdown', activateFx, { passive: true, once: true });
    window.addEventListener('touchstart', activateFx, { passive: true, once: true });
    window.addEventListener('keydown', activateFx, { passive: true, once: true });

    // On desktop, activate 3D Twilight Birds immediately on first real pointer move or well after initial paint; on mobile load strictly on engagement
    if (!isMobile) {
      window.addEventListener('mousemove', activateFxOnRealMove, { passive: true });
      fxTimer = setTimeout(() => {
        fxIdle = runOnIdle(activateFx, { timeout: 2500 });
      }, 13000);
    }

    return () => {
      mounted = false;
      clearTimeout(fxTimer);
      cancelIdle(fxIdle);
      clearTimeout(landscapeIdle);
      cleanupListeners();
    };
  }, [isAdmin]);

  const lenis = useSmoothScroll();

  // Direct DOM scroll visual updates (zero React re-renders during scroll)
  useEffect(() => {
    if (typeof window === 'undefined' || isAdmin) return;

    const applyScrollVisuals = (progress) => {
      const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
      scrollProgressRef.current = clamped;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${clamped})`;
      }
      if (landscapeImgRef.current) {
        landscapeImgRef.current.style.transform = `translate3d(0, ${Math.min(100, clamped * 120)}px, 0) scale(1.02)`;
        landscapeImgRef.current.style.opacity = String(isHome ? Math.max(0.08, 0.92 - clamped * 2.8) : 0.16);
      }
      if (horizonBreathRef.current) {
        horizonBreathRef.current.style.opacity = String(Math.max(0, 1 - clamped * 3.5));
      }
      if (birdsWrapRef.current) {
        birdsWrapRef.current.style.opacity = String(Math.max(0, 1 - clamped * 3.2));
      }
      if (goldGlowRef.current) {
        goldGlowRef.current.style.opacity = String(Math.max(0, 1 - clamped * 3.2));
      }
      if (
        typeof window !== 'undefined' &&
        (Math.abs(clamped - lastBroadcastProgressRef.current) >= 0.02 ||
          (clamped >= 0.35 && lastBroadcastProgressRef.current < 0.35) ||
          (clamped < 0.35 && lastBroadcastProgressRef.current >= 0.35))
      ) {
        lastBroadcastProgressRef.current = clamped;
        window.dispatchEvent(new CustomEvent('argon-bg-scroll', { detail: clamped }));
      }
    };

    applyScrollVisuals(scrollProgressRef.current);

    if (lenis) {
      const onLenisScroll = (e) => {
        if (typeof e.progress === 'number') {
          applyScrollVisuals(e.progress);
        }
      };
      lenis.on('scroll', onLenisScroll);
      return () => {
        if (typeof lenis.off === 'function') {
          lenis.off('scroll', onLenisScroll);
        }
      };
    }

    const handleScroll = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (totalScroll > 0) {
        applyScrollVisuals(window.scrollY / totalScroll);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isAdmin, isHome, lenis, showLandscape]);

  return (
    <>
      {/* Top Hairline Scroll Progress Bar */}
      {!isAdmin && (
        <div
          ref={progressBarRef}
          className="scroll-progress-bar"
          style={{ transform: 'scaleX(0)' }}
          aria-hidden="true"
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          PUBLIC 3D CINEMATIC BACKGROUND SYSTEM
          Hidden on /admin and /login routes
      ══════════════════════════════════════════════════════════════════ */}
      {!isAdmin && (
        <div
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
          style={{ contain: 'layout style paint' }}
          aria-hidden="true"
        >
          {/* Layer 0: Base Ambient Twilight Deep Obsidian Sky Canvas */}
          <div
            className="absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse 140% 90% at 50% -10%, #121422 0%, #08090f 40%, #040507 100%)'
            }}
          />

          {/* Layer 0.5: Deep Obsidian Celestial Highlights */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(ellipse 90% 45% at 50% 0%, rgba(212, 175, 55, 0.045) 0%, rgba(212, 175, 55, 0.01) 50%, transparent 80%), radial-gradient(circle at 12% 45%, rgba(212, 175, 55, 0.02) 0%, transparent 40%), radial-gradient(circle at 88% 60%, rgba(56, 189, 248, 0.02) 0%, transparent 40%)'
            }}
          />

          {/* Layer 1: High-Resolution Cinematic Dusk Landscape (Optimized WebP format)
              Softly dissolves on scroll so content sections rest on pure high-contrast obsidian */}
          {showLandscape && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
              <img
                ref={landscapeImgRef}
                src="/images/cinematic-dusk-landscape.webp"
                alt=""
                width="1920"
                height="1080"
                className="w-full h-full object-cover object-bottom will-change-transform"
                style={{
                  transform: 'translate3d(0, 0px, 0) scale(1.02)',
                  opacity: isHome ? 0.92 : 0.16
                }}
                loading="lazy"
                fetchpriority="low"
                decoding="async"
              />
            </div>
          )}

          {/* Layer 2: Dynamic Living Horizon Warmth Breath */}
          <div
            ref={horizonBreathRef}
            className="dusk-horizon-breath pointer-events-none transition-opacity duration-500"
            style={{ opacity: 1 }}
            aria-hidden="true"
          />

          {/* Layer 3: Peaceful Twilight Birds Flocking Engine */}
          <div
            ref={birdsWrapRef}
            className="absolute inset-0 pointer-events-none transition-opacity duration-700 ease-out"
            style={{ opacity: 1 }}
            aria-hidden="true"
          >
            {show3dFx && (
              <ErrorBoundary fallback={null}>
                <React.Suspense fallback={null}>
                  <VantaBirdsBackground />
                </React.Suspense>
              </ErrorBoundary>
            )}
          </div>

          
          {/* Layer 4: Precision Readability Veil
              Softens center area so foreground typography and 3D UI cards pop with WCAG AAA clarity */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: 'radial-gradient(ellipse 75% 62% at 50% 38%, rgba(4, 5, 8, 0.78) 0%, rgba(4, 5, 8, 0.48) 50%, rgba(4, 5, 8, 0.12) 80%, transparent 100%)'
            }}
          />

          {/* Layer 5: Top Navbar Scrim for crisp header readability */}
          <div
            className="absolute inset-x-0 top-0 h-40 pointer-events-none"
            style={{
              background: 'linear-gradient(to bottom, rgba(4, 5, 7, 0.88) 0%, rgba(4, 5, 7, 0.4) 60%, transparent 100%)'
            }}
          />

          {/* Layer 6: Smooth Horizon Blend into Subsequent Content Sections */}
          <div
            className="absolute inset-x-0 bottom-0 h-56 pointer-events-none"
            style={{
              background: 'linear-gradient(to bottom, transparent 0%, rgba(4, 5, 7, 0.6) 45%, #040507 100%)'
            }}
          />
        </div>
      )}

      {/* Gold Radial Horizon Ambient Base Glow */}
      <div
        ref={goldGlowRef}
        className="pointer-events-none fixed bottom-0 left-1/2 -translate-x-1/2 w-[900px] max-w-[100vw] h-[360px] z-0 transition-opacity duration-500"
        style={{
          opacity: 1,
          background: 'radial-gradient(ellipse 70% 60% at 50% 100%, rgba(212, 175, 55, 0.06), rgba(212, 175, 55, 0.015) 55%, transparent 75%)'
        }}
        aria-hidden="true"
      />

      {/* Living Atmospheric Aurora Nebulae */}
      <div className="liquid-bg" aria-hidden="true">
        <div className="aurora-blob aurora-1" />
        <div className="aurora-blob aurora-2" />
        <div className="aurora-blob aurora-3" />
      </div>

      {/* Cosmic Starlight Twinkle Field */}
      {!isAdmin && (
        <div className="cosmic-starfield" aria-hidden="true">
          {COSMIC_STARS.map((star) => (
            <div
              key={star.id}
              className={`cosmic-star ${star.type} ${star.twinkle}`}
              style={{
                top: star.top,
                left: star.left,
                width: `${star.size}px`,
                height: `${star.size}px`
              }}
            />
          ))}
        </div>
      )}

      {/* High-End Micro-Film Grain Overlay */}
      <div className="bg-noise" aria-hidden="true" />

    </>
  );
}
