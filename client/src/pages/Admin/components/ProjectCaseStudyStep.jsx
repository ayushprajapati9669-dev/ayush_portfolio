import React, { useState } from 'react';
import { MarkdownView } from '../../../components/common/MarkdownView';
import { uploadImageViaCloudinary } from '../../../services/api';
import { playTick } from '../../../utils/audio';

const CASE_STUDY_SECTIONS = [
  {
    key: 'problem',
    label: 'Problem Statement & Context',
    icon: 'fa-solid fa-bullseye',
    placeholder: 'What real-world problem or workflow bottleneck did this project solve? Markdown supported...',
    rows: 4,
    maxLength: 5000
  },
  {
    key: 'approach',
    label: 'Engineering Approach & Architecture',
    icon: 'fa-solid fa-sitemap',
    placeholder: 'Describe frontend/backend layers, auth flow, API structure, and data modeling. Markdown supported...',
    rows: 4,
    maxLength: 5000
  },
  {
    key: 'techDecisions',
    label: 'Technical Decisions & Trade-offs',
    icon: 'fa-solid fa-scale-balanced',
    placeholder: 'Explain why you picked this stack/pattern and what trade-offs were considered. Markdown supported...',
    rows: 3,
    maxLength: 5000
  },
  {
    key: 'learnings',
    label: 'Key Learnings & Takeaways',
    icon: 'fa-solid fa-lightbulb',
    placeholder: 'What engineering lessons, debugging insights, or architectural skills did you gain? Markdown supported...',
    rows: 3,
    maxLength: 5000
  }
];

const MAX_GALLERY_IMAGES = 5;
const MAX_METRICS = 10;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result || '');
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Modular Step 5 editor inside the Admin Project Wizard.
 * Maps cleanly to all Case Study sections rendered on public `/projects/:slug`.
 */
