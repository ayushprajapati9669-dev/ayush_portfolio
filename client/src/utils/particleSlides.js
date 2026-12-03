export const MAX_PARTICLE_SLIDES = 8;
export const MAX_PARTICLE_LINE_LENGTH = 24;

export const DEFAULT_PARTICLE_SLIDES = Object.freeze([
  { line1: 'AYUSH', line2: 'PRAJAPATI' },
  { line1: 'FULL STACK', line2: 'ENGINEER' },
  { line1: 'AI / ML', line2: 'LEARNER' }
]);

/**
 * Formats an individual slide text line into uppercase within the particle character bound.
 */
export function formatSlideLine(value, { trim = false } = {}) {
  const clean = String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .toUpperCase()
    .slice(0, MAX_PARTICLE_LINE_LENGTH);
  return trim ? clean.trim() : clean;
}

/**
 * Normalizes an array of particle morphing slides for storage and WebGL/2D rendering.
 * Ensures at least one valid slide when fallbackToDefault is enabled.
 */
export function normalizeParticleSlides(rawSlides, { fallbackToDefault = true } = {}) {
  if (!Array.isArray(rawSlides)) {
    return fallbackToDefault ? DEFAULT_PARTICLE_SLIDES.map((s) => ({ ...s })) : [];
  }

  const cleaned = [];
  for (const item of rawSlides.slice(0, MAX_PARTICLE_SLIDES)) {
    if (!item || typeof item !== 'object') continue;
    let line1 = formatSlideLine(item.line1, { trim: true });
    let line2 = formatSlideLine(item.line2, { trim: true });
    if (!line1 && line2) {
      line1 = line2;
      line2 = '';
    }
    if (line1) {
      cleaned.push({ line1, line2 });
    }
  }

  if (cleaned.length === 0 && fallbackToDefault) {
    return DEFAULT_PARTICLE_SLIDES.map((s) => ({ ...s }));
  }

  return cleaned;
}
