import React, { useState, useRef, useEffect } from 'react';
import { uploadResumeFile, adminAiAssist } from '../../../services/api';
import { playTick } from '../../../utils/audio';
import {
  DEFAULT_CONTACT_REACH_BADGE,
  DEFAULT_CONTACT_REACH_DESC
} from '../../../utils/editorialText';

const CONTACT_AVAILABILITY_PRESETS = [
  {
    label: 'Open to Work',
    badge: DEFAULT_CONTACT_REACH_BADGE,
    desc: DEFAULT_CONTACT_REACH_DESC
  },
  {
    label: 'ML & AI Internships',
    badge: 'Open to ML Internships',
    desc: 'Actively seeking Machine Learning, AI Engineering, and Full-Stack SDE internship opportunities. Typical turnaround within 24 hours:'
  },
  {
    label: 'SDE & Full-Stack Roles',
    badge: 'Open to SDE Roles',
    desc: 'Available for Full-Stack MERN Developer & Software Engineering roles and internships. Typical turnaround within 24 hours:'
  },
  {
    label: 'Freelance & Consulting',
    badge: 'Available for Freelance',
    desc: 'Available for freelance web engineering, custom MERN products, and technical consulting. Typical turnaround within 24 hours:'
  }
];

function buildProfileForm(p = {}, ui = {}) {
  return {
    displayName: p.displayName || p.name || '',
    monogram: p.monogram || '',
    email: p.email || '',
    phone: p.phone || '',
    location: p.location || p.education?.location || '',
    contactReachBadge: ui.contactReachBadge || DEFAULT_CONTACT_REACH_BADGE,
    contactReachDesc: ui.contactReachDesc || DEFAULT_CONTACT_REACH_DESC,
    github: p.socialLinks?.github || '',
    linkedin: p.socialLinks?.linkedin || '',
    instagram: p.socialLinks?.instagram || '',
    degree: p.education?.degree || '',
    college: p.education?.college || '',
    cgpa: p.education?.cgpa || '',
    schoolXII: p.education?.schoolXII || '',
    schoolScore: p.education?.schoolScore || '',
    schoolBoard: p.education?.schoolBoard || ''
  };
}

