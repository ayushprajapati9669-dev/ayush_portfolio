const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Applies appearance settings tokens (accent palette, background surfaces, typography,
 * glow intensity, and particle flag) onto document.documentElement consistently across
 * both live public runtime and Admin Appearance preview.
 */
export function applyThemeTokensToRoot(settings = {}, targetRoot = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!targetRoot || !settings || typeof settings !== 'object') return;

  if (settings.accentColor && HEX_COLOR_RE.test(settings.accentColor)) {
    const hex = settings.accentColor.trim();
    const normHex = hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
    const r = parseInt(normHex.slice(1, 3), 16);
    const g = parseInt(normHex.slice(3, 5), 16);
    const b = parseInt(normHex.slice(5, 7), 16);
    const rgb = `${r}, ${g}, ${b}`;

    targetRoot.style.setProperty('--brand-color', normHex);
    targetRoot.style.setProperty('--accent-primary', normHex);
    targetRoot.style.setProperty('--gold', normHex);
    targetRoot.style.setProperty('--gold-light', `color-mix(in srgb, ${normHex} 78%, white)`);
    targetRoot.style.setProperty('--gold-border', `rgba(${rgb}, 0.25)`);
    targetRoot.style.setProperty('--gold-glow', `rgba(${rgb}, 0.22)`);
    targetRoot.style.setProperty('--border-gold', `rgba(${rgb}, 0.25)`);
    targetRoot.style.setProperty('--border-focus', `rgba(${rgb}, 0.45)`);
    targetRoot.style.setProperty('--accent-1', normHex);
    targetRoot.style.setProperty('--accent-2', `color-mix(in srgb, ${normHex} 82%, white)`);
    targetRoot.style.setProperty('--accent-glow', `rgba(${rgb}, 0.30)`);
    targetRoot.style.setProperty('--brand-glow', `rgba(${rgb}, 0.35)`);
    targetRoot.style.setProperty('--brand-cyan', normHex);
    targetRoot.style.setProperty('--brand-cyan-glow', `rgba(${rgb}, 0.16)`);
    targetRoot.style.setProperty('--vermilion', normHex);
    targetRoot.style.setProperty('--cyanglow', normHex);
    targetRoot.style.setProperty('--accent-cyan', normHex);
    targetRoot.style.setProperty(
      '--gradient-primary',
      `linear-gradient(135deg, ${normHex} 0%, color-mix(in srgb, ${normHex} 75%, white) 100%)`
    );
  }

  if (settings.bgBase && HEX_COLOR_RE.test(settings.bgBase)) {
    targetRoot.style.setProperty('--bg-base', settings.bgBase);
    targetRoot.style.setProperty('--bg-obsidian', settings.bgBase);
    targetRoot.style.setProperty('--bg-dark', settings.bgBase);
  }

  if (settings.bgSurface && HEX_COLOR_RE.test(settings.bgSurface)) {
    targetRoot.style.setProperty('--bg-surface', settings.bgSurface);
    targetRoot.style.setProperty('--bg-panel', settings.bgSurface);
  }

  if (settings.fontHeading) {
    targetRoot.style.setProperty('--font-heading', settings.fontHeading);
    if (!settings.fontHeading.toLowerCase().includes('plus jakarta sans')) {
      targetRoot.style.setProperty('--font-display', settings.fontHeading);
      targetRoot.style.setProperty('--font-editorial', settings.fontHeading);
    } else {
      targetRoot.style.setProperty('--font-display', "'Cormorant Garamond', Georgia, serif");
      targetRoot.style.setProperty('--font-editorial', "'Cormorant Garamond', Georgia, 'Times New Roman', serif");
    }
  }

  if (settings.fontBody) {
    targetRoot.style.setProperty('--font-sans', settings.fontBody);
  }

  if (settings.themeMode) {
    targetRoot.setAttribute('data-theme', settings.themeMode);
  }

  const glowLevel = settings.glowIntensity || 'medium';
  const glowMap = {
    subtle: { opacity: '0.35', blur: '12px', spread: '0.6', scale: '0.45' },
    medium: { opacity: '0.70', blur: '20px', spread: '1.0', scale: '1' },
    vibrant: { opacity: '1.00', blur: '32px', spread: '1.4', scale: '1.35' }
  };
  const activeGlow = glowMap[glowLevel] || glowMap.medium;
  targetRoot.style.setProperty('--glow-opacity', activeGlow.opacity);
  targetRoot.style.setProperty('--glow-blur', activeGlow.blur);
  targetRoot.style.setProperty('--glow-spread', activeGlow.spread);
  targetRoot.style.setProperty('--glow-intensity-scale', activeGlow.scale);
  targetRoot.setAttribute('data-glow', glowLevel);
  targetRoot.setAttribute('data-particles', settings.particlesEnabled !== false ? 'on' : 'off');
}
