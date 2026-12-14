import React, { useState, useEffect, useRef } from 'react';
import '../../../styles/components/home-below-the-fold.css';
import { LazyInView } from '../../../components/common/LazyInView';
import { TiltCard } from '../../../components/ui/TiltCard';
import { prefetchRoute } from '../../../utils/routePrefetch';
import {
  formatEditorialString,
  DEFAULT_HOME_INTRO_EYEBROW,
  DEFAULT_HOME_INTRO_HEADING,
  DEFAULT_CONTACT_REACH_DESC,
  resolveHomeIntroHeading
} from '../../../utils/editorialText';

const InteractiveMeshWave = React.lazy(() =>
  import('../../../components/ui/InteractiveMeshWave').then((m) => ({ default: m.InteractiveMeshWave }))
);
const CinematicParticleCard = React.lazy(() =>
  import('../../../components/ui/CinematicParticleCard').then((m) => ({ default: m.CinematicParticleCard }))
);
const TechLogo = React.lazy(() =>
  import('../../../components/common/TechLogos').then((m) => ({ default: m.TechLogo }))
);
const ScrollWriteText = React.lazy(() =>
  import('../../../components/common/ScrollWriteText').then((m) => ({ default: m.ScrollWriteText }))
);

export function HomeBelowTheFold({
  ui = {},
  p = {},
  s = {},
  coreTechList = [],
  publishedProjects = [],
  allSkillItems = [],
  certificates = [],
  milestoneCount = 0,
  isHydrating = false,
  goTo,
  handleCardMouseMove,
  handleCardMouseLeave,
  handleCopyEmail,
  copiedEmail,
  handleMagneticMouseMove,
  handleMagneticMouseLeave
}) {
  const foldRef = useRef(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const displayName = p.displayName || p.name || 'Ayush Prajapati';
  const effectiveEmail = p.email || s.contactEmail || 'ayushprajapati9669@gmail.com';
  const effectivePhone = p.phone || s.contactPhone || '(+91) 9669802554';
  const telHref = effectivePhone.replace(/[^0-9+]/g, '') || effectivePhone;
  const directReachHeading =
    (typeof ui.contactReachDesc === 'string' && ui.contactReachDesc.trim()) ||
    (typeof ui.homeBannerHeading === 'string' && ui.homeBannerHeading.trim()) ||
    DEFAULT_CONTACT_REACH_DESC;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
    }
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobileOrTablet = typeof window !== 'undefined' && (window.innerWidth < 1024 || ('ontouchstart' in window));
    if (reduceMotion || isMobileOrTablet || !foldRef.current) return;

    let ctx = null;
    let cancelled = false;
    let refreshTimer = null;

    Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([gsapMod, stMod]) => {
      if (cancelled || !foldRef.current) return;
      const gsap = gsapMod.default || gsapMod;
      const { ScrollTrigger } = stMod;
      gsap.registerPlugin(ScrollTrigger);
      if (typeof window !== 'undefined') window.ScrollTrigger = ScrollTrigger;

      ctx = gsap.context(() => {

        // 1. Bento Intro & Focus Areas (subtle fail-open entrance so elements never stick invisible)
        gsap.from('.bento-section .bento-header > *', {
          scrollTrigger: {
            trigger: '.bento-section',
            start: 'top 96%',
            once: true
          },
          y: 16,
          opacity: 0.72,
          stagger: 0.08,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'all'
        });

        gsap.from('.bento-bio-card', {
          scrollTrigger: {
            trigger: '.bento-section',
            start: 'top 95%',
            once: true
          },
          y: 16,
          opacity: 0.72,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'all'
        });

        const particleCard = foldRef.current?.querySelector('.particle-container');
        if (particleCard) {
          gsap.from(particleCard, {
            scrollTrigger: {
              trigger: '.bento-section',
              start: 'top 95%',
              once: true
            },
            y: 16,
            opacity: 0.72,
            duration: 0.55,
            ease: 'power2.out',
            clearProps: 'all'
          });
        }

        // 2. Directory Navigation Buttons
        const navBtns = foldRef.current?.querySelectorAll('.home-nav-executive-btn, .home-nav-btn');
        if (navBtns && navBtns.length > 0) {
          gsap.from(navBtns, {
            scrollTrigger: {
              trigger: '#portfolio-directories',
              start: 'top 96%',
              once: true
            },
            y: 14,
            opacity: 0.75,
            stagger: 0.07,
            duration: 0.5,
            ease: 'power2.out',
            clearProps: 'all'
          });
        }

        // 3. CTA Banner
        gsap.from('.home-cta-banner', {
          scrollTrigger: {
            trigger: '.home-cta-banner',
            start: 'top 96%',
            once: true
          },
          scale: 0.985,
          opacity: 0.78,
          y: 16,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'all'
        });
      }, foldRef);

      ScrollTrigger.refresh();
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      if (ctx) ctx.revert();
    };
  }, []);

  return (
    <div ref={foldRef} className="mx-auto max-w-7xl px-4 pb-32 sm:pb-24 space-y-24 mt-12 sm:mt-16">
      {/* =========================================================================
          SECTION 01: Bento Introduction & Focus Areas
          ========================================================================= */}
      <section id="bento-section" className="bento-section space-y-10 border-t hairline-border pt-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="bento-header lg:col-span-6 space-y-4">
            <ScrollWriteText
              as="p"
              className="font-mono text-xs font-semibold uppercase tracking-widest text-vermilion"
              mode="scramble"
              scrambleDuration={20}
            >
              {ui.homeIntroEyebrow || DEFAULT_HOME_INTRO_EYEBROW}
            </ScrollWriteText>
            <ScrollWriteText
              as="h2"
              className="font-editorial text-4xl sm:text-5xl lg:text-6xl text-alabaster leading-tight font-normal"
              mode="mask"
              stagger={0.035}
              highlightWords={['Technology', 'People']}
            >
              {formatEditorialString(
                resolveHomeIntroHeading(ui.homeIntroHeading),
                DEFAULT_HOME_INTRO_HEADING
              )}
            </ScrollWriteText>
          </div>

          {/* Interactive 3D Three.js GLSL Undulating Wave Displacement */}
          <div className="lg:col-span-6 h-[270px] sm:h-[310px] rounded-3xl border border-white/10 hover:border-gold/40 bg-gradient-to-b from-[#13131c]/95 via-[#0a0a0f]/98 to-[#060608] backdrop-blur-xl relative overflow-hidden group shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)] transition-all duration-500">
            {/* Subtle ambient warm gold glow behind 3D wave */}
            <div
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_65%,rgba(180,165,130,0.035),transparent_72%)]"
              aria-hidden="true"
            />
            <div className="absolute bottom-3 right-4 z-10 font-mono text-xs text-slate-400 pointer-events-none">
              {isTouchDevice ? 'Touch to ripple' : 'Hover to ripple'}
            </div>
            <LazyInView rootMargin="100px 0px" minHeight="270px" className="absolute inset-0">
              <InteractiveMeshWave className="absolute inset-0" />
            </LazyInView>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
          <TiltCard
            className="bento-bio-card order-1 lg:order-1 lg:col-span-6 glass-card rounded-3xl p-6 sm:p-8 space-y-4 text-stonewarm leading-relaxed cursor-default transition-shadow hover:shadow-cyan-500/10 flex flex-col justify-between"
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
          >
            <div className="space-y-4">
              {(!p.aboutBio || p.aboutBio.length === 0) && isHydrating ? (
                <div className="space-y-3 animate-pulse" aria-label="Loading biography">
                  <div className="h-4 w-full rounded bg-white/10" />
                  <div className="h-4 w-11/12 rounded bg-white/[0.07]" />
                  <div className="h-4 w-4/5 rounded bg-white/[0.06]" />
                  <div className="h-4 w-5/6 rounded bg-white/[0.05] pt-2" />
                </div>
              ) : (
                (p.aboutBio || []).map((para, i) => (
                  <p key={i} className="text-sm sm:text-base leading-relaxed">{para}</p>
                ))
              )}
            </div>
            <div className="pt-4 border-t hairline-border flex flex-wrap items-center gap-2.5 text-xs font-mono">
              <a
                href={`mailto:${effectiveEmail}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-400/40 text-amber-300 hover:text-amber-200 transition-all text-xs"
                title={`Email ${displayName}`}
              >
                <i className="fa-regular fa-envelope text-amber-400" />
                <span>{effectiveEmail}</span>
              </a>
              <a
                href={`tel:${telHref}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-400/40 text-slate-300 hover:text-white transition-all text-xs"
                title={`Call ${displayName}`}
              >
                <i className="fa-solid fa-phone text-amber-400" />
                <span>{effectivePhone}</span>
              </a>
            </div>
          </TiltCard>

          <div className="order-2 lg:order-2 lg:col-span-6 flex items-stretch">
            <LazyInView rootMargin="120px 0px" minHeight="240px" className="h-full w-full">
              <CinematicParticleCard className="h-full min-h-[240px] sm:min-h-[300px] lg:min-h-[380px]" />
            </LazyInView>
          </div>
        </div>
      </section>

      {/* Core Technologies Infinite Marquee Ribbon */}
      <div className="relative overflow-hidden py-4 border-y border-white/10 bg-black/40 backdrop-blur-md rounded-2xl -mx-2 sm:mx-0">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#07090e] to-transparent z-10" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-[#07090e] to-transparent z-10" />
        <div className="animate-marquee flex items-center gap-6 whitespace-nowrap">
          {coreTechList.length === 0 && isHydrating ? (
            [0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <div
                key={idx}
                className="h-8 w-28 rounded-full bg-white/[0.04] border border-white/10 animate-pulse shrink-0"
              />
            ))
          ) : (
            [...coreTechList, ...coreTechList].map((tech, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/[0.03] border border-white/10 hover:border-amber-400/40 hover:bg-white/[0.07] transition-all shrink-0 cursor-default group"
              >
                <TechLogo name={tech.name} className="w-4 h-4 group-hover:scale-110 transition-transform" />
                <span className="font-mono text-xs text-white/85 font-medium tracking-wide">
                  {tech.label}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* =========================================================================
          SECTION 02: Quick Directory Executive Buttons
          ========================================================================= */}
      <section id="portfolio-directories" className="border-t hairline-border pt-12 pb-2 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="showcase-eyebrow font-mono text-[11px] uppercase tracking-widest text-amber-400/90 font-semibold">
              02 · QUICK DIRECTORY
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
              Explore <em className="italic font-serif text-[#e5b869]">The Portfolio</em>
            </h2>
            <p className="text-stonewarm text-xs sm:text-sm mt-1 max-w-xl">
              Direct access to live deployed applications, interactive skills matrix, verified accreditations, and developer journey.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          {/* Button 1: See My Projects */}
          <button
            type="button"
            onMouseEnter={() => prefetchRoute('/projects')}
            onFocus={() => prefetchRoute('/projects')}
            onClick={() => goTo('/projects')}
            className="home-nav-executive-btn btn-projects group"
            title="Explore all production engineering projects"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="icon-box bg-amber-400/10 border border-amber-400/20 text-amber-400">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="12 2 2 7 12 12 22 7 12 2" />
                  <polyline points="2 17 12 22 22 17" />
                  <polyline points="2 12 12 17 22 12" />
                </svg>
              </div>
              <div className="text-left">
                <span className="btn-title block group-hover:text-amber-200 transition-colors">
                  See My Projects
                </span>
                <span className="btn-subtitle block">
                  Live Builds
                </span>
              </div>
            </div>

            <div className="count-pill">
              <span>{publishedProjects.length}</span>
              <span className="arrow">→</span>
            </div>
          </button>

          {/* Button 2: See My Skills */}
          <button
            type="button"
            onMouseEnter={() => prefetchRoute('/skills')}
            onFocus={() => prefetchRoute('/skills')}
            onClick={() => goTo('/skills')}
            className="home-nav-executive-btn btn-skills group"
            title="Explore full interactive skills matrix"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="icon-box bg-cyan-400/10 border border-cyan-400/20 text-cyan-400">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                  <rect x="9" y="9" width="6" height="6" />
                  <line x1="9" y1="1" x2="9" y2="4" />
                  <line x1="15" y1="1" x2="15" y2="4" />
                  <line x1="9" y1="20" x2="9" y2="23" />
                  <line x1="15" y1="20" x2="15" y2="23" />
                  <line x1="20" y1="9" x2="23" y2="9" />
                  <line x1="20" y1="14" x2="23" y2="14" />
                  <line x1="1" y1="9" x2="4" y2="9" />
                  <line x1="1" y1="14" x2="4" y2="14" />
                </svg>
              </div>
              <div className="text-left">
                <span className="btn-title block group-hover:text-cyan-200 transition-colors">
                  See My Skills
                </span>
                <span className="btn-subtitle block">
                  Tech Stack
                </span>
              </div>
            </div>

            <div className="count-pill">
              <span>{allSkillItems.length}+</span>
              <span className="arrow">→</span>
            </div>
          </button>

          {/* Button 3: See My Certificates */}
          <button
            type="button"
            onMouseEnter={() => prefetchRoute('/certificates')}
            onFocus={() => prefetchRoute('/certificates')}
            onClick={() => goTo('/certificates')}
            className="home-nav-executive-btn btn-certs group"
            title="Inspect verified credentials and accreditations"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="icon-box bg-emerald-400/10 border border-emerald-400/20 text-emerald-400">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="8" r="6" />
                  <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                </svg>
              </div>
              <div className="text-left">
                <span className="btn-title block group-hover:text-emerald-200 transition-colors">
                  See My Certificates
                </span>
                <span className="btn-subtitle block">
                  Verified
                </span>
              </div>
            </div>

            <div className="count-pill">
              {certificates.length > 0 && <span>{certificates.length}</span>}
              <span className="arrow">→</span>
            </div>
          </button>

          {/* Button 4: My Journey */}
          <button
            type="button"
            onMouseEnter={() => prefetchRoute('/journey')}
            onFocus={() => prefetchRoute('/journey')}
            onClick={() => goTo('/journey')}
            className="home-nav-executive-btn btn-journey group"
            title="Discover milestones and algorithmic achievements"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="icon-box bg-rose-400/10 border border-rose-400/20 text-rose-400">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
              </div>
              <div className="text-left">
                <span className="btn-title block group-hover:text-rose-200 transition-colors">
                  My Journey
                </span>
                <span className="btn-subtitle block">
                  Milestones
                </span>
              </div>
            </div>

            <div className="count-pill">
              {milestoneCount > 0 && <span>{milestoneCount}</span>}
              <span className="arrow">→</span>
            </div>
          </button>
        </div>
      </section>

      {/* =========================================================================
          SECTION 03: Direct Contact CTA Banner
          ========================================================================= */}
      <section className="home-cta-banner rounded-3xl border border-white/10 bg-gradient-to-r from-[#121216] via-[#161622] to-[#121216] p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 shadow-2xl relative overflow-hidden">
        {/* Subtle Ambient Radial Glow */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="space-y-4 max-w-2xl relative z-10">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-mono text-xs font-semibold uppercase tracking-widest text-emerald-400">
              {ui.homeBannerEyebrow || 'OPEN FOR OPPORTUNITIES'}
            </span>
          </div>

          <ScrollWriteText
            key={directReachHeading}
            as="h2"
            className="font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-extrabold text-alabaster leading-tight"
            mode="mask"
            stagger={0.03}
          >
            {directReachHeading}
          </ScrollWriteText>

          <p className="text-sm sm:text-base text-stonewarm leading-relaxed">
            Reach out at{' '}
            <a
              href={`mailto:${effectiveEmail}`}
              className="text-amber-300 hover:text-amber-200 underline decoration-amber-400/35 underline-offset-4 transition-colors"
            >
              {effectiveEmail}
            </a>{' '}
            or{' '}
            <a
              href={`tel:${telHref}`}
              className="text-alabaster hover:text-amber-200 underline decoration-white/25 hover:decoration-amber-400/40 underline-offset-4 transition-colors whitespace-nowrap"
            >
              {effectivePhone}
            </a>{' '}
            to discuss collaborations, internships, or engineering roles.
          </p>

          {/* Quick Contact Micro-Row */}
          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs font-mono text-white/60">
            <span className="flex items-center gap-1.5 text-amber-300">
              <i className="fa-regular fa-clock" /> {p.availabilityLabel || 'Open for engineering inquiries'}
            </span>
            {(p.location || p.education?.location) && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1.5 text-white/70">
                  <i className="fa-solid fa-location-dot" /> {p.location || p.education?.location}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 shrink-0 relative z-10 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleCopyEmail}
            className="px-5 py-3 rounded-full border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-mono text-white font-medium transition-all flex items-center justify-center gap-2 group cursor-pointer shadow-lg backdrop-blur-md active:scale-95"
            title={`Copy ${displayName}'s email address`}
          >
            <i className={`fa-regular ${copiedEmail ? 'fa-circle-check text-emerald-400' : 'fa-copy text-amber-300'}`} />
            <span>{copiedEmail ? 'Email Copied!' : 'Copy Email'}</span>
          </button>

          <button
            type="button"
            onClick={() => goTo('/contact')}
            onMouseMove={handleMagneticMouseMove}
            onMouseLeave={handleMagneticMouseLeave}
            className="px-6 py-3 rounded-full bg-gradient-to-r from-[#f5d77f] to-[#dfb740] hover:from-[#fae092] hover:to-[#ebc453] text-[#0a0a0f] font-sans font-bold text-xs sm:text-sm tracking-wide shadow-[0_4px_20px_rgba(212,175,55,0.32),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer active:scale-95 hover:shadow-[0_6px_25px_rgba(212,175,55,0.45)] hover:-translate-y-0.5"
          >
            <span>Contact Me</span>
            <span className="font-mono text-sm" aria-hidden="true">↗</span>
          </button>
        </div>
      </section>
    </div>
  );
}

export default HomeBelowTheFold;
