import React, { useState, useEffect, useRef } from 'react';
import '../../styles/components/editorial-hero.css';
import { useNavigate } from 'react-router-dom';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { resolveMediaUrl } from '../../services/api';
import { useSmoothScroll } from '../../components/common/SmoothScrollProvider';
import { ScrollReactivePortraitParticles } from '../../components/particles/ScrollReactivePortraitParticles';
import { LazyInView } from '../../components/common/LazyInView';
import { ErrorBoundary } from '../../components/common/ErrorBoundary';
import {
  extractHeroTagline,
  normalizeDisplayName,
  parseHeroTaglineLines,
  renderHeroHeadlineLine,
  stripEditorialMarkers
} from '../../utils/editorialText';

const loadHomeBelowTheFold = () => {
  return import('./components/HomeBelowTheFold')
    .then((m) => ({ default: m.HomeBelowTheFold }))
    .catch((err) => {
      // Retry after a brief interval if network was interrupted
      return new Promise((resolve) => setTimeout(resolve, 1500))
        .then(() => import('./components/HomeBelowTheFold'))
        .then((m) => ({ default: m.HomeBelowTheFold }))
        .catch(() => {
          // If retry also fails (e.g. completely offline), return recoverable fallback
          return {
            default: function BelowFoldRecoverableFallback() {
              return (
                <div className="mx-auto max-w-7xl px-4 py-20 text-center min-h-[400px] flex flex-col items-center justify-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto text-amber-400">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </div>
                  <p className="text-stonewarm text-sm font-mono max-w-md">
                    Connection interrupted while loading portfolio sections.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') window.location.reload();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-amber-400/40 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 font-mono text-xs transition-all cursor-pointer"
                  >
                    <span>Retry Connection</span>
                    <span>↻</span>
                  </button>
                </div>
              );
            }
          };
        });
    });
};

const HomeBelowTheFold = React.lazy(loadHomeBelowTheFold);
import { playTick } from '../../utils/audio';
import { runOnIdle, cancelIdle } from '../../utils/idle';
import { SEO } from '../../components/SEO';
import { personSchema, websiteSchema } from '../../utils/seo';

let _gsapInstance = null;
const getGsap = async () => {
  if (_gsapInstance) return _gsapInstance;
  if (typeof window !== 'undefined' && window.gsap) {
    _gsapInstance = window.gsap;
    return _gsapInstance;
  }
  const mod = await import('gsap');
  _gsapInstance = mod.default || mod;
  if (typeof window !== 'undefined') window.gsap = _gsapInstance;
  return _gsapInstance;
};

