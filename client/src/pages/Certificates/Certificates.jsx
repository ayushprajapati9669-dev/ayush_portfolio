import React, { useState, useEffect, useRef, useCallback } from 'react';
import '../../styles/pages/certificates.css';
import { createPortal } from 'react-dom';
import { getGsap } from '../../utils/lazyGsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { useDelayedFlag } from '../../hooks/useDelayedFlag';
import { CertificateCard } from '../../components/projects/CertificateCard';
import { CertificateDocumentStage } from '../../components/ui/CertificateDocumentStage';
import { resolveCertificateMedia } from '../../utils/certificateMedia';
import { ScrollWriteText } from '../../components/common/ScrollWriteText';
import { playTick } from '../../utils/audio';
import { SEO } from '../../components/SEO';
import { useFocusTrap } from '../../utils/focusTrap';
import { useScrollLock } from '../../utils/scrollLock';
import {
  formatEditorialString,
  DEFAULT_CERTIFICATES_EYEBROW,
  DEFAULT_CERTIFICATES_HEADING,
  DEFAULT_CERTIFICATES_DESCRIPTION
} from '../../utils/editorialText';
import { itemListSchema } from '../../utils/seo';

export const isCanonicalPublishedCertificate = (c) => {
  if (!c || typeof c !== 'object') return false;
  if (typeof c.id === 'string' && /^cert[1-5]$/i.test(c.id)) return false;
  if (c.published !== true) return false;
  const status = String(c.status || '').trim().toLowerCase();
  return ['verified', 'accredited', 'published'].includes(status);
};

