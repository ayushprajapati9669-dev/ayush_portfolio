import React, { useEffect, useRef } from 'react';
import '../../styles/pages/about.css';
import { useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { playTick } from '../../utils/audio';
import { SEO } from '../../components/SEO';
import { personSchema } from '../../utils/seo';
import { ScrollWriteText } from '../../components/common/ScrollWriteText';
import { sanitizeHtml } from '../../utils/sanitize';

export function AboutPage() {
  const { appState } = usePortfolio();
  const navigate = useNavigate();
  const p = appState.profile || {};
  const s = appState.settings || {};
  const effectiveEmail = p.email || s.contactEmail || 'ayushprajapati9669@gmail.com';
  const effectivePhone = p.phone || s.contactPhone || '(+91) 9669802554';
  const telHref = effectivePhone.replace(/[^0-9+]/g, '') || effectivePhone;
  const containerRef = useRef(null);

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

    gsap.to(card, {
      rotateX: ((y - rect.height / 2) / rect.height) * -3.5,
      rotateY: ((x - rect.width / 2) / rect.width) * 3.5,
      transformPerspective: 1500,
      duration: 0.4,
      ease: 'power2.out'
    });
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    gsap.to(card, {
      rotateX: 0,
      rotateY: 0,
      duration: 1,
      ease: 'elastic.out(1, 0.3)'
    });
  };

  // Magnetic Button Physics
  const handleMagneticMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.25;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.25;

    gsap.to(el, { x, y, duration: 0.4, ease: 'power2.out' });
  };

  const handleMagneticMouseLeave = (e) => {
    const el = e.currentTarget;
    gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.3)' });
  };

  // Entrance Animations
  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !containerRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo('.page-header > *', 
        { y: 30, opacity: 0 }, 
        { y: 0, opacity: 1, duration: 0.6, stagger: 0.08, ease: 'power2.out', clearProps: 'all' }
      );

      gsap.fromTo('.top-section .about-card', 
        { y: 30, opacity: 0 }, 
        { y: 0, opacity: 1, duration: 0.6, stagger: 0.1, ease: 'power2.out', clearProps: 'all' }
      );

      gsap.fromTo('.education-card', 
        { y: 35, opacity: 0, scale: 0.96 }, 
        { y: 0, opacity: 1, scale: 1, duration: 0.65, ease: 'power2.out', delay: 0.15, clearProps: 'all' }
      );

      gsap.fromTo('.about-journey-cta-card',
        { y: 35, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.65, ease: 'power2.out', delay: 0.22, clearProps: 'all' }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const fullName = (p.displayName || p.name || 'Ayush Prajapati').trim();
  const nameParts = fullName ? fullName.split(/\s+/) : ['Ayush', 'Prajapati'];
  const firstWord = nameParts[0] || 'Ayush';
  const secondWord = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  // 3D Cinzel Infinite Loop Reveal + Mouse Parallax Tilt for Name Heading
  useEffect(() => {
    function splitTextIntoChars(element, textContent) {
      if (!element) return [];
      const text = textContent !== undefined ? textContent : element.innerText;
      element.innerHTML = '';
      if (!text) return [];
      const wordSpan = document.createElement('span');
      wordSpan.style.display = 'inline-block';
      wordSpan.style.overflow = 'hidden';
      [...text].forEach((char) => {
        const charSpan = document.createElement('span');
        charSpan.innerText = char;
        charSpan.className = 'char';
        if (char === ' ') charSpan.innerHTML = '&nbsp;';
        wordSpan.appendChild(charSpan);
      });
      element.appendChild(wordSpan);
      return wordSpan.querySelectorAll('.char');
    }

    const word1El = document.getElementById('word1');
    const word2El = document.getElementById('word2');
    if (!word1El) return undefined;

    const charsAyush = splitTextIntoChars(word1El, firstWord);
    const charsPrajapati = word2El && secondWord ? splitTextIntoChars(word2El, secondWord) : [];

    const animatableChars = [...charsAyush, ...charsPrajapati];
    if (animatableChars.length > 0) {
      gsap.set(animatableChars, { y: '100%', opacity: 0, rotateX: -90 });
    }

    const tl = gsap.timeline({
      delay: 0.2,
      repeat: -1,
      repeatDelay: 2.5
    });

    if (charsAyush.length > 0) {
      tl.to(charsAyush, {
        y: '0%',
        opacity: 1,
        rotateX: 0,
        duration: 1.2,
        stagger: 0.05,
        ease: 'power4.out'
      });
    }

    if (charsPrajapati && charsPrajapati.length > 0) {
      tl.to(
        charsPrajapati,
        {
          y: '0%',
          opacity: 1,
          rotateX: 0,
          duration: 1.2,
          stagger: 0.05,
          ease: 'power4.out'
        },
        '-=1.0'
      );
    }

    if (animatableChars.length > 0) {
      tl.to(animatableChars, { duration: 1.5 });
    }

    const nameHeading = document.getElementById('mainName');
    const handleMouseMove = (e) => {
      if (!nameHeading) return;
      const xAxis = (window.innerWidth / 2 - e.pageX) / 50;
      const yAxis = (window.innerHeight / 2 - e.pageY) / 50;
      gsap.to(nameHeading, {
        rotationY: xAxis,
        rotationX: -yAxis,
        ease: 'power2.out',
        duration: 0.5
      });
    };

    document.addEventListener('mousemove', handleMouseMove);

    return () => {
      tl.kill();
      gsap.killTweensOf([nameHeading, ...animatableChars]);
      document.removeEventListener('mousemove', handleMouseMove);
      if (word1El) word1El.textContent = firstWord;
      if (word2El) word2El.textContent = secondWord;
      if (nameHeading) gsap.set(nameHeading, { clearProps: 'transform,rotationX,rotationY' });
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
        <h1 className="name-heading" id="mainName">
          <span className="word-wrapper" id="word1">{firstWord}</span>
          {secondWord ? (
            <span className="word-wrapper gold-text" id="word2">{secondWord}</span>
          ) : (
            <span className="word-wrapper gold-text" id="word2" style={{ display: 'none' }} />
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
          <h3>
            <span className="realistic-icon">
              <i className="fa-solid fa-user-astronaut" />
            </span>{' '}
            <span>About & Academic Profile</span>
          </h3>

          {p.aboutBio && Array.isArray(p.aboutBio) && p.aboutBio.length > 0 ? (
            p.aboutBio.map((paragraph, i) => (
              <p key={i} dangerouslySetInnerHTML={{ __html: sanitizeHtml(paragraph) }} />
            ))
          ) : (
            <>
              <p>
                I am {fullName}, a {p.education?.degree || 'B.Tech Computer Science & Engineering'} student at{' '}
                {p.education?.college || 'SISTec, Bhopal'} maintaining {p.education?.cgpa || '8.42 CGPA'}.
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
              {p.education?.degree || 'B.Tech CSE'} | {p.education?.college || 'SISTec'} (
              {p.education?.cgpa || '8.42 CGPA'})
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
          <h3>
            <span className="realistic-icon">
              <i className="fa-solid fa-graduation-cap" />
            </span>{' '}
            <span>Education Qualifications</span>
          </h3>

          <div className="edu-grid">
            <div className="edu-item">
              <div className="edu-score">
                {(p.education?.cgpa || '').match(/(\d+\.?\d*)/)?.[1] || '8.42'}{' '}
                <span>CGPA</span>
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
                {(p.education?.schoolScore || '83.5%').split('|')[0].trim()}{' '}
                <span>{(p.education?.schoolScore || '').includes('2022') ? '2022' : 'Completed'}</span>
              </div>
              <div className="edu-title">
                {p.education?.schoolBoard || 'MP board'}
              </div>
              <div className="edu-subtitle">
                {p.education?.schoolXII || 'Higher Secondary (Class XII)'}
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
