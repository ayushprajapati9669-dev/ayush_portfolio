import React, { useState, useEffect } from 'react';
import { resolveCertificateMedia } from '../../utils/certificateMedia';

/**
 * Renders the certificate inside a lightbox stage:
 * - For PDF certificates: full interactive PDF iframe viewer on desktop, plus a zoomable Page-1
 *   image preview toggle (when available) and a crisp mobile fallback CTA to open/download the PDF.
 * - For Image certificates: zoomable/pannable high-res certificate image.
 */
export function CertificateDocumentStage({
  cert,
  viewMode = 'document',
  zoom = 1,
  pan = { x: 0, y: 0 },
  isDragging = false,
  imgContainerRef = null
}) {
  const media = resolveCertificateMedia(cert);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [media.previewImageUrl, media.pdfUrl]);

  const hasPreviewImg = Boolean(media.previewImageUrl && !imgFailed);
  const showPdfIframe = media.isPdf && media.pdfUrl && viewMode === 'document';

  if (showPdfIframe) {
    const iframeSrc = media.pdfUrl.startsWith('data:')
      ? media.pdfUrl
      : `${media.pdfUrl}#toolbar=1&navpanes=0&view=FitH`;

    return (
      <div className="relative flex h-full w-full min-h-[54vh] flex-col items-center justify-center">
        {/* Desktop Interactive PDF Frame */}
        <div className="hidden md:flex w-full flex-1 flex-col gap-2 min-h-[56vh]">
          <iframe
            src={iframeSrc}
            title={`${cert?.title || 'Certificate'} PDF`}
            className="w-full flex-1 min-h-[56vh] rounded-xl border border-white/15 bg-white shadow-2xl"
          />
          <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
            <span>
              <i className="fa-solid fa-file-pdf text-rose-400 mr-1.5" />
              {media.fileName}
            </span>
            <a
              href={media.pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="text-yellow-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Open PDF in New Tab</span>
              <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
            </a>
          </div>
        </div>

        {/* Mobile View: Show Page-1 Zoomable Preview if available, else native open/download card */}
        <div className="flex md:hidden w-full flex-1 flex-col items-center justify-center gap-4">
          {hasPreviewImg ? (
            <div
              ref={imgContainerRef}
              style={{
                transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.15s ease-out'
              }}
              className="relative will-change-transform max-w-full max-h-full flex items-center justify-center"
            >
              <img
                src={media.previewImageUrl}
                alt={cert?.title || 'Certificate PDF preview'}
                draggable={false}
                onError={() => setImgFailed(true)}
                className="max-h-[50vh] max-w-[90vw] w-auto object-contain rounded-xl border border-white/15 shadow-2xl pointer-events-none"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-black/60 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/15 text-rose-400 mb-3">
                <i className="fa-regular fa-file-pdf text-3xl" />
              </div>
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-yellow-400 mb-1">
                PDF Credential Document
              </p>
              <p className="font-mono text-xs text-slate-300 max-w-xs break-all">
                {media.fileName}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <a
              href={media.pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-yellow-400/40 bg-yellow-500/15 px-4 py-2 font-mono text-xs font-bold text-yellow-300"
            >
              <i className="fa-solid fa-arrow-up-right-from-square" />
              <span>Open Full PDF</span>
            </a>
            <a
              href={media.downloadUrl || media.pdfUrl}
              target="_blank"
              rel="noreferrer"
              download={media.downloadFileName}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-yellow-400 to-emerald-400 px-4 py-2 font-mono text-xs font-bold text-black"
            >
              <i className="fa-solid fa-arrow-down" />
              <span>Download PDF</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={imgContainerRef}
      style={{
        transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
        transformOrigin: 'center center',
        transition: isDragging ? 'none' : 'transform 0.15s ease-out'
      }}
      className="relative will-change-transform max-w-full max-h-full flex items-center justify-center"
    >
      {hasPreviewImg ? (
        <img
          src={media.previewImageUrl}
          alt={cert?.title || 'Certificate'}
          draggable={false}
          onError={() => setImgFailed(true)}
          className="max-h-[60vh] max-w-[90vw] sm:max-w-4xl w-auto object-contain rounded-xl border border-white/15 shadow-2xl pointer-events-none"
        />
      ) : (
        <div className="flex flex-col items-center justify-center p-12 rounded-xl border border-white/15 bg-black/50 text-center">
          <i className="fa-solid fa-award text-5xl text-amber-400/75 mb-3" />
          <p className="font-mono text-xs uppercase tracking-widest text-slate-300">
            {cert?.issuer || 'Verified Accreditation'}
          </p>
        </div>
      )}
    </div>
  );
}

export default CertificateDocumentStage;
