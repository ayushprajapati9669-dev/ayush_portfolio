import React, { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { playTick } from '../../utils/audio';
import { useScrollLock } from '../../utils/scrollLock';
import { CertificateDocumentStage } from './CertificateDocumentStage';
import { resolveCertificateMedia } from '../../utils/certificateMedia';

export function CertificateLightboxModal() {
  const { appState, activeCertLightbox, closeCertificateLightbox } = usePortfolio();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [viewMode, setViewMode] = useState('document');

  const modalBoxRef = useRef(null);
  const viewportRef = useRef(null);
  const imgContainerRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const initialTouchRef = useRef({ distance: 0, zoom: 1 });

  // Shared scroll-lock coordination
  useScrollLock(Boolean(activeCertLightbox));

  // Reset zoom, pan & viewer mode when active cert changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    setViewMode('document');

    if (!activeCertLightbox) return;

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion && modalBoxRef.current) {
      gsap.fromTo(
        modalBoxRef.current,
        { scale: 0.94, opacity: 0, y: 25 },
        { scale: 1, opacity: 1, y: 0, duration: 0.35, ease: 'back.out(1.2)' }
      );
    }

    
  }, [activeCertLightbox]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && activeCertLightbox) {
        closeCertificateLightbox();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCertLightbox, closeCertificateLightbox]);

  const isCanonicalCert = (c) =>
    Boolean(
      c &&
      typeof c === 'object' &&
      c.id &&
      !/^cert[1-5]$/i.test(String(c.id)) &&
      c.published === true &&
      ['verified', 'accredited', 'published'].includes(String(c.status || '').toLowerCase())
    );

  // Resolve certificate strictly from published CMS state on public ID lookups;
  // allow explicit Admin preview / inspect objects marked with _adminPreview or preview-temp.
  const cert =
    typeof activeCertLightbox === 'object' && activeCertLightbox !== null
      ? (activeCertLightbox._adminPreview || activeCertLightbox.id === 'preview-temp' || isCanonicalCert(activeCertLightbox)
          ? activeCertLightbox
          : null)
      : (appState.certificates || []).find((c) => c && c.id === activeCertLightbox && isCanonicalCert(c));

  const media = resolveCertificateMedia(cert || {});
  const isPdfIframeActive = Boolean(media.isPdf && media.pdfUrl && viewMode === 'document');

  // Zoom controls
  const handleZoomIn = () => {
    playTick();
    setZoom((prev) => Math.min(3.0, Number((prev + 0.25).toFixed(2))));
  };

  const handleZoomOut = () => {
    playTick();
    setZoom((prev) => Math.max(0.6, Number((prev - 0.25).toFixed(2))));
  };

  const handleResetZoom = () => {
    playTick();
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Wheel zoom (only when inspecting image / zoom preview, never hijack PDF iframe scroll)
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !activeCertLightbox || isPdfIframeActive) return;

    const handleWheel = (e) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoom((prev) => Math.min(3.0, Number((prev + 0.1).toFixed(2))));
      } else {
        setZoom((prev) => Math.max(0.6, Number((prev - 0.1).toFixed(2))));
      }
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [activeCertLightbox, isPdfIframeActive]);

  // Mouse drag-to-pan
  const handleMouseDown = (e) => {
    if (zoom <= 0.65) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - pan.x,
      y: e.clientY - pan.y
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e) => {
      e.preventDefault();
      setPan({
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Touch pinch & pan
  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].pageX - e.touches[1].pageX,
        e.touches[0].pageY - e.touches[1].pageY
      );
      initialTouchRef.current = { distance: dist, zoom };
    } else if (e.touches.length === 1 && zoom > 0.65) {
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
      const currentDist = Math.hypot(
        e.touches[0].pageX - e.touches[1].pageX,
        e.touches[0].pageY - e.touches[1].pageY
      );
      if (initialTouchRef.current.distance > 0) {
        const scale = currentDist / initialTouchRef.current.distance;
        const newZoom = Math.min(Math.max(0.6, initialTouchRef.current.zoom * scale), 3.0);
        setZoom(Number(newZoom.toFixed(2)));
      }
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

  if (!activeCertLightbox || !cert) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[1000000] flex items-center justify-center bg-black/92 p-3 sm:p-6 backdrop-blur-2xl"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playTick();
          closeCertificateLightbox();
        }
      }}
    >
      <div
        ref={modalBoxRef}
        data-lenis-prevent="true"
        className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-3xl border border-yellow-500/30 bg-[#0a0f16] shadow-2xl overflow-hidden"
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/50 px-5 sm:px-7 py-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-yellow-400 bg-yellow-500/10 px-2 py-0.5 rounded-full border border-yellow-500/20">
                {cert.issuer || 'Credential'}
              </span>
              {Boolean(cert.issueDate || cert.year) && (
                <span className="font-mono text-[10px] text-slate-400">
                  {cert.issueDate || cert.year}
                </span>
              )}
              {cert.credentialId && (
                <span className="font-mono text-[10px] text-purple-400 border border-purple-500/20 px-1.5 py-0.5 rounded bg-purple-500/10">
                  ID: {cert.credentialId}
                </span>
              )}
            </div>
            <h3 className="font-display text-base sm:text-xl font-bold text-white line-clamp-1">
              {cert.title}
            </h3>
          </div>

          {/* Controls: PDF/Image Toggle, Zoom, Actions & Close */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Switch between interactive PDF viewer and zoomable Page-1 image when both exist */}
            {media.isPdf && media.pdfUrl && media.previewImageUrl && (
              <div className="hidden md:flex items-center rounded-xl border border-white/15 bg-black/60 p-0.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    playTick();
                    setViewMode('document');
                  }}
                  className={`px-2.5 h-8 rounded-lg font-semibold transition-all flex items-center gap-1.5 ${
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
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setViewMode('preview');
                  }}
                  className={`px-2.5 h-8 rounded-lg font-semibold transition-all flex items-center gap-1.5 ${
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

            {/* Zoom Controls (for images or Page-1 Zoom mode) */}
            {!isPdfIframeActive && (
              <>
                <div className="flex items-center rounded-xl border border-white/15 bg-black/60 p-0.5">
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    disabled={zoom <= 0.6}
                    className="w-8 h-8 flex items-center justify-center rounded-lg font-mono text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-all"
                    title="Zoom Out (−)"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={handleResetZoom}
                    className="px-2.5 h-8 flex items-center justify-center font-mono text-xs font-medium text-yellow-300 hover:bg-white/10 transition-all border-x border-white/10"
                    title="Reset Zoom (100%)"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    disabled={zoom >= 3.0}
                    className="w-8 h-8 flex items-center justify-center rounded-lg font-mono text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-all"
                    title="Zoom In (+)"
                  >
                    +
                  </button>
                </div>

                {/* Reset Button */}
                <button
                  type="button"
                  onClick={handleResetZoom}
                  className="px-3 py-1.5 rounded-xl border border-white/15 bg-black/40 text-xs font-mono text-slate-300 hover:text-white hover:border-white/30 transition-all"
                  title="Reset Zoom and Pan"
                >
                  ↺ Reset
                </button>
              </>
            )}

            {/* External Verification */}
            {cert.credentialUrl && (
              <a
                href={cert.credentialUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 transition-all"
              >
                <span>Verify ↗</span>
              </a>
            )}

            {/* Download */}
            {Boolean(media.downloadUrl) ? (
              <a
                href={media.downloadUrl}
                target="_blank"
                rel="noreferrer"
                download={media.downloadFileName}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-yellow-400 to-emerald-400 px-3.5 py-1.5 font-mono text-xs font-bold text-black hover:opacity-90 transition-all shadow-md shadow-cyan-500/20"
              >
                <i className="fa-solid fa-arrow-down" />
                <span>{media.isPdf ? 'Download PDF' : 'Download'}</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Download unavailable: no certificate file attached"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-3.5 py-1.5 font-mono text-xs font-medium text-slate-500 cursor-not-allowed opacity-50"
              >
                <i className="fa-solid fa-arrow-down" />
                <span>Download</span>
              </button>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={() => {
                playTick();
                closeCertificateLightbox();
              }}
              className="w-8 h-8 flex items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:text-white hover:bg-white/15 transition-all"
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Pan & Zoom / PDF Document Viewport */}
        <div
          ref={viewportRef}
          onMouseDown={isPdfIframeActive ? undefined : handleMouseDown}
          onTouchStart={isPdfIframeActive ? undefined : handleTouchStart}
          onTouchMove={isPdfIframeActive ? undefined : handleTouchMove}
          onTouchEnd={isPdfIframeActive ? undefined : handleTouchEnd}
          style={{
            cursor: !isPdfIframeActive && zoom > 0.65 ? (isDragging ? 'grabbing' : 'grab') : 'default'
          }}
          className="relative flex-1 min-h-[380px] sm:min-h-[460px] max-h-[68vh] overflow-hidden bg-[#03060b] flex items-center justify-center p-4 select-none"
        >
          {/* Subtle grid pattern background */}
          <div
            className="absolute inset-0 pointer-events-none opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.15) 1px, transparent 0)',
              backgroundSize: '24px 24px'
            }}
          />

          <CertificateDocumentStage
            cert={cert}
            viewMode={viewMode}
            zoom={zoom}
            pan={pan}
            isDragging={isDragging}
            imgContainerRef={imgContainerRef}
          />
        </div>

        {/* Footer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/50 px-5 sm:px-7 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-400">
              <i className="fa-solid fa-circle-check" /> Verified Credential
            </span>
            {cert.skillsCovered && (
              <span className="font-mono text-[11px] text-slate-400">
                Skills: <strong className="text-slate-200">{cert.skillsCovered}</strong>
              </span>
            )}
          </div>

          {/* Interactive Keyboard / Mouse Hints */}
          <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-slate-500">
            <span>
              <kbd className="rounded border border-white/20 bg-white/5 px-1.5 py-0.5 text-slate-300">
                Wheel
              </kbd>{' '}
              to zoom
            </span>
            <span>
              <kbd className="rounded border border-white/20 bg-white/5 px-1.5 py-0.5 text-slate-300">
                Drag
              </kbd>{' '}
              to pan
            </span>
            <span>
              <kbd className="rounded border border-white/20 bg-white/5 px-1.5 py-0.5 text-slate-300">
                Esc
              </kbd>{' '}
              to close
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CertificateLightboxModal;
