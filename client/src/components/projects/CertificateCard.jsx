import React, { useRef } from 'react';
import { getGsap } from '../../utils/lazyGsap';
import '../../styles/components/cards.css';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { playTick } from '../../utils/audio';
import { CertificateMediaThumbnail } from '../ui/CertificateMediaThumbnail';
import { resolveCertificateMedia } from '../../utils/certificateMedia';

export function CertificateCard({
  cert,
  indexNum = 1,
  onOpenModal,
  onCardMouseMove,
  onCardMouseLeave
}) {
  const { openCertificateLightbox } = usePortfolio();
  const cardRef = useRef(null);

  const media = resolveCertificateMedia(cert);
  const issuer = cert.issuer || 'Official Credential';
  const year = cert.issueDate || cert.year || '';
  const rawSkills = cert.skillsCovered || cert.skills || '';
  const skillTags = Array.isArray(rawSkills)
    ? rawSkills.map((s) => String(s).trim()).filter(Boolean)
    : String(rawSkills)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const handleOpen = () => {
    playTick();
    if (onOpenModal) {
      onOpenModal(cert);
    } else if (openCertificateLightbox) {
      openCertificateLightbox(cert.id);
    }
  };

  const handleMouseMove = (e) => {
    if (onCardMouseMove) {
      onCardMouseMove(e);
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    card.style.setProperty('--mouse-x', `${x}px`);
    card.style.setProperty('--mouse-y', `${y}px`);
    if (!reduceMotion) {
      const normX = (x / rect.width - 0.5) * 2;
      const normY = (y / rect.height - 0.5) * 2;

      getGsap()
        .then((gsap) => {
          gsap.to(card, {
            rotateX: normY * -4.5,
            rotateY: normX * 4.5,
            transformPerspective: 1200,
            duration: 0.35,
            ease: 'power2.out'
          });

          const img = card.querySelector('.cert-img-wrap img');
          if (img) {
            gsap.to(img, {
              x: normX * -10,
              y: normY * -8,
              scale: 1.05,
              duration: 0.4,
              ease: 'power2.out'
            });
          }
        })
        .catch(() => {});
    }
  };

  const handleMouseLeave = (e) => {
    if (onCardMouseLeave) {
      onCardMouseLeave(e);
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      getGsap()
        .then((gsap) => {
          gsap.to(card, {
            rotateX: 0,
            rotateY: 0,
            duration: 0.8,
            ease: 'elastic.out(1, 0.4)'
          });

          const img = card.querySelector('.cert-img-wrap img');
          if (img) {
            gsap.to(img, {
              x: 0,
              y: 0,
              scale: 1,
              duration: 0.6,
              ease: 'power2.out'
            });
          }
        })
        .catch(() => {});
    }
  };

  return (
    <article
      ref={cardRef}
      className="cert-card certificate-card"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div className="cert-img-wrap" onClick={handleOpen} title={`View ${cert.title}`}>
        <CertificateMediaThumbnail
          cert={cert}
          alt={cert.title}
          imageClassName="w-full h-full object-cover"
          emptyLabel={issuer}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent z-[2]" />
        <div className="cert-overlay">
          <i className="fa-solid fa-expand" />
        </div>
        <div className="cert-3d-seal">
          <i className={`fa-solid ${media.isPdf ? 'fa-file-pdf' : 'fa-award'} text-[10px]`} />
          <span>{media.isPdf ? 'PDF CREDENTIAL' : 'OFFICIAL CREDENTIAL'}</span>
        </div>
      </div>

      <div className="cert-content">
        <div className="cert-meta">
          <span className="cert-issuer">{issuer}</span>
          <div className="flex items-center gap-1.5">
            {cert.category && <span className="cert-category-badge">{cert.category}</span>}
            {year && <span className="cert-year">{year}</span>}
          </div>
        </div>

        <h3 className="cert-title">{cert.title || 'Certificate'}</h3>
        {skillTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 my-1" aria-label="Skills covered">
            {skillTags.slice(0, 6).map((tag, idx) => (
              <span
                key={`${tag}-${idx}`}
                className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/[0.04] border border-white/10 font-mono text-[11px] text-slate-300"
              >
                {tag}
              </span>
            ))}
            {skillTags.length > 6 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 font-mono text-[11px] text-amber-300">
                +{skillTags.length - 6}
              </span>
            )}
          </div>
        )}

        <div className="cert-actions">
          <button type="button" className="btn-view" onClick={handleOpen}>
            <i className="fa-solid fa-eye" /> View Certificate
          </button>
          <span className="verified-badge">
            <i className="fa-solid fa-check-circle" /> Verified
          </span>
        </div>
      </div>
    </article>
  );
}