export function HomePage() {
  const { appState, isHydrating, openResumeModal, showToast } = usePortfolio();
  const lenis = useSmoothScroll();
  const navigate = useNavigate();
  const p = appState.profile || {};
  const s = appState.settings || {};
  const [highlightedProjectId, setHighlightedProjectId] = useState(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [forceBelowFold, setForceBelowFold] = useState(false);

  const handleCopyEmail = () => {
    const email = p.email || s.contactEmail || 'ayushprajapati9669@gmail.com';
    navigator.clipboard.writeText(email);
    setCopiedEmail(true);
    if (showToast) showToast('Email copied to clipboard!');
    setTimeout(() => setCopiedEmail(false), 2500);
  };

  const containerRef = useRef(null);
  const heroRef = useRef(null);
  const portraitStageRef = useRef(null);
  const heroImgRef = useRef(null);
  const heroPhotoBoxRef = useRef(null);
  const [isPhotoWide, setIsPhotoWide] = useState(false);

  const checkPhotoFit = React.useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1000) return;
    if (heroImgRef.current && heroPhotoBoxRef.current) {
      const img = heroImgRef.current;
      const box = heroPhotoBoxRef.current;
      if (img.naturalWidth && img.naturalHeight && box.clientHeight) {
        setIsPhotoWide(img.naturalWidth / img.naturalHeight > box.clientWidth / box.clientHeight);
      }
    }
  }, []);

  useEffect(() => {
    const idleHandle = runOnIdle(checkPhotoFit, { timeout: 1500 });
    window.addEventListener('resize', checkPhotoFit);

    // Pre-warm HomeBelowTheFold chunk silently on real pointer move/touch so fast scrolling never stalls on network
    let prefetched = false;
    const warmBelowFold = (e) => {
      if (prefetched) return;
      if (e && e.type === 'mousemove' && !(e.clientX > 0 || e.clientY > 0)) return;
      prefetched = true;
      import('./components/HomeBelowTheFold').catch(() => {});
      window.removeEventListener('mousemove', warmBelowFold);
      window.removeEventListener('touchstart', warmBelowFold);
    };
    window.addEventListener('mousemove', warmBelowFold, { passive: true });
    window.addEventListener('touchstart', warmBelowFold, { passive: true, once: true });

    return () => {
      cancelIdle(idleHandle);
      window.removeEventListener('resize', checkPhotoFit);
      window.removeEventListener('mousemove', warmBelowFold);
      window.removeEventListener('touchstart', warmBelowFold);
    };
  }, []);

  const VERIFIED_CLOUDINARY_PORTRAIT = 'https://res.cloudinary.com/drbehqnnv/image/upload/v1796497360/dlkznkc2tzfhjyimtrcs.webp';
  const isLegacyCeiling = (u) =>
    !u ||
    (typeof u === 'string' &&
      (u.startsWith('data:image/webp;base64,UklGRt5SAABXRUJQV') ||
        u === '/images/ayush-portrait-new.jpg' ||
        u === '/images/ayush-portrait-new.webp' ||
        u.includes('hero_cutout_1794562459704_847')));
  const heroPortraitUrl = resolveMediaUrl(
    (p.portrait?.url && !isLegacyCeiling(p.portrait.url))
      ? p.portrait.url
      : (p.photoUrl && !isLegacyCeiling(p.photoUrl))
      ? p.photoUrl
      : VERIFIED_CLOUDINARY_PORTRAIT
  );
  const ui = appState.uiLabels || {};

  const publishedProjects = (appState.projects || [])
    .filter((proj) => proj.status === 'published')
    .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));

  const allSkillItems = (appState.skills || []).flatMap((g) =>
    (Array.isArray(g?.items) ? g.items : []).filter((item) => item && item.isVisible !== false)
  );
  const coreTechList = allSkillItems.map((item) => ({ name: item.name, label: item.name }));
  const certificates = (appState.certificates || []).filter(
    (c) =>
      c &&
      typeof c === 'object' &&
      c.id &&
      !/^cert[1-5]$/i.test(String(c.id)) &&
      c.published === true &&
      ['verified', 'accredited', 'published'].includes(String(c.status || '').toLowerCase())
  );
  const milestoneCount = Array.isArray(p.learningJourney)
    ? p.learningJourney.filter((m) => m && m.published !== false).length
    : 0;

  const goTo = (route) => {
    playTick();
    navigate(route);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const scrollToSection = (id) => {
    playTick();
    setForceBelowFold(true);
    const tryScroll = () => {
      const targetEl = document.getElementById(id) || document.querySelector(`.${id}`);
      if (lenis && targetEl) {
        lenis.scrollTo(targetEl, {
          offset: -70,
          duration: 1.35,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
        });
        return true;
      }
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth' });
        return true;
      }
      return false;
    };
    if (!tryScroll()) {
      setTimeout(() => {
        if (!tryScroll()) goTo('/projects');
      }, 250);
    }
  };

  // Helper to run gsap action safely (using cached instance or dynamic import)
  const runGsap = (callback) => {
    if (_gsapInstance) {
      callback(_gsapInstance);
    } else {
      getGsap().then(callback).catch(() => {});
    }
  };

  // 3D Card tilt physics
  const handleCardMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    card.style.setProperty('--mouse-x', `${x}px`);
    card.style.setProperty('--mouse-y', `${y}px`);

    runGsap((gsap) => {
      gsap.to(card, {
        rotateX: ((y - rect.height / 2) / rect.height) * -4,
        rotateY: ((x - rect.width / 2) / rect.width) * 4,
        transformPerspective: 1200,
        duration: 0.35,
        ease: 'power2.out'
      });
    });
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    runGsap((gsap) => {
      gsap.to(card, {
        rotateX: 0,
        rotateY: 0,
        duration: 0.8,
        ease: 'elastic.out(1, 0.3)'
      });
    });
  };

  // Portrait Micro-Parallax
  const handlePortraitMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const stage = portraitStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.05;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.05;

    runGsap((gsap) => {
      gsap.to('.hero-portrait-img', {
        x,
        y,
        rotateY: x * 0.6,
        rotateX: -y * 0.6,
        duration: 0.4,
        ease: 'power2.out'
      });
    });
  };

  const handlePortraitMouseLeave = () => {
    runGsap((gsap) => {
      gsap.to('.hero-portrait-img', {
        x: 0,
        y: 0,
        rotateY: 0,
        rotateX: 0,
        duration: 0.8,
        ease: 'power3.out'
      });
    });
  };

  // Magnetic Button Physics
  const handleMagneticMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.28;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.28;

    runGsap((gsap) => {
      gsap.to(el, { x, y, duration: 0.35, ease: 'power2.out' });
    });
  };

  const handleMagneticMouseLeave = (e) => {
    const el = e.currentTarget;
    runGsap((gsap) => {
      gsap.to(el, { x: 0, y: 0, duration: 0.75, ease: 'elastic.out(1, 0.3)' });
    });
  };

  // Desktop Luxury Editorial Hero Entrance Timeline
  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobileDevice = typeof window !== 'undefined' && window.innerWidth < 768;
    if (reduceMotion || isMobileDevice || !containerRef.current) return;

    let cancelled = false;
    let heroRaf = null;
    let ctx = null;

    getGsap().then((gsap) => {
      if (cancelled || !containerRef.current) return;
      ctx = gsap.context(() => {
        heroRaf = requestAnimationFrame(() => {
          if (!containerRef.current) return;
          const heroTl = gsap.timeline({ defaults: { ease: 'power3.out', force3D: true } });
          const d1 = 0.4;
          const d2 = 0.35;
          const d3 = 0.35;
          const d4 = 0.35;

          heroTl
            .fromTo(
              '.hero-announcement-capsule',
              { y: 12, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: d2,
                ease: 'power2.out',
                clearProps: 'all'
              }
            )
            .fromTo(
              '.hero-features-strip',
              { y: 16, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: d4,
                ease: 'power2.out',
                clearProps: 'all'
              },
              '-=0.2'
            );
        });
      }, containerRef);
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (heroRaf) cancelAnimationFrame(heroRaf);
      if (ctx) ctx.revert();
    };
  }, []);



  return (
    <div ref={containerRef} className="relative overflow-hidden">
      <SEO
        title={s.seoTitle || s.siteTitle || `${p.displayName || p.name || 'Ayush Prajapati'} | Full-Stack Developer & Software Engineer`}
        description={s.seoDescription || p.headline || 'Full-Stack Developer crafting high-performance web products, scalable backend systems, and interactive architectures.'}
        schema={[personSchema(p), websiteSchema(p)]}
      />

      {/* =========================================================================
          HERO SECTION (Image 1 Sarthak Sharma Composition + Image 4 Photo)
          ========================================================================= */}
      <section ref={heroRef} className="hero-editorial-stage">
        {/* Hero Right-Side Portrait with Scroll-Reactive Particle Dissolve Engine (Razorpay AI Builders Inspired) */}
        <div ref={heroPhotoBoxRef} className="hero-photo-container">
          <ScrollReactivePortraitParticles
            imageUrl={heroPortraitUrl}
            alt={p.portrait?.alt || p.displayName || p.name || 'Ayush Prajapati'}
            imgClassName={`hero-photo-img ${isPhotoWide ? 'wide' : ''}`}
            onPhotoFit={checkPhotoFit}
          />
        </div>

        {/* Center / Left-Aligned Showcase matching Reference Image 1 & index (14).html */}
        <div className="hero-center-showcase">
          {/* Top Announcement Capsule Pill with Pulsing Green Indicator */}
          <div
            className="hero-announcement-capsule"
            onClick={() => scrollToSection('home-cta-banner')}
            role="button"
            tabIndex={0}
          >
            <span className="hero-status-dot" aria-hidden="true" />
            <span>{p.availabilityLabel || 'Available for full-stack & engineering roles'}</span>
            <span className="capsule-arrow" aria-hidden="true">→</span>
          </div>

          {/* Hero Editorial Headline & Dynamic Display Name */}
          {(() => {
            const displayName = normalizeDisplayName(p.displayName || p.name, 'Ayush Prajapati');
            const heroTagline = extractHeroTagline(p.headline, 'From blank screen to live product.');
            const taglineLines = parseHeroTaglineLines(p.headline, 'From blank screen to live product.');
            const accessibleTagline = stripEditorialMarkers(heroTagline || 'From blank screen to live product.');
            const accessibleTitle = [accessibleTagline, `That’s ${displayName}.`].filter(Boolean).join(' ');

            return (
              <h1 className="hero-modern-title hero-editorial-title" aria-label={accessibleTitle}>
                {taglineLines.map((line, idx) => (
                  <span key={idx} className="hero-title-line">
                    {renderHeroHeadlineLine(line)}
                  </span>
                ))}
                <span className="hero-title-name">
                  That’s{' '}
                  <span className="hero-name-shimmer" aria-hidden="true">
                    {displayName.split('').map((char, i) => (
                      <span
                        key={i}
                        className={`hero-name-letter${char === ' ' ? ' hero-name-space' : ''}`}
                        style={{ '--i': i }}
                      >
                        {char === ' ' ? '\u00A0' : char}
                      </span>
                    ))}
                  </span>.
                </span>
              </h1>
            );
          })()}
        </div>

        {/* Bottom Hero Features Strip matching Image 1 & index (14).html */}
        <div className="hero-features-strip">
          <button
            type="button"
            onClick={() => {
              playTick();
              navigate('/projects');
            }}
            className="hero-feature-item"
            title="Go to Projects Page"
          >
            <span className="hero-feature-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
            </span>
            <span>{p.primaryCtaText ? p.primaryCtaText : <>See my <strong>projects</strong></>}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playTick();
              if (openResumeModal) openResumeModal();
            }}
            className="hero-feature-item"
            title="Open Interactive Resume"
          >
            <span className="hero-feature-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current stroke-2">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <polyline points="14 3 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </span>
            <span>{p.secondaryCtaText || 'Download Resume'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playTick();
              navigate('/contact');
            }}
            className="hero-feature-item"
            title={`Send ${p.displayName || p.name || 'Ayush'} a direct message`}
          >
            <span className="hero-feature-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current stroke-2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </span>
            <span>Send a <strong>message</strong></span>
          </button>
        </div>
      </section>



      {/* Main Home Content Sections — Viewport-gated so Hero LCP & TBT stay uncontested on initial load */}
      <ErrorBoundary
        title="Portfolio Modules Recovered"
        message="Network constraints interrupted chunk delivery. Click below to retry loading."
      >
        <LazyInView
          rootMargin="0px 0px -12% 0px"
          minHeight="1200px"
          forceLoad={forceBelowFold}
        >
          <HomeBelowTheFold
            ui={ui}
            p={p}
            s={s}
            coreTechList={coreTechList}
            publishedProjects={publishedProjects}
            allSkillItems={allSkillItems}
            certificates={certificates}
            milestoneCount={milestoneCount}
            isHydrating={isHydrating}
            goTo={goTo}
            handleCardMouseMove={handleCardMouseMove}
            handleCardMouseLeave={handleCardMouseLeave}
            handleCopyEmail={handleCopyEmail}
            copiedEmail={copiedEmail}
            handleMagneticMouseMove={handleMagneticMouseMove}
            handleMagneticMouseLeave={handleMagneticMouseLeave}
          />
        </LazyInView>
      </ErrorBoundary>
    </div>
  );
}
