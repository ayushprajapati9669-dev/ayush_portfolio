const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Applies appearance settings tokens (accent palette, background surfaces, typography,
 * glow intensity, and particle flag) onto document.documentElement consistently across
 * both live public runtime and Admin Appearance preview.
 */
export function applyThemeTokensToRoot(settings = {}, targetRoot = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!targetRoot || !settings || typeof settings !== 'object') return;

  const setVar = (name, value) => {
    if (targetRoot.style.getPropertyValue(name) !== value) {
      targetRoot.style.setProperty(name, value);
    }
  };
  const setAttr = (name, value) => {
    if (targetRoot.getAttribute(name) !== value) {
      targetRoot.setAttribute(name, value);
    }
  };

  if (settings.accentColor && HEX_COLOR_RE.test(settings.accentColor)) {
    const hex = settings.accentColor.trim();
    const normHex = hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
    const r = parseInt(normHex.slice(1, 3), 16);
    const g = parseInt(normHex.slice(3, 5), 16);
    const b = parseInt(normHex.slice(5, 7), 16);
    const rgb = `${r}, ${g}, ${b}`;

    setVar('--brand-color', normHex);
    setVar('--accent-primary', normHex);
    setVar('--gold', normHex);
    setVar('--gold-light', `color-mix(in srgb, ${normHex} 78%, white)`);
    setVar('--gold-border', `rgba(${rgb}, 0.25)`);
    setVar('--gold-glow', `rgba(${rgb}, 0.22)`);
    setVar('--border-gold', `rgba(${rgb}, 0.25)`);
    setVar('--border-focus', `rgba(${rgb}, 0.45)`);
    setVar('--accent-1', normHex);
    setVar('--accent-2', `color-mix(in srgb, ${normHex} 82%, white)`);
    setVar('--accent-glow', `rgba(${rgb}, 0.30)`);
    setVar('--brand-glow', `rgba(${rgb}, 0.35)`);
    setVar('--brand-cyan', normHex);
    setVar('--brand-cyan-glow', `rgba(${rgb}, 0.16)`);
    setVar('--vermilion', normHex);
    setVar('--cyanglow', normHex);
    setVar('--accent-cyan', normHex);
    setVar(
      '--gradient-primary',
      `linear-gradient(135deg, ${normHex} 0%, color-mix(in srgb, ${normHex} 75%, white) 100%)`
    );
  }

  if (settings.bgBase && HEX_COLOR_RE.test(settings.bgBase)) {
    setVar('--bg-base', settings.bgBase);
    setVar('--bg-obsidian', settings.bgBase);
    setVar('--bg-dark', settings.bgBase);
  }

  if (settings.bgSurface && HEX_COLOR_RE.test(settings.bgSurface)) {
    setVar('--bg-surface', settings.bgSurface);
    setVar('--bg-panel', settings.bgSurface);
  }

  if (settings.fontHeading) {
    setVar('--font-heading', settings.fontHeading);
    if (!settings.fontHeading.toLowerCase().includes('plus jakarta sans')) {
      setVar('--font-display', settings.fontHeading);
      setVar('--font-editorial', settings.fontHeading);
    } else {
      setVar('--font-display', "'Cormorant Garamond', Georgia, serif");
      setVar('--font-editorial', "'Cormorant Garamond', Georgia, 'Times New Roman', serif");
    }
  }

  if (settings.fontBody) {
    setVar('--font-sans', settings.fontBody);
  }

  if (settings.themeMode) {
    setAttr('data-theme', settings.themeMode);
  }

  const glowLevel = settings.glowIntensity || 'medium';
  const glowMap = {
    subtle: { opacity: '0.35', blur: '12px', spread: '0.6', scale: '0.45' },
    medium: { opacity: '0.70', blur: '20px', spread: '1.0', scale: '1' },
    vibrant: { opacity: '1.00', blur: '32px', spread: '1.4', scale: '1.35' }
  };
  const activeGlow = glowMap[glowLevel] || glowMap.medium;
  setVar('--glow-opacity', activeGlow.opacity);
  setVar('--glow-blur', activeGlow.blur);
  setVar('--glow-spread', activeGlow.spread);
  setVar('--glow-intensity-scale', activeGlow.scale);
  setAttr('data-glow', glowLevel);
  setAttr('data-particles', settings.particlesEnabled !== false ? 'on' : 'off');
}
