import React, {  useState, useMemo, useRef, useEffect  } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { uploadCertificateFile, adminAiAssist } from '../../../services/api';
import { validateCertificateForm, isValidUrl, isValidAssetUrl } from '../../../utils/validation';
import {
  resolveCertificateMedia,
  isPdfUrl,
  deriveCloudinaryPdfPreviewUrl
} from '../../../utils/certificateMedia';
import { CertificateMediaThumbnail } from '../../../components/ui/CertificateMediaThumbnail';
import { playTick } from '../../../utils/audio';
import { usePortfolio } from '../../../app/providers/ThemeProvider';
import { CertificateQRCodeModal } from '../../../components/ui/CertificateQRCodeModal';
import {
  AdminContextMenu,
  computeContextMenuPosition,
  getButtonMenuCoordinates
} from './AdminContextMenu';

const COMMON_ISSUERS = [
  'Apna College',
  'Meta',
  'Amazon Web Services',
  'NPTEL',
  'Code With Harry',
  'HackerRank',
  'Google',
  'Coursera',
  'freeCodeCamp',
  'Udemy'
];

const COMMON_YEARS = ['2026', '2025', '2024', '2023', '2022'];

const COMMON_CATEGORIES = [
  'Full Stack Development',
  'Cyber Security',
  'Cloud Computing',
  'Artificial Intelligence & ML',
  'Frontend Engineering',
  'Backend & System Design',
  'Data Science & Analytics',
  'DevOps & Infrastructure',
  'NPTEL / Academic'
];

const RECOMMENDED_SKILLS = [
  'React',
  'Node.js',
  'Express',
  'MongoDB',
  'Python',
  'TensorFlow',
  'AWS',
  'Tailwind CSS',
  'Docker',
  'Git',
  'Next.js',
  'TypeScript',
  'REST APIs',
  'GraphQL',
  'Data Science',
  'UI/UX'
];
import { FormErrorMessage } from './common/FormErrorMessage';
import { AdminPageHeaderEditor } from './AdminPageHeaderEditor';
import {
  DEFAULT_CERTIFICATES_EYEBROW,
  DEFAULT_CERTIFICATES_HEADING,
  DEFAULT_CERTIFICATES_DESCRIPTION
} from '../../../utils/editorialText';

