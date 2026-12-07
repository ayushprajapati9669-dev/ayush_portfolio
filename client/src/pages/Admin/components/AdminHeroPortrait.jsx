import React, { useState, useEffect, useRef, useCallback } from 'react';
import gsap from 'gsap';
import { apiRequest, uploadDataUrlAsset, removeImageBackground, adminAiAssist } from '../../../services/api';
import { playTick } from '../../../utils/audio';
import {
  extractHeroTagline,
  normalizeDisplayName,
  parseHeroTaglineLines,
  renderHeroHeadlineLine,
  formatEditorialString,
  renderEditorialText,
  DEFAULT_HOME_INTRO_EYEBROW,
  DEFAULT_HOME_INTRO_HEADING,
  resolveHomeIntroHeading
} from '../../../utils/editorialText';
import {
  MAX_PARTICLE_SLIDES,
  MAX_PARTICLE_LINE_LENGTH,
  formatSlideLine,
  normalizeParticleSlides
} from '../../../utils/particleSlides';

const DEFAULT_PORTRAIT_PRESETS = [
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796497360/dlkznkc2tzfhjyimtrcs.webp',
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796497244/f4hfvaoy7sk1f8g70joc.webp',
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796496878/dqlx14jtzdwqdtzrwstm.webp',
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796496707/hdoaskadkeicqr6vd3ww.webp',
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796496557/unjjvlr1ew7kfnrmiozv.webp',
  'https://res.cloudinary.com/drbehqnnv/image/upload/v1796496306/axgpcy2k5c38qgmd9skk.webp'
];

function isValidPortraitMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes('images.unsplash.com')) return false;
  if (trimmed.includes('/images/ayush-')) return false;
  if (trimmed.includes('/uploads/hero_cutout_1794562459704_847')) return false;
  if (trimmed.includes('/uploads/portrait_transparent.png')) return false;
  if (trimmed.includes('sky20nht4f4cdzlpif88.png') || trimmed.includes('wilx530068lsyot2vltx.png')) return false;
  return true;
}

