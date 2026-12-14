import '../../styles/pages/journey.css';
import React, { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getGsap } from '../../utils/lazyGsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { useDelayedFlag } from '../../hooks/useDelayedFlag';
import { resolveMediaUrl } from '../../services/api';
import { playTick } from '../../utils/audio';
import { SEO } from '../../components/SEO';
import { personSchema } from '../../utils/seo';
import { MilestoneSpotlightSlider } from '../../components/ui/MilestoneSpotlightSlider';
import { TechLogo } from '../../components/common/TechLogos';
import { LeetCodeMetricsBadge } from '../../components/ui/LeetCodeMetricsBadge';
import { ScrollWriteText } from '../../components/common/ScrollWriteText';
import { sanitizeHtml } from '../../utils/sanitize';
import {
  formatEditorialString,
  DEFAULT_JOURNEY_EYEBROW,
  DEFAULT_JOURNEY_HEADING,
  DEFAULT_JOURNEY_DESCRIPTION
} from '../../utils/editorialText';

export function JourneyPage() {
  const { appState, refreshFromBackend, isHydrating } = usePortfolio();
  const navigate = useNavigate();
  const p = appState.profile || {};
  const ui = appState.uiLabels || {};
  const showLeetCodeCard = appState.settings?.showLeetCodeCard !== false;
  const showHydrationSkeleton = useDelayedFlag(isHydrating, 180);
  const containerRef = useRef(null);

  // Interactive horizontal resizer state for LeetCode & Achievements panels
  const [splitRatio, setSplitRatio] = useState(() => {
    try {
      const saved = localStorage.getItem('journey_split_ratio');
      if (saved) {
        const num = Number(saved);
        if (!isNaN(num) && num >= 28 && num <= 72) return num;
      }
    } catch (_e) {}
    return 48;
  });
  const [isResizing, setIsResizing] = useState(false);
  const splitContainerRef = useRef(null);

  const startResizing = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
    playTick('click');
  }, []);

  const resetSplitRatio = useCallback(() => {
    setSplitRatio(48);
    try {
      localStorage.setItem('journey_split_ratio', '48');
    } catch (_e) {}
    playTick('pop');
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (e) => {
      if (!splitContainerRef.current) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawRatio = ((clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(28, Math.min(72, Math.round(rawRatio * 10) / 10));
      setSplitRatio(clamped);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
      try {
        localStorage.setItem('journey_split_ratio', String(splitRatio));
      } catch (_e) {}
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('touchmove', handlePointerMove, { passive: false });
    window.addEventListener('touchend', handlePointerUp);
    window.addEventListener('touchcancel', handlePointerUp);

    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
      window.removeEventListener('touchcancel', handlePointerUp);
    };
  }, [isResizing, splitRatio]);

  useEffect(() => {
    if (typeof refreshFromBackend === 'function') {
      refreshFromBackend();
    }
  }, [refreshFromBackend]);

  // Map CMS learningJourney strictly from live portfolio data (never resurrect deleted milestones)
  const milestones =
    p.learningJourney && Array.isArray(p.learningJourney)
      ? p.learningJourney
          .filter((m) => m && m.published !== false)
          .map((m, idx) => ({
            ...m,
            id: m.id || `m-${idx}`,
            phase: m.phase || m.metaLabel || `Phase ${idx + 1}`,
            metaLabel: m.metaLabel || m.phase || `Phase ${idx + 1}`,
            yearBadge: m.yearBadge || m.year || (idx === 0 ? 'Year 3' : idx === 1 ? 'Year 1-2' : 'Present'),
            year: m.year || m.yearBadge || (idx === 0 ? 'Year 3' : idx === 1 ? 'Year 1-2' : 'Present'),
            title: m.title || 'Untitled Milestone',
            description: m.description || m.desc || m.detail || '',
            desc: m.desc || m.description || m.detail || '',
            icon: m.icon || 'fa-layer-group',
            status: m.status,
            metric: m.metric,
            image: resolveMediaUrl(m.image || (Array.isArray(m.images) && m.images[0]) || null),
            images: (Array.isArray(m.images) && m.images.length > 0 ? m.images : (m.image ? [m.image] : [])).map(resolveMediaUrl),
            hdImages: (Array.isArray(m.hdImages) && m.hdImages.length > 0 ? m.hdImages : (Array.isArray(m.images) && m.images.length > 0 ? m.images : (m.image ? [m.image] : []))).map(resolveMediaUrl),
            link: m.link || '',
            progress: m.progress !== undefined ? Number(m.progress) : null,
            rating: m.rating !== undefined ? Number(m.rating) : 0,
            spotlight: Boolean(m.spotlight),
            pinned: Boolean(m.pinned),
            skills: Array.isArray(m.skills) && m.skills.length > 0
              ? m.skills
              : Array.isArray(m.tags) && m.tags.length > 0
              ? m.tags
              : typeof m.skills === 'string' && m.skills.trim()
              ? m.skills.split(',').map((s) => s.trim()).filter(Boolean)
              : typeof m.tags === 'string' && m.tags.trim()
              ? m.tags.split(',').map((s) => s.trim()).filter(Boolean)
              : [],
            tags: Array.isArray(m.tags) && m.tags.length > 0
              ? m.tags
              : Array.isArray(m.skills) && m.skills.length > 0
              ? m.skills
              : []
          }))
      : [];

  // All verified milestones and achievements are rendered in the comprehensive timeline
  const timelineMilestones = useMemo(() => {
    return milestones;
  }, [milestones]);

  // Only milestones explicitly marked for Spotlight appear in the top Featured Spotlight Carousel
  const spotlightMilestones = useMemo(() => {
    return milestones.filter((m) => m.spotlight === true);
  }, [milestones]);

  // 3D Card Tilt Physics
  const handleCardMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    card.style.setProperty('--mouse-x', `${x}px`);
    card.style.setProperty('--mouse-y', `${y}px`);

    getGsap()
      .then((gsap) => {
        gsap.to(card, {
          rotateX: ((y - rect.height / 2) / rect.height) * -3.5,
          rotateY: ((x - rect.width / 2) / rect.width) * 3.5,
          transformPerspective: 1500,
          duration: 0.4,
          ease: 'power2.out'
        });
      })
      .catch(() => {});
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    getGsap()
      .then((gsap) => {
        gsap.to(card, {
          rotateX: 0,
          rotateY: 0,
          duration: 1,
          ease: 'elastic.out(1, 0.3)'
        });
      })
      .catch(() => {});
  };



  // Magnetic Button Physics
  const handleMagneticMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.25;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.25;

    getGsap()
      .then((gsap) => {
        gsap.to(el, { x, y, duration: 0.4, ease: 'power2.out' });
      })
      .catch(() => {});
  };

  const handleMagneticMouseLeave = (e) => {
    const el = e.currentTarget;
    getGsap()
      .then((gsap) => {
        gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.3)' });
      })
      .catch(() => {});
  };

  // Desktop non-header transform polish (header stays opacity:1 from frame 1)
  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (reduceMotion || isMobile || !containerRef.current) return;

    let cancelled = false;
    let ctx = null;
    getGsap()
      .then((gsap) => {
        if (cancelled || !containerRef.current) return;
        ctx = gsap.context(() => {
          if (containerRef.current.querySelector('.spotlight-section .spotlight-card')) {
            gsap.fromTo(
              '.spotlight-section .spotlight-card',
              { y: 20 },
              { y: 0, duration: 0.5, ease: 'power2.out', clearProps: 'transform' }
            );
          }

          if (containerRef.current.querySelector('.timeline-item')) {
            gsap.fromTo(
              '.timeline-item',
              { x: -12 },
              { x: 0, duration: 0.45, stagger: 0.05, delay: 0.1, ease: 'power2.out', clearProps: 'transform' }
            );
          }
        }, containerRef);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (ctx) ctx.revert();
    };
  }, []);

  return (
    <main className="journey-page" ref={containerRef}>
      <SEO
        title={`Journey & Career Milestones | ${p.displayName || p.name || 'Ayush Prajapati'}`}
        description={`Explore ${p.displayName || p.name || 'Ayush Prajapati'}'s software engineering journey, verified milestones, LeetCode progress, and academic timeline.`}
        schema={personSchema(p)}
      />

      {/* Page Header */}
      <div className="page-header">
        <ScrollWriteText
          as="div"
          className="page-tagline"
          mode="scramble"
          scrambleDuration={20}
        >
          {ui.journeyEyebrow || DEFAULT_JOURNEY_EYEBROW}
        </ScrollWriteText>
        <ScrollWriteText
          as="h1"
          className="page-title hero-editorial-title text-left !m-0 !p-0 !max-w-none"
          mode="mask"
          stagger={0.04}
          highlightWords={['Achievements']}
        >
          {formatEditorialString(ui.journeyHeading, DEFAULT_JOURNEY_HEADING)}
        </ScrollWriteText>
        <ScrollWriteText
          as="p"
          className="page-desc mt-4"
          mode="words"
          stagger={0.02}
        >
          {ui.journeyDescription || DEFAULT_JOURNEY_DESCRIPTION}
        </ScrollWriteText>
      </div>

      {/* Part 1: Featured Milestone Spotlight Carousel (hidden cleanly when 0 spotlight milestones exist) */}
      {spotlightMilestones.length > 0 && (
        <div className="spotlight-section">
          <MilestoneSpotlightSlider
            milestones={spotlightMilestones}
            onCardMouseMove={handleCardMouseMove}
            onCardMouseLeave={handleCardMouseLeave}
            onMagneticMouseMove={handleMagneticMouseMove}
            onMagneticMouseLeave={handleMagneticMouseLeave}
          />
        </div>
      )}

      {/* Part 2 & 3: Horizontally Resizable Row (LeetCode & Achievements, or full-width Achievements when LeetCode card hidden) */}
      <div
        ref={splitContainerRef}
        className={`journey-split-wrapper ${!showLeetCodeCard ? 'journey-single-pane' : ''} ${isResizing ? 'is-resizing' : ''}`}
        style={showLeetCodeCard ? { '--split-ratio': `${splitRatio}%` } : undefined}
      >
        {showLeetCodeCard && (
          <>
            {/* Left Pane: LeetCode & Problem Solving Metrics */}
            <div className="journey-split-pane journey-split-pane-left">
              <div className="leetcode-section">
                <LeetCodeMetricsBadge />
              </div>
            </div>

            {/* Draggable Divider Handle */}
            <div
              className={`journey-split-divider ${isResizing ? 'active' : ''}`}
              onMouseDown={startResizing}
              onTouchStart={startResizing}
              onDoubleClick={resetSplitRatio}
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-valuenow={Math.round(splitRatio)}
              aria-valuemin={28}
              aria-valuemax={72}
              aria-label="Resize LeetCode and Achievements panels horizontally"
              title="Drag horizontally to resize · Double-click to reset (50/50)"
            >
              <div className="split-divider-line" />
              <div className="split-divider-pill" aria-hidden="true">
                <i className="fa-solid fa-grip-lines-vertical" />
              </div>
              <div className="split-divider-line" />
            </div>
          </>
        )}

        {/* Right Pane: Dynamic Achievements & Journey Timeline (from Admin CMS) */}
        <div className="journey-split-pane journey-split-pane-right">
          <div className="bottom-section">
            <div className="about-card">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h2 style={{ margin: 0 }}>
                  <span className="realistic-icon">
                    <i className="fa-solid fa-trophy" />
                  </span>{' '}
                  <span>Achievements & Journey</span>
                </h2>
                <span className="text-sm font-mono text-slate-300 font-medium">
                  {timelineMilestones.length === 0 && isHydrating
                    ? 'Syncing...'
                    : `${timelineMilestones.length} Verified Entries`}
                </span>
              </div>

              <div
                className="timeline-list"
                tabIndex={0}
                aria-label="Achievements and journey timeline list"
              >
                {timelineMilestones.length === 0 && showHydrationSkeleton ? (
                  <div className="space-y-4 py-2" aria-label="Loading milestones">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="timeline-item animate-pulse space-y-2.5">
                        <div className="timeline-dot" />
                        <div className="h-4 w-36 rounded bg-white/10" />
                        <div className="h-5 w-2/3 rounded bg-white/10" />
                        <div className="h-4 w-full rounded bg-white/[0.05]" />
                      </div>
                    ))}
                  </div>
                ) : null}
                {timelineMilestones.map((item, idx) => {
                  const cleanPhase = (item.phase || item.metaLabel || '').replace(/\s*·\s*Year\s*[\d–-]+/i, '').trim();
                  const showYear = item.yearBadge && !cleanPhase.toLowerCase().includes(String(item.yearBadge).toLowerCase());
                  const displayPhase = cleanPhase || item.phase || item.metaLabel || 'Milestone';
                  const displayDesc = item.description || item.desc || '';
                  return (
                    <div key={item.id || idx} className="timeline-item">
                      <div className="timeline-dot" />
                      <div className="timeline-year">
                        <span>{displayPhase}</span>
                        {showYear && <span> · {item.yearBadge}</span>}
                        {item.status && (
                          <span
                            className="timeline-status-badge"
                            style={{
                              fontSize: '12px',
                              fontWeight: '600',
                              padding: '3px 10px',
                              borderRadius: '9999px',
                              marginLeft: 'auto',
                              whiteSpace: 'nowrap',
                              background:
                                item.status === 'completed'
                                  ? 'rgba(16, 185, 129, 0.15)'
                                  : item.status === 'planned'
                                    ? 'rgba(168, 85, 247, 0.15)'
                                    : 'rgba(212, 175, 55, 0.15)',
                              color:
                                item.status === 'completed'
                                  ? '#34d399'
                                  : item.status === 'planned'
                                    ? '#c084fc'
                                    : '#d4af37',
                              border: `1px solid ${item.status === 'completed'
                                ? 'rgba(16, 185, 129, 0.3)'
                                : item.status === 'planned'
                                  ? 'rgba(168, 85, 247, 0.3)'
                                  : 'rgba(212, 175, 55, 0.3)'
                                }`
                            }}
                          >
                            {item.status === 'completed'
                              ? 'Completed'
                              : item.status === 'planned'
                                ? 'Target'
                                : 'Current Focus'}
                          </span>
                        )}
                      </div>
                      <div className="timeline-title">
                        <span>{item.title}</span>
                        {item.metric && (
                          <span
                            className="timeline-metric-chip"
                            style={{
                              fontSize: '12.5px',
                              fontFamily: 'JetBrains Mono, monospace',
                              fontWeight: '700',
                              color: 'var(--accent-1, #d4af37)',
                              padding: '3px 10px',
                              borderRadius: '6px',
                              background: 'rgba(212, 175, 55, 0.1)',
                              border: '1px solid rgba(212, 175, 55, 0.25)',
                              flexShrink: 0
                            }}
                          >
                            {item.metric}
                          </span>
                        )}
                      </div>
                      {displayDesc && (
                        <div
                          className="timeline-desc"
                          dangerouslySetInnerHTML={{ __html: sanitizeHtml(displayDesc) }}
                        />
                      )}
                      {item.image && (
                        <img
                          src={item.image}
                          alt={item.title}
                          loading="lazy"
                          className="max-h-36 rounded-lg mt-2.5 border border-white/10 object-cover"
                        />
                      )}
                      {item.progress !== null && item.status === 'focus' && (
                        <div className="mt-2.5 max-w-xs">
                          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-yellow-400 to-blue-500 rounded-full"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-300 font-mono mt-1 block">
                            {item.progress}% progress
                          </span>
                        </div>
                      )}
                      {item.link && (
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm text-yellow-400 hover:text-yellow-300 font-semibold mt-2"
                        >
                          <i className="fa-solid fa-arrow-up-right-from-square text-xs" />
                          <span>View Project Resource</span>
                        </a>
                      )}
                      {item.skills && item.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {item.skills.map((sk, skIdx) => (
                            <span
                              key={skIdx}
                              className="inline-flex items-center gap-1.5"
                              style={{
                                fontSize: '12.5px',
                                fontFamily: 'JetBrains Mono, monospace',
                                padding: '4px 10px',
                                borderRadius: '6px',
                                background: 'rgba(255, 255, 255, 0.05)',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                color: '#e2e8f0'
                              }}
                            >
                              <TechLogo name={sk} className="w-3.5 h-3.5 shrink-0" />
                              <span>{sk}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export default JourneyPage;
