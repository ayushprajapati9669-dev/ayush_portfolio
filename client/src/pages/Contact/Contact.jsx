import React, { useState, useEffect, useRef } from 'react';
import '../../styles/pages/contact.css';
import { getGsap } from '../../utils/lazyGsap';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { validateContactForm } from '../../utils/validation';
import { apiRequest, polishPublicInquiry } from '../../services/api';
import { playTick } from '../../utils/audio';
import { SEO } from '../../components/SEO';
import { ScrollWriteText } from '../../components/common/ScrollWriteText';
import { contactPageSchema } from '../../utils/seo';
import { InteractiveGlobe3D } from '../../components/ui/InteractiveGlobe3D';
import {
  DEFAULT_CONTACT_REACH_BADGE,
  DEFAULT_CONTACT_REACH_DESC
} from '../../utils/editorialText';

export function ContactPage() {
  const { appState, showToast } = usePortfolio();
  const p = appState.profile || {};
  const s = appState.settings || {};
  const ui = appState.uiLabels || {};
  const displayName = p.displayName || p.name || 'Ayush Prajapati';
  const effectiveEmail = p.email || s.contactEmail || 'ayushprajapati9669@gmail.com';
  const effectivePhone = p.phone || s.contactPhone || '(+91) 9669802554';
  const telHref = effectivePhone.replace(/[^0-9+]/g, '') || effectivePhone;

  const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [polishingAi, setPolishingAi] = useState(false);
  const [success, setSuccess] = useState(false);
  const [copiedField, setCopiedField] = useState(null);

  const handlePolishWithAi = async () => {
    const notes = formData.message.trim();
    if (notes.length < 4) {
      showToast('Write a brief rough note (4+ chars) in Message first for AI to polish.', 'error');
      return;
    }
    if (polishingAi) return;
    playTick();
    setPolishingAi(true);
    try {
      const data = await polishPublicInquiry({
        notes,
        subject: formData.subject,
        name: formData.name
      });
      if (data.polishedMessage) {
        setFormData((prev) => ({
          ...prev,
          subject: prev.subject.trim() ? prev.subject : (data.polishedSubject || prev.subject),
          message: data.polishedMessage
        }));
        showToast(
          data.source === 'gemini' ? 'Draft polished with Gemini AI!' : 'Inquiry structured with AI draft assistant!',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Unable to polish draft right now.', 'error');
    } finally {
      setPolishingAi(false);
    }
  };

  const containerRef = useRef(null);
  const formCardRef = useRef(null);

  const handleChange = (field, val) => {
    setFormData((prev) => ({ ...prev, [field]: val }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const copyText = (text, fieldName) => {
    navigator.clipboard.writeText(text).then(() => {
      playTick();
      setCopiedField(fieldName);
      showToast(`Copied ${fieldName} to clipboard!`);
      setTimeout(() => {
        setCopiedField(null);
      }, 2000);
    }).catch((err) => console.error('Failed to copy: ', err));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const check = validateContactForm(formData);

    if (!check.isValid) {
      playTick();
      setErrors(check.errors);

      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduceMotion && formCardRef.current) {
        getGsap()
          .then((gsap) => gsap.fromTo(formCardRef.current, { x: -10 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' }))
          .catch(() => {});
      }
      return;
    }

    setLoading(true);
    playTick();

    try {
      await apiRequest('/api/public/contact', {
        method: 'POST',
        body: check.cleanData
      });

      setLoading(false);
      setSuccess(true);
      showToast('Thank you! Your message has been sent.', 'success');

      setTimeout(() => {
        setFormData({ name: '', email: '', subject: '', message: '' });
        setErrors({});
        setSuccess(false);
      }, 3000);
    } catch (err) {
      setLoading(false);
      setSuccess(false);
      showToast(err.message || 'Failed to send message. Please try again.', 'error');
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

  // Magnetic Button Physics
  const handleMagneticMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) * 0.25;
    const y = (e.clientY - rect.top - rect.height / 2) * 0.25;

    getGsap()
      .then((gsap) => gsap.to(el, { x, y, duration: 0.4, ease: 'power2.out' }))
      .catch(() => {});
  };

  const handleMagneticMouseLeave = (e) => {
    const el = e.currentTarget;
    getGsap()
      .then((gsap) => gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.3)' }))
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
          gsap.from('.glass-card', {
            y: 24,
            duration: 0.6,
            stagger: 0.12,
            ease: 'power2.out',
            clearProps: 'transform'
          });
        }, containerRef);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (ctx) ctx.revert();
    };
  }, []);

  return (
    <main className="contact-page" ref={containerRef}>
      <SEO
        title={`Hire & Contact ${displayName}`}
        description={`Connect with ${displayName} for full-stack web development opportunities, engineering internships, software consulting, or collaborative projects.`}
        schema={contactPageSchema(p)}
      />
      {/* Page Header */}
      <div className="page-header">
        <div className="header-orb" />
        <ScrollWriteText as="div" className="page-tagline" mode="scramble" scrambleDuration={20}>
          06 · DIRECT CHANNEL & INQUIRIES
        </ScrollWriteText>
        <ScrollWriteText as="h1" className="page-title hero-editorial-title text-left !m-0 !p-0 !max-w-none" mode="mask" stagger={0.04} highlightWords={['Touch']}>
          Get In *Touch*
        </ScrollWriteText>
        <p className="page-desc mt-4">
          Reach out directly at{' '}
          <a href={`mailto:${effectiveEmail}`} className="text-amber-300 hover:text-amber-200 underline decoration-amber-400/35 underline-offset-4 transition-colors">
            <strong>{effectiveEmail}</strong>
          </a>{' '}
          or{' '}
          <a href={`tel:${telHref}`} className="text-white hover:text-amber-200 underline decoration-white/25 hover:decoration-amber-400/40 underline-offset-4 transition-colors whitespace-nowrap">
            <strong>{effectivePhone}</strong>
          </a>{' '}
          or send a message below.
        </p>
      </div>

      <div className="contact-grid">
        {/* LEFT COLUMN: FORM & AVAILABILITY / SOCIALS */}
        <div className="contact-col left-col space-y-6">
          <div
            ref={formCardRef}
            className="glass-card"
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
          >
            <h2 className="card-title">Send a Message</h2>

            {s.contactNote && !/validated on the server|persisted directly to the portfolio database|review in the Admin CMS/i.test(s.contactNote) && (
              <div className="contact-note-box mb-4 p-3 rounded-lg border border-yellow-500/20 bg-yellow-500/5 text-xs text-yellow-200/90 font-mono flex items-start gap-2.5">
                <i className="fa-solid fa-circle-info text-yellow-400 mt-0.5" />
                <div className="leading-relaxed">{s.contactNote}</div>
              </div>
            )}

            {/* Top Status Alert Banners */}
            {success && (
              <div className="contact-status-banner success">
                <div className="banner-icon">
                  <i className="fa-solid fa-circle-check" />
                </div>
                <div className="banner-content">
                  <h3>Message Sent Successfully!</h3>
                  <p>Thank you for reaching out. {displayName} has received your message and will get back to you shortly.</p>
                </div>
              </div>
            )}

            {!success && Object.keys(errors).length > 0 && (
              <div className="contact-status-banner error">
                <div className="banner-icon">
                  <i className="fa-solid fa-triangle-exclamation" />
                </div>
                <div className="banner-content">
                  <h3>Please Complete All Required Fields</h3>
                  <p>Check the highlighted red fields below with details and try sending again.</p>
                </div>
              </div>
            )}

            <form className="contact-form" id="contactForm" onSubmit={handleSubmit} noValidate>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="name" className="form-label">
                    <span>Your Name</span>
                    <span className="label-req">*</span>
                  </label>
                  <input
                    type="text"
                    className={`form-control ${errors.name ? 'error' : ''}`}
                    id="name" name="name"
                    placeholder="Your full name"
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    required
                  />
                  {errors.name && (
                    <div className="field-error-message">
                      <i className="fa-solid fa-circle-exclamation" />
                      <span>{errors.name}</span>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="email" className="form-label">
                    <span>Your Email</span>
                    <span className="label-req">*</span>
                  </label>
                  <input
                    type="email"
                    className={`form-control ${errors.email ? 'error' : ''}`}
                    id="email" name="email"
                    placeholder="name@example.com"
                    value={formData.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    required
                  />
                  {errors.email && (
                    <div className="field-error-message">
                      <i className="fa-solid fa-circle-exclamation" />
                      <span>{errors.email}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="subject" className="form-label">
                  <span>Subject</span>
                  <span className="label-req">*</span>
                </label>
                <input
                  type="text"
                  className={`form-control ${errors.subject ? 'error' : ''}`}
                  id="subject" name="subject"
                  placeholder="e.g. Hiring / Full-Stack Project Collaboration"
                  value={formData.subject}
                  onChange={(e) => handleChange('subject', e.target.value)}
                  required
                />
                {errors.subject && (
                  <div className="field-error-message">
                    <i className="fa-solid fa-circle-exclamation" />
                    <span>{errors.subject}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="message" className="form-label !mb-0">
                    <span>Message</span>
                    <span className="label-req">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handlePolishWithAi}
                    disabled={polishingAi}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/30 text-amber-300 font-mono text-[11px] font-semibold transition disabled:opacity-50"
                    title="Turn rough bullet notes into a clear inquiry message"
                  >
                    <i className={`fa-solid ${polishingAi ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[10px]`} />
                    <span>{polishingAi ? 'Polishing...' : 'AI Polish Draft'}</span>
                  </button>
                </div>
                <textarea
                  className={`form-control ${errors.message ? 'error' : ''}`}
                  id="message" name="message"
                  placeholder="Describe your project, role, timeline or inquiry..."
                  value={formData.message}
                  onChange={(e) => handleChange('message', e.target.value)}
                  required
                />
                <div className="field-meta">
                  {errors.message ? (
                    <div className="field-error-message !mt-0">
                      <i className="fa-solid fa-circle-exclamation" />
                      <span>{errors.message}</span>
                    </div>
                  ) : (
                    <span className="field-hint">Minimum 10 characters</span>
                  )}
                  <span className="char-count">{formData.message.length} chars</span>
                </div>
              </div>

              <button
                type="submit"
                className={`btn-send magnetic ${loading ? 'loading' : ''} ${success ? 'success' : ''}`}
                id="submitBtn"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
              >
                {success ? (
                  <>
                    <i className="fa-solid fa-check" /> Message Sent!
                  </>
                ) : (
                  <>
                    Send Message <i className="fa-solid fa-arrow-right" />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Quick Connect & Availability Card */}
          <div
            className="glass-card social-card"
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
          >
            <div className="social-header">
              <h2>
                <span className="relative flex h-2 w-2 mr-2 inline-flex">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                DIRECT REACH & PROFILES
              </h2>
              <span className="text-emerald-400 font-mono text-[10px] uppercase font-semibold">
                {ui.contactReachBadge || DEFAULT_CONTACT_REACH_BADGE}
              </span>
            </div>
            <p className="social-desc">
              {ui.contactReachDesc || DEFAULT_CONTACT_REACH_DESC}
            </p>

            <div className="social-links">
              <a
                href={p.socialLinks?.github || 'https://github.com/ayushprajapati9669-dev'}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="GitHub"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
              >
                <i className="fab fa-github" />
              </a>
              <a
                href={p.socialLinks?.linkedin || 'https://www.linkedin.com/in/ayush-prajapati-b9042424a/'}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="LinkedIn"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
              >
                <i className="fab fa-linkedin-in" />
              </a>
              <a
                href={p.socialLinks?.instagram || 'https://www.instagram.com/ayush7162/'}
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn magnetic"
                aria-label="Instagram"
                onMouseMove={handleMagneticMouseMove}
                onMouseLeave={handleMagneticMouseLeave}
              >
                <i className="fab fa-instagram" />
              </a>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: 3D GLOBE & DIRECT CONTACT */}
        <div className="contact-col right-col space-y-6">
          {/* Interactive 3D Location Globe */}
          <InteractiveGlobe3D locationLabel={p.location || p.education?.location || ''} />

          <div
            className="glass-card"
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
          >
            <h2 className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fa-solid fa-circle" style={{ fontSize: '8px', color: 'var(--accent-1)' }} /> Direct Contact
              </span>
              <span className="status-badge">Verified</span>
            </h2>

            <div className="info-stack">
              {/* Email */}
              <div className="info-block">
                <div className="info-icon">
                  <i className="fa-regular fa-envelope" />
                </div>
                <div className="info-text">
                  <span className="label">EMAIL ADDRESS</span>
                  <span className="value">
                    {effectiveEmail}
                    <button
                      type="button"
                      className={`copy-btn ${copiedField === 'email' ? 'copied' : ''}`}
                      onClick={() => copyText(effectiveEmail, 'email')}
                      title="Copy Email"
                    >
                      <i className={copiedField === 'email' ? 'fa-solid fa-check' : 'fa-regular fa-copy'} />
                    </button>
                  </span>
                </div>
              </div>

              {/* Phone */}
              <div className="info-block">
                <div className="info-icon">
                  <i className="fa-solid fa-phone" />
                </div>
                <div className="info-text">
                  <span className="label">PHONE NUMBER</span>
                  <span className="value">
                    <a
                      href={`tel:${telHref}`}
                      className="text-white hover:text-amber-300 transition-colors no-underline"
                      onClick={() => playTick()}
                    >
                      {effectivePhone}
                    </a>
                    <button
                      type="button"
                      className={`copy-btn ${copiedField === 'phone' ? 'copied' : ''}`}
                      onClick={() => copyText(effectivePhone, 'phone')}
                      title="Copy Phone"
                    >
                      <i className={copiedField === 'phone' ? 'fa-solid fa-check' : 'fa-regular fa-copy'} />
                    </button>
                  </span>
                </div>
              </div>

              {/* College */}
              <div className="info-block">
                <div className="info-icon">
                  <i className="fa-solid fa-graduation-cap" />
                </div>
                <div className="info-text">
                  <span className="label">COLLEGE & ACADEMICS</span>
                  <span className="value">
                    {p.education?.college || 'SISTec, Bhopal'}
                    {p.education?.cgpa ? (
                      <>
                        {' '}
                        <span className="cgpa-badge">
                          {/cgpa/i.test(p.education.cgpa) ? p.education.cgpa : `${p.education.cgpa} CGPA`}
                        </span>
                      </>
                    ) : null}
                  </span>
                  <span className="sub-info">
                    {p.education?.degree || 'B.Tech in Computer Science and Engineering'}
                  </span>
                </div>
              </div>

              {/* Location */}
              <div className="info-block">
                <div className="info-icon">
                  <i className="fa-solid fa-location-dot" />
                </div>
                <div className="info-text">
                  <span className="label">CURRENT LOCATION</span>
                  <span className="value">
                    {p.location || p.education?.location || 'Bhopal, Madhya Pradesh, India'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
