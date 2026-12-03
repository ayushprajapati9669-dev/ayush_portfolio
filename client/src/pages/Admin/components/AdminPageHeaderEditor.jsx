import React, { useState, useEffect, useCallback } from 'react';
import { playTick } from '../../../utils/audio';
import { formatEditorialString, renderEditorialText } from '../../../utils/editorialText';

const ACCENT_STYLES = {
  amber: {
    cardHover: 'hover:border-amber-500/30',
    iconBox: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    previewEyebrow: 'text-amber-400',
    focusBorder: 'focus:border-amber-400'
  },
  cyan: {
    cardHover: 'hover:border-cyan-500/30',
    iconBox: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-400',
    previewEyebrow: 'text-cyan-400',
    focusBorder: 'focus:border-cyan-400'
  },
  yellow: {
    cardHover: 'hover:border-yellow-500/30',
    iconBox: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400',
    previewEyebrow: 'text-yellow-400',
    focusBorder: 'focus:border-yellow-400'
  },
  purple: {
    cardHover: 'hover:border-purple-500/30',
    iconBox: 'border-purple-500/30 bg-purple-500/10 text-purple-400',
    previewEyebrow: 'text-purple-400',
    focusBorder: 'focus:border-purple-400'
  }
};

export function AdminPageHeaderEditor({
  title,
  subtitle,
  accent = 'yellow',
  eyebrowKey,
  headingKey,
  descriptionKey,
  mirrorKeys = {},
  defaultEyebrow,
  defaultHeading,
  defaultDescription,
  resolveEyebrow,
  resolveHeading,
  resolveDescription,
  previewPath,
  appState,
  updateAppState,
  session,
  showToast
}) {
  const ui = appState?.uiLabels || {};
  const theme = ACCENT_STYLES[accent] || ACCENT_STYLES.yellow;

  const readEyebrow = useCallback(() => {
    const raw = ui[eyebrowKey] ?? (mirrorKeys.eyebrow ? ui[mirrorKeys.eyebrow] : undefined);
    if (resolveEyebrow) return resolveEyebrow(raw);
    return typeof raw === 'string' && raw.trim() ? raw.trim() : defaultEyebrow;
  }, [ui, eyebrowKey, mirrorKeys.eyebrow, resolveEyebrow, defaultEyebrow]);

  const readHeading = useCallback(() => {
    const raw = ui[headingKey] ?? (mirrorKeys.heading ? ui[mirrorKeys.heading] : undefined);
    if (resolveHeading) return resolveHeading(raw);
    return typeof raw === 'string' && raw.trim() ? raw.trim() : defaultHeading;
  }, [ui, headingKey, mirrorKeys.heading, resolveHeading, defaultHeading]);

  const readDescription = useCallback(() => {
    const raw = ui[descriptionKey];
    if (resolveDescription) return resolveDescription(raw);
    return typeof raw === 'string' && raw.trim() ? raw.trim() : defaultDescription;
  }, [ui, descriptionKey, resolveDescription, defaultDescription]);

  const [isOpen, setIsOpen] = useState(false);
  const [eyebrow, setEyebrow] = useState(readEyebrow);
  const [heading, setHeading] = useState(readHeading);
  const [description, setDescription] = useState(readDescription);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [headingError, setHeadingError] = useState(false);
  const [descriptionError, setDescriptionError] = useState(false);

  // Sync from hydrated appState when clean
  useEffect(() => {
    if (isDirty || isSaving) return;
    setEyebrow(readEyebrow());
    setHeading(readHeading());
    setDescription(readDescription());
  }, [readEyebrow, readHeading, readDescription, isDirty, isSaving]);

  const handleResetDefault = () => {
    playTick();
    setEyebrow(defaultEyebrow);
    setHeading(defaultHeading);
    setDescription(defaultDescription);
    setHeadingError(false);
    setDescriptionError(false);
    setIsDirty(true);
    if (showToast) showToast('Defaults loaded — click Save Page Header to publish.', 'info');
  };

  const handleSave = async () => {
    const trimmedHeading = heading.trim();
    const trimmedDescription = description.trim();
    const nextEyebrow = eyebrow.trim() || defaultEyebrow;

    if (!trimmedHeading) {
      setHeadingError(true);
      if (showToast) showToast('Page heading cannot be empty.', 'error');
      return;
    }
    setHeadingError(false);

    if (!trimmedDescription) {
      setDescriptionError(true);
      if (showToast) showToast('Intro paragraph cannot be empty.', 'error');
      return;
    }
    setDescriptionError(false);

    playTick();
    setIsSaving(true);
    try {
      const patchLabels = {
        [eyebrowKey]: nextEyebrow,
        [headingKey]: trimmedHeading,
        [descriptionKey]: trimmedDescription
      };
      if (mirrorKeys.eyebrow) patchLabels[mirrorKeys.eyebrow] = nextEyebrow;
      if (mirrorKeys.heading) patchLabels[mirrorKeys.heading] = trimmedHeading;
      if (mirrorKeys.description) patchLabels[mirrorKeys.description] = trimmedDescription;

      const res = await updateAppState(
        (prev) => ({
          ...prev,
          uiLabels: {
            ...(prev.uiLabels || {}),
            ...patchLabels
          }
        }),
        session?.csrfToken || session?.token
      );

      if (res && res.ok === false) return;
      setEyebrow(nextEyebrow);
      setHeading(trimmedHeading);
      setDescription(trimmedDescription);
      setIsDirty(false);
      if (showToast) showToast(`${title} saved permanently!`, 'success');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={`glass-card-admin rounded-3xl border border-white/10 p-5 sm:p-6 transition-all ${theme.cardHover}`}>
      <div
        className="flex cursor-pointer items-center justify-between gap-3 select-none"
        onClick={() => {
          playTick();
          setIsOpen((prev) => !prev);
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${theme.iconBox}`}>
            <i className="fa-solid fa-heading" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white sm:text-base flex flex-wrap items-center gap-2">
              <span>{title}</span>
              <span className="text-xs font-normal text-slate-400 hidden sm:inline">
                (Eyebrow, Heading &amp; Intro Paragraph)
              </span>
              {isDirty && (
                <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-amber-400/35 bg-amber-500/10 text-amber-300">
                  Unsaved
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-400 truncate sm:whitespace-normal">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:text-white transition-all cursor-pointer"
          aria-label={isOpen ? `Collapse ${title}` : `Expand ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            playTick();
            setIsOpen((prev) => !prev);
          }}
        >
          <i className={`fa-solid fa-chevron-${isOpen ? 'up' : 'down'} text-xs`} />
        </button>
      </div>

      {isOpen && (
        <div className="mt-5 border-t border-white/10 pt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-xs font-semibold text-slate-300 mb-1.5">
                Eyebrow Label
              </label>
              <input
                type="text"
                value={eyebrow}
                maxLength={120}
                onChange={(e) => {
                  setEyebrow(e.target.value);
                  setIsDirty(true);
                }}
                aria-label={`${title} Eyebrow Label`}
                placeholder={defaultEyebrow}
                className={`w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none ${theme.focusBorder} transition-all placeholder-slate-500 font-mono uppercase`}
              />
            </div>

            <div>
              <label className="flex items-center justify-between font-mono text-xs font-semibold text-slate-300 mb-1.5">
                <span>Main Heading *</span>
                <span className="text-[10px] text-slate-500 font-normal">{heading.length}/200</span>
              </label>
              <input
                type="text"
                value={heading}
                maxLength={200}
                onChange={(e) => {
                  setHeading(e.target.value);
                  if (e.target.value.trim()) setHeadingError(false);
                  setIsDirty(true);
                }}
                aria-label={`${title} Main Heading`}
                placeholder={defaultHeading}
                className={`w-full rounded-xl border ${
                  headingError ? 'border-red-500/70' : 'border-white/15'
                } bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none ${theme.focusBorder} transition-all placeholder-slate-500`}
              />
              {headingError && (
                <p className="mt-1 text-[11px] text-red-400 font-sans">Main Heading is required.</p>
              )}
              <p className="mt-1 text-[11px] text-slate-500 font-sans">
                Wrap words in <code className="text-amber-300">*asterisks*</code> for editorial italic accent.
              </p>
            </div>
          </div>

          <div>
            <label className="flex items-center justify-between font-mono text-xs font-semibold text-slate-300 mb-1.5">
              <span>Intro Paragraph (Below Heading) *</span>
              <span className="text-[10px] text-slate-500 font-normal">{description.length}/500</span>
            </label>
            <textarea
              rows={2}
              value={description}
              maxLength={500}
              onChange={(e) => {
                setDescription(e.target.value);
                if (e.target.value.trim()) setDescriptionError(false);
                setIsDirty(true);
              }}
              aria-label={`${title} Intro Paragraph`}
              placeholder={defaultDescription}
              className={`w-full rounded-xl border ${
                descriptionError ? 'border-red-500/70' : 'border-white/15'
              } bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none ${theme.focusBorder} transition-all placeholder-slate-500 resize-y min-h-[72px]`}
            />
            {descriptionError && (
              <p className="mt-1 text-[11px] text-red-400 font-sans">Intro paragraph cannot be empty.</p>
            )}
          </div>

          {/* Live Editorial Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#080a0f] px-4 py-3.5 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mb-1">
              <span>LIVE HEADER PREVIEW</span>
              {previewPath && (
                <a
                  href={previewPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-300 hover:text-white inline-flex items-center gap-1"
                >
                  <span>Open {previewPath}</span>
                  <i className="fa-solid fa-arrow-up-right-from-square text-[9px]" />
                </a>
              )}
            </div>
            <div className={`font-mono text-[11px] font-semibold uppercase tracking-widest ${theme.previewEyebrow}`}>
              {eyebrow.trim() || defaultEyebrow}
            </div>
            <div className="font-editorial text-xl sm:text-2xl text-white leading-tight font-normal">
              {renderEditorialText(formatEditorialString(heading, defaultHeading))}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed pt-0.5">
              {description.trim() || defaultDescription}
            </p>
          </div>

          {/* Explicit Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="font-mono text-[11px] text-slate-400">
              {isDirty ? 'Changes pending — click Save Page Header to publish.' : 'Synced with database.'}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleResetDefault}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-mono transition-all cursor-pointer disabled:opacity-50"
              >
                <i className="fa-solid fa-rotate-left text-[11px]" />
                <span>Reset Default</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition-all cursor-pointer disabled:opacity-50"
              >
                <i className={`fa-solid ${isSaving ? 'fa-circle-notch fa-spin' : 'fa-floppy-disk'}`} />
                <span>{isSaving ? 'Saving...' : 'Save Page Header'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