export function AdminProfile({
  appState,
  updateAppState,
  session,
  showToast,
  onSelectTab
}) {
  const p = appState.profile || {};
  const ui = appState.uiLabels || {};
  const [polishingBioIdx, setPolishingBioIdx] = useState(null);

  const [profileForm, setProfileForm] = useState(() => buildProfileForm(p, ui));

  const [aboutBioList, setAboutBioList] = useState(
    Array.isArray(p.aboutBio) && p.aboutBio.length > 0
      ? p.aboutBio
      : [
          'I am a third-year B.Tech Computer Science student at SISTec, Bhopal, focused on building full-stack web applications with the MERN stack.',
          'Alongside developing full-stack interfaces and REST APIs, I actively practice Data Structures and Algorithms in C, Java, and Python.'
        ]
  );
  const [newBioParagraph, setNewBioParagraph] = useState('');

  const [resumeLoading, setResumeLoading] = useState(false);
  const [directResumeUrl, setDirectResumeUrl] = useState(p.resumeUrl || '');
  const [uploadedResumeName, setUploadedResumeName] = useState(
    p.resumeUrl ? p.resumeUrl.split('/').pop()?.split('?')[0] || 'resume.pdf' : ''
  );
  const [uploadedResumeSize, setUploadedResumeSize] = useState(
    p.resumeUrl ? (p.resumeUrl.startsWith('http') ? 'Cloud Hosted PDF' : 'Server Hosted PDF') : ''
  );
  const [isDraggingResume, setIsDraggingResume] = useState(false);

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef(null);

  const markDirty = () => {
    if (!isDirty) setIsDirty(true);
  };

  useEffect(() => {
    if (isDirty || isSaving || !appState.profile) return;
    setProfileForm(buildProfileForm(appState.profile, appState.uiLabels || {}));
    if (Array.isArray(appState.profile.aboutBio) && appState.profile.aboutBio.length > 0) {
      setAboutBioList(appState.profile.aboutBio);
    }
    if (appState.profile.resumeUrl) {
      setDirectResumeUrl(appState.profile.resumeUrl);
      setUploadedResumeName(appState.profile.resumeUrl.split('/').pop()?.split('?')[0] || 'resume.pdf');
    }
  }, [appState.profile, appState.uiLabels, isDirty, isSaving]);

  const handlePreviewResume = (url) => {
    if (!url) {
      showToast('No resume file URL available.', 'fa-triangle-exclamation');
      return;
    }
    playTick();
    if (url.startsWith('data:')) {
      try {
        const parts = url.split(';base64,');
        const contentType = parts[0].split(':')[1] || 'application/pdf';
        const raw = window.atob(parts[1]);
        const uInt8Array = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; ++i) {
          uInt8Array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([uInt8Array], { type: contentType });
        const blobUrl = URL.createObjectURL(blob);
        window.open(blobUrl, '_blank');
        return;
      } catch (_err) {
        showToast('Error opening resume preview.');
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Please upload an official PDF document.', 'fa-triangle-exclamation');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Resume PDF must be 5MB or smaller.', 'fa-triangle-exclamation');
      return;
    }

    const sizeInMB = (file.size / (1024 * 1024)).toFixed(2);
    setUploadedResumeName(file.name);
    setUploadedResumeSize(`${sizeInMB} MB`);
    markDirty();

    setResumeLoading(true);
    showToast('Uploading resume file...');
    try {
      const res = await uploadResumeFile(file, { role: 'resume', alt: 'Official Resume PDF' });
      const targetUrl = res?.fileUrl || res?.url;
      if (targetUrl) {
        setDirectResumeUrl(targetUrl);
        const saveRes = await updateAppState((prev) => {
          const prevResumes = Array.isArray(prev.resumes) ? prev.resumes : [];
          const cleanName = targetUrl.split('/').pop()?.split('?')[0] || file.name || 'Ayush_Prajapati_Resume.pdf';
          const hasActive = prevResumes.some((r) => r.isActive);
          const nextResumes = prevResumes.length > 0
            ? prevResumes.map((r, idx) =>
                (r.isActive || (!hasActive && idx === 0))
                  ? { ...r, fileUrl: targetUrl, fileName: cleanName, isActive: true, uploadedAt: new Date().toISOString() }
                  : r
              )
            : [{ id: `res-${Date.now()}`, versionLabel: 'Primary Resume', fileName: cleanName, fileUrl: targetUrl, isActive: true, uploadedAt: new Date().toISOString() }];
          return {
            ...prev,
            profile: { ...prev.profile, resumeUrl: targetUrl },
            resumes: nextResumes
          };
        }, session?.csrfToken || session?.token);
        if (saveRes?.ok) {
          setIsDirty(false);
          if (res?.cloudinaryDeliveryBlocked) {
            showToast('Saved locally (/uploads). Enable "Allow delivery of PDF and ZIP files" in Cloudinary Security to use CDN URL.', 'fa-circle-info');
          } else if (res?.storage === 'cloudinary') {
            showToast('Resume uploaded to Cloudinary & synchronized!', 'fa-circle-check');
          } else {
            showToast('Resume uploaded and synchronized!', 'fa-circle-check');
          }
        }
      } else {
        showToast('Resume loaded locally. Click Save to persist.', 'fa-check');
      }
    } catch (_err) {
      showToast('Upload error. You can still paste a direct cloud link.');
    } finally {
      setResumeLoading(false);
    }
  };

  const handleResumeDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingResume(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handleAddBio = () => {
    const text = newBioParagraph.trim();
    if (!text) {
      showToast('Please write something before adding a paragraph.', 'fa-triangle-exclamation');
      return;
    }
    playTick();
    setAboutBioList([...aboutBioList, text]);
    setNewBioParagraph('');
    markDirty();
    showToast('Biography paragraph added to draft.', 'fa-circle-plus');
  };

  const handleRemoveBio = (idx) => {
    playTick();
    setAboutBioList(aboutBioList.filter((_, i) => i !== idx));
    markDirty();
    showToast('Paragraph removed.', 'fa-trash');
  };

  const handleMoveBio = (idx, dir) => {
    playTick();
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= aboutBioList.length) return;
    const copy = [...aboutBioList];
    const item = copy[idx];
    copy[idx] = copy[targetIdx];
    copy[targetIdx] = item;
    setAboutBioList(copy);
    markDirty();
  };

  const handleSaveProfile = async (e) => {
    e?.preventDefault();
    playTick();

    // Validate required fields
    if (!profileForm.displayName.trim() || !profileForm.email.trim() || !profileForm.phone.trim() || !profileForm.location.trim()) {
      showToast('Please fill all required (*) personal fields.', 'fa-triangle-exclamation');
      return;
    }

    setIsSaving(true);
    try {
      const saveRes = await updateAppState((prev) => {
        const finalResumeUrl = directResumeUrl.trim() || prev.profile?.resumeUrl;
        const prevResumes = Array.isArray(prev.resumes) ? prev.resumes : [];
        const cleanName = finalResumeUrl
          ? (finalResumeUrl.split('/').pop()?.split('?')[0] || 'Ayush_Prajapati_Resume.pdf')
          : 'Ayush_Prajapati_Resume.pdf';
        const hasActive = prevResumes.some((r) => r.isActive);
        const nextResumes = finalResumeUrl
          ? (prevResumes.length > 0
              ? prevResumes.map((r, idx) =>
                  (r.isActive || (!hasActive && idx === 0))
                    ? { ...r, fileUrl: finalResumeUrl, fileName: cleanName, isActive: true, uploadedAt: new Date().toISOString() }
                    : r
                )
              : [{ id: `res-${Date.now()}`, versionLabel: 'Primary Resume', fileName: cleanName, fileUrl: finalResumeUrl, isActive: true, uploadedAt: new Date().toISOString() }])
          : prevResumes;
        const nextDisplayName = profileForm.displayName.replace(/\s+/g, ' ').trim();
        const prevProfile = prev.profile || {};
        const prevNames = new Set(
          [prevProfile.displayName, prevProfile.name, 'Ayush Prajapati']
            .filter((v) => typeof v === 'string' && v.trim())
            .map((v) => v.trim().toLowerCase())
        );
        const {
          footerTagline: _removedFooterTagline,
          headerSubtitle: _removedHeaderSubtitle,
          heroDescription: _removedHeroDescription,
          ...restPrevProfile
        } = prevProfile;
        const { stage: _removedStage, ...restPrevEducation } = prevProfile.education || {};

        const nextSettings = {
          ...(prev.settings || {}),
          contactEmail: profileForm.email.trim(),
          contactPhone: profileForm.phone.trim()
        };
        const currentSiteName = (nextSettings.siteName || '').trim();
        if (!currentSiteName || prevNames.has(currentSiteName.toLowerCase())) {
          nextSettings.siteName = nextDisplayName;
        }
        const currentCopyright = (nextSettings.copyrightText || '').trim();
        const copyrightMatch = currentCopyright.match(/^©\s*(\d{4})\s+(.+?)\.\s*All rights reserved\.$/i);
        if (copyrightMatch && prevNames.has(copyrightMatch[2].trim().toLowerCase())) {
          nextSettings.copyrightText = `© ${copyrightMatch[1]} ${nextDisplayName}. All rights reserved.`;
        }

        const nextReachBadge = profileForm.contactReachBadge.trim() || DEFAULT_CONTACT_REACH_BADGE;
        const nextReachDesc = profileForm.contactReachDesc.trim() || DEFAULT_CONTACT_REACH_DESC;

        return {
          ...prev,
          resumes: nextResumes,
          settings: nextSettings,
          uiLabels: {
            ...(prev.uiLabels || {}),
            contactReachBadge: nextReachBadge,
            contactReachDesc: nextReachDesc,
            homeBannerHeading: nextReachDesc
          },
          profile: {
            ...restPrevProfile,
            name: nextDisplayName,
            displayName: nextDisplayName,
            monogram: (profileForm.monogram.trim() || 'AP').toUpperCase(),
            email: profileForm.email.trim(),
            phone: profileForm.phone.trim(),
            location: profileForm.location.trim(),
            resumeUrl: finalResumeUrl,
            socialLinks: {
              ...prevProfile.socialLinks,
              github: profileForm.github.trim(),
              linkedin: profileForm.linkedin.trim(),
              instagram: profileForm.instagram.trim()
            },
            education: {
              ...restPrevEducation,
              degree: profileForm.degree.trim(),
              college: profileForm.college.trim(),
              cgpa: profileForm.cgpa.trim(),
              schoolXII: profileForm.schoolXII.trim(),
              schoolScore: profileForm.schoolScore.trim(),
              schoolBoard: profileForm.schoolBoard.trim()
            },
            aboutBio: aboutBioList
          }
        };
      }, session?.csrfToken || session?.token);

      if (saveRes?.ok) {
        setIsDirty(false);
        showToast('About, contact & resume changes persisted permanently!', 'fa-circle-check');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="admin-profile-page space-y-6 animate-in fade-in duration-300">
      {/* Top Action Banner — consistent with all other admin tabs */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">About, Contact &amp; Resume</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage your display name, contact details, academic background, bio, and official resume.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-mono text-xs px-3 py-1.5 rounded-xl border border-white/10 bg-black/40">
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
          {directResumeUrl && (
            <button
              type="button"
              onClick={() => handlePreviewResume(directResumeUrl)}
              className="flex items-center gap-1.5 font-mono text-xs px-3.5 py-1.5 rounded-xl border border-white/10 bg-black/30 text-yellow-300 hover:bg-yellow-500/10 hover:border-yellow-400/30 transition-all"
            >
              <i className="fa-solid fa-file-pdf text-red-400" />
              <span>Preview Resume</span>
            </button>
          )}
        </div>
      </div>


      {/* Main 12-Column Layout Grid (Matching reference deepseek_html_20261022_d14817.html) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* =========================================================================
            LEFT COLUMN (xl:col-span-4): Sticky Live Rendering Simulation Card
            ========================================================================= */}
        <div className="xl:col-span-4 xl:sticky xl:top-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="admin-profile-preview-heading text-xs font-bold text-white flex items-center gap-2 uppercase tracking-wider font-mono">
              <i className="fa-solid fa-mobile-screen text-yellow-400" />
              <span>Live Preview</span>
            </h3>
          </div>

          {/* Live Preview Card */}
          <div className="glass-card-admin rounded-2xl p-6 shadow-2xl relative overflow-hidden border border-white/10 bg-[#0b1120]/80 backdrop-blur-xl">
            {/* Top Accent Glowing Line */}
            <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-[#d4af37] to-transparent opacity-60" />

            {/* Profile Avatar & Name */}
            <div className="flex items-center gap-4 mb-5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#d4af37] to-[#d4af37] flex items-center justify-center text-lg font-bold text-white shadow-lg shadow-cyan-500/20 transition-all">
                {profileForm.monogram || 'AP'}
              </div>
              <div className="overflow-hidden min-w-0">
                <h4 className="text-base font-bold text-white truncate">
                  {profileForm.displayName || 'Display Name'}
                </h4>
              </div>
            </div>

            {/* Contact Stack */}
            <div className="space-y-2.5 text-xs text-slate-300 mb-5">
              <div className="flex items-start gap-2.5 text-slate-400">
                <i className="fa-regular fa-envelope text-yellow-400 w-4 mt-0.5 shrink-0" />
                <span className="break-all">{profileForm.email || 'Not configured'}</span>
              </div>
              <div className="flex items-start gap-2.5 text-slate-400">
                <i className="fa-solid fa-location-dot text-yellow-400 w-4 mt-0.5 shrink-0" />
                <span className="truncate">{profileForm.location || 'Not configured'}</span>
              </div>
              <div className="flex items-start gap-2.5 text-slate-400">
                <i className="fa-solid fa-phone text-yellow-400 w-4 mt-0.5 shrink-0" />
                <span>{profileForm.phone || 'Not configured'}</span>
              </div>
            </div>

            <hr className="border-white/10 my-4" />

            {/* Education Info */}
            <div className="mb-5">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 font-mono">
                Academic Background
              </p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-200 font-semibold truncate">
                  {profileForm.degree || 'B.Tech in Computer Science'}
                </p>
                {profileForm.cgpa && (
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 shrink-0 whitespace-nowrap">
                    {/cgpa/i.test(profileForm.cgpa) ? profileForm.cgpa : `${profileForm.cgpa} CGPA`}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {profileForm.college || 'SISTec, Bhopal'}
              </p>
            </div>

            {/* Social Links with Real Brand Icons */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 font-mono">
                Social Networks
              </p>
              <div className="flex gap-2">
                {/* GitHub */}
                <a
                  href={profileForm.github || '#'}
                  target={profileForm.github ? '_blank' : '_self'}
                  rel="noreferrer"
                  className={`w-9 h-9 flex items-center justify-center rounded-lg border transition-all ${
                    profileForm.github
                      ? 'bg-black/50 border-white/20 text-white hover:bg-black hover:border-white shadow-sm'
                      : 'bg-white/[0.03] border-white/5 text-slate-500 opacity-40 cursor-not-allowed'
                  }`}
                  title={profileForm.github ? 'GitHub Profile' : 'GitHub Not Connected'}
                >
                  <i className="fa-brands fa-github text-base" />
                </a>

                {/* LinkedIn */}
                <a
                  href={profileForm.linkedin || '#'}
                  target={profileForm.linkedin ? '_blank' : '_self'}
                  rel="noreferrer"
                  className={`w-9 h-9 flex items-center justify-center rounded-lg border transition-all ${
                    profileForm.linkedin
                      ? 'bg-[#0077b5]/10 border-[#0077b5]/40 text-[#0077b5] hover:bg-[#0077b5] hover:text-white shadow-sm'
                      : 'bg-white/[0.03] border-white/5 text-slate-500 opacity-40 cursor-not-allowed'
                  }`}
                  title={profileForm.linkedin ? 'LinkedIn Profile' : 'LinkedIn Not Connected'}
                >
                  <i className="fa-brands fa-linkedin-in text-base" />
                </a>

                {/* Instagram */}
                <a
                  href={profileForm.instagram || '#'}
                  target={profileForm.instagram ? '_blank' : '_self'}
                  rel="noreferrer"
                  className={`w-9 h-9 flex items-center justify-center rounded-lg border transition-all ${
                    profileForm.instagram
                      ? 'bg-pink-500/10 border-pink-500/30 text-pink-400 hover:bg-gradient-to-tr hover:from-amber-500 hover:via-pink-500 hover:to-purple-600 hover:text-white shadow-sm'
                      : 'bg-white/[0.03] border-white/5 text-slate-500 opacity-40 cursor-not-allowed'
                  }`}
                  title={profileForm.instagram ? 'Instagram Profile' : 'Instagram Not Connected'}
                >
                  <i className="fa-brands fa-instagram text-base" />
                </a>
              </div>
            </div>

            <hr className="border-white/10 my-4" />

            {/* Direct Reach Card Preview */}
            <div className="rounded-xl border border-white/10 bg-black/45 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold text-white flex items-center gap-1.5 font-mono uppercase shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  DIRECT REACH &amp; PROFILES
                </span>
                <span className="text-[9px] font-mono font-bold uppercase text-emerald-400">
                  {profileForm.contactReachBadge || DEFAULT_CONTACT_REACH_BADGE}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-3">
                {profileForm.contactReachDesc || DEFAULT_CONTACT_REACH_DESC}
              </p>
            </div>
          </div>

          <p className="text-[10px] text-center text-slate-500 flex items-center justify-center gap-1.5 font-mono">
            <i className="fa-solid fa-circle-info text-yellow-400/80" />
            <span>Updates dynamically as you edit the settings below.</span>
          </p>
        </div>

        {/* =========================================================================
            RIGHT COLUMN (xl:col-span-8): Dedicated Scrollable Form Panel with Docked Action Bar
            ========================================================================= */}
        <div className="xl:col-span-8 flex flex-col xl:h-[calc(100vh-250px)] min-h-[500px]">
          {/* Scrollable Form Cards Area */}
          <div className="flex-1 xl:overflow-y-auto space-y-6 xl:pr-3 custom-admin-scrollbar pb-6 min-h-0">
            {/* 1. RESUME / CV DOCUMENT UPLOADER */}
            <div className="glass-card-admin p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-3 border-b border-white/10 pb-4">
              <div className="w-10 h-10 rounded-xl bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center text-yellow-400 text-base">
                <i className="fa-solid fa-file-pdf" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Resume / CV Document</h3>
                <p className="text-xs text-slate-400">
                  Upload your official PDF resume for public recruiters. Max size 5MB.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              {/* Drag & Drop Box */}
              <div>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingResume(true);
                  }}
                  onDragLeave={() => setIsDraggingResume(false)}
                  onDrop={handleResumeDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all cursor-pointer h-[110px] text-center ${
                    isDraggingResume
                      ? 'border-yellow-400 bg-yellow-500/15 shadow-lg shadow-cyan-400/20'
                      : 'border-white/15 bg-black/40 hover:border-yellow-400/60 hover:bg-black/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={resumeLoading}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileUpload(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />

                  {resumeLoading ? (
                    <div className="flex flex-col items-center gap-1.5 text-yellow-400 font-mono text-xs">
                      <i className="fa-solid fa-circle-notch fa-spin text-lg" />
                      <span>Uploading PDF...</span>
                    </div>
                  ) : directResumeUrl ? (
                    <div className="flex flex-col items-center gap-1 w-full px-2">
                      <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                        <i className="fa-solid fa-circle-check text-sm" />
                        <span className="truncate max-w-[200px]">{uploadedResumeName || 'resume.pdf'}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">{uploadedResumeSize || 'Ready for download'}</span>
                      <span className="text-[10px] text-yellow-400 hover:underline mt-0.5">Click to replace file</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      <i className="fa-solid fa-cloud-arrow-up text-xl text-yellow-400" />
                      <p className="text-xs font-semibold text-white">Click or drag PDF to upload</p>
                      <p className="text-[10px] font-mono text-slate-400">PDF up to 5MB</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Direct Link Input */}
              <div className="space-y-1.5">
                <label className="block font-mono text-xs text-slate-300 font-semibold">
                  Or Direct Cloud Resume Link
                </label>
                <div className="relative">
                  <i className="fa-solid fa-link absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
                  <input
                    type="url"
                    value={directResumeUrl}
                    onChange={(e) => {
                      setDirectResumeUrl(e.target.value);
                      markDirty();
                    }}
                    placeholder="https://drive.google.com/... or https://.../resume.pdf"
                    className="w-full rounded-xl border border-white/15 bg-black/40 pl-9 pr-3.5 py-3 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  />
                </div>
                <p className="text-[10px] text-slate-400 font-mono">
                  Used by the navbar "Resume" button and Hire/Connect section.
                </p>
              </div>
            </div>
          </div>

          {/* 2. PERSONAL & CONTACT DETAILS */}
          <div className="glass-card-admin p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4">
              <i className="fa-solid fa-user text-yellow-400 text-sm" />
              <h3 className="text-base font-bold text-white">Personal Details</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Display Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.displayName}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, displayName: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="Ayush Prajapati"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Monogram Initials <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={profileForm.monogram}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, monogram: e.target.value.toUpperCase() });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all uppercase font-mono font-bold"
                  placeholder="AP"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Email Address <span className="text-red-400">*</span>
                </label>
                <input
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, email: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="ayushprajapati9669@gmail.com"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Phone Number <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, phone: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="(+91) 9669802554"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Current Location <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.location}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, location: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="Bhopal, MP, India"
                />
              </div>
            </div>

            {onSelectTab && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-white/10 bg-black/40">
                <span className="text-xs text-slate-300 font-sans">
                  Homepage Hero Headline, Status Badge, CTA Buttons &amp; Portrait Photo are managed in <strong className="text-white">Home Hero &amp; Portrait</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playTick();
                    onSelectTab('media');
                  }}
                  className="text-xs font-mono font-semibold text-yellow-400 hover:text-yellow-300"
                >
                  Edit Hero Section &rarr;
                </button>
              </div>
            )}
          </div>

          {/* 3. ACADEMIC BACKGROUND */}
          <div className="glass-card-admin p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4">
              <i className="fa-solid fa-graduation-cap text-yellow-400 text-sm" />
              <h3 className="text-base font-bold text-white">Academic Background</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Degree Program <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.degree}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, degree: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="B.Tech in Computer Science"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  College / Institute <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.college}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, college: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="SISTec, Bhopal"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Current CGPA <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileForm.cgpa}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, cgpa: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all font-mono font-bold placeholder-slate-500"
                  placeholder="e.g. CGPA: 8.12 | (2026)"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Class XII School / Stream
                </label>
                <input
                  type="text"
                  value={profileForm.schoolXII}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, schoolXII: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="Higher Secondary (Class XII)"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Class XII Score / Percentage
                </label>
                <input
                  type="text"
                  value={profileForm.schoolScore}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, schoolScore: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="83.5%"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1">
                  Class XII Board
                </label>
                <input
                  type="text"
                  value={profileForm.schoolBoard}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, schoolBoard: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="MPBSE"
                />
              </div>
            </div>
          </div>

          {/* 4. SOCIAL NETWORKS */}
          <div className="glass-card-admin p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4">
              <i className="fa-solid fa-link text-yellow-400 text-sm" />
              <h3 className="text-base font-bold text-white">Social & Profile Networks</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1.5 flex items-center gap-1.5">
                  <i className="fa-brands fa-github text-slate-300" />
                  <span>GitHub Profile</span>
                </label>
                <input
                  type="url"
                  value={profileForm.github}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, github: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="https://github.com/ayushprajapati9669-dev"
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1.5 flex items-center gap-1.5">
                  <i className="fa-brands fa-linkedin-in text-[#0077b5]" />
                  <span>LinkedIn Profile</span>
                </label>
                <input
                  type="url"
                  value={profileForm.linkedin}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, linkedin: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="https://linkedin.com/in/ayush..."
                />
              </div>

              <div>
                <label className="block font-mono text-xs text-slate-300 font-semibold mb-1.5 flex items-center gap-1.5">
                  <i className="fa-brands fa-instagram text-pink-400" />
                  <span>Instagram Profile</span>
                </label>
                <input
                  type="url"
                  value={profileForm.instagram}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, instagram: e.target.value });
                    markDirty();
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                  placeholder="https://instagram.com/..."
                />
              </div>
            </div>

            {/* Contact Page: Direct Reach Availability Status & Preset Chips */}
            <div className="border-t border-white/10 pt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Home CTA &amp; Contact Direct Reach Status</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Update the status badge &amp; roles message synced across the Contact Direct Reach card and the Home availability CTA banner.
                  </p>
                </div>
              </div>

              {/* Quick Preset Chips */}
              <div>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                  Quick Status Presets
                </span>
                <div className="flex flex-wrap gap-2">
                  {CONTACT_AVAILABILITY_PRESETS.map((preset) => {
                    const isActive =
                      profileForm.contactReachBadge.trim() === preset.badge &&
                      profileForm.contactReachDesc.trim() === preset.desc;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          playTick();
                          setProfileForm((prev) => ({
                            ...prev,
                            contactReachBadge: preset.badge,
                            contactReachDesc: preset.desc
                          }));
                          markDirty();
                        }}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-mono font-semibold border transition-all cursor-pointer ${
                          isActive
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 shadow-sm'
                            : 'border-white/15 bg-black/40 text-slate-300 hover:border-yellow-400/50 hover:text-yellow-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-mono text-xs text-slate-300 font-semibold mb-1.5">
                    Status Badge Pill
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={profileForm.contactReachBadge}
                    onChange={(e) => {
                      setProfileForm({ ...profileForm, contactReachBadge: e.target.value });
                      markDirty();
                    }}
                    aria-label="Contact Availability Status Badge"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-emerald-300 font-mono outline-none focus:border-yellow-400 transition-all placeholder-slate-500"
                    placeholder={DEFAULT_CONTACT_REACH_BADGE}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="flex items-center justify-between font-mono text-xs text-slate-300 font-semibold mb-1.5">
                    <span>Availability &amp; Turnaround Message</span>
                    <span className="text-[10px] text-slate-500 font-normal">
                      {profileForm.contactReachDesc.length}/300
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={profileForm.contactReachDesc}
                    onChange={(e) => {
                      setProfileForm({ ...profileForm, contactReachDesc: e.target.value });
                      markDirty();
                    }}
                    aria-label="Contact Availability Message"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 leading-relaxed resize-y min-h-[68px]"
                    placeholder={DEFAULT_CONTACT_REACH_DESC}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. ABOUT BIOGRAPHY PARAGRAPHS */}
          <div className="glass-card-admin p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-align-left text-yellow-400 text-sm" />
                <h3 className="text-base font-bold text-white">About Biography Paragraphs</h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">Max 300 chars per block</span>
            </div>

            <div className="space-y-3.5">
              {aboutBioList.map((para, idx) => (
                <div key={idx} className="relative group">
                  <textarea
                    rows="3"
                    maxLength={300}
                    value={para}
                    onChange={(e) => {
                      const updated = [...aboutBioList];
                      updated[idx] = e.target.value;
                      setAboutBioList(updated);
                      markDirty();
                    }}
                    className="w-full rounded-xl border border-white/15 bg-black/40 p-3.5 pr-36 pb-7 text-xs text-slate-200 outline-none focus:border-yellow-400 transition-all leading-relaxed resize-none"
                  />
                  <div className="absolute right-3 top-3 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        if (polishingBioIdx !== null) return;
                        playTick();
                        setPolishingBioIdx(idx);
                        try {
                          const res = await adminAiAssist('profile_bio_polish', {
                            text: aboutBioList[idx],
                            tone: 'executive'
                          });
                          if (res?.polishedText) {
                            const updated = [...aboutBioList];
                            updated[idx] = res.polishedText;
                            setAboutBioList(updated);
                            markDirty();
                            showToast(res.source === 'gemini' ? 'Bio polished with Gemini AI!' : 'Bio tightened for readability!', 'success');
                          }
                        } catch (_err) {
                          showToast('Unable to polish bio right now.', 'error');
                        } finally {
                          setPolishingBioIdx(null);
                        }
                      }}
                      disabled={polishingBioIdx !== null}
                      className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 flex items-center justify-center transition-all"
                      title="AI Polish & Tighten (<=300 chars)"
                    >
                      <i className={`fa-solid ${polishingBioIdx === idx ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[11px]`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveBio(idx, -1)}
                      disabled={idx === 0}
                      className="w-7 h-7 rounded-lg bg-black/60 text-slate-400 hover:text-yellow-400 hover:bg-yellow-500/10 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-all"
                      title="Move paragraph up"
                    >
                      <i className="fa-solid fa-chevron-up text-xs" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveBio(idx, 1)}
                      disabled={idx === aboutBioList.length - 1}
                      className="w-7 h-7 rounded-lg bg-black/60 text-slate-400 hover:text-yellow-400 hover:bg-yellow-500/10 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-all"
                      title="Move paragraph down"
                    >
                      <i className="fa-solid fa-chevron-down text-xs" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBio(idx)}
                      className="w-7 h-7 rounded-lg bg-black/60 text-slate-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-all"
                      title="Delete paragraph"
                    >
                      <i className="fa-solid fa-trash-can text-xs" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Add New Paragraph Card */}
              <div className="flex gap-2 items-start pt-1">
                <div className="relative flex-1">
                  <textarea
                    rows="2"
                    maxLength={300}
                    value={newBioParagraph}
                    onChange={(e) => setNewBioParagraph(e.target.value)}
                    placeholder="Write a new paragraph for your About biography..."
                    className="w-full rounded-xl border border-dashed border-white/20 bg-black/30 p-3.5 pr-14 pb-7 text-xs text-slate-300 outline-none focus:border-yellow-400 focus:border-solid transition-all resize-none placeholder-slate-500"
                  />
                  <span className="absolute bottom-2.5 right-3 text-[10px] font-mono text-slate-500">
                    {newBioParagraph.length} / 300
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddBio}
                  className="shrink-0 h-[68px] px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-yellow-500/15 hover:border-yellow-400/40 text-slate-300 hover:text-yellow-300 text-xs font-bold transition-all flex items-center gap-2"
                >
                  <i className="fa-solid fa-plus" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          </div>

          {/* 6. DOCKED ACTION BAR (Fixed at bottom of right panel, never overlaps inputs) */}
          <div className="admin-profile-action-bar shrink-0 px-4 sm:px-5 pt-3 pb-2 border-t border-white/10 bg-[#0a1118]/95 backdrop-blur-md z-20 shadow-[0_-12px_24px_rgba(0,0,0,0.5)]">
            <div className="admin-profile-action-content flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="admin-profile-action-status flex items-center gap-2 text-xs font-mono w-full sm:w-auto min-w-0">
                {isDirty ? (
                  <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 rounded-xl whitespace-nowrap shrink-0">
                    <i className="fa-solid fa-circle-exclamation animate-pulse text-xs" />
                    <span>Unsaved draft changes</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-emerald-400 font-semibold bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-xl whitespace-nowrap shrink-0">
                    <i className="fa-solid fa-circle-check text-xs" />
                    <span>All changes synced &amp; live</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={isSaving}
                className="admin-profile-publish-button w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:from-amber-200 hover:to-yellow-400 text-[#07080a] font-extrabold px-5 py-2.5 rounded-xl shadow-lg shadow-amber-500/25 hover:shadow-amber-400/40 transition-all transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed text-[13px] tracking-wide cursor-pointer whitespace-nowrap shrink-0"
              >
                {isSaving ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin text-sm" />
                    <span>Publishing Changes...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-cloud-arrow-up text-sm" />
                    <span>Publish Profile Changes</span>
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

export default AdminProfile;
