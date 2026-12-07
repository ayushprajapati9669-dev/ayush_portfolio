import React from 'react';

export const DEFAULT_HOME_INTRO_EYEBROW = '01 · ABOUT & EDUCATION';
export const DEFAULT_HOME_INTRO_HEADING = 'Technology is the starting point. *People are the point.*';
export const LEGACY_HOME_INTRO_HEADING = 'Full-Stack MERN Developer & B.Tech CSE Undergraduate at SISTec, Bhopal.';

export const DEFAULT_JOURNEY_EYEBROW = '05 · TRACK RECORD & MILESTONES';
export const DEFAULT_JOURNEY_HEADING = 'Milestones & *Achievements*';
export const DEFAULT_JOURNEY_DESCRIPTION =
  'Verified engineering milestones, hackathon track record, and algorithmic problem-solving progression across my undergraduate journey.';

export const DEFAULT_SKILLS_EYEBROW = '02 · TECHNICAL CAPABILITIES';
export const DEFAULT_SKILLS_HEADING = 'Skills & *Tech Stack*';
export const LEGACY_SKILLS_HEADING = 'Interactive Skills & Tech Stack';
export const DEFAULT_SKILLS_DESCRIPTION =
  'A complete overview of my technical proficiencies across frontend, backend, databases, programming languages, and developer tools.';

export const DEFAULT_PROJECTS_EYEBROW = '03 · FEATURED ENGINEERING WORK';
export const DEFAULT_PROJECTS_HEADING = 'Live Deployed *Projects*';
export const DEFAULT_PROJECTS_DESCRIPTION =
  "A collection of full-stack web applications, interactive dashboards, and AI-powered tools I've designed, built, and deployed.";

export const DEFAULT_CERTIFICATES_EYEBROW = '04 · VERIFIED ACCREDITATIONS';
export const DEFAULT_CERTIFICATES_HEADING = 'Certifications & *Credentials*';
export const DEFAULT_CERTIFICATES_DESCRIPTION =
  'Accredited certifications and professional credentials earned across software engineering, cloud computing, and full-stack web development.';

export const DEFAULT_CONTACT_REACH_BADGE = 'Open to Work';
export const DEFAULT_CONTACT_REACH_DESC =
  'Available for full-stack engineering roles, SDE internships, and technical consulting. Typical turnaround within 24 hours:';

export function resolveHomeIntroHeading(rawValue) {
  const clean = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!clean || clean === LEGACY_HOME_INTRO_HEADING) {
    return DEFAULT_HOME_INTRO_HEADING;
  }
  return clean;
}

export function resolveSkillsHeading(rawValue) {
  const clean = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!clean || clean === LEGACY_SKILLS_HEADING) {
    return DEFAULT_SKILLS_HEADING;
  }
  return clean;
}

export function normalizeDisplayName(rawName, fallback = 'Ayush Prajapati') {
  const cleaned = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
  return cleaned || fallback;
}

export function stripEditorialMarkers(rawText) {
  return typeof rawText === 'string'
    ? rawText.replace(/\*([^*]+)\*/g, '$1').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
}

export function parseHeroTaglineLines(rawHeadline, fallback = 'From blank screen to live product.') {
  const extracted = extractHeroTagline(rawHeadline, fallback);
  if (!extracted) return [];
  if (/^from\s+\*?blank\s+screen\*?\s+to\s+\*?live\s+product\.?\*?$/i.test(extracted.trim())) {
    return ['From *blank screen*', 'to *live product.*'];
  }
  const rawLines = extracted
    .split(/\r?\n+|\s*\|\s*|(?<=[.!?]\*?)\s+/g)
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];
  const hasExplicitAccent = rawLines.some((line) => /\*[^*]+\*/.test(line));
  if (hasExplicitAccent) {
    return rawLines;
  }

  return rawLines.map((line) => {
    const words = line.split(/\s+/);
    if (words.length <= 1) return line;
    return `${words.slice(0, -1).join(' ')} *${words[words.length - 1]}*`;
  });
}

export function renderHeroHeadlineLine(line) {
  const text = typeof line === 'string' ? line : '';
  if (!text) return null;
  if (!text.includes('*')) return text;
  return text.split(/(\*[^*]+\*)/g).map((part, idx) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="hero-title-accent font-editorial-italic text-[#c9a77c]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function extractHeroTagline(rawHeadline, fallback = 'From blank screen to live product.') {
  const raw = typeof rawHeadline === 'string' ? rawHeadline.trim() : '';
  if (!raw) return fallback;

  // Strip a trailing signature sentence ("That's <Name>.") so Home Hero never renders it twice
  const match = raw.match(/^(.*?)(?:\r?\n+|\s*([.!?]+)\s*)that[’']s\s+[^\r\n.!?]*[.!?]?\s*$/i);
  if (match) {
    const before = (match[1] || '').trim();
    const punct = match[2] || '';
    if (before) {
      return punct && !/[.!?]$/.test(before) ? `${before}${punct[0]}` : before;
    }
    return '';
  }

  if (/^\s*that[’']s\s+[^\r\n.!?]*[.!?]?\s*$/i.test(raw)) {
    return '';
  }

  return raw;
}

/**
 * Formats a CMS heading string with optional *italic* emphasis markers.
 * If no markers are provided and the heading has multiple words, styles
 * the final word in editorial italic accent gold to preserve typography.
 */
export function formatEditorialString(rawText, fallbackText = '') {
  const value = (typeof rawText === 'string' && rawText.trim()) ? rawText.trim() : fallbackText;
  if (!value) return '';
  if (value.includes('*')) return value;
  const words = value.split(/\s+/);
  if (words.length <= 1) return value;
  const lead = words.slice(0, -1).join(' ');
  const tail = words[words.length - 1];
  return `${lead} *${tail}*`;
}

export function renderEditorialText(rawText, fallbackText = '') {
  const value = (typeof rawText === 'string' && rawText.trim()) ? rawText.trim() : fallbackText;
  if (!value) return null;

  if (value.includes('*')) {
    const parts = value.split(/(\*[^*]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <span key={idx} className="font-editorial-italic text-gold-light">
            {part.slice(1, -1)}
          </span>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  }

  const words = value.split(/\s+/);
  if (words.length <= 1) {
    return value;
  }
  const lead = words.slice(0, -1).join(' ');
  const tail = words[words.length - 1];
  return (
    <>
      {lead}{' '}
      <span className="font-editorial-italic text-gold-light">{tail}</span>
    </>
  );
}
