import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../../services/api';
import { playTick } from '../../../utils/audio';

const INTERNAL_CONTACT_NOTE_PATTERN = /validated on the server|persisted directly to the portfolio database|review in the Admin CMS/i;

function sanitizeContactNote(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean && !INTERNAL_CONTACT_NOTE_PATTERN.test(clean) ? clean : '';
}

export function AdminSiteSettings({
  appState,
  updateAppState,
  showToast,
  onSelectTab
}) {
  const currentSettings = appState.settings || {};
  const currentProfile = appState.profile || {};

  const [form, setForm] = useState({
    siteTitle: currentSettings.siteTitle || 'Ayush Prajapati — Full-Stack Developer Portfolio',
    siteName: currentSettings.siteName || currentProfile.displayName || 'Ayush Prajapati',
    contactNote: sanitizeContactNote(currentSettings.contactNote),
    maintenanceMode: Boolean(currentSettings.maintenanceMode),
    copyrightText: currentSettings.copyrightText || `© ${new Date().getFullYear()} ${currentProfile.displayName || 'Ayush Prajapati'}. All rights reserved.`
  });

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isDirty || isSaving) return;
    setForm({
      siteTitle: currentSettings.siteTitle || 'Ayush Prajapati — Full-Stack Developer Portfolio',
      siteName: currentSettings.siteName || currentProfile.displayName || 'Ayush Prajapati',
      contactNote: sanitizeContactNote(currentSettings.contactNote),
      maintenanceMode: Boolean(currentSettings.maintenanceMode),
      copyrightText: currentSettings.copyrightText || `© ${new Date().getFullYear()} ${currentProfile.displayName || 'Ayush Prajapati'}. All rights reserved.`
    });
  }, [currentSettings, currentProfile.displayName, isDirty, isSaving]);

  const handleChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      setIsDirty(true);
      return next;
    });
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    playTick();

    if (!form.siteTitle.trim()) {
      showToast('Website title is required.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        siteTitle: form.siteTitle.trim(),
        siteName: form.siteName.trim(),
        contactNote: form.contactNote.trim(),
        maintenanceMode: Boolean(form.maintenanceMode),
        copyrightText: form.copyrightText.trim()
      };

      const res = await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: payload
      });

      updateAppState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...(res.settings || payload)
        }
      }));

      setIsSaving(false);
      setIsDirty(false);
      showToast('Site settings updated and persisted successfully!', 'success');
    } catch (err) {
      setIsSaving(false);
      showToast(err.message || 'Failed to save site settings.', 'error');
    }
  };

  return (
    <div className="admin-site-settings-page space-y-6 animate-in fade-in duration-300">
      {/* Top Action Banner */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Site &amp; Maintenance Settings</h2>
          <p className="text-xs text-slate-400 font-sans leading-relaxed mt-0.5">
            Manage website titles, footer copyright, optional contact form notice, and maintenance mode.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-sans text-xs px-3 py-1.5 rounded-xl border border-white/10 bg-black/40">
            {isDirty ? (
              <>
                <i className="fa-solid fa-cloud-arrow-up text-amber-400 animate-pulse" />
                <span className="text-amber-400 font-semibold">Unsaved Changes</span>
              </>
            ) : (
              <>
                <i className="fa-solid fa-cloud-check text-emerald-400" />
                <span className="text-emerald-400 font-semibold">All Changes Saved</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-1.5 font-sans font-semibold text-xs px-4 py-1.5 rounded-xl text-black bg-yellow-400 hover:bg-yellow-300 transition-all shadow-lg shadow-yellow-500/10 disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <i className="fa-solid fa-spinner fa-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <i className="fa-solid fa-floppy-disk" />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main 12-Column Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left Column: Form Controls (7 cols) */}
        <div className="xl:col-span-7 space-y-6">
          {/* Section 1: General Website Identity */}
          <div className="glass-card-admin p-6 rounded-2xl border border-white/10 bg-zinc-950/60 backdrop-blur-md space-y-5">
            <div className="border-b border-white/5 pb-3">
              <h3 className="text-sm font-semibold text-white font-sans flex items-center gap-2">
                <i className="fa-solid fa-globe text-yellow-400 text-xs" />
                General Website Identity
              </h3>
              <p className="text-xs text-slate-400 font-sans leading-relaxed mt-0.5">
                Configures primary site titles, browser tab labels, and footer brand signatures.
              </p>
            </div>

            {/* Site Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 font-sans mb-1.5">Default Browser Window Title</label>
              <input
                type="text"
                value={form.siteTitle}
                onChange={(e) => handleChange('siteTitle', e.target.value)}
                className="w-full text-xs font-sans px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/50 text-white placeholder-slate-500 focus:border-yellow-400/50 outline-none transition-all"
                placeholder="Ayush Prajapati — Full-Stack Developer Portfolio"
              />
            </div>

            {/* Site Brand Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 font-sans mb-1.5">Site Brand Name / Monogram Tag</label>
              <input
                type="text"
                value={form.siteName}
                onChange={(e) => handleChange('siteName', e.target.value)}
                className="w-full text-xs font-sans px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/50 text-white placeholder-slate-500 focus:border-yellow-400/50 outline-none transition-all"
                placeholder="Ayush Prajapati"
              />
            </div>

            {/* Copyright Notice */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 font-sans mb-1.5">Footer Copyright Text</label>
              <input
                type="text"
                value={form.copyrightText}
                onChange={(e) => handleChange('copyrightText', e.target.value)}
                className="w-full text-xs font-sans px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/50 text-white placeholder-slate-500 focus:border-yellow-400/50 outline-none transition-all"
                placeholder="© 2026 Ayush Prajapati. All rights reserved."
              />
            </div>
          </div>

          {/* Section 2: Public Contact & Inquiries */}
          <div className="glass-card-admin p-6 rounded-2xl border border-white/10 bg-zinc-950/60 backdrop-blur-md space-y-5">
            <div className="border-b border-white/5 pb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white font-sans flex items-center gap-2">
                  <i className="fa-solid fa-address-card text-yellow-400 text-xs" />
                  Public Inquiries & Contact Form Notice
                </h3>
                <p className="text-xs text-slate-400 font-sans leading-relaxed mt-0.5">
                  Optional notice shown above the contact form. Email &amp; phone are managed in About, Contact &amp; Resume.
                </p>
              </div>
              {onSelectTab && (
                <button
                  type="button"
                  onClick={() => onSelectTab('profile')}
                  className="text-xs font-sans font-semibold text-yellow-400 hover:text-yellow-300 px-3 py-1.5 rounded-lg border border-yellow-400/30 bg-yellow-400/10 hover:bg-yellow-400/15 transition-colors flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                  Edit Email &amp; Phone in About, Contact &amp; Resume
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/40">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">Active Public Email</span>
                <span className="text-xs text-white font-mono mt-0.5 block truncate">{currentProfile.email || currentSettings.contactEmail || 'Not configured'}</span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/40">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">Active Public Phone</span>
                <span className="text-xs text-white font-mono mt-0.5 block truncate">{currentProfile.phone || currentSettings.contactPhone || 'Not configured'}</span>
              </div>
            </div>

            {/* Contact Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 font-sans mb-1.5">
                Public Contact Form Note / Submission Policy
              </label>
              <textarea
                rows={3}
                value={form.contactNote}
                onChange={(e) => handleChange('contactNote', e.target.value)}
                className="w-full text-xs font-sans px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/50 text-white placeholder-slate-500 focus:border-yellow-400/50 outline-none resize-none transition-all leading-relaxed"
                placeholder="Important notice displayed to visitors before sending inquiries..."
                maxLength={600}
              />
              <p className="text-[11px] text-slate-400 mt-1 font-sans leading-relaxed">
                Leave blank to keep the contact form clean, or add a brief note shown above the form.
              </p>
            </div>
          </div>

          {/* Section 3: Maintenance Mode Configuration */}
          <div className="glass-card-admin p-6 rounded-2xl border border-white/10 bg-zinc-950/60 backdrop-blur-md space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white font-sans flex items-center gap-2">
                  <i className="fa-solid fa-triangle-exclamation text-amber-400 text-xs" />
                  Scheduled Maintenance Mode
                </h3>
                <p className="text-xs text-slate-400 font-sans leading-relaxed mt-0.5">
                  Shows a maintenance notice banner across public pages while keeping admin access active.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.maintenanceMode}
                onClick={() => handleChange('maintenanceMode', !form.maintenanceMode)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                  form.maintenanceMode ? 'bg-amber-400' : 'bg-zinc-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out ${
                    form.maintenanceMode ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {form.maintenanceMode && (
              <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200 font-sans space-y-1">
                <div className="font-bold flex items-center gap-2 font-sans">
                  <i className="fa-solid fa-bell text-amber-400" />
                  Maintenance Mode is Currently Active
                </div>
                <div className="text-[11px] text-amber-200/80 leading-relaxed font-sans">
                  Visitors on public pages will see a maintenance notice banner. Admin login and editing remain available.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Settings Summary (5 cols) */}
        <div className="xl:col-span-5 space-y-6 xl:sticky xl:top-6">
          <div className="glass-card-admin p-6 rounded-2xl border border-white/10 bg-zinc-950/70 backdrop-blur-md space-y-5">
            <div className="border-b border-white/5 pb-3">
              <h3 className="text-sm font-semibold text-white font-sans flex items-center gap-2">
                <i className="fa-solid fa-circle-info text-yellow-400" />
                Live Site Summary
              </h3>
              <p className="text-xs text-slate-400 font-sans leading-relaxed mt-0.5">
                Current public website settings and availability status.
              </p>
            </div>

            {/* Summary Preview */}
            <div className="p-4 rounded-xl border border-white/10 bg-black/60 space-y-2 text-xs font-mono">
              <div className="text-slate-400 text-[10px] uppercase">Active Settings</div>
              <div className="text-white truncate">Title: <span className="text-yellow-300">{form.siteTitle}</span></div>
              <div className="text-white truncate">Brand: <span className="text-yellow-300">{form.siteName}</span></div>
              <div className="text-white truncate">Contact: <span className="text-yellow-300">{currentProfile.email || currentSettings.contactEmail || 'Not configured'}</span></div>
              <div className="text-white">
                Status:{' '}
                <span className={form.maintenanceMode ? 'text-amber-400 font-bold' : 'text-emerald-400'}>
                  {form.maintenanceMode ? 'Maintenance Active' : 'Normal Public Access'}
                </span>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="w-full py-2.5 px-4 rounded-xl font-sans font-semibold text-xs text-black bg-yellow-400 hover:bg-yellow-300 transition-all flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/10 disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-check" />
                    <span>Save Site Settings</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AdminSiteSettings;