export function CertificatesPage() {
  const { appState, isHydrating } = usePortfolio();
  const ui = appState.uiLabels || {};

  // Public certificates must come only from verified, accredited, published CMS data (zero fake fallbacks or dummy data)
  const cmsCerts = (appState.certificates || []).filter(isCanonicalPublishedCertificate);
  const certList = cmsCerts;
  const showHydrationSkeleton = useDelayedFlag(isHydrating && certList.length === 0, 180);

  const containerRef = useRef(null);

  // Modal Lightbox state
  const [activeCert, setActiveCert] = useState(null);
  const [viewMode, setViewMode] = useState('document');
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const initialTouchRef = useRef({ distance: 0, zoom: 1.0 });

  const modalBodyRef = useRef(null);
  const modalContentRef = useRef(null);

  useScrollLock(Boolean(activeCert));
  useFocusTrap(modalContentRef, Boolean(activeCert), { initialFocusSelector: '.btn-modal-close' });

  const openModal = (cert) => {
    playTick();
    setActiveCert(cert);
    setViewMode('document');
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  const closeModal = useCallback(() => {
    setActiveCert(null);
  }, []);

  const zoomIn = () => {
    playTick();
    setZoom((prev) => Math.min(3.0, Number((prev + 0.25).toFixed(2))));
  };

  const zoomOut = () => {
    playTick();
    setZoom((prev) => Math.max(0.6, Number((prev - 0.25).toFixed(2))));
  };

  const resetZoom = () => {
    playTick();
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  // Keyboard close on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && activeCert) {
        closeModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCert, closeModal]);

  const activeMedia = activeCert ? resolveCertificateMedia(activeCert) : null;
  const isPdfIframeActive = Boolean(activeMedia?.isPdf && activeMedia?.pdfUrl && viewMode === 'document');

  // Wheel zoom on modal body (disabled when desktop PDF iframe is active)
  useEffect(() => {
    const bodyEl = modalBodyRef.current;
    if (!bodyEl || !activeCert || isPdfIframeActive) return;

    const handleWheel = (e) => {
      e.preventDefault();
      setZoom((prev) => {
        if (e.deltaY < 0) {
          return Math.min(3.0, Number((prev + 0.1).toFixed(2)));
        } else {
          return Math.max(0.6, Number((prev - 0.1).toFixed(2)));
        }
      });
    };

    bodyEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => bodyEl.removeEventListener('wheel', handleWheel);
  }, [activeCert, isPdfIframeActive]);

  // Drag handlers
  const handleMouseDown = (e) => {
    if (zoom <= 1.0) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - pan.x,
      y: e.clientY - pan.y
    };
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch handlers for mobile pinch & pan
  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].pageX - e.touches[1].pageX,
        e.touches[0].pageY - e.touches[1].pageY
      );
      initialTouchRef.current = { distance: dist, zoom };
    } else if (e.touches.length === 1 && zoom > 1.0) {
      setIsDragging(true);
      dragStartRef.current = {
        x: e.touches[0].clientX - pan.x,
        y: e.touches[0].clientY - pan.y
      };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dist = Math.hypot(
        e.touches[0].pageX - e.touches[1].pageX,
        e.touches[0].pageY - e.touches[1].pageY
      );
      const scale = dist / (initialTouchRef.current.distance || 1);
      const newZoom = Math.min(Math.max(0.6, initialTouchRef.current.zoom * scale), 3.0);
      setZoom(Number(newZoom.toFixed(2)));
    } else if (e.touches.length === 1 && isDragging) {
      e.preventDefault();
      setPan({
        x: e.touches[0].clientX - dragStartRef.current.x,
        y: e.touches[0].clientY - dragStartRef.current.y
      });
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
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

    getGsap()
      .then((gsap) => {
        gsap.to(card, {
          rotateX: ((y - rect.height / 2) / rect.height) * -4,
          rotateY: ((x - rect.width / 2) / rect.width) * 4,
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

  // GSAP entrance animation (desktop non-header cards only so header & empty-state paint immediately)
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
          gsap.fromTo(
            '.cert-card',
            { y: 24, scale: 0.96 },
            {
              y: 0,
              scale: 1,
              duration: 0.45,
              stagger: {
                each: 0.06,
                from: 'start',
                ease: 'power2.out'
              },
              ease: 'power2.out',
              clearProps: 'transform'
            }
          );
        }, containerRef);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (ctx) ctx.revert();
    };
  }, []);

  const skillsText = activeCert ? (activeCert.skillsCovered || activeCert.skills || '').trim() : '';

  return (
    <main className="certificates-page" ref={containerRef}>
      <SEO
        title="Verified Certificates & Professional Credentials"
        description={`Browse accredited software engineering, MERN full-stack, AI/ML, and cloud computing certificates earned by ${appState.profile?.displayName || appState.profile?.name || 'Ayush Prajapati'}.`}
        schema={itemListSchema(certList, 'Credential')}
      />
      {/* Page Header */}
      <div className="page-header">
        <ScrollWriteText
          as="div"
          className="page-tagline"
          mode="scramble"
          scrambleDuration={20}
        >
          {ui.homeCertificatesEyebrow || ui.homeCertsEyebrow || DEFAULT_CERTIFICATES_EYEBROW}
        </ScrollWriteText>
        <ScrollWriteText
          as="h1"
          className="page-title hero-editorial-title text-left !m-0 !p-0 !max-w-none"
          mode="mask"
          stagger={0.04}
          highlightWords={['Credentials']}
        >
          {formatEditorialString(
            ui.homeCertificatesHeading ||
              (ui.homeCertsHeading && ui.homeCertsHeading !== 'Certifications & Achievements'
                ? ui.homeCertsHeading
                : ''),
            DEFAULT_CERTIFICATES_HEADING
          )}
        </ScrollWriteText>
        <ScrollWriteText
          as="p"
          className="page-desc mt-4"
          mode="words"
          stagger={0.02}
        >
          {ui.certificatesDescription || DEFAULT_CERTIFICATES_DESCRIPTION}
        </ScrollWriteText>
      </div>

      {/* Dynamic Masonry Grid, Cold-Start Hydration Skeleton, or Honest Empty State */}
      {certList.length === 0 && isHydrating ? (
        showHydrationSkeleton ? (
          <div className="cert-grid" aria-label="Loading verified certificates">
            {[0, 1, 2].map((skeletonIdx) => (
              <div
                key={skeletonIdx}
                className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 space-y-4 animate-pulse min-h-[300px] flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div className="h-40 w-full rounded-2xl bg-white/[0.06]" />
                  <div className="h-5 w-3/4 rounded-lg bg-white/10" />
                  <div className="h-4 w-1/2 rounded bg-white/[0.05]" />
                </div>
                <div className="h-8 w-32 rounded-full bg-white/[0.06]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="cert-grid min-h-[300px]" aria-hidden="true" />
        )
      ) : certList.length === 0 ? (
        <div className="cert-empty-state max-w-xl mx-auto text-center py-16 px-6 my-10 rounded-2xl border border-white/10 bg-white/[0.02] backdrop-blur-xl">
          <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-yellow-400 text-2xl shadow-lg shadow-yellow-500/5">
            <svg
              className="w-8 h-8 text-yellow-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="6" />
              <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
            </svg>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white mb-2">
            Accreditations in Progress
          </h2>
          <p className="font-sans text-sm sm:text-base text-slate-400 leading-relaxed max-w-md mx-auto">
            Verified course completions and technical accreditations will appear here once published.
          </p>
        </div>
      ) : (
        <div className="cert-grid">
          {certList.map((cert, idx) => (
            <CertificateCard
              key={cert.id || `cert-${idx}`}
              cert={cert}
              indexNum={idx + 1}
              onOpenModal={openModal}
              onCardMouseMove={handleCardMouseMove}
              onCardMouseLeave={handleCardMouseLeave}
            />
          ))}
        </div>
      )}

      {/* Advanced Lightbox Modal rendered via Portal to document.body for true full-screen centering */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`modal-overlay ${activeCert ? 'active' : ''}`}
            onClick={(e) => {
              if (e.target.classList.contains('modal-overlay')) closeModal();
            }}
          >
            {activeCert && (
              <div
                ref={modalContentRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="cert-lightbox-title"
                className="modal-content"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="modal-header">
                  <div className="modal-title-wrap">
                    <span className="modal-meta">
                      {(activeCert.issuer || 'CREDENTIAL').toUpperCase()}{Boolean(activeCert.issueDate || activeCert.year) ? ` · ${activeCert.issueDate || activeCert.year}` : ''}
                    </span>
                    <h2 id="cert-lightbox-title" className="modal-title">{activeCert.title || 'Certificate'}</h2>
                  </div>
                  <div className="modal-controls">
                    {activeMedia?.isPdf && activeMedia?.pdfUrl && activeMedia?.previewImageUrl && (
                      <div className="hidden md:flex items-center rounded-lg border border-white/15 bg-black/50 p-0.5 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            playTick();
                            setViewMode('document');
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-all flex items-center gap-1 ${
                            viewMode === 'document'
                              ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <i className="fa-solid fa-file-pdf text-[10px]" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playTick();
                            resetZoom();
                            setViewMode('preview');
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-all flex items-center gap-1 ${
                            viewMode === 'preview'
                              ? 'bg-yellow-500/20 text-yellow-300 border border-yellow-400/40'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <i className="fa-solid fa-magnifying-glass text-[10px]" />
                          <span>Page 1 Zoom</span>
                        </button>
                      </div>
                    )}
                    {!isPdfIframeActive && (
                      <div className="zoom-controls">
                        <button type="button" className="zoom-btn" onClick={zoomOut} title="Zoom Out">
                          <i className="fa-solid fa-minus" />
                        </button>
                        <span className="zoom-level">{Math.round(zoom * 100)}%</span>
                        <button type="button" className="zoom-btn" onClick={zoomIn} title="Zoom In">
                          <i className="fa-solid fa-plus" />
                        </button>
                        <button
                          type="button"
                          className="zoom-btn"
                          onClick={resetZoom}
                          title="Reset Zoom"
                          style={{ borderLeft: '1px solid rgba(255,255,255,0.1)' }}
                        >
                          <i className="fa-solid fa-rotate-left" />
                        </button>
                      </div>
                    )}
                    {Boolean(activeCert.credentialUrl) && (
                      <a
                        href={activeCert.credentialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-modal"
                        title="Verify external credential link"
                      >
                        <i className="fa-solid fa-arrow-up-right-from-square" /> Verify
                      </a>
                    )}
                    {Boolean(activeMedia?.downloadUrl) ? (
                      <a
                        href={activeMedia.downloadUrl}
                        download={activeMedia.downloadFileName}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-modal"
                      >
                        <i className="fa-solid fa-download" /> {activeMedia.isPdf ? 'Download PDF' : 'Download'}
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="btn-modal opacity-40 cursor-not-allowed"
                        title="Download unavailable: no certificate file attached"
                      >
                        <i className="fa-solid fa-download" /> Download
                      </button>
                    )}
                    <button type="button" className="btn-modal-close" onClick={closeModal}>
                      <i className="fa-solid fa-xmark" /> Close
                    </button>
                  </div>
                </div>

                {/* Modal Body / Pan & Zoom or PDF Area */}
                <div
                  ref={modalBodyRef}
                  className="modal-body"
                  style={{ cursor: !isPdfIframeActive && zoom > 1.0 ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
                  onMouseDown={isPdfIframeActive ? undefined : handleMouseDown}
                  onMouseMove={isPdfIframeActive ? undefined : handleMouseMove}
                  onMouseUp={isPdfIframeActive ? undefined : handleMouseUp}
                  onTouchStart={isPdfIframeActive ? undefined : handleTouchStart}
                  onTouchMove={isPdfIframeActive ? undefined : handleTouchMove}
                  onTouchEnd={isPdfIframeActive ? undefined : handleTouchEnd}
                >
                  <div className={`modal-img-container ${isPdfIframeActive ? 'w-full h-full flex items-center justify-center' : ''}`}>
                    <CertificateDocumentStage
                      cert={activeCert}
                      viewMode={viewMode}
                      zoom={zoom}
                      pan={pan}
                      isDragging={isDragging}
                    />
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="modal-footer">
                  <div className="modal-footer-info">
                    <h4>{activeCert.title || 'Certificate'}</h4>
                    <p>
                      Issued by <strong>{activeCert.issuer || 'Official Credential'}</strong>
                      {Boolean(activeCert.issueDate || activeCert.year) && ` (${activeCert.issueDate || activeCert.year})`}
                    </p>
                    {skillsText && (
                      <div className="modal-skills-badge">
                        <i className="fa-solid fa-code" style={{ color: 'var(--accent-1)' }} />
                        <span>
                          <strong>Skills:</strong> {skillsText}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="modal-hint">
                    <i className="fa-solid fa-computer-mouse" /> Scroll to zoom &nbsp;·&nbsp;{' '}
                    <i className="fa-solid fa-up-down-left-right" /> Drag to pan &nbsp;·&nbsp;{' '}
                    <kbd>Esc</kbd> to close
                  </div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </main>
  );
}
