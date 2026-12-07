import React, { useState, useEffect } from 'react';
import { resolveCertificateMedia } from '../../utils/certificateMedia';

/**
 * Renders a certificate card visual: Page-1/uploaded image when available,
 * graceful dark-gold PDF Document fallback card when rendering non-rasterized PDFs,
 * and a clean award emblem fallback when no media URL is attached.
 */
export function CertificateMediaThumbnail({
  cert,
  alt,
  imageClassName = 'h-full w-full object-cover',
  showPdfBadge = true,
  emptyLabel = 'No file uploaded yet'
}) {
  const media = resolveCertificateMedia(cert);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [media.previewImageUrl, media.pdfUrl]);

  if (media.previewImageUrl && !imgFailed) {
    return (
      <>
        <img
          src={media.previewImageUrl}
          alt={alt || cert?.title || 'Certificate'}
          className={imageClassName}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
        {media.isPdf && showPdfBadge && (
          <span
            className="pointer-events-none absolute top-2.5 right-2.5 z-[4] inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-black/80 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300 backdrop-blur-md shadow-md"
            title="PDF Certificate Document"
          >
            <i className="fa-solid fa-file-pdf text-[10px] text-rose-400" />
            <span>PDF</span>
          </span>
        )}
      </>
    );
  }

  if (media.isPdf && media.pdfUrl) {
    return (
      <div className="relative flex h-full w-full min-h-[160px] flex-col items-center justify-center bg-gradient-to-br from-[#0e1320] via-[#131a2c] to-[#070a12] p-5 text-center">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(212,175,55,0.22) 1px, transparent 0)',
            backgroundSize: '18px 18px'
          }}
        />
        <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/15 text-rose-400 shadow-lg shadow-rose-500/10 mb-2.5">
          <i className="fa-solid fa-file-pdf text-2xl" />
        </div>
        <span className="relative z-10 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-yellow-400">
          PDF Document
        </span>
        <span className="relative z-10 mt-1 max-w-[90%] truncate font-mono text-[11px] text-slate-300">
          {cert?.fileName || cert?.title || 'Credential.pdf'}
        </span>
        {cert?.issuer && (
          <span className="relative z-10 mt-0.5 font-mono text-[10px] text-slate-500">
            {cert.issuer}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full w-full min-h-[160px] flex-col items-center justify-center bg-gradient-to-br from-[#0a0f1d] via-[#101728] to-[#070a12] p-6 text-center">
      <i className="fa-solid fa-award text-4xl text-amber-400/75 mb-2" />
      <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
        {cert?.issuer || emptyLabel}
      </span>
    </div>
  );
}

export default CertificateMediaThumbnail;