export function AdminCertificates({
  appState,
  updateAppState,
  session,
  showToast,
  openConfirmModal
}) {
  const { openCertificateLightbox } = usePortfolio();

  // Wizard Stage State (1 to 4)
  const [currentStep, setCurrentStep] = useState(1);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);

  // Form State
  const [form, setForm] = useState({
    title: '',
    issuer: '',
    issueDate: '',
    category: '',
    featured: false,
    credentialId: '',
    credentialUrl: '',
    status: 'Verified',
    downloadUrl: '',
    skillsCovered: '',
    description: '',
    imageUrl: '',
    fileUrl: '',
    fileType: 'image',
    fileName: ''
  });

  // Skill Tags interactive array state
  const [skillTagInput, setSkillTagInput] = useState('');
  const [errors, setErrors] = useState({});
  const [isUploading, setIsUploading] = useState(false);
  const [scanDataUrl, setScanDataUrl] = useState('');

  // Filter & Search Controls
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIssuer, setSelectedIssuer] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL'); // ALL, Full Stack, AI & ML, etc.
  const [selectedStatus, setSelectedStatus] = useState('ALL'); // ALL, FEATURED, VERIFIED
  const [sortBy, setSortBy] = useState('newest'); // newest, oldest, title-asc, issuer-asc

  // Multi-select & Batch Actions State
  const [selectedCertIds, setSelectedCertIds] = useState([]);

  // Drag-and-drop Reorder State
  const [draggedCertIndex, setDraggedCertIndex] = useState(null);
  const [dragOverCertIndex, setDragOverCertIndex] = useState(null);

  // Drag & drop file upload state (Step 4)
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isExtractingAi, setIsExtractingAi] = useState(false);

  // Active selection, Inline Editing & Context Menu
  const [activeCardId, setActiveCardId] = useState(null);
  const [inlineEditId, setInlineEditId] = useState(null);
  const [inlineForm, setInlineForm] = useState({
    title: '',
    issuer: '',
    issueDate: '2025',
    category: 'Full Stack Development',
    status: 'Verified',
    featured: false,
    credentialId: '',
    credentialUrl: '',
    skillsCovered: ''
  });
  const [contextMenu, setContextMenu] = useState({
    visible: false,
    x: 0,
    y: 0,
    certId: null
  });

  const handleAiExtractCertificate = async () => {
    if (isExtractingAi) return;
    const inlineScanData =
      scanDataUrl ||
      ((form.fileUrl || '').startsWith('data:') ? form.fileUrl : '') ||
      ((form.imageUrl || '').startsWith('data:image/') ? form.imageUrl : '');
    if (!form.title?.trim() && !inlineScanData) {
      showToast('Enter a Certificate Title or upload a Certificate Image/PDF first.', 'fa-info');
      return;
    }
    playTick();
    setIsExtractingAi(true);
    try {
      const res = await adminAiAssist('certificate_extract', {
        title: form.title,
        issuer: form.issuer,
        issueDate: form.issueDate,
        credentialId: form.credentialId,
        imageDataUrl: inlineScanData
      });
      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : (res.title || prev.title),
        issuer: prev.issuer.trim() ? prev.issuer : (res.issuer || prev.issuer),
        category: prev.category.trim() ? prev.category : (res.category || prev.category),
        issueDate: prev.issueDate.trim() ? prev.issueDate : (res.issueDate || prev.issueDate),
        credentialId: prev.credentialId.trim() ? prev.credentialId : (res.credentialId || prev.credentialId),
        skillsCovered: res.skills || prev.skillsCovered,
        badgeText: prev.badgeText?.trim() ? prev.badgeText : (res.badgeText || prev.badgeText),
        description: res.description || prev.description
      }));
      showToast(
        res?.source === 'gemini' ? 'Extracted skills & curriculum with Gemini AI!' : 'Skills & curriculum auto-filled!',
        'fa-wand-magic-sparkles'
      );
    } catch (_err) {
      showToast('Unable to analyze credential right now.', 'fa-triangle-exclamation');
    } finally {
      setIsExtractingAi(false);
    }
  };

  // QR Code Modal State
  const [qrModalCert, setQrModalCert] = useState(null);

  // 3D Tilt Card Ref for Step 4 Preview
  const previewCardRef = useRef(null);
  const formTopRef = useRef(null);
  const imageFileInputRef = useRef(null);
  const coverFileInputRef = useRef(null);
  const uploadGenRef = useRef(0);

  const certificates = appState.certificates || [];

  // Parse skill tags from form.skillsCovered
  const currentSkillTags = useMemo(() => {
    if (!form.skillsCovered) return [];
    return form.skillsCovered
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [form.skillsCovered]);

  // Sync skill tags back to comma-separated string
  const updateSkillTags = (newTags) => {
    setForm((prev) => ({
      ...prev,
      skillsCovered: newTags.join(', ')
    }));
  };

  const handleAddSkillTag = (skillToAdd) => {
    const clean = (skillToAdd || skillTagInput).trim();
    if (!clean) return;
    playTick();
    if (!currentSkillTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      updateSkillTags([...currentSkillTags, clean]);
    }
    setSkillTagInput('');
  };

  const handleRemoveSkillTag = (tagToRemove) => {
    playTick();
    updateSkillTags(currentSkillTags.filter((t) => t !== tagToRemove));
  };

  const handleToggleRecommendedSkill = (skill) => {
    playTick();
    if (currentSkillTags.some((t) => t.toLowerCase() === skill.toLowerCase())) {
      handleRemoveSkillTag(skill);
    } else {
      handleAddSkillTag(skill);
    }
  };

  // Helper to auto-generate a credential ID
  const handleAutoGenerateId = () => {
    playTick();
    const prefix = form.issuer
      ? form.issuer.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase()
      : 'CERT';
    const year = form.issueDate || '2025';
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    setForm((prev) => ({
      ...prev,
      credentialId: `${prefix}-${year}-${rand}`
    }));
    showToast('Generated credential ID identifier.');
  };

  // Stage Step Validation
  const validateStep = (stepNumber) => {
    const errs = {};
    if (stepNumber === 1) {
      if (!form.title || form.title.trim().length < 3) {
        errs.title = 'Certificate title is required (minimum 3 characters).';
      }
      if (!form.category || !form.category.trim()) {
        errs.category = 'Category / Domain is required.';
      }
      if (!form.issuer || !form.issuer.trim()) {
        errs.issuer = 'Issuing organization is required.';
      }
      if (!form.issueDate || !form.issueDate.trim()) {
        errs.issueDate = 'Issue year or date is required.';
      }
    } else if (stepNumber === 2) {
      if (form.credentialUrl && !isValidUrl(form.credentialUrl)) {
        errs.credentialUrl = 'Verification URL must begin with https:// or http://';
      }
      if (form.downloadUrl && !isValidAssetUrl(form.downloadUrl)) {
        errs.downloadUrl = 'Download URL must be a valid https://, http://, or uploaded asset path.';
      }
    } else if (stepNumber === 4) {
      const mediaCheck = resolveCertificateMedia(form);
      if (!mediaCheck.hasMedia) {
        errs.imageUrl = 'Please upload a certificate image or PDF document, or provide a valid URL.';
      }
    }

    setErrors((prev) => ({ ...prev, ...errs }));
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = () => {
    playTick();
    if (validateStep(currentStep)) {
      setErrors({});
      setCurrentStep((prev) => Math.min(4, prev + 1));
    } else {
      showToast('Please resolve the highlighted step requirements.', 'fa-triangle-exclamation');
    }
  };

  const handlePrevStep = () => {
    playTick();
    setErrors({});
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleJumpToStep = (targetStep) => {
    playTick();
    if (targetStep < currentStep) {
      setErrors({});
      setCurrentStep(targetStep);
      return;
    }
    // If moving forward, validate current step first
    if (validateStep(currentStep)) {
      setErrors({});
      setCurrentStep(targetStep);
    } else {
      showToast('Please complete the current step requirements first.');
    }
  };

  // Open Form for New Certificate
  const handleOpenCreateForm = () => {
    playTick();
    setEditingId(null);
    setScanDataUrl('');
    setForm({
      title: '',
      issuer: '',
      issueDate: '',
      category: '',
      featured: false,
      credentialId: '',
      credentialUrl: '',
      status: 'Verified',
      downloadUrl: '',
      skillsCovered: '',
      description: '',
      imageUrl: '',
      fileUrl: '',
      fileType: 'image',
      fileName: ''
    });
    setErrors({});
    setCurrentStep(1);
    setIsFormOpen(true);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Open Form for Editing
  const handleEdit = (cert) => {
    playTick();
    const media = resolveCertificateMedia(cert);
    setEditingId(cert.id);
    setScanDataUrl('');
    setForm({
      title: cert.title || '',
      issuer: cert.issuer || '',
      issueDate: cert.issueDate || cert.year || '2025',
      category: cert.category || 'Full Stack Development',
      featured: Boolean(cert.featured),
      credentialId: cert.credentialId || '',
      credentialUrl: cert.credentialUrl || '',
      status: cert.status || 'Verified',
      downloadUrl: media.downloadUrl || cert.downloadUrl || '',
      skillsCovered: cert.skillsCovered || '',
      description: cert.description || '',
      imageUrl: media.previewImageUrl || '',
      fileUrl: media.pdfUrl || '',
      fileType: media.isPdf ? 'pdf' : 'image',
      fileName: media.isPdf ? (cert.fileName || media.fileName) : ''
    });
    setErrors({});
    setCurrentStep(1);
    setIsFormOpen(true);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Duplicate Certificate as New Template
  const handleDuplicate = (cert) => {
    playTick();
    const media = resolveCertificateMedia(cert);
    setEditingId(null);
    setScanDataUrl('');
    setForm({
      title: `${cert.title} (Copy)`,
      issuer: cert.issuer || '',
      issueDate: cert.issueDate || '2025',
      category: cert.category || 'Full Stack Development',
      featured: false,
      credentialId: '',
      credentialUrl: cert.credentialUrl || '',
      status: cert.status || 'Verified',
      downloadUrl: media.downloadUrl || cert.downloadUrl || '',
      skillsCovered: cert.skillsCovered || '',
      description: cert.description || '',
      imageUrl: media.previewImageUrl || '',
      fileUrl: media.pdfUrl || '',
      fileType: media.isPdf ? 'pdf' : 'image',
      fileName: media.isPdf ? (cert.fileName || media.fileName) : ''
    });
    setErrors({});
    setCurrentStep(1);
    setIsFormOpen(true);
    showToast(`Cloned template from "${cert.title}".`);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Instant Toggle Featured Star
  const handleToggleFeatured = (cert) => {
    playTick();
    const updatedStatus = !cert.featured;
    updateAppState(
      (prev) => ({
        ...prev,
        certificates: (prev.certificates || []).map((c) =>
          c.id === cert.id ? { ...c, featured: updatedStatus } : c
        )
      }),
      session?.csrfToken || session?.token
    );
    showToast(
      updatedStatus
        ? `★ "${cert.title}" marked as Featured Flagship.`
        : `Unmarked "${cert.title}" as featured.`
    );
  };

  // Cancel Edit / Reset Form
  const handleCancelEdit = () => {
    playTick();
    setEditingId(null);
    setIsFormOpen(false);
    setScanDataUrl('');
    setForm({
      title: '',
      issuer: '',
      issueDate: '',
      category: '',
      featured: false,
      credentialId: '',
      credentialUrl: '',
      status: 'Verified',
      downloadUrl: '',
      skillsCovered: '',
      description: '',
      imageUrl: '',
      fileUrl: '',
      fileType: 'image',
      fileName: ''
    });
    setErrors({});
    setCurrentStep(1);
  };

  // Delete Certificate
  const handleDelete = (cert) => {
    playTick();
    openConfirmModal(
      'Delete Certificate',
      `Are you sure you want to permanently delete "${cert.title}"? This cannot be undone.`,
      async () => {
        const res = await updateAppState(
          (prev) => ({
            ...prev,
            certificates: (prev.certificates || []).filter((c) => c.id !== cert.id)
          }),
          session?.csrfToken || session?.token
        );
        if (!res?.ok) return;
        if (editingId === cert.id) {
          handleCancelEdit();
        }
        showToast(`Certificate "${cert.title}" deleted.`);
      }
    );
  };

  // Submit / Save Certificate
  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    playTick();

    const check = validateCertificateForm(form);
    if (!check.isValid) {
      setErrors(check.errors);
      if (check.errors.title || check.errors.issuer || check.errors.issueDate) {
        setCurrentStep(1);
      } else if (check.errors.imageUrl) {
        setCurrentStep(4);
      }
      showToast('Please fix all form validation errors before saving.', 'fa-triangle-exclamation');
      return;
    }

    const resolvedMedia = resolveCertificateMedia(form);
    const certPayload = {
      ...form,
      year: form.issueDate,
      imageUrl: resolvedMedia.previewImageUrl,
      fileUrl: resolvedMedia.pdfUrl || '',
      fileType: resolvedMedia.isPdf ? 'pdf' : 'image',
      fileName: resolvedMedia.isPdf ? (form.fileName || resolvedMedia.fileName) : '',
      downloadUrl: form.downloadUrl || resolvedMedia.pdfUrl || resolvedMedia.previewImageUrl,
      status: form.status || 'Verified',
      published: form.status !== 'In Review' && form.status !== 'draft',
      updatedAt: new Date().toISOString()
    };

    const saveRes = await updateAppState(
      (prev) => {
        const certs = prev.certificates || [];
        if (editingId) {
          return {
            ...prev,
            certificates: certs.map((c) => (c.id === editingId ? { ...c, ...certPayload } : c))
          };
        }
        return {
          ...prev,
          certificates: [{ id: 'cert-' + Date.now(), ...certPayload }, ...certs]
        };
      },
      session?.csrfToken || session?.token
    );

    if (saveRes?.ok) {
      showToast(
        editingId
          ? `Successfully updated "${form.title}".`
          : `Successfully published "${form.title}".`,
        'fa-certificate'
      );
      handleCancelEdit();
    }
  };

  // Unified certificate upload handler (supports PNG, JPG, WebP images and PDF documents)
  const handleFileUpload = async (file) => {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');
    if (!isPdf && !isImage) {
      showToast('Please select a valid image (PNG, JPG, WebP) or PDF document.', 'fa-triangle-exclamation');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Certificate file must be 5MB or smaller.', 'fa-triangle-exclamation');
      return;
    }

    const activeGen = ++uploadGenRef.current;

    // 1. Instant local preview + preserve data URL in memory for AI Scan
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (uploadGenRef.current !== activeGen) return;
      const resultDataUrl = String(ev.target?.result || '');
      setScanDataUrl(resultDataUrl);
      if (isPdf) {
        setForm((prev) => ({
          ...prev,
          fileUrl: resultDataUrl,
          downloadUrl: resultDataUrl,
          fileType: 'pdf',
          fileName: file.name,
          imageUrl: ''
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          imageUrl: resultDataUrl,
          downloadUrl: resultDataUrl,
          fileType: 'image',
          fileUrl: '',
          fileName: ''
        }));
      }
      setErrors((prev) => ({ ...prev, imageUrl: '' }));
    };
    reader.readAsDataURL(file);

    // 2. Cloud / Server upload to /api/admin/media
    setIsUploading(true);
    showToast(
      isPdf ? 'Uploading certificate PDF...' : 'Uploading certificate image...',
      'fa-cloud-arrow-up'
    );
    try {
      const uploaded = await uploadCertificateFile(file, {
        role: 'certificates',
        alt: form.title || file.name || 'Certificate Credential'
      });
      if (uploadGenRef.current !== activeGen) return;
      const uploadedUrl = uploaded?.fileUrl || uploaded?.url;
      if (uploadedUrl) {
        if (isPdf) {
          const derivedPreview = deriveCloudinaryPdfPreviewUrl(uploadedUrl);
          setForm((prev) => ({
            ...prev,
            fileUrl: uploadedUrl,
            downloadUrl: uploadedUrl,
            fileType: 'pdf',
            fileName: file.name,
            imageUrl: derivedPreview || (prev.imageUrl && !isPdfUrl(prev.imageUrl) && !prev.imageUrl.startsWith('data:') ? prev.imageUrl : '')
          }));
          if (uploaded?.cloudinaryDeliveryBlocked) {
            showToast('PDF saved locally (/uploads). Enable PDF delivery in Cloudinary Security settings for CDN hosting.', 'fa-circle-info');
          } else {
            showToast('Certificate PDF uploaded successfully!', 'fa-file-pdf');
          }
        } else {
          setForm((prev) => ({
            ...prev,
            imageUrl: uploadedUrl,
            downloadUrl: uploadedUrl,
            fileType: 'image',
            fileUrl: '',
            fileName: ''
          }));
          showToast('Certificate image uploaded successfully!', 'fa-check');
        }
        setErrors((prev) => ({ ...prev, imageUrl: '' }));
      }
    } catch (err) {
      if (uploadGenRef.current === activeGen) {
        showToast(err?.message || 'Upload failed. Local preview remains active until resolved.', 'fa-triangle-exclamation');
      }
    } finally {
      if (uploadGenRef.current === activeGen) {
        setIsUploading(false);
      }
    }
  };

  // Optional cover thumbnail upload specifically for external/local PDFs
  const handleCustomCoverUpload = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Custom cover must be an image file (PNG, JPG, WebP).', 'fa-triangle-exclamation');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Cover image must be 5MB or smaller.', 'fa-triangle-exclamation');
      return;
    }
    setIsUploading(true);
    try {
      const uploaded = await uploadCertificateFile(file, {
        role: 'certificates',
        alt: `${form.title || 'Certificate'} cover preview`
      });
      const coverUrl = uploaded?.url;
      if (coverUrl) {
        setForm((prev) => ({ ...prev, imageUrl: coverUrl }));
        showToast('Custom cover thumbnail attached!', 'fa-image');
      }
    } catch (err) {
      showToast(err?.message || 'Unable to upload cover thumbnail.', 'fa-triangle-exclamation');
    } finally {
      setIsUploading(false);
    }
  };

  // 3D Tilt Effect on Preview Card
  const handlePreviewMouseMove = (e) => {
    const card = previewCardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    gsap.to(card, {
      rotateX: ((y - rect.height / 2) / rect.height) * -8,
      rotateY: ((x - rect.width / 2) / rect.width) * 8,
      transformPerspective: 1200,
      duration: 0.3,
      ease: 'power2.out'
    });
  };

  const handlePreviewMouseLeave = () => {
    const card = previewCardRef.current;
    if (!card) return;
    gsap.to(card, {
      rotateX: 0,
      rotateY: 0,
      duration: 0.8,
      ease: 'elastic.out(1, 0.3)'
    });
  };

  // Unique Issuers for filtering
  const uniqueIssuers = useMemo(() => {
    const set = new Set();
    certificates.forEach((c) => {
      if (c.issuer) set.add(c.issuer.trim());
    });
    return Array.from(set);
  }, [certificates]);

  // Helper to determine/infer category for any certificate
  const getCertCategory = (c) => {
    if (c.category && c.category.trim()) return c.category.trim();
    const text = `${c.title || ''} ${c.skillsCovered || ''} ${c.issuer || ''}`.toLowerCase();
    if (text.includes('cyber') || text.includes('security') || text.includes('hacker') || text.includes('infosec')) {
      return 'Cyber Security';
    }
    if (text.includes('nptel') || text.includes('swayam') || text.includes('iit') || text.includes('academic')) {
      return 'NPTEL / Academic';
    }
    if (text.includes('mern') || text.includes('full stack') || text.includes('full-stack') || text.includes('node') || text.includes('express')) {
      return 'Full Stack Development';
    }
    if (text.includes('ai') || text.includes('machine learning') || text.includes('tensorflow') || text.includes('python')) {
      return 'Artificial Intelligence & ML';
    }
    if (text.includes('cloud') || text.includes('aws') || text.includes('s3') || text.includes('lambda') || text.includes('azure') || text.includes('gcp') || text.includes('devops')) {
      return 'Cloud Computing';
    }
    if (text.includes('frontend') || text.includes('react') || text.includes('ui/ux') || text.includes('css')) {
      return 'Frontend Engineering';
    }
    if (text.includes('backend') || text.includes('system design') || text.includes('database') || text.includes('sql') || text.includes('mongo')) {
      return 'Backend & System Design';
    }
    if (text.includes('data') || text.includes('analytics') || text.includes('power bi') || text.includes('tableau')) {
      return 'Data Science & Analytics';
    }
    return 'Full Stack Development';
  };

  // Dynamic Category Suggestions combining defaults with existing certificate categories
  const categorySuggestions = useMemo(() => {
    const set = new Set(COMMON_CATEGORIES);
    certificates.forEach((c) => {
      if (c.category && c.category.trim()) {
        set.add(c.category.trim());
      }
    });
    return Array.from(set);
  }, [certificates]);

  // Unique Categories for filtering
  const availableCategories = useMemo(() => {
    const set = new Set();
    certificates.forEach((c) => {
      set.add(getCertCategory(c));
    });
    COMMON_CATEGORIES.forEach((cat) => set.add(cat));
    return ['ALL', ...Array.from(set)];
  }, [certificates]);

  // Filtered & Sorted Certificates List
  const filteredCertificates = useMemo(() => {
    let list = [...certificates];

    // Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (c) =>
          (c.title || '').toLowerCase().includes(q) ||
          (c.issuer || '').toLowerCase().includes(q) ||
          (c.credentialId || '').toLowerCase().includes(q) ||
          (c.skillsCovered || '').toLowerCase().includes(q) ||
          getCertCategory(c).toLowerCase().includes(q)
      );
    }

    // Category Filter
    if (selectedCategory !== 'ALL') {
      const target = selectedCategory.toLowerCase();
      list = list.filter((c) => {
        const cat = getCertCategory(c).toLowerCase();
        return cat.includes(target) || target.includes(cat);
      });
    }

    // Issuer Filter
    if (selectedIssuer !== 'ALL') {
      list = list.filter((c) => (c.issuer || '').toLowerCase() === selectedIssuer.toLowerCase());
    }

    // Status Filter
    if (selectedStatus === 'FEATURED') {
      list = list.filter((c) => Boolean(c.featured));
    } else if (selectedStatus === 'VERIFIED') {
      list = list.filter((c) => c.status === 'Verified' || c.credentialUrl);
    }

    // Sorting
    list.sort((a, b) => {
      if (sortBy === 'newest') {
        const yearA = parseInt(a.issueDate || a.year || '0', 10);
        const yearB = parseInt(b.issueDate || b.year || '0', 10);
        return yearB - yearA;
      }
      if (sortBy === 'oldest') {
        const yearA = parseInt(a.issueDate || a.year || '0', 10);
        const yearB = parseInt(b.issueDate || b.year || '0', 10);
        return yearA - yearB;
      }
      if (sortBy === 'title-asc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      if (sortBy === 'issuer-asc') {
        return (a.issuer || '').localeCompare(b.issuer || '');
      }
      return 0;
    });

    return list;
  }, [certificates, searchQuery, selectedCategory, selectedIssuer, selectedStatus, sortBy]);

  // Multi-select & Batch Actions Handlers
  const handleToggleSelectCert = (certId) => {
    playTick();
    setSelectedCertIds((prev) =>
      prev.includes(certId) ? prev.filter((id) => id !== certId) : [...prev, certId]
    );
  };

  const handleToggleSelectAll = () => {
    playTick();
    if (selectedCertIds.length === filteredCertificates.length && filteredCertificates.length > 0) {
      setSelectedCertIds([]);
    } else {
      setSelectedCertIds(filteredCertificates.map((c) => c.id));
    }
  };

  const handleBatchDelete = () => {
    if (selectedCertIds.length === 0) return;
    playTick();
    openConfirmModal(
      'Batch Delete Certificates',
      `Are you sure you want to permanently delete ${selectedCertIds.length} selected certificate(s)? This cannot be undone.`,
      () => {
        updateAppState(
          (prev) => ({
            ...prev,
            certificates: (prev.certificates || []).filter((c) => !selectedCertIds.includes(c.id))
          }),
          session?.csrfToken || session?.token
        );
        showToast(`Deleted ${selectedCertIds.length} certificate(s).`, 'fa-trash');
        setSelectedCertIds([]);
      }
    );
  };

  const handleBatchFeature = async (targetFeatured) => {
    if (selectedCertIds.length === 0) return;
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        certificates: (prev.certificates || []).map((c) =>
          selectedCertIds.includes(c.id) ? { ...c, featured: targetFeatured } : c
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) {
      showToast(
        targetFeatured
          ? `Marked ${selectedCertIds.length} certificate(s) as Featured Flagship.`
          : `Unmarked ${selectedCertIds.length} certificate(s) as featured.`,
        'fa-star'
      );
      setSelectedCertIds([]);
    }
  };

  const handleBatchVerify = async () => {
    if (selectedCertIds.length === 0) return;
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        certificates: (prev.certificates || []).map((c) =>
          selectedCertIds.includes(c.id) ? { ...c, status: 'Verified' } : c
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) {
      showToast(`Marked ${selectedCertIds.length} certificate(s) as Verified.`, 'fa-circle-check');
      setSelectedCertIds([]);
    }
  };

  const handleBatchExport = () => {
    if (selectedCertIds.length === 0) return;
    playTick();
    const selectedCerts = certificates.filter((c) => selectedCertIds.includes(c.id));
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(selectedCerts, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `certificates_export_${Date.now()}.json`);
    downloadAnchor.click();
    showToast(`Exported ${selectedCerts.length} certificate(s) to JSON.`, 'fa-download');
  };

  // Drag-and-drop Reordering Handlers
  const handleDragStart = (e, index) => {
    setDraggedCertIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCertIndex !== index) {
      setDragOverCertIndex(index);
    }
  };

  const handleDragLeave = (index) => {
    if (dragOverCertIndex === index) {
      setDragOverCertIndex(null);
    }
  };

  const handleDropReorder = (targetIndex) => {
    if (draggedCertIndex === null || draggedCertIndex === targetIndex) {
      setDraggedCertIndex(null);
      setDragOverCertIndex(null);
      return;
    }
    playTick();

    const sourceCert = filteredCertificates[draggedCertIndex];
    const targetCert = filteredCertificates[targetIndex];
    if (!sourceCert || !targetCert) {
      setDraggedCertIndex(null);
      setDragOverCertIndex(null);
      return;
    }

    const sourceGlobalIdx = certificates.findIndex((c) => c.id === sourceCert.id);
    const targetGlobalIdx = certificates.findIndex((c) => c.id === targetCert.id);

    if (sourceGlobalIdx === -1 || targetGlobalIdx === -1) {
      setDraggedCertIndex(null);
      setDragOverCertIndex(null);
      return;
    }

    const updated = [...certificates];
    const [moved] = updated.splice(sourceGlobalIdx, 1);
    updated.splice(targetGlobalIdx, 0, moved);

    updateAppState(
      (prev) => ({
        ...prev,
        certificates: updated
      }),
      session?.csrfToken || session?.token
    );

    setDraggedCertIndex(null);
    setDragOverCertIndex(null);
    showToast(`Reordered "${sourceCert.title}" to position #${targetIndex + 1}.`, 'fa-arrows-up-down');
  };

  const handleMoveOrder = async (cert, direction) => {
    playTick();
    const curIdx = certificates.findIndex((c) => c.id === cert.id);
    if (curIdx === -1) return;
    const targetIdx = curIdx + direction;
    if (targetIdx < 0 || targetIdx >= certificates.length) return;

    const updated = [...certificates];
    const [moved] = updated.splice(curIdx, 1);
    updated.splice(targetIdx, 0, moved);

    const res = await updateAppState(
      (prev) => ({
        ...prev,
        certificates: updated
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) showToast(`Moved "${cert.title}" ${direction < 0 ? 'up' : 'down'}.`);
  };

  // Inline Quick Edit & Context Menu Actions
  const handleStartInlineEdit = (cert) => {
    playTick();
    setActiveCardId(cert.id);
    setInlineEditId(cert.id);
    setInlineForm({
      title: cert.title || '',
      issuer: cert.issuer || '',
      issueDate: cert.issueDate || cert.year || '2025',
      category: cert.category || getCertCategory(cert),
      status: cert.status || (cert.published === false ? 'In Review' : 'Verified'),
      featured: Boolean(cert.featured),
      credentialId: cert.credentialId || '',
      credentialUrl: cert.credentialUrl || '',
      skillsCovered: cert.skillsCovered || ''
    });
  };

  const handleCancelInlineEdit = () => {
    playTick();
    setInlineEditId(null);
  };

  const handleSaveInlineEdit = async (certId, e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanTitle = (inlineForm.title || '').trim();
    const cleanIssuer = (inlineForm.issuer || '').trim();
    const cleanYear = (inlineForm.issueDate || '').trim();
    const cleanUrl = (inlineForm.credentialUrl || '').trim();

    if (cleanTitle.length < 3) {
      showToast('Certificate title must be at least 3 characters.', 'fa-triangle-exclamation');
      return;
    }
    if (!cleanIssuer) {
      showToast('Issuing organization is required.', 'fa-triangle-exclamation');
      return;
    }
    if (!cleanYear) {
      showToast('Issue year is required.', 'fa-triangle-exclamation');
      return;
    }
    if (cleanUrl && !isValidUrl(cleanUrl)) {
      showToast('Verification URL must start with https:// or http://', 'fa-triangle-exclamation');
      return;
    }

    const nextStatus = inlineForm.status || 'Verified';
    const nextPublished = nextStatus !== 'In Review' && nextStatus !== 'draft';
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        certificates: (prev.certificates || []).map((c) =>
          c.id === certId
            ? {
                ...c,
                title: cleanTitle,
                issuer: cleanIssuer,
                issueDate: cleanYear,
                year: cleanYear,
                category: (inlineForm.category || '').trim() || c.category,
                status: nextStatus,
                published: nextPublished,
                featured: Boolean(inlineForm.featured),
                credentialId: (inlineForm.credentialId || '').trim(),
                credentialUrl: cleanUrl,
                skillsCovered: (inlineForm.skillsCovered || '').trim(),
                updatedAt: new Date().toISOString()
              }
            : c
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) {
      setInlineEditId(null);
      showToast(`Saved "${cleanTitle}" permanently!`, 'fa-check');
    }
  };

  const handleQuickUpdateCert = async (cert, patch, toastMessage) => {
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        certificates: (prev.certificates || []).map((c) =>
          c.id === cert.id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok && toastMessage) showToast(toastMessage, 'fa-check');
  };

  const openCertContextMenu = (e, certId, fromButton = false) => {
    e.preventDefault();
    e.stopPropagation();
    playTick();
    setActiveCardId(certId);
    const pos = fromButton
      ? getButtonMenuCoordinates(e)
      : computeContextMenuPosition(e.clientX, e.clientY);
    setContextMenu({
      visible: true,
      x: pos.x,
      y: pos.y,
      certId
    });
  };

  // 3D Card Hover Physics for top cards
  const handleCardMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateX = ((y - rect.height / 2) / rect.height) * -8;
    const rotateY = ((x - rect.width / 2) / rect.width) * 8;

    gsap.to(card, {
      rotateX,
      rotateY,
      transformPerspective: 1000,
      duration: 0.3,
      ease: 'power2.out'
    });
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    gsap.to(card, {
      rotateX: 0,
      rotateY: 0,
      duration: 0.6,
      ease: 'elastic.out(1, 0.4)'
    });
  };

  // Register Global Command Palette Listener
  useEffect(() => {
    window.__adminCertificatesAction = (action, payload) => {
      if (action === 'create') {
        handleOpenCreateForm();
      } else if (action === 'filter-category') {
        setSelectedCategory(payload || 'ALL');
      } else if (action === 'filter-status') {
        setSelectedStatus(payload || 'ALL');
      } else if (action === 'select-all') {
        setSelectedCertIds(certificates.map((c) => c.id));
        showToast('Selected all certificates in batch mode.');
      }
    };
    return () => {
      delete window.__adminCertificatesAction;
    };
  }, [certificates]);

  // Suppress background floating actions and support Escape to close modal
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (isFormOpen) {
        document.body.classList.add('has-modal-open');
      } else {
        document.body.classList.remove('has-modal-open');
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isFormOpen) handleCancelEdit();
        else if (inlineEditId) setInlineEditId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('has-modal-open');
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFormOpen, inlineEditId]);

  // Metrics
  const totalCount = certificates.length;
  const featuredCount = certificates.filter((c) => Boolean(c.featured)).length;
  const verifiedCount = certificates.filter(
    (c) => ['verified', 'accredited', 'published'].includes(String(c.status || '').trim().toLowerCase()) || Boolean(c.credentialUrl)
  ).length;

  const formMedia = resolveCertificateMedia(form);
  const inlineScanData =
    scanDataUrl ||
    ((form.fileUrl || '').startsWith('data:') ? form.fileUrl : '') ||
    ((form.imageUrl || '').startsWith('data:image/') ? form.imageUrl : '');
  const primaryAssetInputValue =
    form.fileType === 'pdf' && form.fileUrl ? form.fileUrl : form.imageUrl;

  return (
    <div className="space-y-8 w-full max-w-full min-w-0" ref={formTopRef}>
      {/* ========================================================
          0. TOP ACTION BANNER (Matching Projects & Overview)
         ======================================================== */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Certificates &amp; Honors</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Organize, verify, reorder, and showcase your credentials.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenCreateForm}
            className="btn-create-project"
          >
            <i className="fa-solid fa-plus font-bold"></i>
            <span>New Certificate</span>
          </button>
        </div>
      </div>

      {/* ========================================================
          1. TOP 4 METRICS DASHBOARD (Overview Aesthetic)
         ======================================================== */}
      <div className="stats-grid">
        {/* Card 1: Total Credentials */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Total Credentials</div>
            <div className="stat-icon icon-cyan">
              <i className="fa-solid fa-award" />
            </div>
          </div>
          <div>
            <div className="stat-value cyan">{totalCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-arrow-trend-up" style={{ color: 'var(--accent-2)' }} />
              <span>{totalCount} Issued</span>
            </div>
          </div>
        </div>

        {/* Card 2: Featured Flagship */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Featured Flagship</div>
            <div className="stat-icon icon-orange">
              <i className="fa-solid fa-star" />
            </div>
          </div>
          <div>
            <div className="stat-value orange">{featuredCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-star" style={{ color: '#f59e0b' }} />
              <span>★ Hero Credentials</span>
            </div>
          </div>
        </div>

        {/* Card 3: Verified Badges */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Verified Badges</div>
            <div className="stat-icon icon-green">
              <i className="fa-solid fa-shield-halved" />
            </div>
          </div>
          <div>
            <div className="stat-value green">{verifiedCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-circle-check" style={{ color: 'var(--accent-2)' }} />
              <span>Active Credentials</span>
            </div>
          </div>
        </div>

        {/* Card 4: Accredited Issuers */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Accredited Issuers</div>
            <div className="stat-icon icon-purple">
              <i className="fa-solid fa-building-columns" />
            </div>
          </div>
          <div>
            <div className="stat-value purple">{uniqueIssuers.length}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-handshake" style={{ color: 'var(--accent-3)' }} />
              <span>Partner Issuers</span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          2. LIVE SECTION HEADINGS CUSTOMIZER (COLLAPSIBLE)
         ======================================================== */}
      <AdminPageHeaderEditor
        title="Certificates Section Headings"
        subtitle="Customize the eyebrow label, editorial heading, and intro paragraph displayed on the public Certificates page."
        accent="purple"
        eyebrowKey="homeCertificatesEyebrow"
        headingKey="homeCertificatesHeading"
        descriptionKey="certificatesDescription"
        mirrorKeys={{ eyebrow: 'homeCertsEyebrow', heading: 'homeCertsHeading' }}
        defaultEyebrow={DEFAULT_CERTIFICATES_EYEBROW}
        defaultHeading={DEFAULT_CERTIFICATES_HEADING}
        defaultDescription={DEFAULT_CERTIFICATES_DESCRIPTION}
        resolveHeading={(raw) => {
          const clean = typeof raw === 'string' ? raw.trim() : '';
          return clean && clean !== 'Certifications & Achievements'
            ? clean
            : DEFAULT_CERTIFICATES_HEADING;
        }}
        previewPath="/certificates"
        appState={appState}
        updateAppState={updateAppState}
        session={session}
        showToast={showToast}
      />

      {/* Certificate Form Modal (Matching Milestones Studio Reference Photo 1) */}
      {isFormOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="modal-overlay active"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCancelEdit();
          }}
        >
          <div className="modal-content" style={{ maxWidth: '820px' }}>
            {/* Modal Header */}
            <div className="modal-header">
              <h2>
                <i className={editingId ? 'fa-solid fa-pen-nib text-amber-400' : 'fa-solid fa-award text-yellow-400'} />
                <span>{editingId ? `Edit Certificate: ${form.title || 'Untitled'}` : 'Add New Certificate'}</span>
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={handleCancelEdit}
                aria-label="Close certificate modal"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* 4-Step Wizard Progress Tabs */}
            <div className="wizard-progress">
              {[
                { step: 1, label: 'Core Details' },
                { step: 2, label: 'Verification' },
                { step: 3, label: 'Skills & Tags' },
                { step: 4, label: 'Media & Preview' }
              ].map((item) => (
                <div
                  key={item.step}
                  onClick={() => handleJumpToStep(item.step)}
                  className={`wizard-step cursor-pointer ${
                    currentStep === item.step ? 'active' : currentStep > item.step ? 'completed' : ''
                  }`}
                >
                  <div className="wizard-step-circle">{item.step}</div>
                  <div className="wizard-step-label">{item.label}</div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (currentStep !== 4) {
                  handleNextStep();
                  return;
                }
                handleSave();
              }}
              noValidate
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="wizard-body">
                <div className="wizard-panel-intro">
                  <strong>Step {currentStep} of 4:</strong>{' '}
                  {currentStep === 1 && 'Specify certificate title, issuing organization, and credential issue date.'}
                  {currentStep === 2 && 'Set verification credential ID, verification URL, and public publication status.'}
                  {currentStep === 3 && 'Tag acquired skills, key competencies, and highlight summary.'}
                  {currentStep === 4 && 'Upload certificate PDF or image and inspect live 3D certificate card preview.'}
                </div>

                {/* ==========================================
                    STAGE 1: CORE INFORMATION
                   ========================================== */}
          {currentStep === 1 && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {/* Certificate Title */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-mono text-xs font-semibold text-slate-200">
                      Certificate Title *
                    </label>
                    <span className="font-mono text-[10px] text-slate-400">
                      {form.title.length} chars
                    </span>
                  </div>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Full Stack Web Development (MERN)"
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                  />
                  <FormErrorMessage message={errors.title} />
                </div>

                {/* Category / Domain with Typeable Custom Input & Quick Presets */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-mono text-xs font-semibold text-slate-200">
                      Category / Domain *
                    </label>
                    <span className="font-mono text-[10px] text-yellow-400">
                      Type custom or choose preset
                    </span>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      list="category-suggestions-list"
                      value={form.category}
                      onChange={(e) => {
                        setForm({ ...form, category: e.target.value });
                        if (errors.category) setErrors((prev) => ({ ...prev, category: '' }));
                      }}
                      placeholder="e.g. Cyber Security / NPTEL / Cloud Computing / AWS"
                      className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all font-sans"
                    />
                    <datalist id="category-suggestions-list">
                      {categorySuggestions.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                    {form.category && (
                      <button
                        type="button"
                        onClick={() => {
                          playTick();
                          setForm({ ...form, category: '' });
                        }}
                        className="absolute right-3.5 text-xs text-slate-400 hover:text-white transition-colors"
                        title="Clear category to type fresh"
                      >
                        <i className="fa-solid fa-xmark" />
                      </button>
                    )}
                  </div>
                  <FormErrorMessage message={errors.category} />

                  {/* Category Quick Presets Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="font-mono text-[10px] text-slate-500">Presets:</span>
                    {COMMON_CATEGORIES.map((preset) => {
                      const isActive =
                        (form.category || '').trim().toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            playTick();
                            setForm({ ...form, category: preset });
                            setErrors((prev) => ({ ...prev, category: '' }));
                          }}
                          className={`rounded-lg border px-2 py-1 font-mono text-[11px] transition-all ${
                            isActive
                              ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300 font-bold shadow-sm shadow-cyan-400/20'
                              : 'border-white/10 bg-white/5 text-slate-400 hover:border-white/20 hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Issuer with Quick Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-mono text-xs font-semibold text-slate-200">
                    Issuer / Organization *
                  </label>
                  <span className="font-mono text-[10px] text-yellow-400">Quick presets available</span>
                </div>
                <input
                  type="text"
                  value={form.issuer}
                  onChange={(e) => setForm({ ...form, issuer: e.target.value })}
                  placeholder="e.g. Apna College / Meta / Amazon Web Services"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                />
                <FormErrorMessage message={errors.issuer} />

                {/* Issuer Badges */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="font-mono text-[10px] text-slate-500">Presets:</span>
                  {COMMON_ISSUERS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        playTick();
                        setForm({ ...form, issuer: preset });
                        setErrors((prev) => ({ ...prev, issuer: '' }));
                      }}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-all ${
                        form.issuer === preset
                          ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300 font-bold'
                          : 'border-white/10 bg-white/5 text-slate-400 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Issue Date & Featured Toggle */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 items-center">
                <div className="space-y-2">
                  <label className="block font-mono text-xs font-semibold text-slate-200">
                    Issue Year / Date *
                  </label>
                  <input
                    type="text"
                    value={form.issueDate}
                    onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                    placeholder="e.g. 2026"
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                  />
                  <FormErrorMessage message={errors.issueDate} />

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span className="font-mono text-[10px] text-slate-500">Year:</span>
                    {COMMON_YEARS.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => {
                          playTick();
                          setForm({ ...form, issueDate: yr });
                          setErrors((prev) => ({ ...prev, issueDate: '' }));
                        }}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition-all ${
                          form.issueDate === yr
                            ? 'border-purple-400 bg-purple-500/20 text-purple-300 font-bold'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Featured Flagship Switch */}
                <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-xs font-bold text-white flex items-center gap-1.5">
                        <i className="fa-solid fa-star text-amber-400" />
                        <span>Featured Flagship Credential</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Showcase prominently with 2-column hero display on the certificates grid.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playTick();
                        setForm((prev) => ({ ...prev, featured: !prev.featured }));
                      }}
                      className={`relative h-6 w-12 rounded-full transition-colors ${
                        form.featured ? 'bg-amber-400' : 'bg-white/20'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-black transition-transform ${
                          form.featured ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              STAGE 2: CREDENTIALS & VERIFICATION
             ========================================== */}
          {currentStep === 2 && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {/* Credential ID */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-mono text-xs font-semibold text-slate-200">
                      Credential ID / Serial
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoGenerateId}
                      className="font-mono text-[10px] text-yellow-400 hover:underline"
                    >
                      ⚡ Auto-Generate
                    </button>
                  </div>
                  <input
                    type="text"
                    value={form.credentialId}
                    onChange={(e) => setForm({ ...form, credentialId: e.target.value })}
                    placeholder="e.g. CERT-2025-AP01 or UC-8df3..."
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all font-mono"
                  />
                </div>

                {/* Status Badge */}
                <div className="space-y-1.5">
                  <label className="block font-mono text-xs font-semibold text-slate-200">
                    Accreditation Status
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {['Verified', 'Accredited', 'In Review'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          playTick();
                          setForm({ ...form, status: st });
                        }}
                        className={`rounded-xl border py-2.5 px-3 font-mono text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          form.status === st
                            ? st === 'Verified'
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : st === 'Accredited'
                              ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300'
                              : 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        <i
                          className={`fa-solid ${
                            st === 'Verified'
                              ? 'fa-circle-check'
                              : st === 'Accredited'
                              ? 'fa-award'
                              : 'fa-clock'
                          } text-[10px]`}
                        />
                        <span>{st}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Verification URL with Live Tester */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-mono text-xs font-semibold text-slate-200">
                    Verification URL (Issuer portal validation link)
                  </label>
                  {form.credentialUrl && isValidUrl(form.credentialUrl) && (
                    <a
                      href={form.credentialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[11px] text-yellow-400 hover:underline inline-flex items-center gap-1"
                    >
                      <span>Test Link ↗</span>
                    </a>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type="url"
                    value={form.credentialUrl}
                    onChange={(e) => setForm({ ...form, credentialUrl: e.target.value })}
                    placeholder="https://coursera.org/verify/... or https://badgr.com/..."
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                  />
                  {form.credentialUrl && (
                    <span className="absolute right-3.5 text-xs">
                      {isValidUrl(form.credentialUrl) ? (
                        <i className="fa-solid fa-check text-emerald-400" />
                      ) : (
                        <i className="fa-solid fa-triangle-exclamation text-amber-400" />
                      )}
                    </span>
                  )}
                </div>
                <FormErrorMessage message={errors.credentialUrl} />
              </div>

              {/* Download / High-Res Asset URL */}
              <div className="space-y-1.5">
                <label className="block font-mono text-xs font-semibold text-slate-200">
                  Direct High-Res Asset URL (Optional)
                </label>
                <input
                  type="text"
                  value={form.downloadUrl}
                  onChange={(e) => setForm({ ...form, downloadUrl: e.target.value })}
                  placeholder="https://... (defaults to the uploaded certificate PDF or image if left blank)"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                />
                <FormErrorMessage message={errors.downloadUrl} />
              </div>
            </div>
          )}

          {/* ==========================================
              STAGE 3: SKILLS & TAXONOMY
             ========================================== */}
          {currentStep === 3 && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {/* Interactive Skill Tag Input */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="block font-mono text-xs font-semibold text-slate-200">
                    Interactive Skill Tags (Type & Press Enter or comma)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-yellow-400">
                      {currentSkillTags.length} active skills
                    </span>
                    <button
                      type="button"
                      onClick={handleAiExtractCertificate}
                      disabled={isExtractingAi}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 transition disabled:opacity-50"
                      title="Auto-extract skills & curriculum summary from title, issuer, or uploaded image"
                    >
                      <i className={`fa-solid ${isExtractingAi ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[10px]`} />
                      <span>{isExtractingAi ? 'Extracting...' : 'AI Auto-Fill Skills & Summary'}</span>
                    </button>
                  </div>
                </div>

                {/* Active Skill Tag Pills */}
                <div className="min-h-[50px] rounded-2xl border border-white/15 bg-black/40 p-3 flex flex-wrap items-center gap-2">
                  {currentSkillTags.length > 0 ? (
                    currentSkillTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-yellow-400/30 bg-yellow-500/10 px-3 py-1 font-mono text-xs font-semibold text-yellow-300 shadow-sm"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSkillTag(tag)}
                          className="hover:text-white transition-colors"
                          title="Remove skill"
                        >
                          ×
                        </button>
                      </span>
                    ))
                  ) : (
                    <span className="font-mono text-xs text-slate-500 italic">
                      No skill tags added yet. Type below or click quick suggestions.
                    </span>
                  )}
                </div>

                {/* Input row */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={skillTagInput}
                    onChange={(e) => setSkillTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddSkillTag();
                      }
                    }}
                    placeholder="Type skill (e.g. React, Docker, Python) and press Enter..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSkillTag()}
                    className="rounded-xl border border-yellow-400/30 bg-yellow-500/20 px-4 py-2.5 font-mono text-xs font-bold text-yellow-300 hover:bg-yellow-500/30 transition-all"
                  >
                    + Add
                  </button>
                </div>

                {/* Recommended Skill Chips */}
                <div className="space-y-1.5 pt-2">
                  <p className="font-mono text-[10px] text-slate-400">Quick Skill Suggestions:</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {RECOMMENDED_SKILLS.map((skill) => {
                      const isSelected = currentSkillTags.some(
                        (t) => t.toLowerCase() === skill.toLowerCase()
                      );
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => handleToggleRecommendedSkill(skill)}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-all flex items-center gap-1 ${
                            isSelected
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300 font-bold'
                              : 'border-white/10 bg-white/5 text-slate-400 hover:border-white/20 hover:text-white'
                          }`}
                        >
                          <span>{isSelected ? '✓' : '+'}</span>
                          <span>{skill}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Syllabus / Highlights Summary */}
              <div className="space-y-1.5">
                <label className="block font-mono text-xs font-semibold text-slate-200">
                  Course Highlights / Curriculum Summary (Optional)
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Summarize key topics covered, projects built, or honors received..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                />
              </div>
            </div>
          )}

          {/* ==========================================
              STAGE 4: MEDIA & 3D LIVE PREVIEW
             ========================================== */}
          {currentStep === 4 && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                {/* Document / Image Upload Column (7 cols) */}
                <div className="lg:col-span-7 space-y-4">
                  <div>
                    <label className="block font-mono text-xs font-semibold text-slate-200 mb-1.5">
                      Certificate Document or Image (PDF / PNG / JPG / WebP) *
                    </label>

                    {/* Drag & Drop Upload Zone */}
                    <div
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingFile(true);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingFile(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingFile(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) {
                          const isDroppedPdf =
                            file.type === 'application/pdf' ||
                            file.name?.toLowerCase().endsWith('.pdf');
                          if (file.type.startsWith('image/') || isDroppedPdf) {
                            handleFileUpload(file);
                          } else {
                            showToast(
                              'Please drop a valid PDF or image file (PDF, PNG, JPG, WEBP).',
                              'fa-triangle-exclamation'
                            );
                          }
                        }
                      }}
                      onClick={() => imageFileInputRef.current?.click()}
                      className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
                        isDraggingFile
                          ? 'border-yellow-400 bg-yellow-500/20 shadow-xl shadow-amber-500/25 scale-[1.02]'
                          : 'border-white/20 bg-black/40 hover:border-yellow-400/50'
                      }`}
                    >
                      <input
                        ref={imageFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,.pdf,application/pdf"
                        disabled={isUploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <div
                        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl transition-all mb-3 ${
                          isDraggingFile
                            ? 'bg-yellow-400 text-black scale-110 shadow-lg shadow-cyan-400/50'
                            : 'bg-yellow-500/10 text-yellow-400'
                        }`}
                      >
                        <i
                          className={`fa-solid ${
                            isDraggingFile
                              ? 'fa-arrow-down-to-bracket text-2xl animate-bounce'
                              : formMedia.isPdf
                              ? 'fa-file-pdf text-xl text-rose-400'
                              : 'fa-cloud-arrow-up text-xl'
                          }`}
                        />
                      </div>
                      <p className="text-sm font-semibold text-white mb-1">
                        {isDraggingFile
                          ? 'Drop Certificate PDF or Image Here!'
                          : 'Upload Certificate PDF or Image'}
                      </p>
                      <p className="text-xs text-slate-400 mb-4">
                        Drag & drop file here or{' '}
                        <span className="text-yellow-400 underline">click to browse</span>{' '}
                        (PDF, PNG, JPG, WEBP up to 5MB).
                      </p>

                      <div className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 to-indigo-500 px-5 py-2.5 font-mono text-xs font-bold text-black hover:opacity-90 shadow-md shadow-cyan-400/20 transition-all">
                        <i className="fa-solid fa-folder-open" />
                        <span>{isUploading ? 'Uploading...' : 'Choose PDF or Image'}</span>
                      </div>
                    </div>
                    <FormErrorMessage message={errors.imageUrl} />
                  </div>

                  {/* Direct URL Input fallback */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="block font-mono text-xs font-semibold text-slate-300">
                        Or Direct Certificate URL (PDF / Image HTTPS)
                      </label>
                      {Boolean(inlineScanData) && (
                        <button
                          type="button"
                          onClick={handleAiExtractCertificate}
                          disabled={isExtractingAi}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 transition disabled:opacity-50"
                          title="Scan uploaded certificate with AI to extract title, issuer & skills"
                        >
                          <i className={`fa-solid ${isExtractingAi ? 'fa-spinner fa-spin' : 'fa-eye'} text-[10px]`} />
                          <span>
                            {isExtractingAi
                              ? 'Scanning...'
                              : formMedia.isPdf
                              ? 'AI Scan PDF'
                              : 'AI Scan Image'}
                          </span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={primaryAssetInputValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setScanDataUrl('');
                        if (isPdfUrl(val)) {
                          const derivedPreview = deriveCloudinaryPdfPreviewUrl(val);
                          setForm((prev) => ({
                            ...prev,
                            fileUrl: val,
                            downloadUrl: val,
                            fileType: 'pdf',
                            imageUrl: derivedPreview
                          }));
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            imageUrl: val,
                            fileUrl: '',
                            fileType: 'image',
                            fileName: ''
                          }));
                        }
                        setErrors((prev) => ({ ...prev, imageUrl: '' }));
                      }}
                      placeholder="https://res.cloudinary.com/.../certificate.pdf or .webp"
                      className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all"
                    />

                    {/* Attached PDF status + optional custom cover upload */}
                    {formMedia.isPdf && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <i className="fa-solid fa-file-pdf text-rose-400 shrink-0" />
                          <span className="font-mono text-rose-200 truncate">
                            {form.fileName || formMedia.fileName || 'Certificate.pdf'}
                          </span>
                          {formMedia.previewImageUrl && (
                            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300 shrink-0">
                              Preview Ready
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            ref={coverFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const cover = e.target.files?.[0];
                              if (cover) handleCustomCoverUpload(cover);
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => coverFileInputRef.current?.click()}
                            className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:border-yellow-400/50 hover:text-yellow-300 transition"
                            title="Optionally upload a custom cover image for PDF cards"
                          >
                            {formMedia.previewImageUrl ? 'Replace Cover Image' : '+ Optional Cover Image'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Summary Checklist */}
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-2 text-xs">
                    <p className="font-mono font-bold text-slate-300 uppercase tracking-wider text-[11px]">
                      Publishing Checklist
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-slate-400">
                      <div className="flex items-center gap-2">
                        <i
                          className={`fa-solid ${
                            form.title ? 'fa-circle-check text-emerald-400' : 'fa-circle-xmark text-red-400'
                          }`}
                        />
                        <span>Title: {form.title ? 'Ready' : 'Missing'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <i
                          className={`fa-solid ${
                            form.issuer ? 'fa-circle-check text-emerald-400' : 'fa-circle-xmark text-red-400'
                          }`}
                        />
                        <span>Issuer: {form.issuer || 'Missing'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <i
                          className={`fa-solid ${
                            currentSkillTags.length > 0
                              ? 'fa-circle-check text-emerald-400'
                              : 'fa-circle-exclamation text-amber-400'
                          }`}
                        />
                        <span>Skills: {currentSkillTags.length} tagged</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <i
                          className={`fa-solid ${
                            formMedia.hasMedia
                              ? 'fa-circle-check text-emerald-400'
                              : 'fa-circle-xmark text-red-400'
                          }`}
                        />
                        <span>
                          Media:{' '}
                          {formMedia.isPdf
                            ? 'PDF Attached'
                            : formMedia.hasMedia
                            ? 'Image Attached'
                            : 'Required'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live 3D Preview Column (5 cols) */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-yellow-400">
                      Live 3D Public Preview
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">Hover to tilt</span>
                  </div>

                  {/* Live Rendered Certificate Card */}
                  <div
                    ref={previewCardRef}
                    onMouseMove={handlePreviewMouseMove}
                    onMouseLeave={handlePreviewMouseLeave}
                    className="relative rounded-2xl border border-white/15 bg-gradient-to-b from-[#111827] to-[#070b12] p-5 shadow-2xl transition-all will-change-transform overflow-hidden"
                  >
                    {/* Featured Ribbon */}
                    {form.featured && (
                      <div className="absolute top-3 right-3 z-10 rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300 shadow-md">
                        ★ FLAGSHIP HERO
                      </div>
                    )}

                    {/* Image / PDF Thumbnail */}
                    <div className="relative aspect-[1.414/1] w-full overflow-hidden rounded-xl border border-white/10 bg-black/60 group">
                      <CertificateMediaThumbnail
                        cert={form}
                        alt={form.title || 'Certificate preview'}
                        imageClassName="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        emptyLabel="No PDF or image uploaded yet"
                      />

                      {/* Zoom & QR overlay on preview */}
                      {formMedia.hasMedia && (
                        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              playTick();
                              if (openCertificateLightbox) {
                                openCertificateLightbox({
                                  id: editingId || 'preview-temp',
                                  _adminPreview: true,
                                  title: form.title || 'Certificate Preview',
                                  issuer: form.issuer || 'Preview Issuer',
                                  issueDate: form.issueDate || '2025',
                                  category: form.category || 'Full Stack Development',
                                  credentialId: form.credentialId,
                                  credentialUrl: form.credentialUrl,
                                  skillsCovered: form.skillsCovered,
                                  imageUrl: formMedia.previewImageUrl,
                                  fileUrl: formMedia.pdfUrl,
                                  fileType: formMedia.isPdf ? 'pdf' : 'image',
                                  fileName: formMedia.fileName,
                                  downloadUrl: form.downloadUrl || formMedia.downloadUrl
                                });
                              }
                            }}
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-400 text-black shadow-lg shadow-cyan-400/50 hover:scale-110 transition-all"
                            title={formMedia.isPdf ? 'Open PDF Viewer' : 'Inspect in Lightbox (Pan & Zoom)'}
                          >
                            <i className={`fa-solid ${formMedia.isPdf ? 'fa-file-pdf' : 'fa-expand'}`} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              playTick();
                              setQrModalCert({
                                id: editingId || 'preview-temp',
                                title: form.title || 'Certificate Preview',
                                issuer: form.issuer || 'Preview Issuer',
                                credentialId: form.credentialId,
                                credentialUrl: form.credentialUrl,
                                downloadUrl: form.downloadUrl || formMedia.downloadUrl,
                                imageUrl: formMedia.previewImageUrl,
                                fileUrl: formMedia.pdfUrl,
                                fileType: formMedia.isPdf ? 'pdf' : 'image',
                                fileName: formMedia.fileName
                              });
                            }}
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-500 text-white shadow-lg shadow-purple-500/50 hover:scale-110 transition-all"
                            title="Generate QR Code"
                          >
                            <i className="fa-solid fa-qrcode" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="pt-4 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono font-bold uppercase tracking-wider text-yellow-400 truncate max-w-[55%]">
                          {form.issuer || 'ISSUER'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {form.category && (
                            <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[9px] text-indigo-300">
                              {form.category}
                            </span>
                          )}
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                            {form.issueDate || '2025'}
                          </span>
                        </div>
                      </div>

                      <h4 className="text-base font-bold text-white line-clamp-2">
                        {form.title || 'Certificate Title Preview'}
                      </h4>

                      <p className="font-mono text-[11px] text-slate-400 line-clamp-2">
                        Skills: {form.skillsCovered || 'FULL-STACK, ARCHITECTURE, ENGINEERING'}
                      </p>

                      <div className="flex items-center justify-between border-t border-white/10 pt-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                          <i className="fa-solid fa-circle-check" /> {form.status || 'Verified'}
                        </span>

                        {form.credentialUrl && (
                          <span className="font-mono text-[11px] text-yellow-400">
                            Verify Credential ↗
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

              </div>

              {/* Wizard Footer (Matching Reference Photo 1) */}
              <div className="wizard-footer">
                <div className="wizard-footer-left">
                  <span className="wizard-autosave">
                    <i className="fa-solid fa-circle-check text-emerald-400" />
                    <span>Unsaved draft</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-3 py-1.5 rounded-lg border border-white/10 hover:border-white/20 text-slate-400 hover:text-white text-xs font-mono transition-colors"
                  >
                    Cancel
                  </button>
                </div>

                <div className="wizard-footer-right">
                  {currentStep > 1 && (
                    <button
                      type="button"
                      onClick={handlePrevStep}
                      className="wizard-btn-prev px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold transition-all flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-chevron-left text-xs" />
                      <span>Back</span>
                    </button>
                  )}

                  {currentStep < 4 ? (
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="wizard-btn-next px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5"
                    >
                      <span>Next</span>
                      <i className="fa-solid fa-chevron-right text-xs" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isUploading}
                      className="wizard-btn-submit px-6 py-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:opacity-95 text-slate-950 font-bold text-xs transition-all shadow-lg shadow-yellow-500/20 disabled:opacity-50 flex items-center gap-2"
                    >
                      {isUploading ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin" />
                          <span>Uploading File...</span>
                        </>
                      ) : (
                        <>
                          <i className={editingId ? 'fa-solid fa-floppy-disk' : 'fa-solid fa-award'} />
                          <span>{editingId ? 'Save Changes' : 'Publish Certificate'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          4. EXISTING CERTIFICATES LIST & MANAGEMENT TOOLBAR
         ======================================================== */}
      <div className="glass-card-admin rounded-3xl border border-white/10 p-5 sm:p-6 space-y-6 relative w-full max-w-full min-w-0 overflow-hidden">
        {/* Toolbar Header (Matching Image 1) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-xl font-bold text-white tracking-tight">
                Existing Credentials
              </h3>
              <span className="rounded-full border border-yellow-400/30 bg-yellow-500/10 px-2.5 py-0.5 font-mono text-xs font-bold text-yellow-400">
                {filteredCertificates.length} / {certificates.length}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Drag cards to reorder, multi-select for batch actions, filter by category, or inspect QR codes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Multi-Select All / Clear Button */}
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold transition-all cursor-pointer ${
                selectedCertIds.length === filteredCertificates.length && filteredCertificates.length > 0
                  ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30 hover:text-white'
              }`}
            >
              <i
                className={`fa-solid ${
                  selectedCertIds.length === filteredCertificates.length && filteredCertificates.length > 0
                    ? 'fa-square-check text-yellow-400'
                    : 'fa-square-check text-slate-400'
                }`}
              />
              <span>
                {selectedCertIds.length === filteredCertificates.length && filteredCertificates.length > 0
                  ? 'Deselect All'
                  : `Select All (${filteredCertificates.length})`}
              </span>
            </button>

            {/* Quick Command Palette Launcher */}
            <button
              type="button"
              onClick={() => {
                playTick();
                if (typeof window !== 'undefined' && window.__openCommandPalette) {
                  window.__openCommandPalette({ query: 'cert' });
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 font-mono text-xs font-semibold text-slate-300 hover:border-yellow-400/40 hover:text-white transition-all cursor-pointer"
              title="Open Command Palette (⌘K)"
            >
              <span className="text-slate-400 font-mono">&gt;_</span>
              <span>Palette</span>
              <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400 font-mono">⌘K</kbd>
            </button>
          </div>
        </div>

        {/* ========================================================
            CATEGORY FILTER ROW (Matching Image 1)
           ======================================================== */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-white/10 bg-[#070b12]/60 w-full max-w-full">
          <div className="flex items-center gap-2.5">
            <i className="fa-solid fa-layer-group text-yellow-400 text-sm" />
            <span className="font-sans text-xs sm:text-sm font-semibold text-white">
              Filter by Domain / Category:
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="admin-select-wrapper relative flex items-center">
              <select
                value={selectedCategory}
                onChange={(e) => {
                  playTick();
                  setSelectedCategory(e.target.value);
                }}
                className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all min-w-[200px]"
              >
                {availableCategories.map((cat) => {
                  const count =
                    cat === 'ALL'
                      ? certificates.length
                      : certificates.filter((c) => {
                          const itemCat = getCertCategory(c).toLowerCase();
                          const target = cat.toLowerCase();
                          return itemCat.includes(target) || target.includes(itemCat);
                        }).length;

                  return (
                    <option key={cat} value={cat} className="bg-[#0b101b] text-white">
                      {cat === 'ALL' ? 'All Categories' : cat} ({count})
                    </option>
                  );
                })}
              </select>
              <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
            </div>

            {selectedCategory !== 'ALL' && (
              <button
                type="button"
                onClick={() => {
                  playTick();
                  setSelectedCategory('ALL');
                }}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 transition-all"
                title="Reset to All Categories"
              >
                <span>Reset</span>
                <i className="fa-solid fa-xmark text-[10px]" />
              </button>
            )}
          </div>
        </div>

        {/* ========================================================
            UNIFIED SEARCH & FILTERS TOOLBAR (Matching Image 1)
           ======================================================== */}
        <div className="flex flex-wrap lg:flex-nowrap items-center rounded-2xl border border-white/10 bg-[#070b12]/60 px-3 py-1.5 w-full gap-2">
          {/* Search Input */}
          <div className="flex-1 min-w-[220px] relative flex items-center">
            <i className="fa-solid fa-magnifying-glass text-xs text-slate-400 pl-1 pr-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, Issuer, credential ID, skills..."
              className="w-full bg-transparent border-0 outline-none text-xs text-white placeholder-slate-500 font-sans py-2"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-slate-400 hover:text-white pr-2"
              >
                ×
              </button>
            )}
          </div>

          {/* Divider */}
          <div className="hidden lg:block h-6 w-px bg-white/10" />

          {/* Issuer Filter */}
          <div className="admin-select-wrapper relative flex items-center min-w-[140px]">
            <select
              value={selectedIssuer}
              onChange={(e) => {
                playTick();
                setSelectedIssuer(e.target.value);
              }}
              className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
            >
              <option value="ALL" className="bg-[#0b101b] text-white">All Issuers ({certificates.length})</option>
              {uniqueIssuers.map((iss) => (
                <option key={iss} value={iss} className="bg-[#0b101b] text-white">
                  {iss}
                </option>
              ))}
            </select>
            <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
          </div>

          {/* Divider */}
          <div className="hidden lg:block h-6 w-px bg-white/10" />

          {/* Status Filter */}
          <div className="admin-select-wrapper relative flex items-center min-w-[130px]">
            <select
              value={selectedStatus}
              onChange={(e) => {
                playTick();
                setSelectedStatus(e.target.value);
              }}
              className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
            >
              <option value="ALL" className="bg-[#0b101b] text-white">All Status</option>
              <option value="FEATURED" className="bg-[#0b101b] text-white">★ Featured Only</option>
              <option value="VERIFIED" className="bg-[#0b101b] text-white">✓ Verified Only</option>
            </select>
            <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
          </div>

          {/* Divider */}
          <div className="hidden lg:block h-6 w-px bg-white/10" />

          {/* Sort Selector */}
          <div className="admin-select-wrapper relative flex items-center min-w-[130px]">
            <select
              value={sortBy}
              onChange={(e) => {
                playTick();
                setSortBy(e.target.value);
              }}
              className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
            >
              <option value="newest" className="bg-[#0b101b] text-white">Newest Year</option>
              <option value="oldest" className="bg-[#0b101b] text-white">Oldest Year</option>
              <option value="title-asc" className="bg-[#0b101b] text-white">Title (A-Z)</option>
              <option value="issuer-asc" className="bg-[#0b101b] text-white">Issuer (A-Z)</option>
            </select>
            <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* FLOATING MULTI-SELECT BOTTOM DOCK — Matching Image 4 */}
        {selectedCertIds.length > 0 && typeof document !== 'undefined' && createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#091120]/95 backdrop-blur-xl border border-white/20 shadow-2xl animate-fade-in shadow-black/80">
            <span className="text-xs font-bold text-white px-2">
              {selectedCertIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => handleBatchFeature(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-amber-500/20 border border-white/10 hover:border-amber-500/40 text-xs font-medium text-amber-400 transition-all"
              title="Mark selected credentials as Featured"
            >
              <i className="fa-solid fa-star text-xs" /> Feature
            </button>
            <button
              type="button"
              onClick={handleBatchVerify}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 text-xs font-medium text-emerald-400 transition-all"
              title="Mark selected credentials as Verified"
            >
              <i className="fa-solid fa-check text-xs" /> Verify
            </button>
            <button
              type="button"
              onClick={handleBatchDelete}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-xs font-medium text-rose-400 transition-all"
              title="Delete Selected Credentials"
            >
              <i className="fa-solid fa-trash-can text-xs" /> Delete
            </button>
            <button
              type="button"
              onClick={() => setSelectedCertIds([])}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors ml-1"
              title="Clear Selection"
            >
              <i className="fa-solid fa-xmark text-xs" />
            </button>
          </div>,
          document.body
        )}

        {/* Certificates Grid with Drag & Drop Reordering (Requirement 1) */}
        {filteredCertificates.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 w-full max-w-full min-w-0">
            {filteredCertificates.map((cert, index) => {
              const isSelected = selectedCertIds.includes(cert.id);
              const isCardActive = activeCardId === cert.id;
              const isInlineEditing = inlineEditId === cert.id;
              const isDragging = draggedCertIndex === index;
              const isDragOver = dragOverCertIndex === index;
              const isEditing = editingId === cert.id;

              return (
                <div
                  key={cert.id}
                  onClick={() => {
                    playTick();
                    setActiveCardId(cert.id);
                  }}
                  onContextMenu={(e) => openCertContextMenu(e, cert.id, false)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragLeave={() => handleDragLeave(index)}
                  onDrop={() => handleDropReorder(index)}
                  className={`group relative rounded-2xl border p-4 space-y-3 flex flex-col justify-between transition-all backdrop-blur-xl ${
                    isDragOver
                      ? 'border-2 border-yellow-400 bg-yellow-500/20 shadow-2xl shadow-amber-400/30 translate-y-1'
                      : isDragging
                      ? 'opacity-40 scale-95 border-dashed border-yellow-400/60'
                      : isInlineEditing
                      ? 'border-yellow-400/80 bg-yellow-500/10 ring-2 ring-yellow-400/35 shadow-[0_0_24px_rgba(212,175,55,0.22)]'
                      : isSelected
                      ? 'border-yellow-400 bg-yellow-500/15 shadow-xl shadow-amber-500/20 ring-1 ring-yellow-400/40'
                      : isEditing || isCardActive
                      ? 'border-yellow-400/75 bg-yellow-500/10 shadow-[0_0_20px_rgba(212,175,55,0.18)]'
                      : 'border-white/10 bg-black/40 hover:border-yellow-500/35 hover:bg-black/60'
                  }`}
                >
                  {/* Card Header & Thumbnail */}
                  <div className="space-y-3">
                    {/* Thumbnail with overlay inspector */}
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/10 bg-black/50">
                      <CertificateMediaThumbnail
                        cert={cert}
                        alt={cert.title}
                        imageClassName="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 pointer-events-none select-none"
                        emptyLabel={cert.issuer || 'Credential'}
                      />

                      {/* Click overlay with distinct Inspect and QR buttons */}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity gap-2.5 z-10 pointer-events-auto">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playTick();
                            openCertificateLightbox({ ...cert, _adminPreview: true });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-yellow-400 px-3.5 py-1.5 font-mono text-xs font-bold text-black shadow-lg shadow-amber-400/30 hover:scale-105 active:scale-95 transition-all"
                          title="Inspect in full Lightbox (Pan & Zoom)"
                        >
                          <i className="fa-solid fa-expand" />
                          <span>Inspect</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playTick();
                            setQrModalCert(cert);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-purple-500 px-3.5 py-1.5 font-mono text-xs font-bold text-white shadow-lg shadow-purple-500/40 hover:scale-105 active:scale-95 transition-all"
                          title="Generate QR Code"
                        >
                          <i className="fa-solid fa-qrcode" />
                          <span>QR</span>
                        </button>
                      </div>

                      {/* Top-Left Controls: Checkbox & Drag Handle */}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-20">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSelectCert(cert.id);
                          }}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-all ${
                            isSelected
                              ? 'bg-yellow-400 text-black border-yellow-400 shadow-md shadow-amber-400/40'
                              : 'bg-black/70 text-transparent border-white/20 hover:border-yellow-400 hover:text-yellow-400/60'
                          }`}
                          title={isSelected ? 'Deselect certificate' : 'Select for batch actions'}
                        >
                          <i className="fa-solid fa-check text-xs font-bold" />
                        </button>

                        <div
                          draggable={true}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            handleDragStart(e, index);
                          }}
                          onDragEnd={() => {
                            setDraggedCertIndex(null);
                            setDragOverCertIndex(null);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 border border-white/20 text-slate-400 hover:text-yellow-300 hover:border-yellow-400/40 cursor-grab active:cursor-grabbing transition-all select-none"
                          title="Drag this handle to reposition certificate"
                        >
                          <i className="fa-solid fa-grip-vertical text-xs pointer-events-none" />
                        </div>
                      </div>

                      {/* Top-Right Controls: Order, Featured Star, Inline Edit & Quick Menu */}
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1 z-20">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveOrder(cert, -1);
                          }}
                          disabled={index === 0}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 border border-white/20 text-slate-400 hover:text-white disabled:opacity-20 transition-all"
                          title="Move Up"
                        >
                          <i className="fa-solid fa-chevron-up text-[10px]" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveOrder(cert, 1);
                          }}
                          disabled={index === filteredCertificates.length - 1}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 border border-white/20 text-slate-400 hover:text-white disabled:opacity-20 transition-all"
                          title="Move Down"
                        >
                          <i className="fa-solid fa-chevron-down text-[10px]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFeatured(cert);
                          }}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md transition-all ${
                            cert.featured
                              ? 'bg-amber-400 text-black shadow-md shadow-amber-400/50'
                              : 'bg-black/70 text-slate-400 hover:text-amber-300'
                          }`}
                          title={cert.featured ? 'Remove featured' : 'Mark as featured flagship'}
                        >
                          <i className="fa-solid fa-star text-xs" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => openCertContextMenu(e, cert.id, true)}
                          aria-label={`Open actions menu for ${cert.title}`}
                          title="More quick actions (Right-click anywhere on card)"
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border backdrop-blur-md transition-all ${
                            contextMenu.visible && contextMenu.certId === cert.id
                              ? 'bg-yellow-500/20 border-yellow-400 text-yellow-300'
                              : 'bg-black/75 border-white/20 text-slate-300 hover:text-yellow-300 hover:border-yellow-400/40'
                          }`}
                        >
                          <i className="fa-solid fa-ellipsis-vertical text-[11px]" />
                        </button>
                      </div>
                    </div>

                    {isInlineEditing ? (
                      <form
                        onSubmit={(e) => handleSaveInlineEdit(cert.id, e)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            handleCancelInlineEdit();
                          }
                        }}
                        className="admin-inline-edit-box space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                            <i className="fa-solid fa-pen-to-square mr-1" /> Inline Edit Credential
                          </span>
                          <button
                            type="button"
                            onClick={() => setInlineForm((prev) => ({ ...prev, featured: !prev.featured }))}
                            className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border transition-all ${
                              inlineForm.featured
                                ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            <i className="fa-solid fa-star text-[9px] mr-1" />
                            {inlineForm.featured ? 'Featured' : 'Standard'}
                          </button>
                        </div>

                        <div>
                          <label className="block font-mono text-[10px] text-slate-400 mb-1">Title *</label>
                          <input
                            type="text"
                            autoFocus
                            value={inlineForm.title}
                            onChange={(e) => setInlineForm((prev) => ({ ...prev, title: e.target.value }))}
                            className="admin-inline-input font-semibold"
                            placeholder="Certificate title"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Issuer *</label>
                            <input
                              type="text"
                              value={inlineForm.issuer}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, issuer: e.target.value }))}
                              className="admin-inline-input"
                              placeholder="Issuer"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Year *</label>
                            <input
                              type="text"
                              value={inlineForm.issueDate}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, issueDate: e.target.value }))}
                              className="admin-inline-input font-mono"
                              placeholder="2025"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Category</label>
                            <input
                              type="text"
                              value={inlineForm.category}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, category: e.target.value }))}
                              className="admin-inline-input"
                              placeholder="Category"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Status</label>
                            <select
                              value={inlineForm.status}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, status: e.target.value }))}
                              className="admin-inline-select"
                            >
                              <option value="Verified">Verified (Live)</option>
                              <option value="In Review">In Review (Hidden)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block font-mono text-[10px] text-slate-400 mb-1">Skills Covered</label>
                          <input
                            type="text"
                            value={inlineForm.skillsCovered}
                            onChange={(e) => setInlineForm((prev) => ({ ...prev, skillsCovered: e.target.value }))}
                            className="admin-inline-input font-mono"
                            placeholder="React, Node.js, AWS..."
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Credential ID</label>
                            <input
                              type="text"
                              value={inlineForm.credentialId}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, credentialId: e.target.value }))}
                              className="admin-inline-input font-mono"
                              placeholder="ID..."
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Verify URL</label>
                            <input
                              type="url"
                              value={inlineForm.credentialUrl}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, credentialUrl: e.target.value }))}
                              className="admin-inline-input"
                              placeholder="https://..."
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              handleCancelInlineEdit();
                              handleEdit(cert);
                            }}
                            className="text-[11px] font-mono text-slate-400 hover:text-yellow-300 transition-colors"
                          >
                            Full Wizard →
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleCancelInlineEdit}
                              className="px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium transition-all"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-3 py-1 rounded-lg bg-gradient-to-r from-amber-300 to-yellow-500 hover:brightness-110 text-black text-xs font-extrabold transition-all shadow-md"
                            >
                              <i className="fa-solid fa-check mr-1 text-[10px]" /> Save
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <>
                        {/* Metadata Header */}
                        <div className="flex items-center justify-between text-[11px]">
                          <span
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleStartInlineEdit(cert);
                            }}
                            title="Double-click to edit inline"
                            className="font-mono font-bold uppercase tracking-wider text-yellow-400 truncate max-w-[65%] cursor-text"
                          >
                            {cert.issuer || 'Issuer'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {cert.category && (
                              <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[9px] text-indigo-300">
                                {cert.category}
                              </span>
                            )}
                            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                              {cert.issueDate || cert.year || '2025'}
                            </span>
                          </div>
                        </div>

                        {/* Title (Double-click to inline edit) */}
                        <h4
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            handleStartInlineEdit(cert);
                          }}
                          className="text-sm font-bold text-white line-clamp-1 hover:text-yellow-300 transition-colors cursor-text"
                          title={`${cert.title} (Double-click to edit inline)`}
                        >
                          {cert.title}
                        </h4>

                        {/* Skills pills */}
                        {cert.skillsCovered && (
                          <p
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleStartInlineEdit(cert);
                            }}
                            className="font-mono text-[11px] text-slate-400 line-clamp-1 cursor-text"
                            title={cert.skillsCovered}
                          >
                            Skills: <span className="text-slate-300">{cert.skillsCovered}</span>
                          </p>
                        )}

                        {/* Credential ID */}
                        {cert.credentialId && (
                          <p className="font-mono text-[10px] text-purple-400 truncate">
                            ID: {cert.credentialId}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Actions & Verification */}
                  {!isInlineEditing && (
                    <div className="space-y-2 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between text-xs">
                        {cert.credentialUrl ? (
                          <a
                            href={cert.credentialUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-[11px] text-emerald-400 hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fa-solid fa-check-circle text-[10px]" />
                            <span>Verify ↗</span>
                          </a>
                        ) : (
                          <span className="font-mono text-[10px] text-slate-500">
                            {cert.status === 'In Review' ? 'In Review' : 'Unlinked'}
                          </span>
                        )}

                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playTick();
                              setQrModalCert(cert);
                            }}
                            className="font-mono text-[11px] text-purple-400 hover:text-purple-300 inline-flex items-center gap-1 transition-colors"
                            title="Open QR Code"
                          >
                            <i className="fa-solid fa-qrcode text-[10px]" />
                            <span>QR Code</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playTick();
                              openCertificateLightbox({ ...cert, _adminPreview: true });
                            }}
                            className="font-mono text-[11px] text-yellow-400 hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fa-solid fa-eye text-[10px]" />
                            <span>Inspect</span>
                          </button>
                        </div>
                      </div>

                      {/* Buttons row */}
                      <div className="flex items-center justify-between gap-1 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicate(cert);
                          }}
                          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-white/20 hover:text-white transition-all flex items-center gap-1"
                          title="Duplicate as new certificate"
                        >
                          <i className="fa-solid fa-copy text-[10px]" />
                          <span>Clone</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartInlineEdit(cert);
                            }}
                            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-200 hover:border-yellow-400/40 hover:text-yellow-300 transition-all flex items-center gap-1"
                            title="Quick Inline Edit"
                          >
                            <i className="fa-solid fa-pen text-[10px]" />
                            <span>Inline</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEdit(cert);
                            }}
                            className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-yellow-300 hover:bg-yellow-500/20 transition-all flex items-center gap-1"
                            title="Edit in Full Modal Wizard"
                          >
                            <i className="fa-solid fa-sliders text-[10px]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(cert);
                            }}
                            className="rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 font-mono text-[11px] font-bold text-red-400 hover:bg-red-500/20 transition-all flex items-center justify-center"
                            title="Delete Certificate"
                          >
                            <i className="fa-solid fa-trash text-[10px]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 bg-black/20 p-8 text-center space-y-2">
            <i className="fa-solid fa-filter text-2xl text-slate-600 mb-1" />
            <p className="text-sm font-semibold text-white">No certificates match your search filters.</p>
            <p className="text-xs text-slate-400">
              Try adjusting your query, clearing category or issuer filters, or add a new certificate.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedIssuer('ALL');
                setSelectedCategory('ALL');
                setSelectedStatus('ALL');
              }}
              className="mt-2 rounded-xl border border-white/15 bg-white/5 px-4 py-1.5 font-mono text-xs text-slate-300 hover:text-white"
            >
              Reset All Filters
            </button>
          </div>
        )}
      </div>

      {/* PORTAL CONTEXT MENU */}
      {(() => {
        const targetCert = certificates.find((c) => c.id === contextMenu.certId);
        if (!contextMenu.visible || !targetCert) return null;
        const targetVerified = targetCert.status !== 'In Review' && targetCert.status !== 'draft';
        const targetIdx = certificates.findIndex((c) => c.id === targetCert.id);

        return (
          <AdminContextMenu
            visible={contextMenu.visible}
            x={contextMenu.x}
            y={contextMenu.y}
            title={targetCert.title || 'Certificate Actions'}
            onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
            items={[
              {
                id: 'inline',
                label: 'Quick Inline Edit',
                icon: 'fa-solid fa-pen',
                iconClass: 'text-amber-400',
                onClick: () => handleStartInlineEdit(targetCert)
              },
              {
                id: 'wizard',
                label: 'Edit Full Wizard',
                icon: 'fa-solid fa-pen-to-square',
                iconClass: 'text-yellow-400',
                onClick: () => handleEdit(targetCert)
              },
              {
                id: 'inspect',
                label: 'Inspect Lightbox',
                icon: 'fa-solid fa-expand',
                iconClass: 'text-yellow-300',
                onClick: () => openCertificateLightbox({ ...targetCert, _adminPreview: true })
              },
              {
                id: 'qr',
                label: 'Generate QR Code',
                icon: 'fa-solid fa-qrcode',
                iconClass: 'text-purple-400',
                onClick: () => setQrModalCert(targetCert),
                dividerAfter: true
              },
              {
                id: 'duplicate',
                label: 'Clone Credential',
                icon: 'fa-solid fa-copy',
                iconClass: 'text-sky-400',
                onClick: () => handleDuplicate(targetCert)
              },
              {
                id: 'feature',
                label: targetCert.featured ? 'Remove Featured' : 'Mark Featured',
                icon: 'fa-solid fa-star',
                iconClass: targetCert.featured ? 'text-amber-400' : 'text-slate-400',
                onClick: () => handleToggleFeatured(targetCert)
              },
              {
                id: 'verify',
                label: targetVerified ? 'Move to In Review' : 'Mark Verified & Live',
                icon: targetVerified ? 'fa-solid fa-eye-slash' : 'fa-solid fa-check-circle',
                iconClass: targetVerified ? 'text-slate-300' : 'text-emerald-400',
                onClick: () =>
                  handleQuickUpdateCert(
                    targetCert,
                    { status: targetVerified ? 'In Review' : 'Verified', published: !targetVerified },
                    targetVerified ? `"${targetCert.title}" set to In Review.` : `"${targetCert.title}" marked Verified!`
                  )
              },
              {
                id: 'copy',
                label: 'Copy Verify Link',
                icon: 'fa-solid fa-link',
                iconClass: 'text-emerald-400',
                onClick: () => {
                  const link = targetCert.credentialUrl || `${window.location.origin}/certificates`;
                  navigator.clipboard?.writeText(link);
                  showToast('Credential link copied!', 'fa-link');
                },
                dividerAfter: true
              },
              {
                id: 'moveUp',
                label: 'Move Up',
                icon: 'fa-solid fa-arrow-up',
                iconClass: 'text-slate-300',
                disabled: targetIdx <= 0,
                onClick: () => handleMoveOrder(targetCert, -1)
              },
              {
                id: 'moveDown',
                label: 'Move Down',
                icon: 'fa-solid fa-arrow-down',
                iconClass: 'text-slate-300',
                disabled: targetIdx === -1 || targetIdx >= certificates.length - 1,
                onClick: () => handleMoveOrder(targetCert, 1),
                dividerAfter: true
              },
              {
                id: 'delete',
                label: 'Delete Credential',
                icon: 'fa-solid fa-trash-can',
                danger: true,
                onClick: () => handleDelete(targetCert)
              }
            ]}
          />
        );
      })()}

      {/* QR Code Modal (Requirement 3) */}
      <CertificateQRCodeModal
        cert={qrModalCert}
        isOpen={Boolean(qrModalCert)}
        onClose={() => setQrModalCert(null)}
        showToast={showToast}
      />
    </div>
  );
}

export default AdminCertificates;
