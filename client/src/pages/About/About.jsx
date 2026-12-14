import React, { useEffect, useRef } from 'react';
import '../../styles/pages/about.css';
import { useNavigate } from 'react-router-dom';
import { getGsap } from '../../utils/lazyGsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { playTick } from '../../utils/audio';
import { SEO } from '../../components/SEO';
import { personSchema } from '../../utils/seo';
import { ScrollWriteText } from '../../components/common/ScrollWriteText';
import { sanitizeHtml } from '../../utils/sanitize';
import { normalizeDisplayName } from '../../utils/editorialText';
import { runOnIdle, cancelIdle } from '../../utils/idle';

export function AboutPage() {
  const { appState } = usePortfolio();
  const navigate = useNavigate();
  const p = appState.profile || {};
  const s = appState.settings || {};
  const effectiveEmail = p.email || s.contactEmail || 'ayushprajapati9669@gmail.com';
  const effectivePhone = p.phone || s.contactPhone || '(+91) 9669802554';
  const telHref = effectivePhone.replace(/[^0-9+]/g, '') || effectivePhone;
  const containerRef = useRef(null);
  const mainNameRef = useRef(null);
  const word1Ref = useRef(null);
  const word2Ref = useRef(null);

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

    getGsap().then((gsap) => {
      gsap.to(card, {
        rotateX: ((y - rect.height / 2) / rect.height) * -3.5,
        rotateY: ((x - rect.width / 2) / rect.width) * 3.5,
        transformPerspective: 1500,
        duration: 0.4,
        ease: 'power2.out'
      });
    }).catch(() => {});
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    getGsap().then((gsap) => {
      gsap.to(card, {
        rotateX: 0,
        rotateY: 0,
        duration: 1,
        ease: 'elastic.out(1, 0.3)'
      });
    }).catch(() => {});
  };

  // Magnetic Button Physics
  const handleMagneticMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.25;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.25;

    getGsap().then((gsap) => {
      gsap.to(el, { x, y, duration: 0.4, ease: 'power2.out' });
    }).catch(() => {});
  };

  const handleMagneticMouseLeave = (e) => {
    const el = e.currentTarget;
    getGsap().then((gsap) => {
      gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.3)' });
    }).catch(() => {});
  };

  // Entrance Animations (desktop non-LCP transform polish; keep header immediately painted for instant LCP)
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
            '.education-card',
            { y: 24, scale: 0.98 },
            { y: 0, scale: 1, duration: 0.55, ease: 'power2.out', delay: 0.1, clearProps: 'transform' }
          );

          gsap.fromTo(
            '.about-journey-cta-card',
            { y: 24, scale: 0.98 },
            { y: 0, scale: 1, duration: 0.55, ease: 'power2.out', delay: 0.16, clearProps: 'transform' }
          );
        }, containerRef);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (ctx) ctx.revert();
    };
  }, []);

  const fullName = normalizeDisplayName(p.displayName || p.name, 'Ayush Prajapati');
  const nameParts = fullName ? fullName.split(/\s+/) : ['Ayush', 'Prajapati'];
  const firstWord = nameParts[0] || 'Ayush';
  const secondWord = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  // 3D Cinzel Infinite Loop Reveal (Desktop + Mobile) + Desktop Mouse 3D Tilt
  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nameHeading = mainNameRef.current;
    const word1El = word1Ref.current;
    const word2El = word2Ref.current;
    if (reduceMotion || !nameHeading || !word1El) return undefined;

    let cancelled = false;
    let activeGsap = null;
    let tl = null;
    let idleHandle = null;
    let startTimer = null;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;

    const charsAyush = Array.from(word1El.querySelectorAll('.char'));
    const charsPrajapati = word2El ? Array.from(word2El.querySelectorAll('.char')) : [];
    const animatableChars = [...charsAyush, ...charsPrajapati];

    const handleMouseMove = (e) => {
      if (!activeGsap || !nameHeading) return;
      const xAxis = (window.innerWidth / 2 - e.pageX) / 50;
      const yAxis = (window.innerHeight / 2 - e.pageY) / 50;
      activeGsap.to(nameHeading, {
        rotationY: xAxis,
        rotationX: -yAxis,
        ease: 'power2.out',
        duration: 0.5
      });
    };

    const startKineticTitle = () => {
      getGsap()
        .then((gsap) => {
          if (cancelled || !nameHeading) return;
          activeGsap = gsap;

          if (animatableChars.length > 0) {
            tl = gsap.timeline({
              delay: isDesktop ? 0.25 : 0.12,
              repeat: isDesktop ? -1 : 0,
              repeatDelay: isDesktop ? 2.8 : 0
            });

            if (charsAyush.length > 0) {
              tl.fromTo(
                charsAyush,
                { y: '100%', opacity: 0, rotateX: -90 },
                {
                  y: '0%',
                  opacity: 1,
                  rotateX: 0,
                  duration: isDesktop ? 1.2 : 0.75,
                  stagger: isDesktop ? 0.05 : 0.03,
                  ease: 'power4.out',
                  clearProps: isDesktop ? undefined : 'transform,opacity,rotateX'
                }
              );
            }

            if (charsPrajapati.length > 0) {
              tl.fromTo(
                charsPrajapati,
                { y: '100%', opacity: 0, rotateX: -90 },
                {
                  y: '0%',
                  opacity: 1,
                  rotateX: 0,
                  duration: isDesktop ? 1.2 : 0.75,
                  stagger: isDesktop ? 0.05 : 0.03,
                  ease: 'power4.out',
                  clearProps: isDesktop ? undefined : 'transform,opacity,rotateX'
                },
                charsAyush.length > 0 ? '-=1.0' : 0
              );
            }

            if (isDesktop) {
              tl.to(animatableChars, { duration: 1.5 });
            }
          }

          if (isDesktop) {
            document.addEventListener('mousemove', handleMouseMove, { passive: true });
          }
        })
        .catch(() => {});
    };

    const triggerMobileKinetic = () => {
      cleanupMobileTriggers();
      if (startTimer) clearTimeout(startTimer);
      idleHandle = runOnIdle(startKineticTitle, { timeout: 600 });
    };

    const cleanupMobileTriggers = () => {
      if (typeof window === 'undefined') return;
      window.removeEventListener('scroll', triggerMobileKinetic);
      window.removeEventListener('touchstart', triggerMobileKinetic);
      window.removeEventListener('pointerdown', triggerMobileKinetic);
    };

    if (isDesktop) {
      startKineticTitle();
    } else {
      window.addEventListener('scroll', triggerMobileKinetic, { passive: true, once: true });
      window.addEventListener('touchstart', triggerMobileKinetic, { passive: true, once: true });
      window.addEventListener('pointerdown', triggerMobileKinetic, { passive: true, once: true });
    }

    return () => {
      cancelled = true;
      cleanupMobileTriggers();
      if (startTimer) clearTimeout(startTimer);
      cancelIdle(idleHandle);
      if (tl) tl.kill();
      document.removeEventListener('mousemove', handleMouseMove);
      if (activeGsap) {
        activeGsap.killTweensOf([nameHeading, ...animatableChars]);
        if (animatableChars.length > 0) {
          activeGsap.set(animatableChars, { clearProps: 'transform,opacity,rotateX' });
        }
        if (nameHeading) {
          activeGsap.set(nameHeading, { clearProps: 'transform,rotationX,rotationY' });
        }
      }
    };
  }, [fullName, firstWord, secondWord]);

  const githubUrl = p.socialLinks?.github || 'https://github.com/ayushprajapati9669-dev';
  const linkedinUrl = p.socialLinks?.linkedin || 'https://www.linkedin.com/in/ayush-prajapati-b9042424a/';
  const instagramUrl = p.socialLinks?.instagram || 'https://www.instagram.com/ayush7162/';

  return (
    <main className="about-page" ref={containerRef}>
      <SEO
        title={`About & Academic Profile | ${fullName}`}
        description={`Learn about ${fullName}'s background, education at ${p.education?.college || 'SISTec Bhopal'}, engineering philosophy, and full-stack software expertise.`}
        schema={personSchema(p)}
      />

      {/* 1. Header */}
      <div className="page-header">
        <ScrollWriteText
          as="div"
          className="page-tagline"
          mode="scramble"
          scrambleDuration={20}
        >
          {p.aboutEyebrow || '01 · BACKGROUND & PHILOSOPHY'}
        </ScrollWriteText>
        <h1 className="name-heading" id="mainName" ref={mainNameRef} aria-label={fullName}>
          <span className="word-wrapper" id="word1" ref={word1Ref} aria-hidden="true">
            {[...firstWord].map((char, idx) => (
              <span key={idx} className="char">
                {char === ' ' ? '\u00A0' : char}
              </span>
            ))}
          </span>
          {secondWord ? (
            <span className="word-wrapper gold-text" id="word2" ref={word2Ref} aria-hidden="true">
              {[...secondWord].map((char, idx) => (
                <span key={idx} className="char">
                  {char === ' ' ? '\u00A0' : char}
                </span>
              ))}
            </span>
          ) : (
            <span className="word-wrapper gold-text" id="word2" ref={word2Ref} style={{ display: 'none' }} aria-hidden="true" />
          )}
        </h1>
        <div className="page-contact-info">
          <a
            href={`mailto:${effectiveEmail}`}
            className="contact-item magnetic"
            onMouseMove={handleMagneticMouseMove}
            onMouseLeave={handleMagneticMouseLeave}
            onClick={() => playTick()}
          >
            <i className="fa-regular fa-envelope" /> {effectiveEmail}
          </a>

          <a
            href={`tel:${telHref}`}
            className="contact-item magnetic"
            onMouseMove={handleMagneticMouseMove}
            onMouseLeave={handleMagneticMouseLeave}
            onClick={() => playTick()}
          >
            <i className="fa-solid fa-phone" /> {effectivePhone}
          </a>

          <button
            type="button"
            className="contact-item magnetic"
            style={{
              background: 'rgba(212, 175, 55, 0.1)',
              borderColor: 'rgba(212, 175, 55, 0.3)',
              color: 'var(--accent-1, #d4af37)'
            }}
            onMouseMove={handleMagneticMouseMove}
            onMouseLeave={handleMagneticMouseLeave}
            onClick={() => {
              playTick();
              navigate('/contact');
            }}
          >
            Get In Touch <i className="fa-solid fa-arrow-right" />
          </button>
        </div>
      </div>

      {/* 2. Top Section: Bio Card + Profile Card */}
      <div className="top-section">
        {/* Bio Card */}
        <div
          className="about-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <h2>
            <span className="realistic-icon">
              <i className="fa-solid fa-user-astronaut" />
            </span>{' '}
            <span>About & Academic Profile</span>
          </h2>

          {p.aboutBio && Array.isArray(p.aboutBio) && p.aboutBio.length > 0 ? (
            p.aboutBio.map((paragraph, i) => (
              <p key={i} dangerouslySetInnerHTML={{ __html: sanitizeHtml(paragraph) }} />
            ))
          ) : (
            <>
              <p>
                I am {fullName}, a {p.education?.degree || 'B.Tech Computer Science & Engineering'} student at{' '}
                {p.education?.college || 'SISTec, Bhopal'}{p.education?.cgpa ? ` (${p.education.cgpa})` : ''}.
              </p>
              <p>
                My core technical stack spans programming in C, Java, JavaScript, and Python alongside
                full-stack web engineering with React.js, Node.js, Express.js, MySQL, MongoDB, and modern APIs.
              </p>
            </>
          )}
        </div>

        {/* Profile Card */}
        <div
          className="about-card profile-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="avatar-ring about-emblem-ring" aria-label={`Monogram logo of ${fullName}`}>
            <div className="profile-img-wrap about-monogram-wrap">
              <span className="about-monogram-text">{p.monogram || 'AP'}</span>
            </div>
          </div>

          <div className="profile-details">
            <h2>{fullName}</h2>
            <p>
              {p.education?.degree || 'B.Tech CSE'} | {p.education?.college || 'SISTec'}
              {p.education?.cgpa ? ` (${p.education.cgpa})` : ''}
            </p>
            {p.location && (
              <p className="text-xs text-slate-400 mt-1 flex items-center justify-center gap-1.5">
                <i className="fa-solid fa-location-dot text-yellow-400" />
                <span>{p.location}</span>
              </p>
            )}

            <div className="social-links">
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="GitHub"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
                onClick={() => playTick()}
              >
                <i className="fa-brands fa-github" />
              </a>
              <a
                href={linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="LinkedIn"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
                onClick={() => playTick()}
              >
                <i className="fa-brands fa-linkedin-in" />
              </a>
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="Instagram"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
                onClick={() => playTick()}
              >
                <i className="fa-brands fa-instagram" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Education Qualifications Card (Dynamic from CMS) */}
      <div className="education-section">
        <div
          className="about-card education-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <h2>
            <span className="realistic-icon">
              <i className="fa-solid fa-graduation-cap" />
            </span>{' '}
            <span>Education Qualifications</span>
          </h2>

          <div className="edu-grid">
            <div className="edu-item">
              <div className="edu-score">
                {(p.education?.cgpa || '').match(/(\d+\.?\d*)/)?.[1] || '—'}{' '}
                <span>{(p.education?.cgpa || '').match(/(\d+\.?\d*)/)?.[1] ? 'CGPA' : 'Verified'}</span>
              </div>
              <div className="edu-title">
                {p.education?.degree || 'B.Tech in Computer Science and Engineering'}
              </div>
              <div className="edu-subtitle">
                {p.education?.college || 'SISTec (Sagar Institute of Science and Technology)'}
              </div>
            </div>

            <div className="edu-item">
              <div className="edu-score">
                {(p.education?.schoolScore || '').split('|')[0].trim() || '—'}{' '}
                <span>{(p.education?.schoolScore || '').includes('|') ? p.education.schoolScore.split('|')[1].trim() : ((p.education?.schoolScore || '').trim() ? 'Completed' : 'Verified')}</span>
              </div>
              <div className="edu-title">
                {p.education?.schoolBoard || 'Higher Secondary'}
              </div>
              <div className="edu-subtitle">
                {p.education?.schoolXII || 'Higher Secondary School'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Journey & Milestones CTA Card */}
      <div className="about-journey-cta-wrapper">
        <div
          className="about-journey-cta-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="cta-content">
            <div className="cta-badge">
              <i className="fa-solid fa-trophy" />
              <span>Track Record & Milestones</span>
            </div>
            <h2>Discover My Journey</h2>
          </div>
          <button
            type="button"
            className="cta-explore-btn magnetic"
            onMouseMove={handleMagneticMouseMove}
            onMouseLeave={handleMagneticMouseLeave}
            onClick={() => {
              playTick();
              navigate('/journey');
            }}
          >
            <span>Explore Full Journey</span>
            <i className="fa-solid fa-arrow-right" />
          </button>
        </div>
      </div>
    </main>
  );
}

export default AboutPage;