export function ProjectCaseStudyStep({
  form,
  setForm,
  markdownPreviews,
  onToggleMarkdownPreview,
  onAiDraftCaseStudy,
  isDraftingCaseStudy,
  onClearCaseStudy,
  hasCaseStudyContent,
  showToast
}) {
  const [newFeature, setNewFeature] = useState('');
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [uploadingTarget, setUploadingTarget] = useState(null);

  const cs = form.caseStudy || {};
  const features = Array.isArray(form.implementedFeatures) ? form.implementedFeatures : [];
  const gallery = Array.isArray(form.galleryImages) ? form.galleryImages : [];
  const metrics = Array.isArray(cs.result?.metrics) ? cs.result.metrics : [];

  const updateCaseStudyField = (field, value) => {
    setForm((prev) => ({
      ...prev,
      caseStudy: {
        ...(prev.caseStudy || {}),
        [field]: value
      }
    }));
  };

  const handleAddFeature = () => {
    const clean = newFeature.trim();
    if (!clean) return;
    playTick();
    setForm((prev) => ({
      ...prev,
      implementedFeatures: [...(prev.implementedFeatures || []), clean]
    }));
    setNewFeature('');
  };

  const handleUpdateFeature = (index, value) => {
    setForm((prev) => ({
      ...prev,
      implementedFeatures: (prev.implementedFeatures || []).map((item, idx) =>
        idx === index ? value : item
      )
    }));
  };

  const handleRemoveFeature = (index) => {
    playTick();
    setForm((prev) => ({
      ...prev,
      implementedFeatures: (prev.implementedFeatures || []).filter((_, idx) => idx !== index)
    }));
  };

  const handleAddMetric = () => {
    if (metrics.length >= MAX_METRICS) {
      showToast(`Maximum ${MAX_METRICS} metrics supported.`, 'fa-triangle-exclamation');
      return;
    }
    playTick();
    setForm((prev) => ({
      ...prev,
      caseStudy: {
        ...(prev.caseStudy || {}),
        result: {
          summary: prev.caseStudy?.result?.summary || '',
          metrics: [...(prev.caseStudy?.result?.metrics || []), { label: '', value: '' }]
        }
      }
    }));
  };

  const handleUpdateMetric = (index, key, val) => {
    setForm((prev) => ({
      ...prev,
      caseStudy: {
        ...(prev.caseStudy || {}),
        result: {
          summary: prev.caseStudy?.result?.summary || '',
          metrics: (prev.caseStudy?.result?.metrics || []).map((m, idx) =>
            idx === index ? { ...m, [key]: val } : m
          )
        }
      }
    }));
  };

  const handleRemoveMetric = (index) => {
    playTick();
    setForm((prev) => ({
      ...prev,
      caseStudy: {
        ...(prev.caseStudy || {}),
        result: {
          summary: prev.caseStudy?.result?.summary || '',
          metrics: (prev.caseStudy?.result?.metrics || []).filter((_, idx) => idx !== index)
        }
      }
    }));
  };

  const uploadSingleProjectAsset = async (file, altSuffix) => {
    try {
      const uploaded = await uploadImageViaCloudinary(file, {
        role: 'projects',
        alt: `${form.title || 'Project'} ${altSuffix}`
      });
      if (uploaded) return uploaded;
    } catch (_err) {
      // Fall back cleanly to data URL if Cloudinary is unconfigured
    }
    return readFileAsDataUrl(file);
  };

  const handleDiagramUpload = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP).', 'fa-triangle-exclamation');
      return;
    }
    setUploadingTarget('diagram');
    try {
      const assetUrl = await uploadSingleProjectAsset(file, 'Architecture Diagram');
      if (assetUrl) {
        updateCaseStudyField('architectureDiagramUrl', assetUrl);
        showToast('Architecture diagram ready!', 'fa-circle-check');
      }
    } catch {
      showToast('Could not read diagram image.', 'fa-circle-exclamation');
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleGalleryFiles = async (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      showToast('Please select valid image files (PNG, JPG, WebP).', 'fa-triangle-exclamation');
      return;
    }
    const availableSlots = MAX_GALLERY_IMAGES - gallery.length;
    if (availableSlots <= 0) {
      showToast(`Maximum ${MAX_GALLERY_IMAGES} gallery screenshots allowed.`, 'fa-triangle-exclamation');
      return;
    }
    const batch = incoming.slice(0, availableSlots);
    setUploadingTarget('gallery');
    try {
      const uploadedUrls = [];
      for (let i = 0; i < batch.length; i++) {
        const assetUrl = await uploadSingleProjectAsset(batch[i], `Screenshot ${gallery.length + i + 1}`);
        if (assetUrl) uploadedUrls.push(assetUrl);
      }
      if (uploadedUrls.length > 0) {
        setForm((prev) => {
          const nextGallery = [...(prev.galleryImages || []), ...uploadedUrls].slice(0, MAX_GALLERY_IMAGES);
          return {
            ...prev,
            galleryImages: nextGallery,
            caseStudy: {
              ...(prev.caseStudy || {}),
              afterScreenshots: nextGallery
            }
          };
        });
        showToast(`Added ${uploadedUrls.length} gallery screenshot(s)!`, 'fa-circle-check');
      }
    } catch {
      showToast('Failed to process screenshot upload.', 'fa-circle-exclamation');
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleAddGalleryUrl = () => {
    const clean = newGalleryUrl.trim();
    if (!clean) return;
    if (gallery.length >= MAX_GALLERY_IMAGES) {
      showToast(`Maximum ${MAX_GALLERY_IMAGES} gallery screenshots allowed.`, 'fa-triangle-exclamation');
      return;
    }
    playTick();
    setForm((prev) => {
      const nextGallery = [...(prev.galleryImages || []), clean].slice(0, MAX_GALLERY_IMAGES);
      return {
        ...prev,
        galleryImages: nextGallery,
        caseStudy: {
          ...(prev.caseStudy || {}),
          afterScreenshots: nextGallery
        }
      };
    });
    setNewGalleryUrl('');
  };

  const handleRemoveGalleryImage = (index) => {
    playTick();
    setForm((prev) => {
      const nextGallery = (prev.galleryImages || []).filter((_, idx) => idx !== index);
      return {
        ...prev,
        galleryImages: nextGallery,
        caseStudy: {
          ...(prev.caseStudy || {}),
          afterScreenshots: nextGallery
        }
      };
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-3 duration-200">
      {/* Header & AI Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <i className="fa-solid fa-diagram-project text-yellow-400" />
          <span>Engineering Case Study (Optional)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasCaseStudyContent && (
            <button
              type="button"
              onClick={onClearCaseStudy}
              className="px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-mono transition-colors flex items-center gap-1.5"
            >
              <i className="fa-solid fa-eraser text-[10px]" />
              <span>Clear Case Study</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAiDraftCaseStudy}
            disabled={isDraftingCaseStudy}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500/20 to-yellow-500/20 border border-yellow-400/40 text-yellow-300 text-xs font-semibold hover:bg-yellow-500/25 transition-all disabled:opacity-50"
          >
            <i className={`fa-solid ${isDraftingCaseStudy ? 'fa-circle-notch fa-spin' : 'fa-wand-magic-sparkles'} text-[11px]`} />
            <span>{isDraftingCaseStudy ? 'Drafting Case Study...' : 'AI Draft Case Study'}</span>
          </button>
        </div>
      </div>

      {/* Key Implemented Features */}
      <div className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
            <i className="fa-solid fa-list-check text-emerald-400" />
            <span>Key Implemented Features</span>
          </label>
          <span className="font-mono text-[11px] text-slate-400">
            {features.length} feature{features.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newFeature}
            onChange={(e) => setNewFeature(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddFeature();
              }
            }}
            placeholder="e.g. JWT Authentication & Role-Based Access"
            maxLength={300}
            className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
          />
          <button
            type="button"
            onClick={handleAddFeature}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition-all shrink-0"
          >
            <i className="fa-solid fa-plus mr-1" />
            Add
          </button>
        </div>

        {features.length > 0 && (
          <div className="space-y-2 pt-1">
            {features.map((feat, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <i className="fa-solid fa-circle-check text-emerald-400 text-xs shrink-0" />
                <input
                  type="text"
                  value={feat}
                  onChange={(e) => handleUpdateFeature(idx, e.target.value)}
                  maxLength={300}
                  className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-yellow-400"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveFeature(idx)}
                  aria-label={`Remove feature ${idx + 1}`}
                  className="w-7 h-7 rounded-lg border border-white/10 bg-black/40 text-slate-400 hover:text-rose-400 hover:border-rose-400/40 flex items-center justify-center text-xs transition-colors"
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Markdown Narrative Sections (Shared loop for Problem, Approach, Tech Decisions, Learnings) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {CASE_STUDY_SECTIONS.map((sec) => {
          const val = cs[sec.key] || '';
          const isPreview = Boolean(markdownPreviews?.[sec.key]);
          return (
            <div key={sec.key} className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-2.5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
                  <i className={`${sec.icon} text-yellow-400`} />
                  <span>{sec.label}</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-slate-500">{val.length}/{sec.maxLength}</span>
                  <button
                    type="button"
                    onClick={() => onToggleMarkdownPreview(sec.key)}
                    className={`px-2 py-0.5 rounded-md border font-mono text-[10px] transition-colors ${
                      isPreview
                        ? 'border-yellow-400/50 bg-yellow-500/15 text-yellow-300'
                        : 'border-white/10 bg-black/40 text-slate-400 hover:text-white'
                    }`}
                  >
                    {isPreview ? 'Edit' : 'Preview'}
                  </button>
                </div>
              </div>

              {isPreview ? (
                <div className="min-h-[104px] rounded-xl border border-white/10 bg-black/50 p-3 text-xs text-slate-200 overflow-y-auto max-h-56">
                  {val.trim() ? (
                    <MarkdownView content={val} />
                  ) : (
                    <span className="text-slate-500 italic">Nothing written yet.</span>
                  )}
                </div>
              ) : (
                <textarea
                  rows={sec.rows}
                  value={val}
                  maxLength={sec.maxLength}
                  onChange={(e) => updateCaseStudyField(sec.key, e.target.value)}
                  placeholder={sec.placeholder}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 resize-y leading-relaxed"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Results & Measured Impact */}
      <div className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
            <i className="fa-solid fa-chart-line text-yellow-400" />
            <span>Results &amp; System Impact</span>
          </label>
          <button
            type="button"
            onClick={handleAddMetric}
            className="px-3 py-1 rounded-lg border border-yellow-400/30 bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-300 text-xs font-semibold transition-colors"
          >
            <i className="fa-solid fa-plus mr-1 text-[10px]" />
            Add Metric
          </button>
        </div>

        <textarea
          rows={2}
          maxLength={5000}
          value={cs.result?.summary || ''}
          onChange={(e) =>
            setForm((prev) => ({
              ...prev,
              caseStudy: {
                ...(prev.caseStudy || {}),
                result: {
                  summary: e.target.value,
                  metrics: prev.caseStudy?.result?.metrics || []
                }
              }
            }))
          }
          placeholder="Summarize the real outcome or project impact (Markdown supported)..."
          className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 resize-y"
        />

        {metrics.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {metrics.map((metric, idx) => (
              <div key={idx} className="flex items-center gap-2 p-2.5 rounded-xl border border-white/10 bg-black/40">
                <input
                  type="text"
                  value={metric.value || ''}
                  onChange={(e) => handleUpdateMetric(idx, 'value', e.target.value)}
                  placeholder="Value (e.g. 99.9%)"
                  maxLength={100}
                  className="w-28 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs font-bold text-yellow-300 outline-none focus:border-yellow-400 placeholder-slate-500"
                />
                <input
                  type="text"
                  value={metric.label || ''}
                  onChange={(e) => handleUpdateMetric(idx, 'label', e.target.value)}
                  placeholder="Label (e.g. Test Coverage)"
                  maxLength={100}
                  className="flex-1 min-w-0 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white outline-none focus:border-yellow-400 placeholder-slate-500"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveMetric(idx)}
                  aria-label={`Remove metric ${idx + 1}`}
                  className="w-7 h-7 rounded-lg border border-white/10 text-slate-400 hover:text-rose-400 hover:border-rose-400/40 flex items-center justify-center text-xs shrink-0"
                >
                  <i className="fa-solid fa-trash-can" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Visuals: Architecture Diagram + Gallery Screenshots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Architecture Diagram */}
        <div className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
              <i className="fa-solid fa-network-wired text-yellow-400" />
              <span>Architecture Diagram</span>
            </label>
            <label className="cursor-pointer px-3 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 transition-colors">
              <i className={`fa-solid ${uploadingTarget === 'diagram' ? 'fa-circle-notch fa-spin' : 'fa-upload'} mr-1.5 text-[10px]`} />
              <span>{uploadingTarget === 'diagram' ? 'Uploading...' : 'Upload Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleDiagramUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <input
            type="text"
            value={cs.architectureDiagramUrl || ''}
            onChange={(e) => updateCaseStudyField('architectureDiagramUrl', e.target.value)}
            placeholder="Paste diagram image URL (https://...) or upload above"
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs font-mono text-white outline-none focus:border-yellow-400 placeholder-slate-500"
          />

          {cs.architectureDiagramUrl && (
            <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black/60">
              <img
                src={cs.architectureDiagramUrl}
                alt="Architecture Diagram Preview"
                className="w-full h-36 object-contain"
              />
              <button
                type="button"
                onClick={() => updateCaseStudyField('architectureDiagramUrl', '')}
                aria-label="Remove architecture diagram"
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/80 text-rose-400 hover:bg-rose-500 hover:text-white flex items-center justify-center text-xs transition-colors"
              >
                <i className="fa-solid fa-trash-can" />
              </button>
            </div>
          )}
        </div>

        {/* Gallery Screenshots */}
        <div className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
              <i className="fa-regular fa-images text-yellow-400" />
              <span>Gallery Screenshots ({gallery.length}/{MAX_GALLERY_IMAGES})</span>
            </label>
            <label className="cursor-pointer px-3 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 transition-colors">
              <i className={`fa-solid ${uploadingTarget === 'gallery' ? 'fa-circle-notch fa-spin' : 'fa-cloud-arrow-up'} mr-1.5 text-[10px]`} />
              <span>{uploadingTarget === 'gallery' ? 'Uploading...' : 'Add Images'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) handleGalleryFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newGalleryUrl}
              onChange={(e) => setNewGalleryUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddGalleryUrl();
                }
              }}
              placeholder="Or paste screenshot URL (https://...) and Add"
              className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs font-mono text-white outline-none focus:border-yellow-400 placeholder-slate-500"
            />
            <button
              type="button"
              onClick={handleAddGalleryUrl}
              className="px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-white font-semibold transition-colors shrink-0"
            >
              Add URL
            </button>
          </div>

          {gallery.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {gallery.map((imgUrl, idx) => (
                <div key={idx} className="relative rounded-lg overflow-hidden border border-white/10 bg-black/60 h-20">
                  <img
                    src={imgUrl}
                    alt={`Gallery ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveGalleryImage(idx)}
                    aria-label={`Remove gallery image ${idx + 1}`}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/80 text-rose-400 hover:bg-rose-500 hover:text-white flex items-center justify-center text-[10px] transition-colors"
                  >
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Optional Architecture Note / Disclaimer */}
      <div className="p-4 rounded-2xl border border-white/10 bg-black/30 space-y-2">
        <label className="font-mono text-xs text-slate-200 font-semibold flex items-center gap-2">
          <i className="fa-solid fa-circle-info text-amber-400" />
          <span>Architecture Note / Disclaimer (Optional)</span>
        </label>
        <input
          type="text"
          maxLength={1000}
          value={form.disclaimer || ''}
          onChange={(e) => setForm((prev) => ({ ...prev, disclaimer: e.target.value }))}
          placeholder="Optional note shown in the Architecture Note banner on the public Case Study page..."
          className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white outline-none focus:border-yellow-400 placeholder-slate-500"
        />
      </div>
    </div>
  );
}

export default ProjectCaseStudyStep;