export function AdminHeroPortrait({
  appState,
  updateAppState,
  session,
  showToast,
  onSelectTab
}) {
  const p = appState.profile || {};
  const ui = appState.uiLabels || {};
  const settings = appState.settings || {};
  const activeAccent = settings.accentColor || '#d4af37';
  const activeFont = settings.fontBody || "'Plus Jakarta Sans', sans-serif";

  const displayName = normalizeDisplayName(p.displayName || p.name, 'Ayush Prajapati');

  // Form State (canonical single source for public Home `/` Hero section & Section 01 Intro)
  const [heroTitle, setHeroTitle] = useState(
    () => extractHeroTagline(p.headline || p.supportingHeadline, 'From blank screen to live product.') || 'From blank screen to live product.'
  );
  const [statusTag, setStatusTag] = useState(p.availabilityLabel || 'Open to SWE Internships');
  const [primaryCta, setPrimaryCta] = useState(p.primaryCtaText || 'View Projects');
  const [secondaryCta, setSecondaryCta] = useState(p.secondaryCtaText || 'Download Resume');
  const [introEyebrow, setIntroEyebrow] = useState(() => ui.homeIntroEyebrow || DEFAULT_HOME_INTRO_EYEBROW);
  const [introHeading, setIntroHeading] = useState(() => resolveHomeIntroHeading(ui.homeIntroHeading));
  const [photoUrl, setPhotoUrl] = useState(
    isValidPortraitMediaUrl(p.photoUrl)
      ? p.photoUrl
      : isValidPortraitMediaUrl(p.portrait?.url)
      ? p.portrait.url
      : DEFAULT_PORTRAIT_PRESETS[0]
  );
  const [imageAltText, setImageAltText] = useState(p.portrait?.alt || 'Ayush Prajapati - Hero Portrait');
  const [particleSlides, setParticleSlides] = useState(() =>
    normalizeParticleSlides(p.particleSlides, { fallbackToDefault: true })
  );
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);

  // UI state
  const [deviceMode, setDeviceMode] = useState('desktop'); // 'desktop' | 'mobile'
  const [titleError, setTitleError] = useState(false);
  const [introHeadingError, setIntroHeadingError] = useState(false);
  const [slidesError, setSlidesError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgRemovalCapability, setBgRemovalCapability] = useState({
    checked: false,
    available: true,
    reason: ''
  });

  // Undo / Redo history
  const [historyStack, setHistoryStack] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const isUndoRedoAction = useRef(false);

  // Modals & DB-backed Media Library
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState('');
  const [cropScale, setCropScale] = useState(1);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [mediaLibrary, setMediaLibrary] = useState(() => {
    const dbSaved = Array.isArray(settings.adminWorkspace?.heroMediaLibrary)
      ? settings.adminWorkspace.heroMediaLibrary.filter(isValidPortraitMediaUrl)
      : [];
    return Array.from(new Set([...dbSaved, ...DEFAULT_PORTRAIT_PRESETS])).slice(0, 24);
  });

  // Clean up legacy localStorage hero caches so DB remains single source of truth
  useEffect(() => {
    try {
      localStorage.removeItem('heroDraftUltimate');
      localStorage.removeItem('heroSettingsUltimate');
      localStorage.removeItem('ayush_media_library');
    } catch (_e) {}
  }, []);

  // Hydrate form from backend profile when clean
  useEffect(() => {
    if (isDirty || isSaving) return;
    const nextTitle =
      extractHeroTagline(p.headline || p.supportingHeadline, 'From blank screen to live product.') ||
      'From blank screen to live product.';
    const nextStatus = p.availabilityLabel || 'Open to SWE Internships';
    const nextPrimary = p.primaryCtaText || 'View Projects';
    const nextSecondary = p.secondaryCtaText || 'Download Resume';
    const nextPhoto = isValidPortraitMediaUrl(p.photoUrl)
      ? p.photoUrl
      : isValidPortraitMediaUrl(p.portrait?.url)
      ? p.portrait.url
      : DEFAULT_PORTRAIT_PRESETS[0];
    const nextAlt = p.portrait?.alt || 'Ayush Prajapati - Hero Portrait';
    const nextSlides = normalizeParticleSlides(p.particleSlides, { fallbackToDefault: true });
    const nextIntroEyebrow = ui.homeIntroEyebrow || DEFAULT_HOME_INTRO_EYEBROW;
    const nextIntroHeading = resolveHomeIntroHeading(ui.homeIntroHeading);
    setHeroTitle(nextTitle);
    setStatusTag(nextStatus);
    setPrimaryCta(nextPrimary);
    setSecondaryCta(nextSecondary);
    setIntroEyebrow(nextIntroEyebrow);
    setIntroHeading(nextIntroHeading);
    setPhotoUrl(nextPhoto);
    setImageAltText(nextAlt);
    setParticleSlides(nextSlides);
    setPreviewSlideIdx((prevIdx) => (prevIdx >= nextSlides.length ? 0 : prevIdx));
  }, [
    p.headline,
    p.supportingHeadline,
    p.availabilityLabel,
    p.primaryCtaText,
    p.secondaryCtaText,
    p.photoUrl,
    p.portrait?.url,
    p.portrait?.alt,
    p.particleSlides,
    ui.homeIntroEyebrow,
    ui.homeIntroHeading,
    isDirty,
    isSaving
  ]);

  useEffect(() => {
    let active = true;
    apiRequest('/api/admin/summary')
      .then((res) => {
        if (!active) return;
        const bgCap = res?.capabilities?.backgroundRemoval;
        if (bgCap && typeof bgCap.available === 'boolean') {
          setBgRemovalCapability({
            checked: true,
            available: bgCap.available,
            reason: bgCap.reason || ''
          });
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Load real uploaded portrait assets from backend media store
  useEffect(() => {
    let active = true;
    const dbSaved = Array.isArray(settings.adminWorkspace?.heroMediaLibrary)
      ? settings.adminWorkspace.heroMediaLibrary
      : [];
    apiRequest('/api/admin/media')
      .then((res) => {
        if (!active) return;
        const uploadedUrls = (Array.isArray(res?.media) ? res.media : [])
          .filter((item) => item?.url && String(item.mimeType || '').startsWith('image/'))
          .map((item) => item.url);
        setMediaLibrary(Array.from(new Set([...uploadedUrls, ...dbSaved, ...DEFAULT_PORTRAIT_PRESETS])).slice(0, 24));
      })
      .catch(() => {
        if (!active) return;
        setMediaLibrary(Array.from(new Set([...dbSaved, ...DEFAULT_PORTRAIT_PRESETS])).slice(0, 24));
      });
    return () => { active = false; };
  }, [settings.adminWorkspace?.heroMediaLibrary]);

  const fileInputRef = useRef(null);
  const directCutoutInputRef = useRef(null);
  const importInputRef = useRef(null);
  const cropImgRef = useRef(null);

  // Helper to get current form state snapshot
  const getCurrentState = useCallback(() => ({
    heroTitle,
    statusTag,
    primaryCta,
    secondaryCta,
    introEyebrow,
    introHeading,
    photoUrl,
    imageAltText,
    particleSlides
  }), [heroTitle, statusTag, primaryCta, secondaryCta, introEyebrow, introHeading, photoUrl, imageAltText, particleSlides]);

  // Apply state snapshot (for undo/redo/import)
  const applyStateSnapshot = (s) => {
    isUndoRedoAction.current = true;
    if (s.heroTitle !== undefined) setHeroTitle(s.heroTitle);
    if (s.statusTag !== undefined) setStatusTag(s.statusTag);
    if (s.primaryCta !== undefined) setPrimaryCta(s.primaryCta);
    if (s.secondaryCta !== undefined) setSecondaryCta(s.secondaryCta);
    if (s.introEyebrow !== undefined) setIntroEyebrow(s.introEyebrow);
    if (s.introHeading !== undefined) setIntroHeading(s.introHeading);
    if (s.photoUrl !== undefined) setPhotoUrl(s.photoUrl);
    if (s.imageAltText !== undefined) setImageAltText(s.imageAltText);
    if (Array.isArray(s.particleSlides)) {
      const normalized = normalizeParticleSlides(s.particleSlides, { fallbackToDefault: true });
      setParticleSlides(normalized);
      setPreviewSlideIdx(0);
    }
    setIsDirty(true);
    setTimeout(() => {
      isUndoRedoAction.current = false;
    }, 50);
  };

  // Push to history stack
  const pushHistory = useCallback((state) => {
    setHistoryStack((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      return [...sliced, state];
    });
    setHistoryIndex((prev) => prev + 1);
  }, [historyIndex]);

  // Initial history snapshot
  useEffect(() => {
    const initial = getCurrentState();
    setHistoryStack([initial]);
    setHistoryIndex(0);
  }, []);

  // Track field changes cleanly
  const handleFieldChange = (setter, value) => {
    setter(value);
    if (!isUndoRedoAction.current) {
      setIsDirty(true);
    }
  };

  // Particle Card Slides management (Bio-adjacent morphing card)
  const handleSlideChange = (idx, field, value) => {
    const upperVal = formatSlideLine(value, { trim: false });
    setParticleSlides((prev) =>
      prev.map((slide, sIdx) => (sIdx === idx ? { ...slide, [field]: upperVal } : slide))
    );
    if (slidesError && upperVal.trim()) setSlidesError(false);
    setPreviewSlideIdx(idx);
    if (!isUndoRedoAction.current) setIsDirty(true);
  };

  const handleAddSlide = () => {
    if (particleSlides.length >= MAX_PARTICLE_SLIDES) {
      showToast(`You can add up to ${MAX_PARTICLE_SLIDES} particle slides.`, 'warn');
      return;
    }
    playTick();
    setParticleSlides((prev) => {
      const next = [...prev, { line1: '', line2: '' }];
      setPreviewSlideIdx(next.length - 1);
      return next;
    });
    setSlidesError(false);
    setIsDirty(true);
  };

  const handleRemoveSlide = (idx) => {
    if (particleSlides.length <= 1) {
      showToast('At least one particle card slide is required.', 'warn');
      return;
    }
    playTick();
    setParticleSlides((prev) => {
      const next = prev.filter((_, sIdx) => sIdx !== idx);
      setPreviewSlideIdx((curr) => Math.min(curr, Math.max(0, next.length - 1)));
      return next;
    });
    setIsDirty(true);
  };

  const handleMoveSlide = (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= particleSlides.length) return;
    playTick();
    setParticleSlides((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setPreviewSlideIdx(targetIdx);
    setIsDirty(true);
  };

  // Undo / Redo logic
  const handleUndo = () => {
    if (historyIndex > 0) {
      playTick();
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      applyStateSnapshot(historyStack[prevIndex]);
      showToast('Action undone', 'info');
    }
  };

  const handleRedo = () => {
    if (historyIndex < historyStack.length - 1) {
      playTick();
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      applyStateSnapshot(historyStack[nextIndex]);
      showToast('Action redone', 'info');
    }
  };

  // Keyboard Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, Ctrl+S)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [historyIndex, historyStack, heroTitle, statusTag, primaryCta, secondaryCta, introEyebrow, introHeading, photoUrl, imageAltText, particleSlides]);

  // AI Content Generator (Hybrid Gemini + local presets fallback)
  const [aiLoading, setAiLoading] = useState(false);
  const [heroVariantIdx, setHeroVariantIdx] = useState(0);
  const handleAIGenerate = async () => {
    if (aiLoading) return;
    playTick();
    setAiLoading(true);
    try {
      const res = await adminAiAssist('hero_copy', {});
      const variants = Array.isArray(res?.variants) && res.variants.length > 0 ? res.variants : [];
      const idx = heroVariantIdx % Math.max(1, variants.length);
      const pick = variants[idx] || {
        title: 'From blank screen to live product.',
        status: 'Open to SWE Internships & Roles',
        primaryCta: 'Explore Projects',
        secondaryCta: 'Download Resume'
      };
      const cleanGeneratedTitle = extractHeroTagline(pick.title, 'From blank screen to live product.') || pick.title;
      setHeroVariantIdx((prev) => prev + 1);
      setHeroTitle(cleanGeneratedTitle);
      setStatusTag(pick.status);
      setPrimaryCta(pick.primaryCta);
      setSecondaryCta(pick.secondaryCta);

      const nextState = {
        ...getCurrentState(),
        heroTitle: cleanGeneratedTitle,
        statusTag: pick.status,
        primaryCta: pick.primaryCta,
        secondaryCta: pick.secondaryCta
      };
      pushHistory(nextState);
      setIsDirty(true);
      showToast(res?.source === 'gemini' ? 'Hero copy generated with Gemini AI!' : 'AI hero copy applied!', 'success');
    } catch (_err) {
      showToast('Unable to generate hero copy right now.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  // Image Upload Handling (opens Cropper Modal)
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast('File size must be under 5MB.', 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setCropImageSrc(event.target.result);
      setCropScale(1);
      setCropModalOpen(true);
    };
    reader.readAsDataURL(file);
  };

  // Cropper logic
  const handleZoom = (delta) => {
    setCropScale((prev) => {
      const next = prev + delta;
      return Math.min(Math.max(next, 0.5), 3);
    });
  };

  // AI Background Removal
  const handleRemoveBackground = async (imageInput) => {
    const targetImage = imageInput || photoUrl;
    if (!targetImage) {
      showToast('Please select or upload an image first.', 'warn');
      return;
    }
    if (bgRemovalCapability.checked && !bgRemovalStatusAvailable()) {
      showToast(bgRemovalCapability.reason || 'AI background removal is unavailable in this server environment. Upload a transparent PNG directly.', 'warn');
      return;
    }
    playTick();
    setIsRemovingBg(true);
    showToast('Removing background with AI, please wait...', 'info');

    try {
      const res = await removeImageBackground(targetImage);
      if (res && res.success && res.image) {
        setPhotoUrl(res.image);
        const updatedLib = Array.from(new Set([res.image, ...mediaLibrary])).slice(0, 24);
        setMediaLibrary(updatedLib);

        const nextState = { ...getCurrentState(), photoUrl: res.image };
        pushHistory(nextState);

        // Immediately persist photo + media library to MongoDB backend
        const saveRes = await updateAppState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            photoUrl: res.image,
            portrait: {
              ...(prev.profile?.portrait || {}),
              url: res.image,
              isTemporaryStandIn: false
            }
          },
          settings: {
            ...(prev.settings || {}),
            adminWorkspace: {
              ...(prev.settings?.adminWorkspace || {}),
              heroMediaLibrary: updatedLib
            }
          }
        }), session?.csrfToken || session?.token);

        if (saveRes?.ok) {
          setIsDirty(false);
          showToast('Background removed and saved permanently!', 'success');
        }
        return res.image;
      } else {
        showToast(res?.error || 'Could not remove background. Please upload a transparent PNG directly.', 'warn');
      }
    } catch (err) {
      if (err?.status === 501 || err?.status === 503 || err?.data?.code === 'BG_REMOVAL_UNAVAILABLE') {
        setBgRemovalCapability({
          checked: true,
          available: false,
          reason: err?.message || 'AI background removal requires Python + rembg on the server.'
        });
        showToast(err?.message || 'AI background removal is unavailable on this server. Please upload a transparent PNG instead.', 'warn');
        return;
      }
      console.error('[AdminHeroPortrait] AI cutout failed:', err);
      showToast('AI background removal error: ' + (err.message || 'Server error'), 'error');
    } finally {
      setIsRemovingBg(false);
    }
  };

  function bgRemovalStatusAvailable() {
    return !bgRemovalCapability.checked || bgRemovalCapability.available !== false;
  }

  // Direct AI Upload (Bypasses Canvas - 100% Original Resolution & Sharpness)
  const handleDirectCutoutSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast('File size must be under 5MB.', 'error');
      if (directCutoutInputRef.current) directCutoutInputRef.current.value = '';
      return;
    }

    playTick();
    const reader = new FileReader();
    reader.onload = async (event) => {
      const rawDataUrl = event.target.result;
      await handleRemoveBackground(rawDataUrl);
      if (directCutoutInputRef.current) directCutoutInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCrop = async (removeBg = false) => {
    playTick();
    const img = new Image();
    img.src = cropImageSrc;
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Keep natural dimensions of image up to full resolution (e.g. 2400px)
      const maxDim = 2400;
      let targetW = img.width;
      let targetH = img.height;
      if (Math.max(targetW, targetH) > maxDim) {
        const ratio = maxDim / Math.max(targetW, targetH);
        targetW = Math.round(targetW * ratio);
        targetH = Math.round(targetH * ratio);
      }

      canvas.width = targetW;
      canvas.height = targetH;

      if (cropScale === 1) {
        // Full original resolution without square crop distortion
        ctx.drawImage(img, 0, 0, targetW, targetH);
      } else {
        // Scaled zoom from center
        const sourceW = img.width / cropScale;
        const sourceH = img.height / cropScale;
        const sx = (img.width - sourceW) / 2;
        const sy = (img.height - sourceH) / 2;
        ctx.drawImage(img, sx, sy, sourceW, sourceH, 0, 0, targetW, targetH);
      }

      // Export as lossless PNG (fall back to high-quality WebP if payload approaches 5MB binary limit)
      let finalUrl = canvas.toDataURL('image/png');
      if (finalUrl.length > 6.5 * 1024 * 1024) {
        finalUrl = canvas.toDataURL('image/webp', 0.92);
      }

      if (removeBg) {
        setIsRemovingBg(true);
        showToast('Removing background with AI at full original quality...', 'info');
        try {
          const res = await removeImageBackground(finalUrl);
          if (res && res.success && res.image) {
            finalUrl = res.image;
            showToast('Background removed and saved to Cloudinary!', 'success');
          }
        } catch (bgErr) {
          console.warn('[AdminHeroPortrait] BG removal failed during crop:', bgErr);
          showToast('Saved crop (AI BG removal failed)', 'warn');
        } finally {
          setIsRemovingBg(false);
        }
      } else {
        showToast('Uploading portrait to Cloudinary...', 'info');
        try {
          const uploaded = await uploadDataUrlAsset(finalUrl, {
            role: 'profile',
            filename: 'hero-portrait.png',
            alt: heroTitle || 'Ayush Prajapati Hero Portrait'
          });
          if (uploaded?.url) {
            finalUrl = uploaded.url;
          }
        } catch (uploadErr) {
          console.warn('[AdminHeroPortrait] Cloud upload fallback to local state:', uploadErr);
        }
      }

      setPhotoUrl(finalUrl);

      // Save to DB-backed media library
      const updatedLib = Array.from(new Set([finalUrl, ...mediaLibrary])).slice(0, 24);
      setMediaLibrary(updatedLib);

      setCropModalOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = '';

      const nextState = { ...getCurrentState(), photoUrl: finalUrl };
      pushHistory(nextState);

      // Automatically persist to backend and MongoDB Atlas
      const saveRes = await updateAppState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          photoUrl: finalUrl,
          portrait: {
            ...(prev.profile?.portrait || {}),
            url: finalUrl,
            isTemporaryStandIn: false
          }
        },
        settings: {
          ...(prev.settings || {}),
          adminWorkspace: {
            ...(prev.settings?.adminWorkspace || {}),
            heroMediaLibrary: updatedLib
          }
        }
      }), session?.csrfToken || session?.token);

      if (saveRes?.ok) {
        setIsDirty(false);
        if (!removeBg) {
          showToast(
            finalUrl.startsWith('http')
              ? 'Portrait uploaded to Cloudinary (profile folder)!'
              : 'Image saved permanently at full original quality!',
            'success'
          );
        }
      }
    };
  };

  // Select Image from Media Library
  const handleSelectMedia = async (url) => {
    playTick();
    setPhotoUrl(url);
    setMediaModalOpen(false);
    const nextState = { ...getCurrentState(), photoUrl: url };
    pushHistory(nextState);
    const saveRes = await updateAppState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        photoUrl: url,
        portrait: {
          ...(prev.profile?.portrait || {}),
          url: url,
          isTemporaryStandIn: false
        }
      }
    }), session?.csrfToken || session?.token);
    if (saveRes?.ok) {
      setIsDirty(false);
      showToast('Portrait image selected and saved permanently!', 'success');
    }
  };

  // Export JSON Backup
  const handleExportData = () => {
    playTick();
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(getCurrentState(), null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `hero_settings_backup_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Hero settings backup downloaded!', 'success');
  };

  // Import JSON Backup
  const handleImportData = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        applyStateSnapshot(parsed);
        pushHistory(parsed);
        setBackupModalOpen(false);
        showToast('Settings restored from JSON backup — click Save Changes to publish!', 'info');
      } catch (_err) {
        showToast('Invalid JSON backup file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  // Save Hero Config to Global App State & Backend
  const handleSave = async (e) => {
    if (e) e.preventDefault();

    if (!heroTitle.trim()) {
      setTitleError(true);
      showToast('Main Hero Title cannot be empty!', 'error');
      return;
    }
    setTitleError(false);

    if (!introHeading.trim()) {
      setIntroHeadingError(true);
      showToast('Section 01 Editorial Heading cannot be empty!', 'error');
      return;
    }
    setIntroHeadingError(false);

    const cleanedSlides = normalizeParticleSlides(particleSlides, { fallbackToDefault: false });
    if (cleanedSlides.length === 0) {
      setSlidesError(true);
      showToast('Add at least one particle card slide with text before saving.', 'error');
      return;
    }
    setSlidesError(false);
    setParticleSlides(cleanedSlides);

    playTick();
    setIsSaving(true);

    const normalizedHeadline = extractHeroTagline(heroTitle, heroTitle.trim()) || heroTitle.trim();
    const normalizedIntroEyebrow = introEyebrow.trim() || DEFAULT_HOME_INTRO_EYEBROW;
    const normalizedIntroHeading = resolveHomeIntroHeading(introHeading);

    const saveRes = await updateAppState((prev) => ({
      ...prev,
      profile: {
        ...(prev.profile || {}),
        headline: normalizedHeadline,
        supportingHeadline: normalizedHeadline,
        availabilityLabel: statusTag.trim(),
        primaryCtaText: primaryCta.trim(),
        secondaryCtaText: secondaryCta.trim(),
        particleSlides: cleanedSlides,
        photoUrl: photoUrl.trim(),
        portrait: {
          ...(prev.profile?.portrait || {}),
          url: photoUrl.trim(),
          alt: imageAltText.trim(),
          isTemporaryStandIn: false
        }
      },
      uiLabels: {
        ...(prev.uiLabels || {}),
        homeIntroEyebrow: normalizedIntroEyebrow,
        homeIntroHeading: normalizedIntroHeading
      }
    }), session?.csrfToken || session?.token);

    setIsSaving(false);
    if (!saveRes?.ok) return;

    setIntroEyebrow(normalizedIntroEyebrow);
    setIntroHeading(normalizedIntroHeading);
    setPreviewSlideIdx((curr) => (curr >= cleanedSlides.length ? 0 : curr));
    setIsDirty(false);
    showToast('Hero Portrait, Intro Heading & Particle Card settings saved permanently!', 'success');
  };

  return (
    <div className="space-y-6">
      {/* 0. TOP ACTION BANNER — canonical Home Hero Studio */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Home Hero &amp; Portrait Studio</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage your homepage headline, status badge, CTA buttons, Section 01 intro heading, particle card slides, and portrait photo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <span className={`font-mono text-xs px-3 py-1.5 rounded-xl border flex items-center gap-2 ${isDirty ? 'border-amber-400/30 bg-amber-500/10 text-amber-400' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-400'}`}>
            <i className={isDirty ? 'fa-solid fa-circle-exclamation' : 'fa-solid fa-circle-check'} />
            <span>{isDirty ? 'Unsaved Changes' : 'All Changes Saved'}</span>
          </span>

          {onSelectTab && (
            <button
              type="button"
              className="btn-hero-action"
              onClick={() => {
                playTick();
                onSelectTab('appearance');
              }}
              title="Manage global accent color, fonts, and visual theme"
            >
              <i className="fa-solid fa-palette text-yellow-400" />
              <span>Theme &amp; Fonts</span>
            </button>
          )}

          <button
            type="button"
            className="btn-hero-action"
            onClick={() => {
              playTick();
              setBackupModalOpen(true);
            }}
            title="Export or Import Hero JSON Data"
          >
            <i className="fa-solid fa-database text-purple-400" />
            <span>Backup</span>
          </button>

          <button
            type="button"
            className="btn-create-project"
            onClick={handleSave}
            disabled={isSaving}
          >
            <i className={isSaving ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-floppy-disk'} />
            <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* MAIN LIVE EDITOR CARD */}
      <div className="glass-card-admin p-6 sm:p-8">
        <div className="card-header border-b border-white/10 pb-4 mb-6">
          <h2 className="card-title flex items-center gap-2.5 text-lg font-bold text-white">
            <i className="fa-solid fa-laptop-code text-yellow-400" />
            <span>Hero Content Editor</span>
          </h2>
        </div>

        <form onSubmit={handleSave} id="heroForm">
          <div className="hero-editor-grid">
            {/* ================= LEFT SIDE: FORM CONTROLS ================= */}
            <div>

              {/* Toolbar with Undo / Redo & AI Generate */}
              <div className="hero-toolbar">
                <button
                  type="button"
                  className="btn-hero-action px-3 py-1.5 text-xs"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  title="Undo (Ctrl+Z)"
                >
                  <i className="fa-solid fa-rotate-left" />
                  <span>Undo</span>
                </button>

                <button
                  type="button"
                  className="btn-hero-action px-3 py-1.5 text-xs"
                  onClick={handleRedo}
                  disabled={historyIndex >= historyStack.length - 1}
                  title="Redo (Ctrl+Y)"
                >
                  <i className="fa-solid fa-rotate-right" />
                  <span>Redo</span>
                </button>

                <div className="hero-toolbar-spacer" style={{ flex: 1 }} />

                <button
                  type="button"
                  className="btn-ai-gen"
                  onClick={handleAIGenerate}
                  disabled={aiLoading}
                  title="Generate high-converting hero headlines & copy"
                >
                  <i className={`fa-solid ${aiLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                  <span>{aiLoading ? 'Generating...' : 'AI Generate'}</span>
                </button>
              </div>

              {/* Hero Image Controls */}
              <div className="hero-form-group">
                <label>
                  <span>Hero Portrait Image</span>
                  <span className="text-[11px] font-mono text-slate-500">1:1 Square recommended</span>
                </label>

                <div className="hero-image-actions-row flex flex-wrap gap-2.5 items-stretch">
                  <div className="hero-file-upload-wrapper flex-1 min-w-[170px]">
                    <button
                      type="button"
                      className={`hero-file-upload-btn min-h-[42px] whitespace-nowrap ${bgRemovalCapability.checked && !bgRemovalCapability.available ? 'opacity-50 cursor-not-allowed' : ''}`}
                      disabled={isRemovingBg || (bgRemovalCapability.checked && !bgRemovalCapability.available)}
                      onClick={() => {
                        if (bgRemovalCapability.checked && !bgRemovalCapability.available) {
                          showToast(bgRemovalCapability.reason || 'AI background removal is unavailable on this server.', 'warn');
                          return;
                        }
                        playTick();
                        directCutoutInputRef.current?.click();
                      }}
                      title={
                        bgRemovalCapability.checked && !bgRemovalCapability.available
                          ? bgRemovalCapability.reason || 'AI background removal is unavailable on this server'
                          : 'Upload raw photo and automatically remove background at 100% full original resolution'
                      }
                    >
                      <i className="fa-solid fa-wand-magic-sparkles text-yellow-400" />
                      <span>Upload &amp; Auto Cutout</span>
                    </button>
                    <input
                      ref={directCutoutInputRef}
                      type="file"
                      accept="image/*"
                      disabled={isRemovingBg || (bgRemovalCapability.checked && !bgRemovalCapability.available)}
                      onChange={handleDirectCutoutSelect}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-hero-action px-3.5"
                    onClick={() => { playTick(); fileInputRef.current?.click(); }}
                    title="Upload and manually crop image"
                  >
                    <i className="fa-solid fa-crop text-yellow-400" />
                    <span>Crop Tool</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    style={{ display: 'none' }}
                  />

                  <button
                    type="button"
                    className={`btn-hero-action px-3.5 ${bgRemovalCapability.checked && !bgRemovalCapability.available ? 'opacity-50 cursor-not-allowed' : ''}`}
                    onClick={() => handleRemoveBackground(photoUrl)}
                    disabled={isRemovingBg || !photoUrl || (bgRemovalCapability.checked && !bgRemovalCapability.available)}
                    title={
                      bgRemovalCapability.checked && !bgRemovalCapability.available
                        ? bgRemovalCapability.reason || 'AI background removal is unavailable on this server'
                        : 'Remove background from current image using AI'
                    }
                    style={{
                      background: 'rgba(212, 175, 55, 0.12)',
                      borderColor: 'rgba(212, 175, 55, 0.4)',
                      color: '#ffd700'
                    }}
                  >
                    {isRemovingBg ? (
                      <i className="fa-solid fa-spinner fa-spin" />
                    ) : (
                      <i className="fa-solid fa-wand-magic-sparkles text-yellow-400" />
                    )}
                    <span>{isRemovingBg ? 'Processing...' : 'Remove BG (AI)'}</span>
                  </button>

                  <button
                    type="button"
                    className="btn-hero-action px-3.5"
                    onClick={() => {
                      playTick();
                      setMediaModalOpen(true);
                    }}
                    title="Select from Media Library"
                  >
                    <i className="fa-solid fa-images text-yellow-400" />
                    <span>Library</span>
                  </button>
                </div>

                <div className="mt-2.5">
                  <input
                    type="text"
                    value={photoUrl}
                    onChange={(e) => handleFieldChange(setPhotoUrl, e.target.value)}
                    placeholder="Or enter direct image URL (https://...)"
                    className="hero-form-control text-xs"
                  />
                </div>

                <div className="mt-2.5">
                  <input
                    type="text"
                    value={imageAltText}
                    onChange={(e) => handleFieldChange(setImageAltText, e.target.value)}
                    placeholder="Image Alt Text (e.g. Ayush Prajapati - Software Engineer)"
                    className="hero-form-control text-xs"
                  />
                </div>
              </div>

              {/* Main Title (Required) */}
              <div className="hero-form-group">
                <label>
                  <span>
                    Main Hero Headline <span className="required-star">*</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{heroTitle.length} chars</span>
                </label>
                <input
                  type="text"
                  value={heroTitle}
                  onChange={(e) => {
                    handleFieldChange(setHeroTitle, e.target.value);
                    if (e.target.value.trim()) setTitleError(false);
                  }}
                  placeholder="e.g. From blank screen to live product."
                  className={`hero-form-control ${titleError ? 'error' : ''}`}
                />
                <p className="text-[11px] text-slate-400 mt-1.5 font-sans">
                  Wrap phrases in <code className="text-yellow-300">*asterisks*</code> for gold italic accent (use <code className="text-yellow-300">|</code> for line breaks). Followed by <strong className="text-slate-200">&ldquo;That&rsquo;s {displayName}.&rdquo;</strong>
                </p>
                {titleError && (
                  <div className="hero-error-msg">
                    <i className="fa-solid fa-circle-exclamation" />
                    <span>Hero Headline is required and cannot be empty.</span>
                  </div>
                )}
              </div>

              {/* Status Badge Tag */}
              <div className="hero-form-group">
                <label>
                  <span>Status Badge Tag</span>
                  <span className="text-[11px] font-mono text-slate-500">{statusTag.length} chars</span>
                </label>
                <input
                  type="text"
                  value={statusTag}
                  onChange={(e) => handleFieldChange(setStatusTag, e.target.value)}
                  placeholder="e.g. Open to SWE Internships"
                  className="hero-form-control"
                />
              </div>

              {/* CTA Buttons */}
              <div className="hero-row-inputs">
                <div className="hero-form-group">
                  <label>
                    <span>Primary Button Text</span>
                  </label>
                  <input
                    type="text"
                    value={primaryCta}
                    onChange={(e) => handleFieldChange(setPrimaryCta, e.target.value)}
                    placeholder="e.g. View Projects"
                    className="hero-form-control"
                  />
                </div>

                <div className="hero-form-group">
                  <label>
                    <span>Secondary Button Text</span>
                  </label>
                  <input
                    type="text"
                    value={secondaryCta}
                    onChange={(e) => handleFieldChange(setSecondaryCta, e.target.value)}
                    placeholder="e.g. Download Resume"
                    className="hero-form-control"
                  />
                </div>
              </div>

              {/* Section 01: Bio & Philosophy Editorial Heading */}
              <div className={`rounded-2xl border p-4 bg-black/35 space-y-3 mb-5 ${introHeadingError ? 'border-red-500/60' : 'border-white/10'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <i className="fa-solid fa-heading text-yellow-400" />
                      <span>Section 01 · Bio Intro Heading</span>
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Heading above your Bio &amp; Particle Card. Wrap words in <code className="text-amber-300">*asterisks*</code> for editorial italic accent.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playTick();
                      setIntroEyebrow(DEFAULT_HOME_INTRO_EYEBROW);
                      setIntroHeading(DEFAULT_HOME_INTRO_HEADING);
                      setIntroHeadingError(false);
                      setIsDirty(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-[11px] font-mono transition-all cursor-pointer"
                    title="Restore default Section 01 eyebrow and editorial heading"
                  >
                    <i className="fa-solid fa-rotate-left text-[10px]" />
                    <span>Reset Default</span>
                  </button>
                </div>

                <div>
                  <label className="block font-mono text-[10px] text-slate-400 mb-1">
                    Section Eyebrow Label
                  </label>
                  <input
                    type="text"
                    value={introEyebrow}
                    maxLength={80}
                    onChange={(e) => handleFieldChange(setIntroEyebrow, e.target.value)}
                    placeholder={DEFAULT_HOME_INTRO_EYEBROW}
                    aria-label="Section 01 Eyebrow Label"
                    className="hero-form-control text-xs font-mono uppercase tracking-wider"
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between font-mono text-[10px] text-slate-400 mb-1">
                    <span>Editorial Heading *</span>
                    <span>{introHeading.length}/220</span>
                  </label>
                  <input
                    type="text"
                    value={introHeading}
                    maxLength={220}
                    onChange={(e) => {
                      handleFieldChange(setIntroHeading, e.target.value);
                      if (e.target.value.trim()) setIntroHeadingError(false);
                    }}
                    placeholder={DEFAULT_HOME_INTRO_HEADING}
                    aria-label="Section 01 Editorial Heading"
                    className={`hero-form-control ${introHeadingError ? 'error' : ''}`}
                  />
                  {introHeadingError && (
                    <div className="hero-error-msg mt-1.5">
                      <i className="fa-solid fa-circle-exclamation" />
                      <span>Section 01 Editorial Heading cannot be empty.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Bio-Adjacent Interactive Particle Card Slides */}
              <div className={`rounded-2xl border p-4 bg-black/35 space-y-3.5 mb-5 ${slidesError ? 'border-red-500/60' : 'border-white/10'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <i className="fa-solid fa-sparkles text-yellow-400" />
                      <span>Particle Morphing Card Slides</span>
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Rotating typography displayed beside your Bio card (automatically formatted in uppercase).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSlide}
                    disabled={particleSlides.length >= MAX_PARTICLE_SLIDES}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-yellow-400/35 bg-yellow-500/15 hover:bg-yellow-500/25 text-yellow-300 text-xs font-semibold transition-all disabled:opacity-40 cursor-pointer"
                  >
                    <i className="fa-solid fa-plus text-[10px]" />
                    <span>Add Slide ({particleSlides.length}/{MAX_PARTICLE_SLIDES})</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {particleSlides.map((slide, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-amber-300">
                          Slide {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveSlide(idx, -1)}
                            disabled={idx === 0}
                            title="Move slide up"
                            aria-label={`Move Slide ${idx + 1} up`}
                            className="w-6 h-6 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white disabled:opacity-30 flex items-center justify-center text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-chevron-up" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSlide(idx, 1)}
                            disabled={idx === particleSlides.length - 1}
                            title="Move slide down"
                            aria-label={`Move Slide ${idx + 1} down`}
                            className="w-6 h-6 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white disabled:opacity-30 flex items-center justify-center text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-chevron-down" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSlide(idx)}
                            disabled={particleSlides.length <= 1}
                            title={particleSlides.length <= 1 ? 'At least one slide is required' : `Remove Slide ${idx + 1}`}
                            aria-label={`Remove Slide ${idx + 1}`}
                            className="w-6 h-6 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-red-400 hover:border-red-500/40 disabled:opacity-30 flex items-center justify-center text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-trash-can" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-mono text-[10px] text-slate-400 mb-1">
                            Line 1 * ({(slide.line1 || '').length}/{MAX_PARTICLE_LINE_LENGTH})
                          </label>
                          <input
                            type="text"
                            value={slide.line1 || ''}
                            maxLength={MAX_PARTICLE_LINE_LENGTH}
                            onChange={(e) => handleSlideChange(idx, 'line1', e.target.value)}
                            placeholder="e.g. AYUSH"
                            aria-label={`Slide ${idx + 1} Line 1`}
                            className="hero-form-control text-xs font-mono uppercase tracking-wider"
                          />
                        </div>
                        <div>
                          <label className="block font-mono text-[10px] text-slate-400 mb-1">
                            Line 2 (Optional) ({(slide.line2 || '').length}/{MAX_PARTICLE_LINE_LENGTH})
                          </label>
                          <input
                            type="text"
                            value={slide.line2 || ''}
                            maxLength={MAX_PARTICLE_LINE_LENGTH}
                            onChange={(e) => handleSlideChange(idx, 'line2', e.target.value)}
                            placeholder="e.g. PRAJAPATI"
                            aria-label={`Slide ${idx + 1} Line 2`}
                            className="hero-form-control text-xs font-mono uppercase tracking-wider"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {slidesError && (
                  <div className="hero-error-msg">
                    <i className="fa-solid fa-circle-exclamation" />
                    <span>At least one particle slide must have text.</span>
                  </div>
                )}
              </div>

              {/* Canonical Theme Notice */}
              {onSelectTab && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/40 mb-4">
                  <span className="text-xs text-slate-300 font-sans">
                    Global Accent Color &amp; Typography Font are managed centrally in <strong className="text-white">Theme &amp; Appearance</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      playTick();
                      onSelectTab('appearance');
                    }}
                    className="text-xs font-mono font-semibold text-yellow-400 hover:text-yellow-300"
                  >
                    Open Theme &rarr;
                  </button>
                </div>
              )}

              {/* Bottom Save Trigger */}
              <div className="pt-2">
                <button
                  type="submit"
                  className={`btn-hero-action btn-hero-primary w-full py-3 text-sm font-bold ${isSaving ? 'saved' : ''}`}
                  disabled={isSaving}
                >
                  <i className={`fa-solid ${isSaving ? 'fa-circle-check' : 'fa-floppy-disk'}`} />
                  <span>{isSaving ? 'Saved to Portfolio!' : 'Save & Publish Hero Configuration'}</span>
                </button>
              </div>
            </div>

            {/* ================= RIGHT SIDE: LIVE MOCKUP PREVIEW ================= */}
            <div className="hero-preview-column">
              <div className="hero-preview-header">
                <span className="text-xs font-mono text-slate-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Real-Time Live Preview</span>
                </span>

                <div className="hero-device-toggles">
                  <button
                    type="button"
                    className={`hero-device-btn ${deviceMode === 'desktop' ? 'active' : ''}`}
                    onClick={() => {
                      playTick();
                      setDeviceMode('desktop');
                    }}
                    title="Desktop Preview"
                  >
                    <i className="fa-solid fa-desktop" />
                  </button>

                  <button
                    type="button"
                    className={`hero-device-btn ${deviceMode === 'mobile' ? 'active' : ''}`}
                    onClick={() => {
                      playTick();
                      setDeviceMode('mobile');
                    }}
                    title="Mobile View"
                  >
                    <i className="fa-solid fa-mobile-screen" />
                  </button>
                </div>
              </div>

              <div className="hero-mockup-wrapper">
                <div
                  className={`hero-mockup-container ${deviceMode === 'mobile' ? 'mobile' : ''}`}
                  style={{ fontFamily: activeFont }}
                >
                  {/* Browser Bar */}
                  <div className="hero-mockup-browser-bar">
                    <div className="hero-browser-dot hero-dot-red" />
                    <div className="hero-browser-dot hero-dot-yellow" />
                    <div className="hero-browser-dot hero-dot-green" />
                    <div className="hero-mockup-url-bar">
                      {(settings.canonicalUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://ayushprajapati.dev')).replace(/^https?:\/\//i, '').replace(/\/+$/, '')} /
                    </div>
                  </div>

                  {/* Mockup Stage Content */}
                  <div className="hero-mockup-stage">
                    {/* Dynamic Accent Color Glow */}
                    <div
                      className="hero-mockup-accent-glow"
                      style={{ background: activeAccent }}
                    />

                    <div className="hero-mockup-text">
                      <div className="hero-mockup-status-badge">
                        <div className="hero-mockup-status-dot" />
                        <span>{statusTag || 'Open to SWE Roles'}</span>
                      </div>

                      <div className="hero-mockup-title">
                        {parseHeroTaglineLines(heroTitle, 'From blank screen to live product.').map((line, idx) => (
                          <span key={idx} className="block">
                            {renderHeroHeadlineLine(line)}
                          </span>
                        ))}
                        <span className="block text-[0.72em] font-semibold mt-1" style={{ color: activeAccent }}>
                          That’s {displayName}.
                        </span>
                      </div>

                      <div className="hero-mockup-cta-wrap">
                        <button
                          type="button"
                          className="hero-mockup-btn-primary"
                          onClick={() => {
                            playTick();
                            window.open('/projects', '_blank');
                          }}
                          style={{
                            background: activeAccent,
                            boxShadow: `0 4px 15px ${activeAccent}40`
                          }}
                        >
                          {primaryCta || 'View Projects'}
                        </button>
                        <button
                          type="button"
                          className="hero-mockup-btn-secondary"
                          onClick={() => {
                            playTick();
                            window.open('/contact', '_blank');
                          }}
                        >
                          {secondaryCta || 'Download Resume'}
                        </button>
                      </div>
                    </div>

                    <div
                      className="hero-mockup-avatar-wrap"
                      style={{
                        borderColor: `${activeAccent}60`,
                        boxShadow: `0 0 25px ${activeAccent}30`
                      }}
                    >
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={imageAltText || 'Hero Portrait'}
                          className="hero-mockup-avatar-img"
                          onError={(e) => {
                            e.target.style.display = 'none';
                            e.target.parentElement.innerHTML = '<i class="fa-solid fa-user text-3xl text-slate-500"></i>';
                          }}
                        />
                      ) : (
                        <i className="fa-solid fa-user text-3xl text-slate-500" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Bio Particle Card Typography Preview */}
                {(() => {
                  const previewList = particleSlides.length > 0 ? particleSlides : [{ line1: 'AYUSH', line2: 'PRAJAPATI' }];
                  const safeIdx = Math.min(previewSlideIdx, previewList.length - 1);
                  const activeSlide = previewList[safeIdx] || {};
                  const displayLine1 = formatSlideLine(activeSlide.line1, { trim: true }) || formatSlideLine(activeSlide.line2, { trim: true }) || 'PREVIEW';
                  const displayLine2 = formatSlideLine(activeSlide.line1, { trim: true }) ? formatSlideLine(activeSlide.line2, { trim: true }) : '';
                  return (
                    <div className="mt-4 w-full rounded-2xl border border-white/10 bg-[#080a0f] px-4 py-4 text-center hover:border-amber-400/40 transition-all select-none">
                      <button
                        type="button"
                        onClick={() => {
                          playTick();
                          setPreviewSlideIdx((curr) => (curr + 1) % previewList.length);
                        }}
                        className="w-full text-center cursor-pointer focus:outline-none"
                        title="Click to cycle through Particle Card slides"
                      >
                        <div className="text-[10px] font-mono text-slate-500 mb-2 flex items-center justify-between">
                          <span>Bio Particle Card ({safeIdx + 1}/{previewList.length})</span>
                          <span>Click to morph</span>
                        </div>
                        <div className="min-h-[60px] flex flex-col items-center justify-center gap-1 py-1">
                          <span
                            className="font-bold tracking-[0.18em] text-base sm:text-lg break-words"
                            style={{ color: activeAccent || '#e5b869' }}
                          >
                            {displayLine1}
                          </span>
                          {displayLine2 && (
                            <span
                              className="font-bold tracking-[0.18em] text-sm sm:text-base break-words"
                              style={{ color: activeAccent || '#e5b869' }}
                            >
                              {displayLine2}
                            </span>
                          )}
                        </div>
                      </button>
                      <div className="mt-2.5 flex items-center justify-center gap-1.5">
                        {previewList.map((_, dIdx) => (
                          <button
                            key={dIdx}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playTick();
                              setPreviewSlideIdx(dIdx);
                            }}
                            aria-label={`Preview particle slide ${dIdx + 1}`}
                            className={`h-2 rounded-full transition-all cursor-pointer ${
                              dIdx === safeIdx ? 'w-4 bg-[#e5b869]' : 'w-2 bg-white/25 hover:bg-white/50'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })()}

              {/* Section 01 Intro Heading Live Preview */}
              <div className="mt-3 w-full rounded-2xl border border-white/10 bg-[#080a0f] px-4 py-3.5 text-left">
                <div className="text-[10px] font-mono text-slate-500 mb-2 flex items-center justify-between">
                  <span>Section 01 · Intro Heading Preview</span>
                  <span>Live Sync</span>
                </div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-400">
                  {introEyebrow.trim() || DEFAULT_HOME_INTRO_EYEBROW}
                </p>
                <div className="font-editorial text-lg sm:text-xl text-alabaster leading-snug font-normal mt-1">
                  {renderEditorialText(formatEditorialString(introHeading, DEFAULT_HOME_INTRO_HEADING))}
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* ================= MODAL 1: CROPPER MODAL ================= */}
      {cropModalOpen && (
        <div className="premium-modal active" onClick={() => setCropModalOpen(false)}>
          <div className="modal-box" data-lenis-prevent="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <i className="fa-solid fa-crop text-yellow-400" />
                <span>Crop Portrait (1:1 Aspect)</span>
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setCropModalOpen(false)}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="hero-crop-container">
              <img
                ref={cropImgRef}
                src={cropImageSrc}
                alt="To Crop"
                style={{ transform: `scale(${cropScale})` }}
              />
            </div>

            <div className="hero-crop-controls">
              <button
                type="button"
                className="btn-hero-action text-xs"
                onClick={() => handleZoom(0.15)}
                title="Zoom In"
              >
                <i className="fa-solid fa-magnifying-glass-plus" />
                <span>Zoom In</span>
              </button>
              <button
                type="button"
                className="btn-hero-action text-xs"
                onClick={() => handleZoom(-0.15)}
                title="Zoom Out"
              >
                <i className="fa-solid fa-magnifying-glass-minus" />
                <span>Zoom Out</span>
              </button>
              <button
                type="button"
                className="btn-hero-action text-xs"
                onClick={() => handleApplyCrop(false)}
                disabled={isRemovingBg}
                title="Keep original background"
              >
                <i className="fa-solid fa-crop-simple" />
                <span>Keep Background</span>
              </button>
              <button
                type="button"
                className={`btn-hero-action btn-hero-primary text-xs ${bgRemovalCapability.checked && !bgRemovalCapability.available ? 'opacity-50 cursor-not-allowed' : ''}`}
                onClick={() => handleApplyCrop(true)}
                disabled={isRemovingBg || (bgRemovalCapability.checked && !bgRemovalCapability.available)}
                title={
                  bgRemovalCapability.checked && !bgRemovalCapability.available
                    ? bgRemovalCapability.reason || 'AI background removal is unavailable on this server'
                    : 'Remove background with AI and make transparent'
                }
                style={{
                  background: 'linear-gradient(135deg, #d4af37, #f59e0b)',
                  color: '#000',
                  fontWeight: 700
                }}
              >
                {isRemovingBg ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin" />
                    <span>Removing BG...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-wand-magic-sparkles" />
                    <span>Apply &amp; Remove BG (AI)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: MEDIA LIBRARY ================= */}
      {mediaModalOpen && (
        <div className="premium-modal active" onClick={() => setMediaModalOpen(false)}>
          <div className="modal-box" style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <i className="fa-solid fa-images text-yellow-400" />
                <span>Hero Media Library</span>
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setMediaModalOpen(false)}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              Select any previously uploaded or preset portrait photo to apply immediately.
            </p>

            <div className="hero-media-grid" data-lenis-prevent="true">
              {mediaLibrary.map((url, idx) => (
                <img
                  key={idx}
                  src={url}
                  alt={`Library media ${idx}`}
                  className={`hero-media-item ${photoUrl === url ? 'ring-2 ring-yellow-400 scale-[1.03]' : ''}`}
                  onClick={() => handleSelectMedia(url)}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: DATA BACKUP & RESTORE ================= */}
      {backupModalOpen && (
        <div className="premium-modal active" onClick={() => setBackupModalOpen(false)}>
          <div className="modal-box" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <i className="fa-solid fa-database text-purple-400" />
                <span>Hero Config Backup & Restore</span>
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setBackupModalOpen(false)}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-5 leading-relaxed">
              Export your current Hero configuration to a JSON file or restore from a previous backup file.
            </p>

            <div className="space-y-3.5">
              <button
                type="button"
                className="btn-hero-action btn-hero-primary w-full py-2.5 text-xs font-bold"
                onClick={handleExportData}
              >
                <i className="fa-solid fa-download" />
                <span>Export Hero Config JSON</span>
              </button>

              <div className="hero-file-upload-wrapper">
                <button
                  type="button"
                  className="btn-hero-action w-full py-2.5 text-xs font-semibold"
                  onClick={() => {
                    playTick();
                    importInputRef.current?.click();
                  }}
                >
                  <i className="fa-solid fa-upload text-yellow-400" />
                  <span>Import Hero Config JSON</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportData}
                  style={{ display: 'none' }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminHeroPortrait;
