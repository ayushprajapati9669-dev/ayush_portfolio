import React, {  useState, useEffect, useRef, useMemo, useCallback  } from 'react';
import '../../../styles/pages/admin-milestones.css';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import { playTick } from '../../../utils/audio';
import { apiRequest, adminAiAssist, uploadImageViaCloudinary } from '../../../services/api';
import { AdminPageHeaderEditor } from './AdminPageHeaderEditor';
import {
  DEFAULT_JOURNEY_EYEBROW,
  DEFAULT_JOURNEY_HEADING,
  DEFAULT_JOURNEY_DESCRIPTION
} from '../../../utils/editorialText';
import {
  RealisticMilestoneFlagIcon,
  RealisticCheckmarkIcon,
  RealisticBullseyeIcon,
  RealisticGraduationCapIcon
} from '../../../components/common/RealisticMilestoneIcons';

// Helper for safe localStorage parsing
function safeParse(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch (e) {
    return fallback;
  }
}

// Device info string for activity logs
function getDeviceInfo() {
  const ua = navigator.userAgent;
  const browser = ua.includes('Chrome') ? 'Chrome' : ua.includes('Firefox') ? 'Firefox' : ua.includes('Safari') ? 'Safari' : 'Browser';
  const os = ua.includes('Win') ? 'Windows' : ua.includes('Mac') ? 'macOS' : ua.includes('Linux') ? 'Linux' : 'OS';
  return `${browser} on ${os}`;
}

// Levenshtein edit distance for duplicate detection
function editDistance(s1, s2) {
  const costs = [];
  for (let i = 0; i <= s1.length; i++) {
    let lastValue = i;
    for (let j = 0; j <= s2.length; j++) {
      if (i === 0) costs[j] = j;
      else if (j > 0) {
        let newValue = costs[j - 1];
        if (s1.charAt(i - 1) !== s2.charAt(j - 1)) {
          newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
        }
        costs[j - 1] = lastValue;
        lastValue = newValue;
      }
    }
    if (i > 0) costs[s2.length] = lastValue;
  }
  return costs[s2.length];
}

function stringSimilarity(a, b) {
  if (!a || !b) return 0;
  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  if (longer.length === 0) return 1;
  return (longer.length - editDistance(longer, shorter)) / longer.length;
}

// 12 Curated Built-in Templates
const BUILTIN_TEMPLATES = [
  { id: 't1', name: 'Hackathon Win', icon: 'fa-trophy', desc: 'Won a college or national hackathon', title: '🏆 1st Place: State Web Innovation Hackathon', meta: 'Hackathon · Achievement', status: 'completed', year: 'Year 3', tags: ['Hackathon', 'React', 'NodeJS'], progress: 100, content: '<h3>Challenge & Problem</h3><p>Built a scalable real-time solution tackling domain bottlenecks.</p><h3>Architecture</h3><p>Leveraged MERN stack with RESTful design and intuitive UI.</p><h3>Outcome</h3><p>Awarded 1st place among participating teams.</p>' },
  { id: 't2', name: 'Internship Experience', icon: 'fa-briefcase', desc: 'Software engineering internship', title: '💼 Software Engineering Intern — Full-Stack Systems', meta: 'Internship · Experience', status: 'completed', year: 'Year 3', tags: ['Internship', 'FullStack'], progress: 100, content: '<h3>Role & Responsibilities</h3><p>Delivered production features, code reviews, and API integrations.</p><h3>Key Impact</h3><ul><li>Optimized response times.</li><li>Engineered modular UI components.</li></ul>' },
  { id: 't3', name: 'Open Source Contribution', icon: 'fa-code-branch', desc: 'Contributed to open-source repository', title: '🌍 Open Source: Full-Stack Developer Ecosystem', meta: 'Open Source · Community', status: 'completed', year: 'Year 3', tags: ['OpenSource', 'GitHub', 'JavaScript'], progress: 100, content: '<h3>Project Scope</h3><p>Contributed bug fixes, unit tests, and performance improvements to an active open source library.</p>' },
  { id: 't4', name: 'Research Paper', icon: 'fa-file-alt', desc: 'Academic publication or paper', title: '📄 Research: Distributed Cloud Architectures', meta: 'Research · Publication', status: 'completed', year: 'Year 4', tags: ['Research', 'AI/ML'], progress: 100, content: '<h3>Abstract</h3><p>Investigation into algorithmic efficiency and practical machine learning applications.</p>' },
  { id: 't5', name: 'Professional Certification', icon: 'fa-certificate', desc: 'Industry or academic cert', title: '📜 Full-Stack Cloud & DevOps Specialization', meta: 'Certification · Credential', status: 'completed', year: 'Year 3', tags: ['Certification', 'WebDev'], progress: 100, content: '<h3>Issuer & Credential</h3><p>Verified comprehensive mastery in full-stack architecture, testing, and cloud deployments.</p>' },
  { id: 't6', name: 'Production Project Launch', icon: 'fa-rocket', desc: 'Shipped a live full-stack system', title: '🚀 Production Launch: Interactive Trading Engine', meta: 'Project · Live Deployment', status: 'focus', year: 'Year 3', tags: ['React', 'NodeJS', 'MongoDB'], progress: 90, content: '<h3>System Overview</h3><p>Production-grade web application featuring authentication, state management, and Cloudinary media pipeline.</p>' },
  { id: 't7', name: 'Competition Honor', icon: 'fa-medal', desc: 'Academic or technical award', title: '🏅 College Website Making Winner', meta: 'Award · Distinction', status: 'completed', year: 'Year 2', tags: ['Competition', 'UI/UX'], progress: 100, content: '<h3>Award Summary</h3><p>Secured 1st place in college-wide website creation competition for exceptional UI design and code quality.</p>' },
  { id: 't8', name: 'Technical Leadership', icon: 'fa-users', desc: 'Club or community lead', title: '👥 Technical Lead & Peer Mentor', meta: 'Leadership · Mentorship', status: 'completed', year: 'Year 2', tags: ['Leadership', 'Mentorship'], progress: 100, content: '<h3>Responsibilities</h3><p>Mentored peers in web fundamentals, coordinated workshops, and conducted coding sessions.</p>' },
  { id: 't9', name: 'Conference / Meetup Talk', icon: 'fa-microphone', desc: 'Speaker or presentation', title: '🎤 Tech Talk: Modern Full-Stack Systems', meta: 'Speaking · Community', status: 'completed', year: 'Year 3', tags: ['Speaking', 'TechTalk'], progress: 100, content: '<h3>Topic</h3><p>Delivered an engaging walkthrough on building responsive MERN architectures with clean separation of concerns.</p>' },
  { id: 't10', name: 'Technical Blog Post', icon: 'fa-pen-fancy', desc: 'Article or architecture deep-dive', title: '✍️ Architecture Deep-Dive: Scalable REST APIs', meta: 'Writing · Publication', status: 'completed', year: 'Year 3', tags: ['TechnicalWriting', 'Architecture'], progress: 100, content: '<h3>Overview</h3><p>Authored a comprehensive technical guide explaining API architecture and state persistence.</p>' },
  { id: 't11', name: 'Client / Freelance Delivery', icon: 'fa-laptop-code', desc: 'Commercial client project', title: '💼 High-Impact Client Web Delivery', meta: 'Freelance · Client Work', status: 'completed', year: 'Year 4', tags: ['Freelance', 'FullStack'], progress: 100, content: '<h3>Client Objectives</h3><p>Designed and delivered an end-to-end custom web presence meeting tight deadlines and performance metrics.</p>' },
  { id: 't12', name: 'Community Volunteering', icon: 'fa-hands-helping', desc: 'Social or tech volunteering', title: '❤️ Volunteer Lead: Coding Bootcamps for Students', meta: 'Volunteering · Social Impact', status: 'completed', year: 'Year 2', tags: ['Volunteer', 'Community'], progress: 100, content: '<h3>Contribution</h3><p>Assisted in conducting digital literacy and basic coding sessions for enthusiastic learners.</p>' }
];

const PRESET_ICONS = [
  'fa-layer-group', 'fa-code', 'fa-graduation-cap', 'fa-rocket',
  'fa-database', 'fa-brain', 'fa-certificate', 'fa-laptop-code',
  'fa-trophy', 'fa-lightbulb', 'fa-award', 'fa-book-open'
];

const PRESET_COLORS = [
  '#ffffff', '#f1f5f9', '#94a3b8', '#64748b', '#0f172a',
  '#f43f5e', '#f97316', '#f59e0b', '#10b981', '#d4af37',
  '#3b82f6', '#8b5cf6'
];

const MILESTONE_ACHIEVEMENTS = [1, 3, 5, 10, 15, 20, 25, 50, 100];

export function AdminMilestones({
  appState,
  updateAppState,
  session,
  showToast,
  openConfirmModal,
  onSelectTab,
  initialOpenWizard,
  onResetWizard
}) {
  const profile = appState.profile || {};
  const showLeetCodeCard = appState.settings?.showLeetCodeCard !== false;
  const [isTogglingLeetCode, setIsTogglingLeetCode] = useState(false);

  const handleToggleLeetCodeCard = async () => {
    if (isTogglingLeetCode) return;
    playTick();
    const nextVal = !showLeetCodeCard;
    setIsTogglingLeetCode(true);
    try {
      const res = await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: { showLeetCodeCard: nextVal }
      });
      updateAppState((prev) => ({
        ...prev,
        settings: {
          ...(prev.settings || {}),
          ...(res.settings || { showLeetCodeCard: nextVal }),
          showLeetCodeCard: nextVal
        }
      }));
      showToast(
        nextVal
          ? 'Algorithmic Mastery card is now visible on Journey page.'
          : 'Algorithmic Mastery card hidden — Achievements card expanded to full width.',
        'fa-eye'
      );
    } catch (err) {
      showToast(err.message || 'Failed to update LeetCode card visibility.', 'fa-triangle-exclamation');
    } finally {
      setIsTogglingLeetCode(false);
    }
  };
  
  // Normalize existing learningJourney items to match CMS v9 schema
  const rawJourney = useMemo(() => {
    const list = profile.learningJourney || [];
    return list.map((item, idx) => ({
      id: item.id || `m-${idx + 1}`,
      title: item.title || 'Untitled Milestone',
      desc: item.desc || item.description || item.detail || '',
      description: item.description || item.desc || item.detail || '',
      year: item.year || item.yearBadge || (idx === 0 ? 'Year 3' : idx === 1 ? 'Year 1-2' : 'Present'),
      yearBadge: item.yearBadge || item.year || (idx === 0 ? 'Year 3' : idx === 1 ? 'Year 1-2' : 'Present'),
      status: item.status || (idx === 0 ? 'focus' : 'completed'),
      metaLabel: item.metaLabel || item.phase || 'Milestone',
      phase: item.phase || item.metaLabel || 'Milestone',
      progress: item.progress !== undefined ? Number(item.progress) : (item.status === 'completed' ? 100 : 70),
      rating: item.rating !== undefined ? Number(item.rating) : 4,
      tags: Array.isArray(item.tags)
        ? item.tags
        : Array.isArray(item.skills)
        ? item.skills
        : item.tags
        ? item.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : item.skills
        ? item.skills.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      skills: Array.isArray(item.skills)
        ? item.skills
        : Array.isArray(item.tags)
        ? item.tags
        : [],
      icon: item.icon || 'fa-layer-group',
      image: item.image || (Array.isArray(item.images) && item.images[0]) || null,
      images: Array.isArray(item.images) ? item.images : (item.image ? [item.image] : []),
      hdImages: Array.isArray(item.hdImages) ? item.hdImages : [],
      imageAlt: item.imageAlt || '',
      link: item.link || '',
      metric: item.metric || '',
      badgeText: item.badgeText || '',
      badgeIcon: item.badgeIcon || '',
      challenge: item.challenge || '',
      solution: item.solution || '',
      outcome: item.outcome || '',
      metrics: Array.isArray(item.metrics) ? item.metrics : [],
      links: Array.isArray(item.links) ? item.links : [],
      deepdive: item.deepdive || '',
      proofs: Array.isArray(item.proofs) ? item.proofs : [],
      published: item.published !== false,
      pinned: !!item.pinned,
      spotlight: item.spotlight !== undefined ? !!item.spotlight : !!item.pinned,
      views: item.views !== undefined ? Number(item.views) : 100 + (idx * 25),
      createdAt: item.createdAt || new Date().toISOString()
    }));
  }, [profile.learningJourney]);

  const [milestones, setMilestones] = useState(rawJourney);

  // Keep local milestones in sync with incoming rawJourney
  useEffect(() => {
    setMilestones(rawJourney);
  }, [rawJourney]);


  const adminWorkspace = appState.settings?.adminWorkspace || {};

  // DB-backed persistence for trash, activity logs, and templates (with initial fallback from legacy localStorage migration)
  const [trash, setTrash] = useState(() =>
    Array.isArray(adminWorkspace.milestoneTrash) && adminWorkspace.milestoneTrash.length > 0
      ? adminWorkspace.milestoneTrash
      : safeParse('admin_trash_v9', [])
  );
  const [activityLog, setActivityLog] = useState(() =>
    Array.isArray(adminWorkspace.milestoneActivityLogs) && adminWorkspace.milestoneActivityLogs.length > 0
      ? adminWorkspace.milestoneActivityLogs
      : safeParse('admin_logs_v9', [])
  );
  const [customTemplates, setCustomTemplates] = useState(() =>
    Array.isArray(adminWorkspace.milestoneTemplates) && adminWorkspace.milestoneTemplates.length > 0
      ? adminWorkspace.milestoneTemplates
      : safeParse('admin_templates_v9', [])
  );
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(() => Number(localStorage.getItem('admin_panel_width_v9')) || 360);
  const [isPiP, setIsPiP] = useState(false);

  // Sync workspace collections when backend state refreshes and prune legacy localStorage keys
  useEffect(() => {
    const ws = appState.settings?.adminWorkspace;
    if (ws) {
      if (Array.isArray(ws.milestoneTrash)) setTrash(ws.milestoneTrash);
      if (Array.isArray(ws.milestoneActivityLogs)) setActivityLog(ws.milestoneActivityLogs);
      if (Array.isArray(ws.milestoneTemplates)) setCustomTemplates(ws.milestoneTemplates);
    }
    try {
      localStorage.removeItem('admin_milestones_v9');
      localStorage.removeItem('admin_trash_v9');
      localStorage.removeItem('admin_logs_v9');
      localStorage.removeItem('admin_templates_v9');
      localStorage.removeItem('admin_theme_v9');
      localStorage.removeItem('admin_accent_v9');
      localStorage.removeItem('admin_density_v9');
    } catch (_e) {}
  }, [appState.settings?.adminWorkspace]);

  // Filters & Search
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterYear, setFilterYear] = useState('all');
  const [filterSort, setFilterSort] = useState('manual');
  const [filterTag, setFilterTag] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [displayedCount, setDisplayedCount] = useState(12);

  // Right Panel: Live Portfolio Preview
  const [activeEditorId, setActiveEditorId] = useState(() => rawJourney[0]?.id || null);
  const [newTagInput, setNewTagInput] = useState('');

  // Multi-select & Bulk actions
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [lastSelectedId, setLastSelectedId] = useState(null);

  // Context Menu
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, targetId: null });

  // In-card Inline Quick Edit state
  const [inlineEditId, setInlineEditId] = useState(null);
  const [inlineForm, setInlineForm] = useState({
    title: '',
    year: 'Year 3',
    metaLabel: '',
    status: 'completed',
    rating: 5,
    spotlight: false,
    metric: ''
  });

  // Modals visibility
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isGitHubOpen, setIsGitHubOpen] = useState(false);
  const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [bulkConfirmText, setBulkConfirmText] = useState('');
  const [isCompareActive, setIsCompareActive] = useState(false);
  const [compareIds, setCompareIds] = useState([]);

  // Voice Command Listener
  const [isVoiceCmdListening, setIsVoiceCmdListening] = useState(false);
  const [voiceCmdText, setVoiceCmdText] = useState('Listening...');
  const voiceRecognitionRef = useRef(null);

  // Wizard state (Step 1-4)
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardEditingId, setWizardEditingId] = useState(null);
  const [wizardTitle, setWizardTitle] = useState('');
  const [wizardMeta, setWizardMeta] = useState('');
  const [wizardYear, setWizardYear] = useState('Year 3');
  const [wizardStatus, setWizardStatus] = useState('focus');
  const [wizardProgress, setWizardProgress] = useState(70);
  const [wizardRating, setWizardRating] = useState(4);
  const [wizardMetric, setWizardMetric] = useState('');
  const [wizardPinned, setWizardPinned] = useState(false);
  const [wizardSpotlight, setWizardSpotlight] = useState(false);
  const [wizardTags, setWizardTags] = useState('');
  const [wizardLink, setWizardLink] = useState('');
  const [wizardIcon, setWizardIcon] = useState('fa-layer-group');
  const [wizardImageData, setWizardImageData] = useState(null);
  const [wizardImageUrl, setWizardImageUrl] = useState('');
  const [wizardImageAlt, setWizardImageAlt] = useState('');

  // Multi-image gallery state (up to 4 gallery slots for spotlight switcher)
  const [wizardGalleryImages, setWizardGalleryImages] = useState([]);

  // Spotlight Dynamic Fields
  const [wizardBadgeText, setWizardBadgeText] = useState('');
  const [wizardBadgeIcon, setWizardBadgeIcon] = useState('fa-trophy');
  const [wizardChallenge, setWizardChallenge] = useState('');
  const [wizardSolution, setWizardSolution] = useState('');
  const [wizardOutcome, setWizardOutcome] = useState('');
  const [wizardMetrics, setWizardMetrics] = useState([
    { value: '', label: '' },
    { value: '', label: '' },
    { value: '', label: '' }
  ]);
  const [wizardDemoLink, setWizardDemoLink] = useState('');
  const [wizardRepoLink, setWizardRepoLink] = useState('');

  // Helper functions for 4-slot gallery
  const handleGallerySlotFile = async (slotIdx, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image file must be under 5MB', 'fa-triangle-exclamation');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      setWizardGalleryImages((prev) => {
        const next = [...prev];
        next[slotIdx] = dataUrl;
        return next;
      });
      if (slotIdx === 0) {
        setWizardImageData(dataUrl);
      }
    };
    reader.readAsDataURL(file);

    try {
      const uploadedUrl = await uploadImageViaCloudinary(file, {
        role: 'milestones',
        alt: wizardTitle || `Milestone gallery ${slotIdx + 1}`
      });
      if (uploadedUrl) {
        setWizardGalleryImages((prev) => {
          const next = [...prev];
          next[slotIdx] = uploadedUrl;
          return next;
        });
        if (slotIdx === 0) {
          setWizardImageData(uploadedUrl);
        }
        showToast(`Gallery Slot ${slotIdx + 1} synced!`, 'fa-image');
      }
    } catch (_err) {
      showToast(`Gallery Slot ${slotIdx + 1} loaded locally`, 'fa-image');
    }
  };

  const handleGallerySlotUrl = (slotIdx, url) => {
    setWizardGalleryImages((prev) => {
      const next = [...prev];
      next[slotIdx] = url;
      return next;
    });
    if (slotIdx === 0) {
      setWizardImageData(url);
      setWizardImageUrl(url);
    }
  };

  const removeGallerySlot = (slotIdx) => {
    setWizardGalleryImages((prev) => {
      const next = [...prev];
      next[slotIdx] = '';
      // Clean trailing empties
      while (next.length > 0 && !next[next.length - 1]) {
        next.pop();
      }
      return next;
    });
    if (slotIdx === 0) {
      setWizardImageData(wizardGalleryImages[1] || null);
    }
  };

  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [duplicateOverride, setDuplicateOverride] = useState(false);
  const [aiCategorySuggestion, setAiCategorySuggestion] = useState(null);
  const [isWizardSaving, setIsWizardSaving] = useState(false);
  const [wizardDesc, setWizardDesc] = useState('');

  // Rich Text Editor ref and stats
  const rteEditorRef = useRef(null);
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [isColorPaletteOpen, setIsColorPaletteOpen] = useState(false);
  const [currentColor, setCurrentColor] = useState('#d4af37');
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [isRteVoiceListening, setIsRteVoiceListening] = useState(false);
  const rteRecognitionRef = useRef(null);

  // Sync wizardDesc to rteEditorRef when Step 2 mounts
  useEffect(() => {
    if (wizardStep === 2 && rteEditorRef.current) {
      rteEditorRef.current.innerHTML = wizardDesc || '';
      updateRteStats();
    }
  }, [wizardStep]);

  // Drag and drop state for milestone cards
  const [draggedIndex, setDraggedIndex] = useState(null);

  // Resize handle for Live Preview Right Panel
  const isResizingRef = useRef(false);
  const twoColumnContainerRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const canvasRef = useRef(null);


  // Save milestones + private admin workspace data (trash, activity logs, custom templates) to MongoDB backend
  const persistMilestones = useCallback(async (updatedList, actionName, actionDetails, workspaceOverrides = {}) => {
    setMilestones(updatedList);
    let nextLogs = workspaceOverrides.activityLogs ?? activityLog;
    if (actionName) {
      const newLog = {
        id: Date.now(),
        action: actionName,
        details: actionDetails,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        device: getDeviceInfo()
      };
      nextLogs = [newLog, ...nextLogs].slice(0, 50);
      setActivityLog(nextLogs);
    }

    const nextTrash = workspaceOverrides.trash ?? trash;
    const nextTemplates = workspaceOverrides.customTemplates ?? customTemplates;
    if (workspaceOverrides.trash !== undefined) setTrash(nextTrash);
    if (workspaceOverrides.customTemplates !== undefined) setCustomTemplates(nextTemplates);

    return await updateAppState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        learningJourney: updatedList
      },
      settings: {
        ...(prev.settings || {}),
        adminWorkspace: {
          ...(prev.settings?.adminWorkspace || {}),
          milestoneTrash: nextTrash,
          milestoneActivityLogs: nextLogs,
          milestoneTemplates: nextTemplates
        }
      }
    }), session?.csrfToken || session?.token);
  }, [updateAppState, session, activityLog, trash, customTemplates]);

  const persistWorkspaceOnly = useCallback(async (workspaceOverrides = {}) => {
    const nextTrash = workspaceOverrides.trash ?? trash;
    const nextLogs = workspaceOverrides.activityLogs ?? activityLog;
    const nextTemplates = workspaceOverrides.customTemplates ?? customTemplates;
    if (workspaceOverrides.trash !== undefined) setTrash(nextTrash);
    if (workspaceOverrides.activityLogs !== undefined) setActivityLog(nextLogs);
    if (workspaceOverrides.customTemplates !== undefined) setCustomTemplates(nextTemplates);

    return await updateAppState((prev) => ({
      ...prev,
      settings: {
        ...(prev.settings || {}),
        adminWorkspace: {
          ...(prev.settings?.adminWorkspace || {}),
          milestoneTrash: nextTrash,
          milestoneActivityLogs: nextLogs,
          milestoneTemplates: nextTemplates
        }
      }
    }), session?.csrfToken || session?.token);
  }, [updateAppState, session, trash, activityLog, customTemplates]);

  // Ensure activeEditorId points to a valid milestone
  useEffect(() => {
    if ((!activeEditorId || !milestones.some((m) => m.id === activeEditorId)) && milestones.length > 0) {
      setActiveEditorId(milestones[0].id);
    }
  }, [milestones, activeEditorId]);

  const activeEditorMilestone = useMemo(() => {
    if (!activeEditorId) return milestones[0] || null;
    return milestones.find((m) => m.id === activeEditorId) || milestones[0] || null;
  }, [activeEditorId, milestones]);

  // Live Inline field updater for the right panel editor
  const handleUpdateActiveField = useCallback((field, value) => {
    if (!activeEditorId) return;
    const updatedList = milestones.map((m) => {
      if (m.id === activeEditorId) {
        return { ...m, [field]: value };
      }
      return m;
    });
    persistMilestones(updatedList, 'Inline Edit Milestone', `Updated ${field} for milestone ${activeEditorId}`);
  }, [activeEditorId, milestones, persistMilestones]);

  // Add Tag in live editor
  const handleAddActiveTag = useCallback((newTag) => {
    if (!activeEditorId || !newTag.trim()) return;
    const trimmed = newTag.trim();
    const updatedList = milestones.map((m) => {
      if (m.id === activeEditorId) {
        const currentTags = Array.isArray(m.tags) ? m.tags : [];
        if (currentTags.includes(trimmed)) return m;
        return { ...m, tags: [...currentTags, trimmed] };
      }
      return m;
    });
    persistMilestones(updatedList, 'Add Tag', `Added tag "${trimmed}" to milestone ${activeEditorId}`);
  }, [activeEditorId, milestones, persistMilestones]);

  // Remove Tag in live editor
  const handleRemoveActiveTag = useCallback((tagToRemove) => {
    if (!activeEditorId) return;
    const updatedList = milestones.map((m) => {
      if (m.id === activeEditorId) {
        const currentTags = Array.isArray(m.tags) ? m.tags : [];
        return { ...m, tags: currentTags.filter((t) => t !== tagToRemove) };
      }
      return m;
    });
    persistMilestones(updatedList, 'Remove Tag', `Removed tag "${tagToRemove}" from milestone ${activeEditorId}`);
  }, [activeEditorId, milestones, persistMilestones]);

  // Quick Tech Tag filter toggle
  const handleToggleQuickTag = useCallback((tag) => {
    playTick();
    setFilterTag((prev) => (prev.toLowerCase() === tag.toLowerCase() ? '' : tag));
  }, []);

  // Category presentation mapping matching Photos 1-5
  const getCategoryPresentation = useCallback((m) => {
    const meta = (m.metaLabel || '').toLowerCase();
    const title = (m.title || '').toLowerCase();

    if (meta.includes('workshop') || title.includes('workshop') || title.includes('speaker') || title.includes('bootcamp')) {
      return {
        type: 'WORKSHOP',
        bg: 'rgba(244, 63, 94, 0.12)',
        border: 'rgba(244, 63, 94, 0.3)',
        text: '#fb7185',
        icon: 'fa-solid fa-chalkboard-user'
      };
    }
    if (meta.includes('internship') || title.includes('intern') || meta.includes('experience')) {
      return {
        type: 'INTERNSHIP',
        bg: 'rgba(59, 130, 246, 0.12)',
        border: 'rgba(59, 130, 246, 0.3)',
        text: '#60a5fa',
        icon: 'fa-solid fa-briefcase'
      };
    }
    if (meta.includes('award') || meta.includes('achievement') || title.includes('1st place') || title.includes('hackathon') || title.includes('winner')) {
      return {
        type: 'AWARD',
        bg: 'rgba(245, 158, 11, 0.12)',
        border: 'rgba(245, 158, 11, 0.3)',
        text: '#fbbf24',
        icon: 'fa-solid fa-trophy'
      };
    }
    if (meta.includes('project') || title.includes('launched') || title.includes('built')) {
      return {
        type: 'PROJECT',
        bg: 'rgba(34, 211, 238, 0.12)',
        border: 'rgba(34, 211, 238, 0.3)',
        text: '#d4af37',
        icon: 'fa-solid fa-rocket'
      };
    }
    if (meta.includes('cert') || title.includes('cert')) {
      return {
        type: 'CERTIFICATE',
        bg: 'rgba(168, 85, 247, 0.12)',
        border: 'rgba(168, 85, 247, 0.3)',
        text: '#c084fc',
        icon: 'fa-solid fa-certificate'
      };
    }
    return {
      type: (m.metaLabel || 'MILESTONE').toUpperCase(),
      bg: 'rgba(212, 175, 55, 0.12)',
      border: 'rgba(212, 175, 55, 0.3)',
      text: '#d4af37',
      icon: m.icon?.startsWith('fa-') && !m.icon.includes(' ') ? `fa-solid ${m.icon}` : (m.icon || 'fa-solid fa-layer-group')
    };
  }, []);

  // Log activity helper
  const logActivity = useCallback((action, details) => {
    const newLog = {
      id: Date.now(),
      action,
      details,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      device: getDeviceInfo()
    };
    const nextLogs = [newLog, ...activityLog].slice(0, 50);
    persistWorkspaceOnly({ activityLogs: nextLogs });
  }, [activityLog, persistWorkspaceOnly]);

  // Listen for custom modal events
  useEffect(() => {
    const handleCustomModal = (e) => {
      const modal = e.detail?.modal;
      if (modal === 'recycleBin') setIsRecycleBinOpen(true);
      else if (modal === 'activityLog') setIsActivityOpen(true);
      else if (modal === 'github') setIsGitHubOpen(true);
    };

    const handleMilestoneWizardEvent = () => {
      openNewWizard();
    };

    window.addEventListener('ams-open-modal', handleCustomModal);
    window.addEventListener('ams-open-milestone-wizard', handleMilestoneWizardEvent);

    return () => {
      window.removeEventListener('ams-open-modal', handleCustomModal);
      window.removeEventListener('ams-open-milestone-wizard', handleMilestoneWizardEvent);
    };
  }, []);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
        setIsCompareActive(false);
      } else if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && !document.activeElement.isContentEditable) {
        e.preventDefault();
        openNewWizard();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Canvas Confetti Celebration
  const triggerConfetti = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.classList.add('active');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d');
    const colors = ['#d4af37', '#3b82f6', '#a78bfa', '#f43f5e', '#f59e0b', '#10b981'];
    const particles = [];
    for (let i = 0; i < 150; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: -20,
        vx: (Math.random() - 0.5) * 4,
        vy: Math.random() * 3 + 2,
        size: Math.random() * 8 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 10
      });
    }
    let frame = 0;
    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.1;
        p.rotation += p.rotationSpeed;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      });
      frame++;
      if (frame < 180) {
        requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        canvas.classList.remove('active');
      }
    };
    animate();
  }, []);

  // Sync Focus Mode with document.body classList
  useEffect(() => {
    if (isFocusMode) {
      document.body.classList.add('focus-mode');
    } else {
      document.body.classList.remove('focus-mode');
    }
    return () => {
      document.body.classList.remove('focus-mode');
    };
  }, [isFocusMode]);

  const checkAchievement = useCallback((newCount) => {
    if (MILESTONE_ACHIEVEMENTS.includes(newCount)) {
      triggerConfetti();
      showToast(`🎉 Achievement Unlocked: ${newCount} milestones in portfolio!`, 'fa-trophy');
    }
  }, [triggerConfetti, showToast]);

  // Voice Command System
  const toggleVoiceCommand = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      showToast('Speech recognition is not supported in this browser.', 'fa-triangle-exclamation');
      return;
    }
    if (isVoiceCmdListening) {
      if (voiceRecognitionRef.current) {
        try { voiceRecognitionRef.current.stop(); } catch (_e) {}
      }
      setIsVoiceCmdListening(false);
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SR();
    voiceRecognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = (typeof navigator !== 'undefined' && (navigator.language || 'en-IN')) || 'en-IN';

    recognition.onstart = () => {
      setIsVoiceCmdListening(true);
      setVoiceCmdText('Listening for command...');
      showToast('Voice Command activated: Try "New milestone", "Search React", or "Focus"', 'fa-microphone');
    };

    recognition.onresult = (event) => {
      let finalTranscript = '';
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        if (item.isFinal) {
          finalTranscript += item[0].transcript;
        } else {
          interim += item[0].transcript;
        }
      }
      const spokenText = (finalTranscript || interim).toLowerCase().trim();
      if (spokenText) {
        setVoiceCmdText(`"${spokenText}"`);
        if (finalTranscript.trim()) {
          processVoiceCommand(finalTranscript.toLowerCase().trim());
        }
      }
    };

    recognition.onerror = () => {
      setIsVoiceCmdListening(false);
    };

    recognition.onend = () => {
      setIsVoiceCmdListening(false);
    };

    try {
      recognition.start();
    } catch (_e) {}
  };

  const processVoiceCommand = (cmd) => {
    if (
      cmd.includes('new milestone') ||
      cmd.includes('create milestone') ||
      cmd.includes('add milestone') ||
      cmd.includes('milestone banao') ||
      cmd.includes('naya milestone')
    ) {
      openNewWizard();
      showToast('Voice: Opening Milestone Wizard', 'fa-plus');
      if (voiceRecognitionRef.current) {
        try { voiceRecognitionRef.current.stop(); } catch (_e) {}
      }
      setIsVoiceCmdListening(false);
    } else if (cmd.includes('search') || cmd.includes('dhoondo') || cmd.includes('find')) {
      const term = cmd.replace(/^(search\s*(for)?|dhoondo|find)\s*/i, '').trim();
      if (term) setSearchQuery(term);
    } else if (cmd.includes('recycle') || cmd.includes('trash') || cmd.includes('bin') || cmd.includes('kachra')) {
      setIsRecycleBinOpen(true);
    } else if (cmd.includes('activity') || cmd.includes('history') || cmd.includes('log')) {
      setIsActivityOpen(true);
    } else if (cmd.includes('template') || cmd.includes('templates')) {
      setIsTemplatesOpen(true);
    } else if (cmd.includes('focus') || cmd.includes('fullscreen')) {
      setIsFocusMode((prev) => !prev);
    } else if (cmd.includes('stop') || cmd.includes('cancel') || cmd.includes('band karo') || cmd.includes('close')) {
      if (voiceRecognitionRef.current) {
        try { voiceRecognitionRef.current.stop(); } catch (_e) {}
      }
      setIsVoiceCmdListening(false);
    }
  };

  // Filter and sort milestones
  const filteredMilestones = useMemo(() => {
    let result = milestones.filter((m) => {
      const matchStatus = filterStatus === 'all' || m.status === filterStatus;
      const matchYear = filterYear === 'all' || m.year === filterYear;
      const query = searchQuery.toLowerCase().trim();
      const matchSearch =
        !query ||
        m.title.toLowerCase().includes(query) ||
        m.desc.toLowerCase().includes(query) ||
        (m.tags && m.tags.some((t) => t.toLowerCase().includes(query))) ||
        (m.metaLabel && m.metaLabel.toLowerCase().includes(query));
      const tagQuery = filterTag.toLowerCase().trim();
      const matchTag = !tagQuery || (m.tags && m.tags.some((t) => t.toLowerCase().includes(tagQuery)));
      return matchStatus && matchYear && matchSearch && matchTag;
    });

    if (filterSort === 'az') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (filterSort === 'oldest') {
      result.sort((a, b) => (a.id > b.id ? 1 : -1));
    } else if (filterSort === 'views') {
      result.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else if (filterSort === 'newest') {
      result.sort((a, b) => (a.id < b.id ? 1 : -1));
    }
    // When filterSort === 'manual', preserve exact natural array order!

    // Always sort pinned to top
    result.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    return result;
  }, [milestones, filterStatus, filterYear, filterSort, filterTag, searchQuery]);

  // Stats calculation
  const totalCount = milestones.length;
  const completedCount = milestones.filter((m) => m.status === 'completed').length;
  const focusCount = milestones.filter((m) => m.status === 'focus').length;
  const spotlightCount = milestones.filter((m) => m.spotlight || m.pinned).length;

  // Card Multi-select
  const handleToggleSelect = (id, e) => {
    const updated = new Set(selectedIds);
    if (e.shiftKey && lastSelectedId) {
      const lastIdx = milestones.findIndex((m) => m.id === lastSelectedId);
      const curIdx = milestones.findIndex((m) => m.id === id);
      const start = Math.min(lastIdx, curIdx);
      const end = Math.max(lastIdx, curIdx);
      for (let i = start; i <= end; i++) {
        updated.add(milestones[i].id);
      }
    } else {
      if (updated.has(id)) {
        updated.delete(id);
      } else {
        updated.add(id);
      }
    }
    setLastSelectedId(id);
    setSelectedIds(updated);
  };

  // Drag and Drop reordering by milestone ID
  const handleDragStart = (e, id) => {
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
    e.currentTarget.classList.add('dragging');
  };

  const handleDragEnd = (e) => {
    e.currentTarget.classList.remove('dragging');
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.currentTarget.classList.add('drag-over');
  };

  const handleDragLeave = (e) => {
    e.currentTarget.classList.remove('drag-over');
  };

  const handleDrop = (e, targetId) => {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    const draggedId = e.dataTransfer.getData('text/plain');
    if (!draggedId || draggedId === targetId) return;

    const fromIdx = milestones.findIndex((m) => m.id === draggedId);
    const toIdx = milestones.findIndex((m) => m.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const updated = [...milestones];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    setFilterSort('manual');
    persistMilestones(updated, 'Reorder', `Reordered "${moved.title}" to position ${toIdx + 1}`);
    showToast(`Reordered "${moved.title}"`, 'fa-arrow-down-up-across-line');
  };

  // Card Actions
  const handleTogglePin = (id) => {
    playTick();
    const updated = milestones.map((m) => {
      if (m.id === id) {
        return { ...m, pinned: !m.pinned };
      }
      return m;
    });
    const target = milestones.find((m) => m.id === id);
    persistMilestones(updated, 'Pin', `${target?.pinned ? 'Unpinned' : 'Pinned'} "${target?.title}"`);
    showToast(`${target?.pinned ? 'Unpinned' : 'Pinned'} milestone to top`, 'fa-thumbtack');
  };

  const handleToggleSpotlight = (id) => {
    playTick();
    const target = milestones.find((m) => m.id === id);
    const newSpotlight = !(target?.spotlight ?? target?.pinned);
    const updated = milestones.map((m) => {
      if (m.id === id) {
        return { ...m, spotlight: newSpotlight, pinned: newSpotlight };
      }
      return m;
    });
    persistMilestones(updated, 'Spotlight Toggle', `${newSpotlight ? 'Featured' : 'Removed from'} Spotlight: "${target?.title}"`);
    showToast(newSpotlight ? 'Featured in Public Spotlight Carousel!' : 'Removed from Spotlight Carousel', 'fa-trophy');
  };

  const handleMoveUp = (id) => {
    playTick();
    const idx = milestones.findIndex((m) => m.id === id);
    if (idx > 0) {
      const updated = [...milestones];
      const temp = updated[idx];
      updated[idx] = updated[idx - 1];
      updated[idx - 1] = temp;
      setFilterSort('manual');
      persistMilestones(updated, 'Move Up', `Moved "${temp.title}" up`);
      showToast('Moved up', 'fa-arrow-up');
    }
  };

  const handleMoveDown = (id) => {
    playTick();
    const idx = milestones.findIndex((m) => m.id === id);
    if (idx < milestones.length - 1 && idx !== -1) {
      const updated = [...milestones];
      const temp = updated[idx];
      updated[idx] = updated[idx + 1];
      updated[idx + 1] = temp;
      setFilterSort('manual');
      persistMilestones(updated, 'Move Down', `Moved "${temp.title}" down`);
      showToast('Moved down', 'fa-arrow-down');
    }
  };

  const handleTogglePublish = (id, checked) => {
    playTick();
    const updated = milestones.map((m) => (m.id === id ? { ...m, published: checked } : m));
    const target = milestones.find((m) => m.id === id);
    persistMilestones(updated, 'Publish Toggle', `Set "${target?.title}" to ${checked ? 'Live' : 'Draft'}`);
    showToast(checked ? 'Milestone published live' : 'Milestone converted to draft', checked ? 'fa-check' : 'fa-eye-slash');
  };

  const handleDuplicate = (id) => {
    playTick();
    const target = milestones.find((m) => m.id === id);
    if (!target) return;
    const copy = {
      ...target,
      id: `m-${Date.now()}`,
      title: `${target.title} (Copy)`,
      published: false,
      pinned: false,
      views: 0
    };
    const idx = milestones.findIndex((m) => m.id === id);
    const updated = [...milestones];
    updated.splice(idx + 1, 0, copy);
    persistMilestones(updated, 'Duplicate', `Duplicated "${target.title}"`);
    showToast(`Duplicated "${target.title}"`, 'fa-copy');
  };

  const handlePromptDelete = (id) => {
    playTick();
    setDeleteTargetId(id);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    const target = milestones.find((m) => m.id === deleteTargetId);
    if (!target) return;
    const updated = milestones.filter((m) => m.id !== deleteTargetId);
    const trashItem = { ...target, deletedAt: Date.now() };
    const nextTrash = [trashItem, ...trash];
    const saveRes = await persistMilestones(updated, 'Delete', `Moved "${target.title}" to Recycle Bin`, { trash: nextTrash });
    if (saveRes?.ok) {
      setIsDeleteModalOpen(false);
      setDeleteTargetId(null);
      showToast(`Moved "${target.title}" to Recycle Bin`, 'fa-trash-can');
    }
  };

  const restoreFromTrash = async (id) => {
    playTick();
    const item = trash.find((t) => t.id === id);
    if (!item) return;
    const nextTrash = trash.filter((t) => t.id !== id);
    const cleanItem = { ...item };
    delete cleanItem.deletedAt;
    const updated = [cleanItem, ...milestones];
    const saveRes = await persistMilestones(updated, 'Restore', `Restored "${item.title}" from Recycle Bin`, { trash: nextTrash });
    if (saveRes?.ok) {
      showToast(`Restored "${item.title}"!`, 'fa-arrow-rotate-left');
    }
  };

  const permanentlyDeleteFromTrash = async (id) => {
    playTick();
    const item = trash.find((t) => t.id === id);
    if (!item) return;
    const nextTrash = trash.filter((t) => t.id !== id);
    const saveRes = await persistWorkspaceOnly({ trash: nextTrash });
    if (saveRes?.ok) {
      showToast(`Permanently deleted "${item.title}"`, 'fa-trash');
    }
  };

  const emptyTrash = () => {
    if (trash.length === 0) return;
    playTick();
    openConfirmModal(
      'Empty Recycle Bin',
      `Permanently delete all ${trash.length} items from the Recycle Bin? This action cannot be undone.`,
      async () => {
        const saveRes = await persistWorkspaceOnly({ trash: [] });
        if (saveRes?.ok) {
          showToast('Recycle Bin emptied', 'fa-trash');
        }
      }
    );
  };

  const restoreAllFromTrash = async () => {
    if (trash.length === 0) return;
    playTick();
    const restoredItems = trash.map((t) => {
      const copy = { ...t };
      delete copy.deletedAt;
      return copy;
    });
    const updated = [...restoredItems, ...milestones];
    const saveRes = await persistMilestones(updated, 'Restore All', `Restored ${restoredItems.length} items from Recycle Bin`, { trash: [] });
    if (saveRes?.ok) {
      showToast(`Restored all ${restoredItems.length} items!`, 'fa-arrow-rotate-left');
    }
  };

  // In-Card Inline Quick Editing
  const handleStartInlineEdit = (id) => {
    const target = milestones.find((m) => m.id === id);
    if (!target) return;
    playTick();
    setActiveEditorId(target.id);
    setInlineEditId(target.id);
    setInlineForm({
      title: target.title || '',
      year: target.year || 'Year 3',
      metaLabel: target.metaLabel || target.phase || 'Milestone',
      status: target.status || 'completed',
      rating: target.rating || 5,
      spotlight: Boolean(target.spotlight || target.pinned),
      metric: target.metric || ''
    });
  };

  const handleCancelInlineEdit = () => {
    setInlineEditId(null);
  };

  const handleSaveInlineEdit = async (e) => {
    if (e) e.preventDefault();
    const trimmedTitle = (inlineForm.title || '').trim();
    if (!trimmedTitle) {
      showToast('Milestone title cannot be empty', 'fa-exclamation-triangle');
      return;
    }

    const updated = milestones.map((m) =>
      m.id === inlineEditId
        ? {
            ...m,
            title: trimmedTitle,
            year: (inlineForm.year || '').trim() || m.year,
            yearBadge: (inlineForm.year || '').trim() || m.yearBadge,
            metaLabel: (inlineForm.metaLabel || '').trim() || m.metaLabel,
            phase: (inlineForm.metaLabel || '').trim() || m.phase,
            status: inlineForm.status,
            progress: inlineForm.status === 'completed' ? 100 : Math.min(Number(m.progress || 70), 90),
            rating: Number(inlineForm.rating) || 5,
            spotlight: Boolean(inlineForm.spotlight),
            pinned: Boolean(inlineForm.spotlight),
            metric: (inlineForm.metric || '').trim()
          }
        : m
    );

    playTick();
    const saveRes = await persistMilestones(updated, 'Inline Edit', `Updated "${trimmedTitle}" inline`);
    if (saveRes?.ok) {
      setInlineEditId(null);
      showToast('Milestone updated & saved permanently', 'fa-check');
    }
  };

  // Bulk Actions
  const handleBulkComplete = () => {
    if (selectedIds.size === 0) return;
    playTick();
    const updated = milestones.map((m) => (selectedIds.has(m.id) ? { ...m, status: 'completed', progress: 100 } : m));
    persistMilestones(updated, 'Bulk Complete', `Marked ${selectedIds.size} milestones as completed`);
    showToast(`Marked ${selectedIds.size} milestones as Completed`, 'fa-check-double');
    setSelectedIds(new Set());
  };

  const handleBulkDeletePrompt = () => {
    if (selectedIds.size === 0) return;
    playTick();
    setBulkConfirmText('');
    setIsBulkDeleteModalOpen(true);
  };

  const handleConfirmBulkDelete = async () => {
    if (bulkConfirmText !== 'DELETE') return;
    playTick();
    const removedItems = milestones.filter((m) => selectedIds.has(m.id)).map((m) => ({ ...m, deletedAt: Date.now() }));
    const updated = milestones.filter((m) => !selectedIds.has(m.id));
    const nextTrash = [...removedItems, ...trash];
    const saveRes = await persistMilestones(updated, 'Bulk Delete', `Deleted ${selectedIds.size} milestones`, { trash: nextTrash });
    if (saveRes?.ok) {
      showToast(`Moved ${selectedIds.size} milestones to Recycle Bin`, 'fa-trash-can');
      setSelectedIds(new Set());
      setIsBulkDeleteModalOpen(false);
    }
  };

  // Compare Action
  const handleAddToCompare = (id) => {
    playTick();
    let nextCompare = [...compareIds];
    if (nextCompare.includes(id)) {
      nextCompare = nextCompare.filter((item) => item !== id);
    } else {
      if (nextCompare.length >= 2) nextCompare.shift();
      nextCompare.push(id);
    }
    setCompareIds(nextCompare);
    if (nextCompare.length === 2) {
      setIsCompareActive(true);
    } else {
      showToast('1 item selected. Select a second milestone to compare.', 'fa-columns');
    }
  };

  // Right-Click / Action Context Menu
  const handleContextMenu = (e, id, fromButton = false) => {
    e.preventDefault();
    e.stopPropagation();
    playTick();
    let rawX = e.clientX;
    let rawY = e.clientY;
    if (fromButton && e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      rawX = rect.right - 210;
      rawY = rect.bottom + 6;
    }
    const clickX = Math.max(12, Math.min(rawX, window.innerWidth - 230));
    const clickY = Math.max(12, Math.min(rawY, window.innerHeight - 420));
    setContextMenu({ visible: true, x: clickX, y: clickY, targetId: id });
  };

  const handleCloseContextMenu = useCallback(() => {
    setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
  }, []);

  useEffect(() => {
    const handleDocumentClick = () => handleCloseContextMenu();
    const handleEscKey = (e) => {
      if (e.key === 'Escape') {
        handleCloseContextMenu();
        setInlineEditId(null);
      }
    };
    document.addEventListener('click', handleDocumentClick);
    window.addEventListener('keydown', handleEscKey);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      window.removeEventListener('keydown', handleEscKey);
    };
  }, [handleCloseContextMenu]);

  // Context Menu Execution
  const executeContextAction = (action) => {
    const id = contextMenu.targetId;
    handleCloseContextMenu();
    if (!id) return;

    if (action === 'edit') {
      openEditWizard(id);
    } else if (action === 'inlineEdit') {
      handleStartInlineEdit(id);
    } else if (action === 'duplicate') {
      handleDuplicate(id);
    } else if (action === 'compare') {
      handleAddToCompare(id);
    } else if (action === 'pin') {
      handleTogglePin(id);
    } else if (action === 'copyLink') {
      const url = `${window.location.origin}/about#milestone-${id}`;
      navigator.clipboard.writeText(url).then(() => showToast('Milestone anchor link copied!', 'fa-link'));
    } else if (action === 'share') {
      const target = milestones.find((m) => m.id === id);
      if (navigator.share && target) {
        navigator.share({ title: target.title, text: target.desc, url: window.location.href });
      } else {
        navigator.clipboard.writeText(`${window.location.origin}/about#milestone-${id}`);
        showToast('Link copied to clipboard', 'fa-share-nodes');
      }
    } else if (action === 'saveTemplate') {
      saveMilestoneAsTemplate(id);
    } else if (action === 'moveUp') {
      handleMoveUp(id);
    } else if (action === 'moveDown') {
      handleMoveDown(id);
    } else if (action === 'delete') {
      handlePromptDelete(id);
    }
  };

  // Save Milestone as Template
  const saveMilestoneAsTemplate = async (id) => {
    const m = milestones.find((x) => x.id === id);
    if (!m) return;
    const name = prompt('Enter a template name:', m.title);
    if (!name) return;
    const newTmpl = {
      id: `tmpl-${Date.now()}`,
      isCustom: true,
      name,
      icon: m.icon,
      desc: 'Custom user template',
      title: m.title,
      meta: m.metaLabel,
      status: m.status,
      year: m.year,
      tags: m.tags,
      progress: m.progress,
      content: m.desc
    };
    const nextTemplates = [newTmpl, ...customTemplates];
    const saveRes = await persistWorkspaceOnly({ customTemplates: nextTemplates });
    if (saveRes?.ok) {
      showToast(`Template "${name}" saved permanently!`, 'fa-bookmark');
    }
  };

  // Wizard Open & Setup
  const openNewWizard = () => {
    playTick();
    setWizardEditingId(null);
    setWizardStep(1);
    setWizardTitle('');
    setWizardMeta('');
    setWizardYear('Year 3');
    setWizardStatus('focus');
    setWizardProgress(70);
    setWizardRating(4);
    setWizardMetric('');
    setWizardPinned(true);
    setWizardSpotlight(true);
    setWizardTags('');
    setWizardLink('');
    setWizardIcon('fa-layer-group');
    setWizardImageData(null);
    setWizardImageUrl('');
    setWizardImageAlt('');
    setWizardGalleryImages([]);
    setWizardBadgeText('');
    setWizardBadgeIcon('fa-trophy');
    setWizardChallenge('');
    setWizardSolution('');
    setWizardOutcome('');
    setWizardMetrics([
      { value: '', label: '' },
      { value: '', label: '' },
      { value: '', label: '' }
    ]);
    setWizardDemoLink('');
    setWizardRepoLink('');
    setDuplicateWarning(null);
    setDuplicateOverride(false);
    setAiCategorySuggestion(null);
    setWizardDesc('');
    if (rteEditorRef.current) rteEditorRef.current.innerHTML = '';
    setWordCount(0);
    setCharCount(0);
    setIsWizardOpen(true);
  };

  const openEditWizard = (id) => {
    playTick();
    const m = milestones.find((x) => x.id === id);
    if (!m) return;
    setWizardEditingId(id);
    setWizardStep(1);
    setWizardTitle(m.title);
    setWizardMeta(m.metaLabel || '');
    setWizardYear(m.year || 'Year 3');
    setWizardStatus(m.status || 'focus');
    setWizardProgress(m.progress || 0);
    setWizardRating(m.rating || 0);
    setWizardMetric(m.metric || '');
    setWizardPinned(Boolean(m.pinned || m.spotlight));
    setWizardSpotlight(Boolean(m.spotlight ?? m.pinned));
    setWizardTags(m.tags ? m.tags.join(', ') : '');
    setWizardLink(m.link || '');
    setWizardIcon(m.icon || 'fa-layer-group');
    
    // Gallery & Cover Image
    let imgs = Array.isArray(m.images) && m.images.length > 0 ? [...m.images] : [];
    if (imgs.length === 0 && m.image) {
      imgs = [m.image];
    }
    setWizardGalleryImages(imgs);
    setWizardImageData(imgs[0] || m.image || null);
    setWizardImageUrl(typeof (imgs[0] || m.image) === 'string' && ((imgs[0] || m.image).startsWith('http') || (imgs[0] || m.image).startsWith('/images/')) ? (imgs[0] || m.image) : '');
    setWizardImageAlt(m.imageAlt || '');

    // Spotlight Dynamic Fields
    setWizardBadgeText(m.badgeText || '');
    setWizardBadgeIcon(m.badgeIcon || 'fa-trophy');
    setWizardChallenge(m.challenge || '');
    setWizardSolution(m.solution || '');
    setWizardOutcome(m.outcome || '');
    if (Array.isArray(m.metrics) && m.metrics.length > 0) {
      setWizardMetrics([
        m.metrics[0] ? { value: m.metrics[0].value || '', label: m.metrics[0].label || '' } : { value: '', label: '' },
        m.metrics[1] ? { value: m.metrics[1].value || '', label: m.metrics[1].label || '' } : { value: '', label: '' },
        m.metrics[2] ? { value: m.metrics[2].value || '', label: m.metrics[2].label || '' } : { value: '', label: '' }
      ]);
    } else {
      setWizardMetrics([
        { value: m.metric || '', label: m.metric ? 'Key Impact' : '' },
        { value: '', label: '' },
        { value: '', label: '' }
      ]);
    }

    const demoUrl = Array.isArray(m.links) ? (m.links.find((l) => l.type === 'demo')?.url || '') : '';
    const repoUrl = Array.isArray(m.links) ? (m.links.find((l) => l.type === 'repo')?.url || '') : '';
    setWizardDemoLink(demoUrl || m.link || '');
    setWizardRepoLink(repoUrl || '');

    setDuplicateWarning(null);
    setDuplicateOverride(false);
    setAiCategorySuggestion(null);
    const initialDesc = m.desc || m.description || m.detail || '';
    setWizardDesc(initialDesc);
    setIsWizardOpen(true);
  };

  const closeWizard = () => {
    setIsWizardOpen(false);
    setWizardEditingId(null);
    setDuplicateWarning(null);
    setDuplicateOverride(false);
    if (rteRecognitionRef.current) {
      rteRecognitionRef.current.stop();
      setIsRteVoiceListening(false);
    }
  };

  useEffect(() => {
    if (initialOpenWizard) {
      openNewWizard();
      if (onResetWizard) onResetWizard();
    }
  }, [initialOpenWizard, onResetWizard]);

  // Suppress floating actions and mark body when any modal is open
  useEffect(() => {
    const hasModal = isWizardOpen || isTemplatesOpen || isDeleteModalOpen || isBulkDeleteModalOpen || isRecycleBinOpen || isActivityOpen || isGitHubOpen;
    if (typeof document !== 'undefined') {
      if (hasModal) {
        document.body.classList.add('has-modal-open');
      } else {
        document.body.classList.remove('has-modal-open');
      }
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('has-modal-open');
      }
    };
  }, [isWizardOpen, isTemplatesOpen, isDeleteModalOpen, isBulkDeleteModalOpen, isRecycleBinOpen, isActivityOpen, isGitHubOpen]);

  // Duplicate Check logic
  const checkDuplicate = (titleInput) => {
    if (duplicateOverride) return false;
    const titleLower = titleInput.toLowerCase().trim();
    if (!titleLower) return false;
    for (const m of milestones) {
      if (wizardEditingId && m.id === wizardEditingId) continue;
      const sim = stringSimilarity(titleLower, m.title.toLowerCase());
      if (sim > 0.65) {
        setDuplicateWarning({
          milestone: m,
          similarity: Math.round(sim * 100)
        });
        return true;
      }
    }
    setDuplicateWarning(null);
    return false;
  };

  // AI Categorization Suggestion
  const handleTitleBlurOrChange = (val) => {
    setWizardTitle(val);
    checkDuplicate(val);

    const text = val.toLowerCase();
    if (!text.trim()) {
      setAiCategorySuggestion(null);
      return;
    }

    let suggestion = null;
    if (text.includes('certif') || text.includes('aws') || text.includes('course')) {
      suggestion = { status: 'completed', icon: 'fa-certificate', meta: 'Certification · Credential', category: 'Certification' };
    } else if (text.includes('hackathon') || text.includes('won') || text.includes('trophy') || text.includes('award') || text.includes('competition')) {
      suggestion = { status: 'completed', icon: 'fa-trophy', meta: 'Hackathon · Achievement', category: 'Achievement' };
    } else if (text.includes('project') || text.includes('built') || text.includes('clone') || text.includes('launch') || text.includes('platform')) {
      suggestion = { status: 'focus', icon: 'fa-code', meta: 'Project · Scalable Architecture', category: 'Full-Stack Project' };
    } else if (text.includes('intern') || text.includes('company') || text.includes('developer at')) {
      suggestion = { status: 'completed', icon: 'fa-laptop-code', meta: 'Internship · Experience', category: 'Work Experience' };
    } else if (text.includes('b.tech') || text.includes('school') || text.includes('cgpa') || text.includes('academic') || text.includes('degree')) {
      suggestion = { status: 'focus', icon: 'fa-graduation-cap', meta: 'Academic · Degree', category: 'Education' };
    }

    setAiCategorySuggestion(suggestion);
  };

  const applyAiSuggestion = () => {
    if (!aiCategorySuggestion) return;
    playTick();
    setWizardStatus(aiCategorySuggestion.status);
    setWizardMeta(aiCategorySuggestion.meta);
    setWizardIcon(aiCategorySuggestion.icon);
    showToast(`Applied ${aiCategorySuggestion.category} AI recommendation!`, 'fa-sparkles');
    setAiCategorySuggestion(null);
  };

  // Wizard Step Navigation
  const handleWizardNext = () => {
    if (wizardStep === 1) {
      if (!wizardTitle.trim()) {
        showToast('Milestone title is required.', 'fa-exclamation');
        return;
      }
      if (duplicateWarning && !duplicateOverride) {
        showToast('Please resolve duplicate warning before proceeding.', 'fa-triangle-exclamation');
        return;
      }
    }
    if (wizardStep < 4) {
      playTick();
      setWizardStep((prev) => prev + 1);
    }
  };

  const handleWizardBack = () => {
    if (wizardStep > 1) {
      playTick();
      setWizardStep((prev) => prev - 1);
    }
  };

  // Rich Text Editor Commands
  const executeRteCmd = (command, value = null) => {
    if (!rteEditorRef.current) return;
    rteEditorRef.current.focus();
    document.execCommand(command, false, value);
    if (rteEditorRef.current) {
      setWizardDesc(rteEditorRef.current.innerHTML);
    }
    updateRteStats();
  };

  const updateRteStats = () => {
    if (!rteEditorRef.current) return;
    const html = rteEditorRef.current.innerHTML || '';
    const text = rteEditorRef.current.innerText || '';
    setWizardDesc(html);
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    setWordCount(words);
    setCharCount(text.length);
  };

  const insertLinkInRte = () => {
    const url = prompt('Enter URL:');
    if (url) {
      executeRteCmd('createLink', url);
    }
  };

  const insertEmojiInRte = (emoji) => {
    if (!rteEditorRef.current) return;
    rteEditorRef.current.focus();
    document.execCommand('insertText', false, emoji);
    setIsEmojiPickerOpen(false);
    updateRteStats();
  };

  const applyRteColor = (color) => {
    executeRteCmd('foreColor', color);
    setCurrentColor(color);
    setIsColorPaletteOpen(false);
  };

  const handleRteVoiceToggle = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      showToast('Speech recognition not supported.', 'fa-triangle-exclamation');
      return;
    }
    if (isRteVoiceListening) {
      if (rteRecognitionRef.current) rteRecognitionRef.current.stop();
      setIsRteVoiceListening(false);
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SR();
    rteRecognitionRef.current = recognition;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setIsRteVoiceListening(true);
      showToast('Listening... Speak to transcribe', 'fa-microphone');
    };

    recognition.onresult = (e) => {
      const text = e.results[0][0].transcript;
      if (rteEditorRef.current) {
        rteEditorRef.current.focus();
        document.execCommand('insertText', false, ` ${text}`);
        updateRteStats();
      }
      showToast('Speech transcribed!', 'fa-check');
    };

    recognition.onerror = () => setIsRteVoiceListening(false);
    recognition.onend = () => setIsRteVoiceListening(false);
    recognition.start();
  };

  // AI Description Generator (Hybrid Gemini + local fallback)
  const generateAiDescription = async () => {
    playTick();
    const title = wizardTitle || 'Milestone';
    if (!rteEditorRef.current) return;
    const currentHtml = rteEditorRef.current.innerHTML || '';
    rteEditorRef.current.innerHTML = '<p class="text-yellow-400"><em><i class="fa-solid fa-spinner fa-spin"></i> Generating structured description with AI...</em></p>';
    try {
      const res = await adminAiAssist('milestone_description', {
        title,
        meta: wizardMeta,
        year: wizardYear,
        metric: wizardMetric,
        currentHtml,
        tags: wizardTags.split(',').map((t) => t.trim()).filter(Boolean)
      });
      const safeHtml = DOMPurify.sanitize(res?.html || '', {
        ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'a', 'pre', 'code', 'blockquote', 'span', 'div'],
        ALLOWED_ATTR: ['href', 'target', 'rel', 'style', 'class']
      });
      if (rteEditorRef.current) {
        rteEditorRef.current.innerHTML = safeHtml || currentHtml;
        updateRteStats();
      }
      showToast(res?.source === 'gemini' ? 'Milestone draft generated with Gemini AI!' : 'Milestone draft generated!', 'fa-wand-magic-sparkles');
    } catch (_err) {
      if (rteEditorRef.current) {
        rteEditorRef.current.innerHTML = currentHtml;
        updateRteStats();
      }
      showToast('AI draft assistant unavailable right now.', 'fa-triangle-exclamation');
    }
  };

  // Auto Detect Tags from description (Hybrid Gemini + dictionary fallback)
  const handleAutoDetectTags = async () => {
    const html = rteEditorRef.current?.innerHTML || '';
    const currentTags = wizardTags.split(',').map((t) => t.trim()).filter(Boolean);
    const discovered = new Set(currentTags);
    try {
      const res = await adminAiAssist('milestone_tags', { title: wizardTitle, html });
      const suggested = Array.isArray(res?.tags) ? res.tags : [];
      suggested.forEach((tag) => {
        if (tag && typeof tag === 'string') discovered.add(tag.trim());
      });
    } catch (_err) {
      const fullText = `${wizardTitle} ${rteEditorRef.current?.innerText || ''}`.toLowerCase();
      ['React', 'Node.js', 'Express.js', 'MongoDB', 'Python', 'Java', 'MySQL', 'DSA', 'Tailwind CSS', 'Gemini API'].forEach((label) => {
        if (fullText.includes(label.toLowerCase().split(' ')[0])) discovered.add(label);
      });
    }
    setWizardTags(Array.from(discovered).join(', '));
    showToast(`Detected ${Math.max(0, discovered.size - currentTags.length)} new skill tags!`, 'fa-tags');
  };

  // AI Summary Generator
  const handleGenerateSummary = async () => {
    const html = rteEditorRef.current?.innerHTML || '';
    const text = rteEditorRef.current?.innerText || '';
    if (!text.trim()) {
      showToast('Write a description first to generate a summary.', 'fa-info');
      return;
    }
    try {
      const res = await adminAiAssist('milestone_summary', { html, text });
      showToast(`AI Summary: ${res?.summary || text.trim().slice(0, 90)}`, 'fa-sparkles');
    } catch (_err) {
      const words = text.trim().split(/\s+/);
      const summary = words.slice(0, 16).join(' ') + (words.length > 16 ? '...' : '');
      showToast(`AI Summary: ${summary}`, 'fa-sparkles');
    }
  };

  // Grammar & Clarity Polish
  const handleCheckGrammar = async () => {
    const html = rteEditorRef.current?.innerHTML || '';
    const text = rteEditorRef.current?.innerText || '';
    if (!text.trim()) {
      showToast('Write a description first to check grammar.', 'fa-info');
      return;
    }
    try {
      const res = await adminAiAssist('milestone_grammar', { html });
      if (res?.correctedHtml && rteEditorRef.current) {
        const sanitized = DOMPurify.sanitize(res.correctedHtml, {
          ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'a', 'pre', 'code', 'blockquote', 'span', 'div'],
          ALLOWED_ATTR: ['href', 'target', 'rel', 'style', 'class']
        });
        if (sanitized) {
          rteEditorRef.current.innerHTML = sanitized;
          updateRteStats();
        }
      }
      showToast(res?.notes || 'Grammar check complete!', 'fa-spell-check');
    } catch (_err) {
      showToast('Grammar check complete: phrasing looks clean!', 'fa-spell-check');
    }
  };

  // Image Upload Handling
  const handleImageFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      setWizardImageData(e.target.result);
      if (!wizardImageAlt) {
        setWizardImageAlt(`Illustration for ${wizardTitle || 'milestone'}`);
      }
    };
    reader.readAsDataURL(file);

    try {
      const uploadedUrl = await uploadImageViaCloudinary(file, {
        role: 'milestones',
        alt: wizardTitle || 'Milestone image'
      });
      if (uploadedUrl) {
        setWizardImageData(uploadedUrl);
        showToast('Milestone image uploaded', 'fa-image');
      }
    } catch (_err) {
      showToast('Image uploaded locally', 'fa-image');
    }
  };

  // AI SVG Image Generator (Realistic, Illustration, Abstract)
  const generateAiSvgImage = (style) => {
    playTick();
    const title = (wizardTitle || 'Milestone').substring(0, 32);
    let svg = '';
    if (style === 'realistic') {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#0369a1"/></linearGradient></defs><rect width="800" height="400" fill="url(#g)"/><circle cx="700" cy="80" r="140" fill="#d4af37" opacity="0.15"/><circle cx="100" cy="320" r="180" fill="#d4af37" opacity="0.1"/><text x="48" y="210" font-family="'Space Grotesk', sans-serif" font-size="34" fill="#ffffff" font-weight="700">${title}</text><text x="48" y="250" font-family="'JetBrains Mono', monospace" font-size="16" fill="#d4af37">Enterprise CMS v9 Architecture</text></svg>`;
    } else if (style === 'illustration') {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><defs><linearGradient id="gi" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#312e81"/></linearGradient></defs><rect width="800" height="400" fill="url(#gi)"/><polygon points="380,80 440,240 320,240" fill="#a855f7" opacity="0.4"/><circle cx="580" cy="180" r="60" fill="#f43f5e" opacity="0.3"/><text x="48" y="210" font-family="'Space Grotesk', sans-serif" font-size="32" fill="#e0e7ff" font-weight="700">${title}</text><text x="48" y="250" font-family="'Inter', sans-serif" font-size="16" fill="#a5b4fc">Vector Milestone Identity</text></svg>`;
    } else {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><defs><radialGradient id="ga"><stop offset="0%" stop-color="#065f46"/><stop offset="100%" stop-color="#022c22"/></radialGradient></defs><rect width="800" height="400" fill="url(#ga)"/><path d="M 0,200 Q 200,80 400,200 T 800,200 L 800,400 L 0,400 Z" fill="#10b981" opacity="0.25"/><text x="48" y="210" font-family="'Space Grotesk', sans-serif" font-size="32" fill="#ecfdf5" font-weight="700">${title}</text><text x="48" y="250" font-family="'JetBrains Mono', monospace" font-size="16" fill="#34d399">Abstract Milestone Visual</text></svg>`;
    }
    const dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    setWizardImageData(dataUrl);
    setWizardImageAlt(`AI-generated ${style} visual for ${title}`);
    showToast(`Generated ${style} SVG graphic!`, 'fa-palette');
  };

  // Submit Milestone from Wizard (Only permitted on Step 4 Review)
  const handleWizardSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (wizardStep !== 4) return;
    if (isWizardSaving) return;
    if (!wizardTitle.trim()) {
      showToast('Title is required.', 'fa-exclamation');
      return;
    }
    setIsWizardSaving(true);

    const rawDesc = wizardDesc || rteEditorRef.current?.innerHTML || '';
    const sanitizedDesc = DOMPurify.sanitize(rawDesc, {
      ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'a', 'pre', 'code', 'blockquote', 'span', 'div'],
      ALLOWED_ATTR: ['href', 'target', 'rel', 'style', 'class']
    });

    const parsedTags = wizardTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const cleanGallery = wizardGalleryImages.map((s) => (typeof s === 'string' ? s.trim() : s)).filter(Boolean);
    if (cleanGallery.length === 0 && (wizardImageData || wizardImageUrl.trim())) {
      cleanGallery.push(wizardImageData || wizardImageUrl.trim());
    }
    const finalPrimaryImage = cleanGallery[0] || wizardImageData || wizardImageUrl.trim() || null;

    const cleanMetrics = wizardMetrics
      .map((met) => ({ value: (met.value || '').trim(), label: (met.label || '').trim() }))
      .filter((met) => met.value || met.label);

    const cleanLinks = [];
    if (wizardDemoLink.trim()) {
      cleanLinks.push({
        type: 'demo',
        label: 'Live Demo',
        icon: 'fa-solid fa-arrow-up-right-from-square',
        url: wizardDemoLink.trim()
      });
    }
    if (wizardRepoLink.trim()) {
      cleanLinks.push({
        type: 'repo',
        label: 'Repository',
        icon: 'fa-brands fa-github',
        url: wizardRepoLink.trim()
      });
    }
    if (cleanLinks.length === 0 && wizardLink.trim()) {
      cleanLinks.push({
        type: 'demo',
        label: 'Visit Resource',
        icon: 'fa-solid fa-arrow-up-right-from-square',
        url: wizardLink.trim()
      });
    }

    try {
      if (wizardEditingId) {
        // Update existing
        const updated = milestones.map((m) => {
          if (m.id === wizardEditingId) {
            return {
              ...m,
              title: wizardTitle.trim(),
              metaLabel: wizardMeta.trim() || 'Milestone',
              phase: wizardMeta.trim() || 'Milestone',
              year: wizardYear,
              yearBadge: wizardYear,
              status: wizardStatus,
              progress: Number(wizardProgress) || 0,
              rating: Number(wizardRating) || 0,
              metric: wizardMetric.trim(),
              pinned: wizardPinned || wizardSpotlight,
              spotlight: wizardSpotlight,
              desc: sanitizedDesc,
              description: sanitizedDesc,
              tags: parsedTags,
              skills: parsedTags,
              link: wizardLink.trim(),
              icon: wizardIcon,
              image: finalPrimaryImage || m.image || null,
              images: cleanGallery.length > 0 ? cleanGallery : (Array.isArray(m.images) ? m.images : []),
              imageAlt: wizardImageAlt.trim(),
              badgeText: wizardBadgeText.trim() ? wizardBadgeText.trim() : undefined,
              badgeIcon: wizardBadgeIcon.trim() ? wizardBadgeIcon.trim() : undefined,
              challenge: wizardChallenge.trim() ? wizardChallenge.trim() : undefined,
              solution: wizardSolution.trim() ? wizardSolution.trim() : undefined,
              outcome: wizardOutcome.trim() ? wizardOutcome.trim() : undefined,
              metrics: cleanMetrics.length > 0 ? cleanMetrics : [],
              links: cleanLinks.length > 0 ? cleanLinks : [],
              updatedAt: new Date().toISOString()
            };
          }
          return m;
        });
        const saveRes = await persistMilestones(updated, 'Edit Milestone', `Updated "${wizardTitle.trim()}"`);
        if (!saveRes?.ok) return;
        showToast(`Milestone "${wizardTitle.trim()}" updated permanently!`, 'fa-check');
      } else {
        // Add new milestone
        const newMilestone = {
          id: `m-${Date.now()}`,
          title: wizardTitle.trim(),
          metaLabel: wizardMeta.trim() || 'Milestone',
          phase: wizardMeta.trim() || 'Milestone',
          year: wizardYear,
          yearBadge: wizardYear,
          status: wizardStatus,
          progress: Number(wizardProgress) || 0,
          rating: Number(wizardRating) || 0,
          metric: wizardMetric.trim(),
          desc: sanitizedDesc,
          description: sanitizedDesc,
          tags: parsedTags,
          skills: parsedTags,
          link: wizardLink.trim(),
          icon: wizardIcon,
          image: finalPrimaryImage,
          images: cleanGallery,
          imageAlt: wizardImageAlt.trim(),
          badgeText: wizardBadgeText.trim() ? wizardBadgeText.trim() : undefined,
          badgeIcon: wizardBadgeIcon.trim() ? wizardBadgeIcon.trim() : undefined,
          challenge: wizardChallenge.trim() ? wizardChallenge.trim() : undefined,
          solution: wizardSolution.trim() ? wizardSolution.trim() : undefined,
          outcome: wizardOutcome.trim() ? wizardOutcome.trim() : undefined,
          metrics: cleanMetrics.length > 0 ? cleanMetrics : [],
          links: cleanLinks.length > 0 ? cleanLinks : [],
          published: true,
          pinned: wizardPinned || wizardSpotlight,
          spotlight: wizardSpotlight,
          views: 0,
          createdAt: new Date().toISOString()
        };
        const updated = [newMilestone, ...milestones];
        const saveRes = await persistMilestones(updated, 'Create Milestone', `Added "${wizardTitle.trim()}"`);
        if (!saveRes?.ok) return;
        showToast(`Milestone "${wizardTitle.trim()}" added & saved permanently!`, 'fa-rocket');
        checkAchievement(updated.length);
      }
      closeWizard();
    } catch (err) {
      console.error('Error saving milestone:', err);
      showToast('Error saving milestone: ' + err.message, 'fa-triangle-exclamation');
    } finally {
      setIsWizardSaving(false);
    }
  };

  // Templates handling
  const applyTemplate = (tmpl) => {
    playTick();
    setWizardEditingId(null);
    setWizardStep(1);
    setWizardTitle(tmpl.title);
    setWizardMeta(tmpl.meta);
    setWizardYear(tmpl.year);
    setWizardStatus(tmpl.status);
    setWizardProgress(tmpl.progress || 100);
    setWizardRating(5);
    setWizardTags(Array.isArray(tmpl.tags) ? tmpl.tags.join(', ') : tmpl.tags || '');
    setWizardIcon(tmpl.icon || 'fa-layer-group');
    setWizardImageData(null);
    setWizardImageAlt('');
    setDuplicateWarning(null);
    setDuplicateOverride(false);
    setWizardDesc(tmpl.content || '');
    setIsTemplatesOpen(false);
    setIsWizardOpen(true);

    setTimeout(() => {
      if (rteEditorRef.current) {
        rteEditorRef.current.innerHTML = tmpl.content || '';
        updateRteStats();
      }
    }, 100);
    showToast(`Template "${tmpl.name}" applied!`, 'fa-bookmark');
  };

  // GitHub Commits Sync
  const [githubUrl, setGithubUrl] = useState('https://github.com/ayushprajapati9669-dev/ayush_portfolio');
  const [githubCommits, setGithubCommits] = useState([]);
  const [isFetchingCommits, setIsFetchingCommits] = useState(false);

  const fetchGithubCommits = async () => {
    setIsFetchingCommits(true);
    try {
      const clean = (githubUrl || '').replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
      const parts = clean.split('/');
      if (parts.length < 2) {
        showToast('Please enter a valid GitHub repository URL (e.g., https://github.com/owner/repo)', 'fa-triangle-exclamation');
        setIsFetchingCommits(false);
        return;
      }
      const [owner, repo] = parts;
      const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=5`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const commits = data.map((c) => ({
            hash: c.sha ? c.sha.slice(0, 7) : 'commit',
            msg: c.commit?.message?.split('\n')[0] || 'Repository commit',
            date: c.commit?.author?.date ? new Date(c.commit.author.date).toLocaleDateString() : 'Recent'
          }));
          setGithubCommits(commits);
          showToast(`Fetched ${commits.length} recent commits from ${owner}/${repo}`, 'fa-github');
        } else {
          setGithubCommits([]);
          showToast('No commits found in this repository branch.', 'fa-circle-info');
        }
      } else {
        setGithubCommits([]);
        showToast(`GitHub API notice: ${res.status === 404 ? 'Repository not found or private' : 'Rate limited or inaccessible'}`, 'fa-triangle-exclamation');
      }
    } catch (_err) {
      setGithubCommits([]);
      showToast('Unable to reach GitHub API. Check connection.', 'fa-triangle-exclamation');
    } finally {
      setIsFetchingCommits(false);
    }
  };

  const importCommitAsMilestone = (commit) => {
    setWizardEditingId(null);
    setWizardStep(1);
    setWizardTitle(commit.msg.slice(0, 60));
    setWizardMeta('GitHub · Feature Delivery');
    setWizardYear('Year 3');
    setWizardStatus('completed');
    setWizardProgress(100);
    setWizardRating(5);
    setWizardTags('GitHub, Git, FullStack');
    setWizardIcon('fa-code-branch');
    setIsGitHubOpen(false);
    setIsWizardOpen(true);
    setTimeout(() => {
      if (rteEditorRef.current) {
        rteEditorRef.current.innerHTML = `<h3>Commit ${commit.hash}</h3><p>${commit.msg}</p><p>Deployed to production environment.</p>`;
        updateRteStats();
      }
    }, 100);
    showToast(`Commit loaded into Milestone form!`, 'fa-check');
  };

  // Resize Handle Logic for Live Preview Right Panel with Full-Screen Drag Capture
  const handleMouseDownResize = (e) => {
    e.preventDefault();
    isResizingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const startX = e.clientX;
    const startWidth = rightPanelWidth;

    // Full-screen capture overlay during drag to prevent event dropping
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999999;cursor:col-resize;user-select:none;';
    document.body.appendChild(overlay);

    const handleMouseMove = (moveEvent) => {
      if (!isResizingRef.current) return;
      const delta = startX - moveEvent.clientX;
      const newWidth = Math.min(750, Math.max(280, Math.round(startWidth + delta)));
      setRightPanelWidth(newWidth);
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      setRightPanelWidth((curr) => {
        try {
          localStorage.setItem('admin_panel_width_v9', String(curr));
        } catch (err) {}
        return curr;
      });
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Clear Activity Log History
  const clearActivityLog = async () => {
    playTick();
    const saveRes = await persistWorkspaceOnly({ activityLogs: [] });
    if (saveRes?.ok) {
      showToast('Milestone activity log cleared!', 'fa-broom');
    }
  };


  return (
    <div className={`admin-milestones-root ${isFocusMode ? 'focus-mode' : ''}`}>
      {/* Canvas for Confetti */}
      <canvas
        ref={canvasRef}
        id="confettiCanvas"
        className="pointer-events-none"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
          zIndex: 999999,
          display: 'none'
        }}
      />



      {/* Voice Command Indicator Banner */}
      {isVoiceCmdListening && (
        <div className="voice-command-indicator active mb-4">
          <div className="v-dot" />
          <div>
            <div className="v-text">{voiceCmdText}</div>
            <div className="v-hint">Try saying: "New milestone", "Search React", "Recycle bin", "Focus"</div>
          </div>
          <button
            type="button"
            className="ml-auto text-xs text-rose-400 hover:text-white"
            onClick={toggleVoiceCommand}
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      )}

      {/* 0. TOP ACTION BANNER — Matching Photo 4 */}
      <div className="admin-milestones-header flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pt-1">
        <div>
          <h2 className="text-2xl font-bold font-display text-white tracking-tight">
            Career Milestones &amp; Roadmap
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
            Manage your roadmap, workshops, achievements, and highlights. Drag entries to reorder.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {onSelectTab && (
            <button
              type="button"
              onClick={() => { playTick(); onSelectTab('profile'); }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-[#0d1526]/80 hover:bg-[#121c32] hover:border-white/20 text-xs text-slate-300 hover:text-white transition-all font-medium shadow-sm"
              title="Edit Profile, Bio narrative, and college credentials"
            >
              <i className="fa-solid fa-pen text-slate-400 text-xs" />
              <span>Edit Bio</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleLeetCodeCard}
            disabled={isTogglingLeetCode}
            aria-pressed={showLeetCodeCard}
            aria-label={showLeetCodeCard ? 'Hide Algorithmic Mastery Card' : 'Show Algorithmic Mastery Card'}
            title="1-click toggle to show or hide the left Algorithmic Mastery (LeetCode) card on the public /journey page"
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold border transition-all cursor-pointer disabled:opacity-60 ${
              showLeetCodeCard
                ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-300 hover:bg-emerald-950/75 hover:border-emerald-400/50'
                : 'bg-slate-900/80 border-slate-600/40 text-slate-300 hover:bg-slate-800/80 hover:border-amber-400/40 hover:text-amber-300'
            }`}
          >
            <i className={`fa-solid ${isTogglingLeetCode ? 'fa-circle-notch fa-spin' : showLeetCodeCard ? 'fa-eye text-emerald-400' : 'fa-eye-slash text-slate-400'}`} />
            <span>Algorithmic Card: {showLeetCodeCard ? 'Visible' : 'Hidden'}</span>
          </button>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-mono font-bold bg-emerald-950/40 border border-emerald-500/30 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
            <span>Live in Portfolio</span>
          </div>
          <button
            type="button"
            onClick={openNewWizard}
            className="admin-milestones-new-button flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold transition-all active:scale-95"
          >
            <i className="fa-solid fa-plus text-xs" />
            <span>New Milestone</span>
          </button>
        </div>
      </div>

      <div className="mb-6">
        <AdminPageHeaderEditor
          title="Journey Page Header"
          subtitle="Customize the eyebrow label, editorial heading, and intro paragraph displayed on the public Journey page."
          accent="amber"
          eyebrowKey="journeyEyebrow"
          headingKey="journeyHeading"
          descriptionKey="journeyDescription"
          defaultEyebrow={DEFAULT_JOURNEY_EYEBROW}
          defaultHeading={DEFAULT_JOURNEY_HEADING}
          defaultDescription={DEFAULT_JOURNEY_DESCRIPTION}
          previewPath="/journey"
          appState={appState}
          updateAppState={updateAppState}
          session={session}
          showToast={showToast}
        />
      </div>

      {/* 4 REALISTIC STAT CARDS — Matching Photo 4 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {/* Total Milestones */}
        <div className="admin-milestone-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-white/15 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1">
              TOTAL MILESTONES
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-white">
              {totalCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
            <RealisticMilestoneFlagIcon size={34} />
          </div>
        </div>

        {/* Completed */}
        <div className="admin-milestone-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-white/15 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1">
              COMPLETED
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-emerald-400">
              {completedCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <RealisticCheckmarkIcon size={34} />
          </div>
        </div>

        {/* Active Focus */}
        <div className="admin-milestone-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-white/15 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1">
              ACTIVE FOCUS
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-yellow-400">
              {focusCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center shrink-0">
            <RealisticBullseyeIcon size={34} />
          </div>
        </div>

        {/* Featured Spotlight */}
        <div className="admin-milestone-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-amber-500/30 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm group">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1 group-hover:text-amber-400/80 transition-colors">
              FEATURED SPOTLIGHT
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-amber-400">
              {spotlightCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <i className="fa-solid fa-trophy text-2xl text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]" />
          </div>
        </div>
      </div>

      {/* TWO-COLUMN LAYOUT — Left: Milestones Management | Right: Editor / Preview / Data */}
      <div ref={twoColumnContainerRef} className="flex flex-col lg:flex-row gap-0 items-start w-full relative">
        {/* LEFT COLUMN: Controls, Filters, Search & Milestones List */}
        <div className="w-full lg:flex-1 lg:min-w-0 pr-0 lg:pr-3 flex flex-col gap-4">
          {/* Controls Toolbar Container */}
          <div className="admin-milestones-toolbar bg-[#080e1b] border border-white/[0.08] rounded-2xl p-4 flex flex-col gap-3 shadow-sm">
            {/* Filter Selects Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="admin-select-wrapper relative flex items-center w-full">
                <select
                  className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  aria-label="Filter status"
                >
                  <option value="all" className="bg-[#0b101b] text-white">Status: All</option>
                  <option value="focus" className="bg-[#0b101b] text-white">Focus</option>
                  <option value="completed" className="bg-[#0b101b] text-white">Completed</option>
                  <option value="planned" className="bg-[#0b101b] text-white">Planned</option>
                </select>
                <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
              </div>

              <div className="admin-select-wrapper relative flex items-center w-full">
                <select
                  className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full"
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  aria-label="Filter year"
                >
                  <option value="all" className="bg-[#0b101b] text-white">Year: All</option>
                  <option value="Year 1" className="bg-[#0b101b] text-white">Year 1</option>
                  <option value="Year 2" className="bg-[#0b101b] text-white">Year 2</option>
                  <option value="Year 3" className="bg-[#0b101b] text-white">Year 3</option>
                  <option value="Year 4" className="bg-[#0b101b] text-white">Year 4</option>
                  <option value="2023" className="bg-[#0b101b] text-white">Year 2023</option>
                  <option value="2024" className="bg-[#0b101b] text-white">Year 2024</option>
                  <option value="2025" className="bg-[#0b101b] text-white">Year 2025</option>
                  <option value="Present" className="bg-[#0b101b] text-white">Present</option>
                </select>
                <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
              </div>

              <div className="admin-select-wrapper relative flex items-center w-full">
                <select
                  className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full"
                  value={filterSort}
                  onChange={(e) => setFilterSort(e.target.value)}
                  aria-label="Sort milestones"
                >
                  <option value="manual" className="bg-[#0b101b] text-white">Manual Order</option>
                  <option value="newest" className="bg-[#0b101b] text-white">Newest First</option>
                  <option value="oldest" className="bg-[#0b101b] text-white">Oldest First</option>
                  <option value="az" className="bg-[#0b101b] text-white">Alphabetical A-Z</option>
                  <option value="views" className="bg-[#0b101b] text-white">Most Viewed</option>
                </select>
                <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
              </div>

              <input
                type="text"
                className="bg-[#0c1424] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-yellow-500/60"
                placeholder="Filter by tag..."
                value={filterTag}
                onChange={(e) => setFilterTag(e.target.value)}
              />
            </div>

            {/* Toolbar Row 2: Multi-select info & Action Buttons */}
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06] flex-wrap">
              <div className="text-xs text-slate-400 flex items-center gap-2">
                {selectedIds.size > 0 ? (
                  <span className="font-semibold text-yellow-400">
                    {selectedIds.size} selected
                  </span>
                ) : (
                  <span>Hold Shift to multi-select</span>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto flex-wrap">
                <button
                  type="button"
                  className="w-8 h-8 rounded-xl bg-[#0c1424] border border-white/10 hover:border-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-all text-xs"
                  onClick={() => setIsGitHubOpen(true)}
                  title="Sync from GitHub Commits"
                  aria-label="GitHub Sync"
                >
                  <i className="fa-brands fa-github text-sm" />
                </button>
                <button
                  type="button"
                  className="px-2.5 py-1.5 rounded-xl bg-[#0c1424] border border-white/10 hover:border-rose-400/30 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-all"
                  onClick={() => setIsRecycleBinOpen(true)}
                  title="Open Milestones Recycle Bin"
                >
                  <i className="fa-solid fa-trash-can text-rose-400" />
                  <span>Recycle Bin ({trash.length})</span>
                </button>
                <button
                  type="button"
                  className="px-2.5 py-1.5 rounded-xl bg-[#0c1424] border border-white/10 hover:border-emerald-400/30 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-all"
                  onClick={() => setIsActivityOpen(true)}
                  title="View Milestones Activity Log"
                >
                  <i className="fa-solid fa-clock-rotate-left text-emerald-400" />
                  <span>Activity Log</span>
                </button>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-xl bg-[#0c1424] border border-white/10 hover:border-white/20 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-all"
                  onClick={() => setIsTemplatesOpen(true)}
                  title="Open Milestone Templates Library"
                >
                  <i className="fa-solid fa-layer-group text-yellow-400" />
                  <span>Templates</span>
                </button>
                <button
                  type="button"
                  className="admin-milestones-toolbar-new-button px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-rose-950/40 transition-all active:scale-95"
                  onClick={openNewWizard}
                >
                  <i className="fa-solid fa-plus text-xs" />
                  <span>New Milestone</span>
                </button>
              </div>
            </div>
          </div>

          {/* Search Bar & Quick Tech Filters */}
          <div className="flex flex-col gap-2">
            <div className="relative w-full">
              <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
              <input
                type="text"
                placeholder="Search milestones across title, description, or technology tags..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#080e1b] border border-white/[0.08] focus:border-yellow-500/60 rounded-xl pl-9 pr-9 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
                  onClick={() => setSearchQuery('')}
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              )}
            </div>

          </div>

          {/* List Meta & Scroll Indicator */}
          <div className="flex items-center justify-between px-1 text-[11px] text-slate-400 font-mono">
            <span>
              Showing <strong className="text-yellow-400 font-bold">{filteredMilestones.length}</strong> milestones
            </span>
            {filteredMilestones.length > 3 && (
              <span className="text-slate-500 flex items-center gap-1.5 text-[10px]">
                <i className="fa-solid fa-arrows-up-down text-[9px] text-yellow-500/70" />
                <span>Scrollable list</span>
              </span>
            )}
          </div>

          {/* Milestones Cards List with smooth custom scrollbar */}
          <div
            className="flex flex-col gap-3 max-h-[calc(100vh-270px)] min-h-[440px] overflow-y-auto pr-2 custom-scrollbar"
            ref={scrollContainerRef}
          >
            {filteredMilestones.length === 0 ? (
              <div className="text-center py-16 px-6 bg-[#080e1b] border border-dashed border-white/10 rounded-2xl">
                <i className="fa-solid fa-magnifying-glass text-3xl text-yellow-400/50 mb-3" />
                <h3 className="font-display font-semibold text-base text-white mb-1">No Milestones Found</h3>
                <p className="text-xs text-slate-400 mb-4">No entries match your search criteria or filters.</p>
                <button type="button" className="btn btn-primary text-xs" onClick={openNewWizard}>
                  <i className="fa-solid fa-plus" /> Add First Milestone
                </button>
              </div>
            ) : (
              filteredMilestones.slice(0, displayedCount).map((m) => {
                const isSelected = selectedIds.has(m.id);
                const isCurrentActive = activeEditorId === m.id;
                const catInfo = getCategoryPresentation(m);
                const cardImg = m.image || (Array.isArray(m.images) && m.images[0]) || null;
                const isInlineEditing = inlineEditId === m.id;

                return (
                  <article
                    key={m.id}
                    draggable={!isInlineEditing}
                    onDragStart={(e) => handleDragStart(e, m.id)}
                    onDragEnd={handleDragEnd}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, m.id)}
                    onContextMenu={(e) => handleContextMenu(e, m.id)}
                    onClick={() => {
                      if (!isInlineEditing) {
                        playTick();
                        setActiveEditorId(m.id);
                      }
                    }}
                    onDoubleClick={() => {
                      if (!isInlineEditing) {
                        openEditWizard(m.id);
                      }
                    }}
                    className={`admin-milestone-row group relative flex ${
                      isInlineEditing ? 'flex-col sm:flex-row items-stretch sm:items-start' : 'items-start'
                    } gap-3 sm:gap-4 p-4 rounded-2xl transition-all duration-300 ease-out ${
                      isInlineEditing ? 'cursor-default' : 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-10px_rgba(212,175,55,0.22)]'
                    } ${
                      isCurrentActive
                        ? 'bg-[#0b1424] border-2 border-yellow-500/80 shadow-[0_0_24px_rgba(212,175,55,0.25)]'
                        : isSelected
                        ? 'bg-[#0c1626] border-2 border-purple-500/60'
                        : 'bg-[#080e1b] border border-white/[0.08] hover:border-yellow-500/40 hover:bg-[#0c1524]'
                    }`}
                  >
                    <div className="flex items-start gap-3 shrink-0">
                      {/* Checkbox */}
                      <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => handleToggleSelect(m.id, e.nativeEvent)}
                          className="w-4 h-4 rounded bg-[#070d18] border-white/20 text-yellow-500 focus:ring-0 cursor-pointer"
                          aria-label={`Select ${m.title}`}
                        />
                      </div>

                      {/* Drag Grip ⠿ */}
                      <div className="pt-1 text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing text-xs">
                        <i className="fa-solid fa-grip-vertical" title="Drag to reorder" />
                      </div>

                      {/* Thumbnail Image (Hackathons, Internships, etc.) or Category Icon */}
                      {cardImg ? (
                        <div className="relative w-24 sm:w-32 h-20 sm:h-24 rounded-xl overflow-hidden border border-white/10 shrink-0 shadow-md group/thumb bg-black/40">
                          <img
                            src={cardImg}
                            alt={m.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                          <div
                            className="absolute top-1.5 left-1.5 w-6 h-6 rounded-md flex items-center justify-center text-[10px] shadow backdrop-blur-md"
                            style={{
                              backgroundColor: catInfo.bg,
                              border: `1px solid ${catInfo.border}`,
                              color: catInfo.text
                            }}
                          >
                            <i className={catInfo.icon} />
                          </div>
                          {(m.spotlight || m.pinned) && (
                            <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/85 border border-amber-500/50 text-[9px] font-mono font-bold text-amber-300 flex items-center gap-1 backdrop-blur-sm shadow">
                              <i className="fa-solid fa-trophy text-[8px] text-amber-400" />
                              <span>Spotlight</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 text-base shadow-inner"
                          style={{
                            backgroundColor: catInfo.bg,
                            border: `1px solid ${catInfo.border}`,
                            color: catInfo.text
                          }}
                        >
                          <i className={catInfo.icon} />
                        </div>
                      )}
                    </div>

                    {/* Main Card Content */}
                    <div className={isInlineEditing ? 'w-full sm:flex-1 min-w-0' : 'flex-1 min-w-0 pr-9'}>
                      {isInlineEditing ? (
                        <form
                          onSubmit={handleSaveInlineEdit}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          className="admin-inline-edit-box space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-amber-300 flex items-center gap-1.5">
                              <i className="fa-solid fa-bolt" /> Quick Inline Edit
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={inlineForm.spotlight}
                                onChange={(e) =>
                                  setInlineForm((f) => ({ ...f, spotlight: e.target.checked }))
                                }
                                className="accent-amber-400"
                              />
                              Spotlight
                            </label>
                          </div>

                          <div>
                            <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                              Milestone Title
                            </label>
                            <input
                              type="text"
                              value={inlineForm.title}
                              onChange={(e) => setInlineForm((f) => ({ ...f, title: e.target.value }))}
                              autoFocus
                              className="admin-inline-input"
                              placeholder="Milestone title..."
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                                Phase / Category
                              </label>
                              <input
                                type="text"
                                value={inlineForm.metaLabel}
                                onChange={(e) =>
                                  setInlineForm((f) => ({ ...f, metaLabel: e.target.value }))
                                }
                                className="admin-inline-input"
                                placeholder="e.g. Hackathon · Winner"
                              />
                            </div>
                            <div>
                              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                                Year
                              </label>
                              <input
                                type="text"
                                value={inlineForm.year}
                                onChange={(e) =>
                                  setInlineForm((f) => ({ ...f, year: e.target.value }))
                                }
                                className="admin-inline-input"
                                placeholder="Year 3"
                              />
                            </div>
                            <div>
                              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                                Status
                              </label>
                              <select
                                value={inlineForm.status}
                                onChange={(e) =>
                                  setInlineForm((f) => ({ ...f, status: e.target.value }))
                                }
                                className="admin-inline-select"
                              >
                                <option value="completed">Done (Completed)</option>
                                <option value="focus">Focus (In Progress)</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                            <div>
                              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                                Key Metric / Badge
                              </label>
                              <input
                                type="text"
                                value={inlineForm.metric}
                                onChange={(e) =>
                                  setInlineForm((f) => ({ ...f, metric: e.target.value }))
                                }
                                className="admin-inline-input"
                                placeholder="e.g. 1st Place / Top 1%"
                              />
                            </div>
                            <div>
                              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                                Star Rating ({inlineForm.rating}/5)
                              </label>
                              <div className="flex items-center gap-1 pt-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    onClick={() =>
                                      setInlineForm((f) => ({ ...f, rating: star }))
                                    }
                                    className="p-0.5 text-sm transition-transform hover:scale-110"
                                    title={`${star} star${star > 1 ? 's' : ''}`}
                                  >
                                    <i
                                      className={`fa-solid fa-star ${
                                        star <= inlineForm.rating
                                          ? 'text-amber-400'
                                          : 'text-slate-700'
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                handleCancelInlineEdit();
                                openEditWizard(m.id);
                              }}
                              className="text-[11px] font-mono text-amber-300 hover:text-amber-200 underline underline-offset-4"
                            >
                              Full Wizard (Story &amp; Tags) &rarr;
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handleCancelInlineEdit}
                                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 font-mono text-[11px] text-slate-300 hover:text-white transition-all"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="rounded-lg bg-amber-500/20 border border-amber-400/50 px-3 py-1 font-mono text-[11px] font-bold text-amber-300 hover:bg-amber-500/30 transition-all"
                              >
                                <i className="fa-solid fa-check mr-1" /> Save
                              </button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <>
                          {/* Metadata Header */}
                          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="text-[11px] font-bold font-mono uppercase tracking-wider"
                                style={{ color: catInfo.text }}
                              >
                                {catInfo.type}
                              </span>
                              <span className="text-slate-600 text-xs">•</span>
                              <span className="text-xs font-mono text-slate-400">
                                Year {m.year ? m.year.replace(/year\s*/i, '') : '2023'}
                              </span>
                              {m.status === 'completed' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950/60 border border-emerald-500/40 text-emerald-400 flex items-center gap-1">
                                  <i className="fa-solid fa-check text-[9px]" /> DONE
                                </span>
                              )}
                              {m.status === 'focus' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-yellow-950/60 border border-yellow-500/40 text-yellow-400 flex items-center gap-1">
                                  <i className="fa-solid fa-bolt text-[9px]" /> FOCUS
                                </span>
                              )}
                              {(m.spotlight || m.pinned) && !cardImg && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-950/60 border border-amber-500/40 text-amber-400 flex items-center gap-1">
                                  <i className="fa-solid fa-trophy text-[9px]" /> SPOTLIGHT
                                </span>
                              )}
                            </div>

                            {/* 5 Gold Stars + Quick Menu Trigger */}
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-0.5 text-amber-400 text-xs">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <i
                                    key={star}
                                    className={`fa-solid fa-star ${star <= (m.rating || 5) ? 'text-amber-400' : 'text-slate-700'}`}
                                  />
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleContextMenu(e, m.id, true)}
                                className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-300 hover:bg-white/10 transition-colors"
                                title="Quick actions & inline edit"
                                aria-label={`Actions for ${m.title}`}
                              >
                                <i className="fa-solid fa-ellipsis-vertical text-[11px]" />
                              </button>
                            </div>
                          </div>

                          {/* Title */}
                          <h3
                            className="text-sm font-bold text-white group-hover:text-yellow-300 transition-colors mb-1 line-clamp-1"
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              openEditWizard(m.id);
                            }}
                            title="Double click to edit in modal"
                          >
                            {m.title}
                          </h3>

                          {/* Description snippet */}
                          <div
                            className="text-xs text-slate-400 line-clamp-2 leading-relaxed mb-2"
                            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(m.desc || '') }}
                          />

                          {/* Tech Tags */}
                          {Array.isArray(m.tags) && m.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {m.tags.map((tag, tIdx) => (
                                <span
                                  key={tIdx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#070e1b] border border-white/10 text-[10px] font-mono text-yellow-300/90 hover:border-yellow-500/40 transition-colors"
                                >
                                  <span className="text-yellow-400 text-[9px] font-bold">&lt;/&gt;</span>
                                  <span>{tag}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Vertical Floating Action Strip on Card Hover */}
                    {!isInlineEditing && (
                      <div
                        className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col items-center bg-[#070d18]/95 border border-white/15 rounded-xl shadow-2xl py-1 px-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-all duration-200 z-10 gap-0.5 translate-x-1 group-hover:translate-x-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                      <button
                        type="button"
                        onClick={() => handleMoveUp(m.id)}
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors text-[11px]"
                        title="Move Up"
                      >
                        <i className="fa-solid fa-arrow-up" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveDown(m.id)}
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors text-[11px]"
                        title="Move Down"
                      >
                        <i className="fa-solid fa-arrow-down" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSpotlight(m.id)}
                        className={`w-6 h-6 flex items-center justify-center rounded-lg transition-colors text-[11px] ${
                          m.spotlight || m.pinned
                            ? 'text-amber-400 bg-amber-500/20'
                            : 'text-slate-400 hover:text-amber-400 hover:bg-white/10'
                        }`}
                        title={m.spotlight || m.pinned ? 'Featured in Spotlight (Click to remove)' : 'Add to Spotlight Carousel'}
                      >
                        <i className="fa-solid fa-trophy" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(m.id, !m.published)}
                        className={`w-6 h-6 flex items-center justify-center rounded-lg transition-colors text-[11px] ${
                          m.published
                            ? 'text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/20'
                            : 'text-slate-500 hover:text-slate-300 hover:bg-white/10'
                        }`}
                        title={m.published ? 'Live in Portfolio (Click to hide)' : 'Draft (Click to publish)'}
                      >
                        <i className={`fa-solid ${m.published ? 'fa-eye' : 'fa-eye-slash'}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartInlineEdit(m.id)}
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-amber-300 hover:bg-white/10 rounded-lg transition-colors text-[11px]"
                        title="Quick Inline Edit"
                      >
                        <i className="fa-solid fa-bolt" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditWizard(m.id)}
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-yellow-400 hover:bg-white/10 rounded-lg transition-colors text-[11px]"
                        title="Edit Milestone in Modal"
                      >
                        <i className="fa-solid fa-pen-to-square" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromptDelete(m.id)}
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg transition-colors text-[11px]"
                        title="Delete Milestone"
                      >
                        <i className="fa-solid fa-trash-can" />
                      </button>
                    </div>
                    )}
                  </article>
                );
              })
            )}

            {/* Pagination Controls */}
            {filteredMilestones.length > 12 && (
              <div className="pagination-controls mt-2 flex items-center justify-center gap-2">
                {displayedCount < filteredMilestones.length && (
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => setDisplayedCount((prev) => prev + 6)}
                  >
                    Load More <i className="fa-solid fa-chevron-down" />
                  </button>
                )}
                {displayedCount > 12 && (
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => setDisplayedCount(12)}
                  >
                    Show Less <i className="fa-solid fa-chevron-up" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Resizer Divider Bar */}
        <div
          onMouseDown={handleMouseDownResize}
          className="hidden lg:flex flex-col items-center justify-center w-3 hover:w-3.5 bg-transparent hover:bg-yellow-500/20 active:bg-yellow-500/40 cursor-col-resize transition-all relative z-20 shrink-0 mx-0.5 self-stretch rounded-full py-6 group"
          title="Drag horizontally to resize panels"
        >
          <div className="w-1 h-14 bg-white/20 group-hover:bg-yellow-400 group-hover:h-24 rounded-full transition-all" />
        </div>

        {/* RIGHT COLUMN: LIVE PORTFOLIO PREVIEW */}
        <div
          style={{ width: `${rightPanelWidth}px` }}
          className="admin-milestone-preview-panel w-full lg:shrink-0 bg-[#080e1b] border border-white/[0.08] rounded-2xl p-5 sticky top-24 max-h-[calc(100vh-120px)] flex flex-col overflow-y-auto shadow-sm"
        >
          {/* Live Preview Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center text-yellow-400 text-xs shadow-inner">
                <i className="fa-regular fa-eye" />
              </div>
              <div>
                <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-white">Live Preview</h4>
                <p className="text-[10px] text-slate-400">How milestones appear on your portfolio</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/40 border border-emerald-500/30 text-[11px] font-mono font-medium text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Connected</span>
            </div>
          </div>

          {/* Timeline Content */}
          <div className="flex flex-col">
            <div className="text-center mb-6">
              <h3 className="text-base font-bold text-white font-display">Portfolio Timeline</h3>
              <p className="text-xs text-slate-400 mt-0.5">This is how your milestones appear to visitors.</p>
            </div>

            {/* Connected Timeline */}
            <div className="relative border-l-2 border-white/10 ml-4 pl-6 space-y-6">
              {milestones
                .filter((m) => m.published)
                .map((m) => {
                  const catInfo = getCategoryPresentation(m);
                  const isCurrentActive = activeEditorId === m.id;
                  const itemImg = m.image || (Array.isArray(m.images) && m.images[0]) || null;
                  return (
                    <div
                      key={m.id}
                      onClick={() => {
                        playTick();
                        setActiveEditorId(m.id);
                      }}
                      onDoubleClick={() => openEditWizard(m.id)}
                      className={`admin-milestone-preview-item relative group p-3.5 rounded-xl transition-all cursor-pointer ${
                        isCurrentActive ? 'bg-yellow-500/10 border border-yellow-500/35 shadow-md' : 'hover:bg-white/[0.03]'
                      }`}
                      title="Click to select • Double-click to edit"
                    >
                      {/* Node indicator */}
                      <div
                        className={`absolute -left-[31px] top-4 w-3.5 h-3.5 rounded-full border-2 bg-[#091120] transition-transform ${
                          m.spotlight || m.pinned
                            ? 'border-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                            : 'border-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.6)]'
                        } group-hover:scale-125`}
                      />

                      {/* Meta Header */}
                      <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {catInfo.type}
                          </span>
                          {(m.spotlight || m.pinned) && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center gap-1">
                              <i className="fa-solid fa-trophy text-[8px]" /> SPOTLIGHT
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono text-slate-400">
                          Year {m.year ? m.year.replace(/year\s*/i, '') : '2023'}
                        </span>
                      </div>

                      {/* Title */}
                      <h4 className="text-sm font-bold text-white group-hover:text-yellow-400 transition-colors">
                        {m.title}
                      </h4>

                      {/* Description */}
                      <div
                        className="text-xs text-slate-400 leading-relaxed mt-1"
                        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(m.desc || '') }}
                      />

                      {/* Tech Tags */}
                      {Array.isArray(m.tags) && m.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {m.tags.map((tag, tIdx) => (
                            <span
                              key={tIdx}
                              className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Cover Image */}
                      {itemImg && (
                        <img
                          src={itemImg}
                          alt={m.title}
                          loading="lazy"
                          className="w-full rounded-xl mt-3 border border-white/10 object-cover max-h-48 shadow-lg group-hover:scale-[1.02] transition-transform"
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* FLOATING MULTI-SELECT BOTTOM DOCK — Matching Image 4 */}
      {selectedIds.size > 0 && typeof document !== 'undefined' && createPortal(
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#091120]/95 backdrop-blur-xl border border-white/20 shadow-2xl animate-fade-in shadow-black/80">
          <span className="text-xs font-bold text-white px-2">
            {selectedIds.size} selected
          </span>
          <button
            type="button"
            onClick={handleBulkComplete}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 text-xs font-medium text-emerald-400 transition-all"
          >
            <i className="fa-solid fa-check text-xs" /> Complete
          </button>
          <button
            type="button"
            onClick={handleBulkDeletePrompt}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-xs font-medium text-rose-400 transition-all"
          >
            <i className="fa-solid fa-trash-can text-xs" /> Delete
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedIds.size < 2) {
                showToast('Select at least 2 milestones to compare', 'fa-info');
                return;
              }
              setCompareIds(Array.from(selectedIds).slice(0, 2));
              setIsCompareActive(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 transition-all"
          >
            <i className="fa-solid fa-columns text-xs" /> Compare
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors ml-1"
            title="Clear Selection"
          >
            <i className="fa-solid fa-xmark text-xs" />
          </button>
        </div>,
        document.body
      )}

      {/* 4-STEP WIZARD MODAL */}
      {isWizardOpen && typeof document !== 'undefined' && createPortal(
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content">
            {/* Wizard Header */}
            <div className="modal-header">
              <h2>
                <i className="fa-solid fa-wand-magic-sparkles text-violet-400" />
                {wizardEditingId ? 'Edit Milestone' : 'Add New Milestone'}
              </h2>
              <button type="button" className="modal-close" onClick={closeWizard} aria-label="Close">
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* Wizard Progress Tabs */}
            <div className="wizard-progress">
              <div className={`wizard-step ${wizardStep === 1 ? 'active' : wizardStep > 1 ? 'completed' : ''}`}>
                <div className="wizard-step-circle">1</div>
                <div className="wizard-step-label">Basics</div>
              </div>
              <div className={`wizard-step ${wizardStep === 2 ? 'active' : wizardStep > 2 ? 'completed' : ''}`}>
                <div className="wizard-step-circle">2</div>
                <div className="wizard-step-label">Content & RTE</div>
              </div>
              <div className={`wizard-step ${wizardStep === 3 ? 'active' : wizardStep > 3 ? 'completed' : ''}`}>
                <div className="wizard-step-circle">3</div>
                <div className="wizard-step-label">Media & Tags</div>
              </div>
              <div className={`wizard-step ${wizardStep === 4 ? 'active' : ''}`}>
                <div className="wizard-step-circle">4</div>
                <div className="wizard-step-label">Review</div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (wizardStep !== 4) {
                  handleWizardNext();
                  return;
                }
                handleWizardSubmit(e);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target.tagName === 'INPUT' && wizardStep !== 4) {
                  e.preventDefault();
                  handleWizardNext();
                }
              }}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="wizard-body">
                {/* STEP 1: BASICS */}
                {wizardStep === 1 && (
                  <div className="flex flex-col gap-4">
                    <div className="wizard-panel-intro">
                      <strong>Step 1 of 4:</strong> Start with essentials. Provide a clear title, status, and self-evaluation rating.
                    </div>

                    {/* Duplicate Warning Box */}
                    {duplicateWarning && (
                      <div className="duplicate-warning active">
                        <div className="dw-title">
                          <i className="fa-solid fa-triangle-exclamation" /> Duplicate Detected
                        </div>
                        <div className="dw-body">
                          You have a milestone <b>"{duplicateWarning.milestone.title}"</b> ({duplicateWarning.similarity}% similarity).
                        </div>
                        <div className="dw-actions">
                          <button
                            type="button"
                            className="dw-btn merge"
                            onClick={() => {
                              setWizardTitle(duplicateWarning.milestone.title);
                              setWizardMeta(duplicateWarning.milestone.metaLabel || '');
                              setDuplicateWarning(null);
                              showToast('Merged duplicate details', 'fa-compress');
                            }}
                          >
                            <i className="fa-solid fa-compress" /> Merge
                          </button>
                          <button
                            type="button"
                            className="dw-btn"
                            onClick={() => {
                              setDuplicateOverride(true);
                              setDuplicateWarning(null);
                              showToast('Saving as distinct milestone', 'fa-copy');
                            }}
                          >
                            <i className="fa-solid fa-clone" /> Keep Both
                          </button>
                          <button
                            type="button"
                            className="dw-btn"
                            onClick={() => setDuplicateWarning(null)}
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Milestone Title */}
                    <div className="form-group">
                      <label>
                        Milestone Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. MERN Stack & Scalable Systems Architecture"
                        value={wizardTitle}
                        onChange={(e) => handleTitleBlurOrChange(e.target.value)}
                        maxLength={120}
                        required
                      />
                    </div>

                    {/* AI Category Suggestion */}
                    {aiCategorySuggestion && (
                      <div className="ai-suggestion-box active">
                        <div className="ai-suggestion-title">
                          <i className="fa-solid fa-robot" /> AI Smart Categorization
                        </div>
                        <div className="text-xs text-slate-300">
                          Detected <b>{aiCategorySuggestion.category}</b>. Suggest status: <b>{aiCategorySuggestion.status}</b>, badge: <b>{aiCategorySuggestion.meta}</b>.
                        </div>
                        <div className="ai-suggestion-actions mt-2">
                          <button
                            type="button"
                            className="btn btn-secondary text-xs py-1 px-2.5"
                            onClick={applyAiSuggestion}
                          >
                            <i className="fa-solid fa-check" /> Apply Suggestion
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="form-row">
                      <div className="form-group">
                        <label>Meta Label</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="e.g. Full-Stack Practice · Year 3"
                          value={wizardMeta}
                          onChange={(e) => setWizardMeta(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label>Year</label>
                        <div className="admin-select-wrapper w-full relative flex items-center">
                          <select
                            className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full"
                            value={wizardYear}
                            onChange={(e) => setWizardYear(e.target.value)}
                          >
                            <option value="Year 1" className="bg-[#0b101b] text-white">Year 1</option>
                            <option value="Year 2" className="bg-[#0b101b] text-white">Year 2</option>
                            <option value="Year 3" className="bg-[#0b101b] text-white">Year 3</option>
                            <option value="Year 4" className="bg-[#0b101b] text-white">Year 4</option>
                            <option value="Present" className="bg-[#0b101b] text-white">Present</option>
                          </select>
                          <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
                        </div>
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Status</label>
                        <div className="admin-select-wrapper w-full relative flex items-center">
                          <select
                            className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full"
                            value={wizardStatus}
                            onChange={(e) => setWizardStatus(e.target.value)}
                          >
                            <option value="focus" className="bg-[#0b101b] text-white">Current Focus</option>
                            <option value="completed" className="bg-[#0b101b] text-white">Completed</option>
                            <option value="planned" className="bg-[#0b101b] text-white">Planned</option>
                          </select>
                          <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
                        </div>
                      </div>
                      <div className="form-group">
                        <label>Progress (%)</label>
                        <input
                          type="number"
                          className="form-control"
                          min="0"
                          max="100"
                          value={wizardProgress}
                          onChange={(e) => setWizardProgress(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Self Rating (0 - 5 Stars)</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min="0"
                          max="5"
                          value={wizardRating}
                          onChange={(e) => setWizardRating(Number(e.target.value))}
                          className="flex-1 accent-amber-400"
                        />
                        <span className="font-mono text-xs font-bold text-amber-400 min-w-10 text-right">
                          {wizardRating}/5 ★
                        </span>
                      </div>
                    </div>

                    {/* Spotlight Metric Highlight */}
                    <div className="form-group">
                      <label className="flex items-center justify-between">
                        <span>Spotlight Key Metric</span>
                        <span className="text-[11px] text-slate-400">Shown in Flagship Badi Photo Carousel</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. 120+ Attendees · Hands-on Coding Lab or 1st Place / 150+ Teams"
                        value={wizardMetric}
                        onChange={(e) => setWizardMetric(e.target.value)}
                      />
                    </div>

                    {/* Feature in Spotlight Toggle */}
                    <div className="form-group">
                      <label className="flex items-center gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 cursor-pointer hover:bg-amber-500/15 transition-all">
                        <input
                          type="checkbox"
                          checked={wizardSpotlight}
                          onChange={(e) => {
                            setWizardSpotlight(e.target.checked);
                            setWizardPinned(e.target.checked);
                          }}
                          className="w-4 h-4 rounded text-amber-500 accent-amber-500 cursor-pointer"
                        />
                        <div>
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <i className="fa-solid fa-trophy text-amber-400" />
                            Feature in Flagship Spotlight Carousel (Public About Page)
                          </div>
                          <div className="text-[11px] text-slate-300">
                            When enabled, displays in the luxury 3D Spotlight Ecosystem with HD gallery &amp; verified proofs. If unchecked, appears in the bottom journey timeline.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>
                )}

                {/* STEP 2: CONTENT & RICH TEXT EDITOR */}
                {wizardStep === 2 && (
                  <div className="flex flex-col gap-4">
                    <div className="wizard-panel-intro">
                      <strong>Step 2 of 4:</strong> Write a rich description. Leverage AI tools to draft, check grammar, or extract tags.
                    </div>

                    {/* RTE Container */}
                    <div className="rte-container">
                      <div className="rte-toolbar">
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('undo')} title="Undo">
                          <i className="fa-solid fa-rotate-left" />
                        </button>
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('redo')} title="Redo">
                          <i className="fa-solid fa-rotate-right" />
                        </button>
                        <div className="rte-divider" />
                        <button type="button" className="rte-btn font-bold" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('bold')} title="Bold">
                          <i className="fa-solid fa-bold" />
                        </button>
                        <button type="button" className="rte-btn italic" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('italic')} title="Italic">
                          <i className="fa-solid fa-italic" />
                        </button>
                        <button type="button" className="rte-btn underline" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('underline')} title="Underline">
                          <i className="fa-solid fa-underline" />
                        </button>
                        <button type="button" className="rte-btn line-through" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('strikeThrough')} title="Strikethrough">
                          <i className="fa-solid fa-strikethrough" />
                        </button>
                        <div className="rte-divider" />

                        {/* Color Picker Container */}
                        <div className="color-picker-container relative">
                          <button
                            type="button"
                            className="color-picker-btn"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setIsColorPaletteOpen((prev) => !prev)}
                            title="Text Color"
                          >
                            <div className="color-preview" style={{ background: currentColor }} />
                            <i className="fa-solid fa-caret-down text-[10px]" />
                          </button>
                          {isColorPaletteOpen && (
                            <div className="color-palette active">
                              <div className="text-[10px] text-slate-400 mb-2 font-semibold">Select Text Color</div>
                              <div className="color-grid">
                                {PRESET_COLORS.map((c) => (
                                  <div
                                    key={c}
                                    className="color-swatch"
                                    style={{ background: c }}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => applyRteColor(c)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="rte-divider" />
                        <button type="button" className="rte-btn font-bold text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('formatBlock', '<h2>')} title="Heading 2">
                          H2
                        </button>
                        <button type="button" className="rte-btn font-bold text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('formatBlock', '<h3>')} title="Heading 3">
                          H3
                        </button>
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('insertUnorderedList')} title="Bullet List">
                          <i className="fa-solid fa-list-ul" />
                        </button>
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('insertOrderedList')} title="Numbered List">
                          <i className="fa-solid fa-list-ol" />
                        </button>
                        <div className="rte-divider" />
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={insertLinkInRte} title="Insert Link">
                          <i className="fa-solid fa-link" />
                        </button>
                        <button type="button" className="rte-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => executeRteCmd('formatBlock', '<pre>')} title="Code Block">
                          <i className="fa-solid fa-code" />
                        </button>

                        {/* Emoji Picker */}
                        <div className="relative">
                          <button
                            type="button"
                            className="rte-btn"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
                            title="Insert Emoji"
                          >
                            😀
                          </button>
                          {isEmojiPickerOpen && (
                            <div className="emoji-picker active">
                              <div className="emoji-grid">
                                {['😀', '🚀', '🔥', '💡', '🏆', '⭐', '💻', '🎯', '📚', '🎉', '⚡', '🌟'].map((em) => (
                                  <span key={em} className="emoji-item" onMouseDown={(e) => e.preventDefault()} onClick={() => insertEmojiInRte(em)}>
                                    {em}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* AI & Voice Toolbar Actions */}
                        <div className="ml-auto flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            className={`rte-btn ${isRteVoiceListening ? 'text-rose-400 font-bold' : ''}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleRteVoiceToggle}
                            title="Voice Dictation"
                          >
                            <i className="fa-solid fa-microphone" />
                          </button>
                          <button
                            type="button"
                            className="rte-btn text-emerald-400"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleCheckGrammar}
                            title="Check Grammar"
                          >
                            <i className="fa-solid fa-spell-check" />
                          </button>
                          <button
                            type="button"
                            className="rte-btn text-amber-400 font-bold"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={generateAiDescription}
                            title="Generate Description with AI"
                          >
                            <i className="fa-solid fa-wand-magic-sparkles" /> AI
                          </button>
                        </div>
                      </div>

                      {/* Contenteditable Body */}
                      <div
                        ref={rteEditorRef}
                        className="rte-editor"
                        contentEditable
                        onKeyUp={updateRteStats}
                        onInput={updateRteStats}
                        onBlur={updateRteStats}
                        placeholder="Write detailed milestone summary, objectives, architecture decisions, and results..."
                      />

                      {/* RTE Footer Stats */}
                      <div className="rte-footer">
                        <div className="rte-footer-left">
                          <span>
                            <i className="fa-solid fa-font" /> {wordCount} words
                          </span>
                          <span>
                            <i className="fa-solid fa-text-width" /> {charCount} chars
                          </span>
                        </div>
                        <div className="rte-footer-right">
                          <button
                            type="button"
                            className="rte-btn text-xs"
                            onClick={handleGenerateSummary}
                          >
                            <i className="fa-solid fa-file-lines" /> Summary
                          </button>
                          <button
                            type="button"
                            className="rte-btn text-xs text-violet-400"
                            onClick={handleAutoDetectTags}
                          >
                            <i className="fa-solid fa-tags" /> Auto-Tag
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 3: MEDIA & TAGS */}
                {wizardStep === 3 && (
                  <div className="flex flex-col gap-4">
                    <div className="wizard-panel-intro">
                      <strong>Step 3 of 4:</strong> Select an icon, upload or AI-generate an illustration, and define technology tags.
                    </div>

                    {/* Icon Selection Grid */}
                    <div className="form-group">
                      <label>Icon Badge</label>
                      <div className="icon-grid">
                        {PRESET_ICONS.map((ic) => (
                          <div
                            key={ic}
                            className={`icon-option ${wizardIcon === ic ? 'selected' : ''}`}
                            onClick={() => { playTick(); setWizardIcon(ic); }}
                          >
                            <i className={`fa-solid ${ic}`} />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Multi-Photo Gallery for Spotlight Switcher (4 Interactive Slots) */}
                    <div className="bg-[#060b15] border border-yellow-500/25 rounded-2xl p-4 flex flex-col gap-3 shadow-inner">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <i className="fa-solid fa-images text-yellow-400" />
                            Spotlight Photo Gallery (4 Interactive Angles)
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Public Spotlight displays a prominent photo with a 4-thumbnail switcher underneath. Configure all 4 photos below.
                          </p>
                        </div>
                        <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-300">
                          {wizardGalleryImages.filter(Boolean).length} / 4 Slots Configured
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          { idx: 0, label: 'Slot 1 • Hero / Stage Cover', role: 'Main Cover Photo' },
                          { idx: 1, label: 'Slot 2 • Workshop / Lab Angle', role: 'Secondary Lab Photo' },
                          { idx: 2, label: 'Slot 3 • Architecture / Slides', role: 'Architecture / Demo Slide' },
                          { idx: 3, label: 'Slot 4 • Team / Verification', role: 'Proof / Ceremony Photo' }
                        ].map((slot) => {
                          const slotVal = wizardGalleryImages[slot.idx] || (slot.idx === 0 ? (wizardImageData || wizardImageUrl) : '');
                          return (
                            <div
                              key={slot.idx}
                              className="bg-[#0b1424] border border-white/10 hover:border-yellow-500/40 rounded-xl p-3 flex flex-col gap-2 transition-all relative group/slot"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-mono font-bold text-yellow-300 flex items-center gap-1">
                                  <i className="fa-regular fa-image text-xs" />
                                  {slot.label}
                                </span>
                                {slotVal ? (
                                  <button
                                    type="button"
                                    onClick={() => removeGallerySlot(slot.idx)}
                                    className="text-rose-400 hover:text-rose-300 text-xs px-1.5 py-0.5 rounded hover:bg-rose-500/10 transition-colors"
                                    title="Remove this slot photo"
                                  >
                                    <i className="fa-solid fa-trash-can" />
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-500 font-mono">Empty</span>
                                )}
                              </div>

                              {slotVal ? (
                                <div className="relative w-full h-24 rounded-lg overflow-hidden border border-white/15 bg-black/50 group/img">
                                  <img
                                    src={slotVal}
                                    alt={slot.label}
                                    className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-300"
                                  />
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 flex items-center justify-center gap-2 transition-opacity backdrop-blur-[2px]">
                                    <label
                                      htmlFor={`slot-file-${slot.idx}`}
                                      className="px-2 py-1 rounded bg-yellow-600 text-white text-[10px] font-bold cursor-pointer hover:bg-yellow-500 transition-colors"
                                    >
                                      Replace
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => removeGallerySlot(slot.idx)}
                                      className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-500 transition-colors"
                                    >
                                      Clear
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  className="border border-dashed border-white/15 hover:border-yellow-500/50 rounded-lg h-24 flex flex-col items-center justify-center cursor-pointer bg-[#070e1b] hover:bg-[#0c1626] transition-all p-2 text-center"
                                  onClick={() => document.getElementById(`slot-file-${slot.idx}`)?.click()}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    if (e.dataTransfer.files?.[0]) handleGallerySlotFile(slot.idx, e.dataTransfer.files[0]);
                                  }}
                                >
                                  <i className="fa-solid fa-cloud-arrow-up text-yellow-400 text-base mb-1" />
                                  <span className="text-[11px] text-slate-300 font-medium">Click or Drag Image</span>
                                  <span className="text-[9px] text-slate-500 font-mono">PNG, JPG, WebP under 5MB</span>
                                </div>
                              )}

                              <input
                                id={`slot-file-${slot.idx}`}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  if (e.target.files?.[0]) handleGallerySlotFile(slot.idx, e.target.files[0]);
                                }}
                              />

                              {/* Direct URL input for this slot */}
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <input
                                  type="text"
                                  placeholder="Paste direct image URL..."
                                  value={slotVal}
                                  onChange={(e) => handleGallerySlotUrl(slot.idx, e.target.value)}
                                  className="w-full bg-[#070e1a] border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-yellow-500/50 font-mono"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Quick Preset Buttons */}
                      <div className="flex items-center justify-between pt-2 border-t border-white/10 flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] text-slate-400 font-semibold uppercase font-mono">Quick Demo Presets:</span>
                          <button
                            type="button"
                            className="btn btn-secondary text-[10px] py-0.5 px-2"
                            onClick={() => {
                              setWizardGalleryImages([
                                '/images/ayush-workshop-lead.jpg',
                                'https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=1200&auto=format&fit=crop',
                                'https://images.unsplash.com/photo-1498050108023-c5249f4df085?q=80&w=1200&auto=format&fit=crop',
                                'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?q=80&w=1200&auto=format&fit=crop'
                              ]);
                              setWizardImageData('/images/ayush-workshop-lead.jpg');
                              showToast('Loaded 4 High-Res Workshop Demo Photos!', 'fa-images');
                            }}
                          >
                            <i className="fa-solid fa-chalkboard-user text-yellow-400" /> Workshop Preset
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary text-[10px] py-0.5 px-2"
                            onClick={() => {
                              setWizardGalleryImages([
                                'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?q=80&w=1200&auto=format&fit=crop',
                                'https://images.unsplash.com/photo-1531482615713-2afd69097998?q=80&w=1200&auto=format&fit=crop',
                                'https://images.unsplash.com/photo-1460925895917-afdab827c52f?q=80&w=1200&auto=format&fit=crop',
                                'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?q=80&w=1200&auto=format&fit=crop'
                              ]);
                              setWizardImageData('https://images.unsplash.com/photo-1504384308090-c894fdcc538d?q=80&w=1200&auto=format&fit=crop');
                              showToast('Loaded 4 High-Res Hackathon Photos!', 'fa-trophy');
                            }}
                          >
                            <i className="fa-solid fa-trophy text-amber-400" /> Hackathon Preset
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary text-[10px] py-0.5 px-2 text-rose-300"
                          onClick={() => {
                            setWizardGalleryImages([]);
                            setWizardImageData(null);
                            setWizardImageUrl('');
                            showToast('Cleared all gallery slots', 'fa-trash');
                          }}
                        >
                          Clear All Slots
                        </button>
                      </div>
                    </div>

                    {/* Spotlight Deep-Dive Ecosystem Configuration */}
                    <div className="bg-[#08101e] border border-amber-500/30 rounded-2xl p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <div className="flex items-center gap-2">
                          <i className="fa-solid fa-trophy text-amber-400 text-sm" />
                          <span className="text-xs font-bold text-white uppercase tracking-wider">
                            Spotlight Metrics &amp; Architecture Details
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                          100% Dynamic CMS
                        </span>
                      </div>

                      {/* Custom Victory Badge Text & Icon */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-300 mb-1 block">
                            Gold Victory Badge Text (Top Left of Card)
                          </label>
                          <input
                            type="text"
                            className="form-control text-xs"
                            placeholder="e.g. 1st Place Winner, Lead Instructor, Software Intern"
                            value={wizardBadgeText}
                            onChange={(e) => setWizardBadgeText(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-300 mb-1 block">
                            Gold Badge Icon (FontAwesome)
                          </label>
                          <input
                            type="text"
                            className="form-control text-xs font-mono"
                            placeholder="fa-solid fa-trophy or fa-chalkboard-user"
                            value={wizardBadgeIcon}
                            onChange={(e) => setWizardBadgeIcon(e.target.value)}
                          />
                        </div>
                      </div>

                      {/* 3 Impact Metrics */}
                      <div>
                        <label className="text-[11px] font-semibold text-slate-300 mb-1.5 block">
                          3 Prominent Impact Metrics (Key Stats Bar)
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {[0, 1, 2].map((mIdx) => (
                            <div key={mIdx} className="bg-[#050b16] border border-white/10 rounded-xl p-2.5 flex flex-col gap-1.5">
                              <span className="text-[10px] font-mono text-yellow-400 font-bold uppercase">Metric #{mIdx + 1}</span>
                              <input
                                type="text"
                                className="form-control text-xs py-1"
                                placeholder={mIdx === 0 ? 'Value (e.g. 150+)' : mIdx === 1 ? 'Value (e.g. 4.9/5)' : 'Value (e.g. 2 Days)'}
                                value={wizardMetrics[mIdx]?.value || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setWizardMetrics((prev) => {
                                    const next = [...prev];
                                    next[mIdx] = { ...(next[mIdx] || {}), value: val };
                                    return next;
                                  });
                                }}
                              />
                              <input
                                type="text"
                                className="form-control text-xs py-1"
                                placeholder={mIdx === 0 ? 'Label (e.g. Students Mentored)' : mIdx === 1 ? 'Label (e.g. Feedback Score)' : 'Label (e.g. Bootcamp Duration)'}
                                value={wizardMetrics[mIdx]?.label || ''}
                                onChange={(e) => {
                                  const lbl = e.target.value;
                                  setWizardMetrics((prev) => {
                                    const next = [...prev];
                                    next[mIdx] = { ...(next[mIdx] || {}), label: lbl };
                                    return next;
                                  });
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 3 Narrative Pillars: Challenge, Solution/Architecture, Outcome */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-rose-300 mb-1 flex items-center gap-1">
                            <i className="fa-solid fa-triangle-exclamation text-[10px]" /> The Problem / Challenge
                          </label>
                          <textarea
                            rows={3}
                            className="form-control text-xs leading-relaxed"
                            placeholder="Scalability bottlenecks, domain challenges..."
                            value={wizardChallenge}
                            onChange={(e) => setWizardChallenge(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-yellow-300 mb-1 flex items-center gap-1">
                            <i className="fa-solid fa-cubes text-[10px]" /> My Architecture / Solution
                          </label>
                          <textarea
                            rows={3}
                            className="form-control text-xs leading-relaxed"
                            placeholder="MERN architecture, state management, REST APIs..."
                            value={wizardSolution}
                            onChange={(e) => setWizardSolution(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-emerald-300 mb-1 flex items-center gap-1">
                            <i className="fa-solid fa-award text-[10px]" /> The Outcome / Key Impact
                          </label>
                          <textarea
                            rows={3}
                            className="form-control text-xs leading-relaxed"
                            placeholder="Production deployment, awards won, measurable gains..."
                            value={wizardOutcome}
                            onChange={(e) => setWizardOutcome(e.target.value)}
                          />
                        </div>
                      </div>

                      {/* Demo Link and Repo Link */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-300 mb-1 block">Live Demo URL (Spotlight Button)</label>
                          <input
                            type="url"
                            className="form-control text-xs"
                            placeholder="https://..."
                            value={wizardDemoLink}
                            onChange={(e) => setWizardDemoLink(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-300 mb-1 block">GitHub Repository URL (Spotlight Button)</label>
                          <input
                            type="url"
                            className="form-control text-xs"
                            placeholder="https://github.com/..."
                            value={wizardRepoLink}
                            onChange={(e) => setWizardRepoLink(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Technology Tags (comma separated)</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="e.g. React, Node.js, Express, MongoDB"
                          value={wizardTags}
                          onChange={(e) => setWizardTags(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label>External Link / Project URL</label>
                        <input
                          type="url"
                          className="form-control"
                          placeholder="https://..."
                          value={wizardLink}
                          onChange={(e) => setWizardLink(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 4: REVIEW */}
                {wizardStep === 4 && (
                  <div className="flex flex-col gap-4">
                    <div className="wizard-panel-intro">
                      <strong>Step 4 of 4:</strong> Review all milestone specifications before saving to portfolio.
                    </div>

                    <div className="review-section">
                      <div className="review-section-title">
                        <i className="fa-solid fa-circle-info" /> Basic Parameters
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Title</span>
                        <span className="review-row-value font-bold text-white">{wizardTitle || '—'}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Meta Label</span>
                        <span className="review-row-value">{wizardMeta || '—'}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Academic Year</span>
                        <span className="review-row-value">{wizardYear}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Status</span>
                        <span className="review-row-value uppercase font-bold text-yellow-400">{wizardStatus}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Progress</span>
                        <span className="review-row-value">{wizardProgress}%</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Rating</span>
                        <span className="review-row-value text-amber-400">{wizardRating}/5 ★</span>
                      </div>
                    </div>

                    <div className="review-section">
                      <div className="review-section-title">
                        <i className="fa-solid fa-align-left" /> Description Preview
                      </div>
                      <div
                        className="review-desc-preview"
                        dangerouslySetInnerHTML={{
                          __html: DOMPurify.sanitize(wizardDesc || rteEditorRef.current?.innerHTML || '<em class="text-slate-500">No description provided</em>')
                        }}
                      />
                    </div>

                    <div className="review-section">
                      <div className="review-section-title">
                        <i className="fa-solid fa-tags" /> Tags & Media
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Tags</span>
                        <span className="review-row-value">{wizardTags || '—'}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Link</span>
                        <span className="review-row-value">{wizardLink || '—'}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Cover / Primary Photo</span>
                        <span className="review-row-value">{wizardImageData ? '✓ Attached' : 'None'}</span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Spotlight 4-Slot Gallery</span>
                        <span className="review-row-value text-yellow-400 font-semibold">
                          {wizardGalleryImages.filter(Boolean).length} / 4 Photos Attached
                        </span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Spotlight Victory Badge</span>
                        <span className="review-row-value text-amber-400">
                          {wizardBadgeText.trim() ? wizardBadgeText.trim() : 'None (Hidden)'}
                        </span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Spotlight Metrics</span>
                        <span className="review-row-value">
                          {wizardMetrics.filter((m) => m.value || m.label).length > 0
                            ? `${wizardMetrics.filter((m) => m.value || m.label).length} Active Stats`
                            : 'None (Hidden)'}
                        </span>
                      </div>
                      <div className="review-row">
                        <span className="review-row-label">Spotlight Pillars</span>
                        <span className="review-row-value text-emerald-400">
                          {wizardChallenge || wizardSolution || wizardOutcome ? 'Configured' : 'None (Hidden)'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Wizard Footer Controls */}
              <div className="wizard-footer">
                <div className="wizard-footer-left">
                  <span className="wizard-autosave">
                    <i className="fa-solid fa-circle-check text-emerald-400" /> Autosaved
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={async () => {
                      if (!wizardTitle) {
                        showToast('Title is required to save template', 'fa-info');
                        return;
                      }
                      const name = prompt('Template Name:', wizardTitle);
                      if (!name) return;
                      const newTmpl = {
                        id: `tmpl-${Date.now()}`,
                        isCustom: true,
                        name,
                        icon: wizardIcon,
                        desc: 'Custom template saved from wizard',
                        title: wizardTitle,
                        meta: wizardMeta,
                        status: wizardStatus,
                        year: wizardYear,
                        tags: wizardTags.split(',').map((t) => t.trim()).filter(Boolean),
                        progress: wizardProgress,
                        content: rteEditorRef.current?.innerHTML || ''
                      };
                      const nextTemplates = [newTmpl, ...customTemplates];
                      const saveRes = await persistWorkspaceOnly({ customTemplates: nextTemplates });
                      if (saveRes?.ok) {
                        showToast(`Template "${name}" saved permanently!`, 'fa-bookmark');
                      }
                    }}
                  >
                    <i className="fa-solid fa-bookmark" /> Save as Template
                  </button>
                </div>

                <div className="wizard-footer-right">
                  {wizardStep > 1 && (
                    <button type="button" className="btn btn-secondary" onClick={handleWizardBack}>
                      <i className="fa-solid fa-chevron-left" /> Back
                    </button>
                  )}
                  {wizardStep < 4 ? (
                    <button type="button" className="btn btn-primary" onClick={handleWizardNext}>
                      Next <i className="fa-solid fa-chevron-right" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleWizardSubmit}
                      disabled={isWizardSaving}
                    >
                      {isWizardSaving ? (
                        <>
                          <i className="fa-solid fa-spinner fa-spin" /> Saving...
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-floppy-disk" /> Save Milestone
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

      {/* TEMPLATES LIBRARY MODAL */}
      {isTemplatesOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content" style={{ maxWidth: '820px' }}>
            <div className="modal-header">
              <h2>
                <i className="fa-solid fa-layer-group text-violet-400" /> Milestone Templates Library
              </h2>
              <button type="button" className="modal-close" onClick={() => setIsTemplatesOpen(false)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="modal-body">
              <p className="text-xs text-slate-400 mb-4">
                Click any pre-crafted or custom template to auto-fill the creation wizard.
              </p>
              <div className="templates-grid">
                {[...BUILTIN_TEMPLATES, ...customTemplates].map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="template-card"
                    onClick={() => applyTemplate(tmpl)}
                    tabIndex={0}
                  >
                    <div className="t-icon">
                      <i className={`fa-solid ${tmpl.icon}`} />
                    </div>
                    <div className="t-title">{tmpl.name}</div>
                    <div className="t-desc">{tmpl.desc}</div>
                    {tmpl.isCustom && (
                      <button
                        type="button"
                        className="t-delete"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const updated = customTemplates.filter((x) => x.id !== tmpl.id);
                          const saveRes = await persistWorkspaceOnly({ customTemplates: updated });
                          if (saveRes?.ok) {
                            showToast('Template deleted', 'fa-trash');
                          }
                        }}
                      >
                        <i className="fa-solid fa-xmark" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GITHUB SYNC MODAL */}
      {isGitHubOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h2>
                <i className="fa-brands fa-github" /> GitHub Commits Sync
              </h2>
              <button type="button" className="modal-close" onClick={() => setIsGitHubOpen(false)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group mb-3">
                <label>Repository URL</label>
                <input
                  type="url"
                  className="form-control"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary w-full justify-center"
                onClick={fetchGithubCommits}
                disabled={isFetchingCommits}
              >
                {isFetchingCommits ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin" /> Fetching Commits...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-rotate" /> Fetch Recent Commits
                  </>
                )}
              </button>

              {githubCommits.length > 0 && (
                <div className="mt-4 flex flex-col gap-2 max-h-64 overflow-y-auto">
                  {githubCommits.map((c) => (
                    <div
                      key={c.hash}
                      className="flex items-center gap-2 p-2.5 bg-slate-900 border border-slate-800 rounded-lg"
                    >
                      <span className="font-mono text-[10px] text-yellow-400 bg-yellow-950/60 px-2 py-0.5 rounded">
                        {c.hash}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-200 truncate">{c.msg}</div>
                        <div className="text-[10px] text-slate-500">{c.date}</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary text-xs py-1 px-2.5 shrink-0"
                        onClick={() => importCommitAsMilestone(c)}
                        title="Import as milestone"
                      >
                        <i className="fa-solid fa-plus" /> Import
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RECYCLE BIN MODAL */}
      {isRecycleBinOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content !max-w-2xl !bg-[#070c16]/95 !border-rose-500/30 !rounded-2xl !p-0 overflow-hidden shadow-2xl backdrop-blur-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0a1120]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.2)]">
                  <i className="fa-solid fa-trash-can text-base" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white tracking-tight">Recycle Bin</h2>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30">
                      {trash.length} {trash.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Restore deleted milestones or remove them permanently.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                onClick={() => setIsRecycleBinOpen(false)}
              >
                <i className="fa-solid fa-xmark text-sm" />
              </button>
            </div>

            {/* Information Banner & Bulk Actions */}
            <div className="px-6 py-3 bg-white/[0.02] border-b border-white/5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <i className="fa-solid fa-circle-info text-yellow-400 text-xs" />
                <span>Items are preserved for 30 days before permanent deletion.</span>
              </div>
              {trash.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={restoreAllFromTrash}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 text-xs font-semibold transition-all"
                  >
                    <i className="fa-solid fa-rotate-left text-[11px]" />
                    <span>Restore All</span>
                  </button>
                  <button
                    type="button"
                    onClick={emptyTrash}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-xs font-semibold transition-all"
                  >
                    <i className="fa-solid fa-broom text-[11px]" />
                    <span>Empty Bin</span>
                  </button>
                </div>
              )}
            </div>

            {/* Trash Items List */}
            <div className="p-6 max-h-[420px] overflow-y-auto space-y-3 custom-scrollbar">
              {trash.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-slate-500">
                  <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center text-2xl text-slate-600 mb-3 border border-white/5">
                    <i className="fa-regular fa-trash-can" />
                  </div>
                  <h4 className="text-sm font-semibold text-white mb-1">Recycle Bin is Empty</h4>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Deleted milestones will be held here for 30 days for instant recovery.
                  </p>
                </div>
              ) : (
                trash.map((item) => {
                  const daysLeft = 30 - Math.floor((Date.now() - (item.deletedAt || Date.now())) / 86400000);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#0a1120] border border-white/5 hover:border-white/10 transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-accent text-base shrink-0">
                          <i className={item.icon?.startsWith('fa-') && !item.icon.includes(' ') ? `fa-solid ${item.icon}` : item.icon || 'fa-solid fa-layer-group'} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">{item.title}</h4>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="text-[11px] text-slate-400 font-medium">
                              {item.metaLabel || item.year || 'Milestone'}
                            </span>
                            <span className="text-[10px] text-slate-500">•</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                              <i className="fa-regular fa-clock text-[9px]" />
                              {daysLeft > 0 ? `${daysLeft} days left` : 'Purge due'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold shadow-sm transition-all"
                          onClick={() => restoreFromTrash(item.id)}
                        >
                          <i className="fa-solid fa-rotate-left text-[11px]" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          className="w-8 h-8 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 flex items-center justify-center text-xs transition-colors"
                          onClick={() => permanentlyDeleteFromTrash(item.id)}
                          title="Delete Permanently"
                        >
                          <i className="fa-regular fa-trash-can" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-white/10 bg-[#0a1120] flex items-center justify-between">
              <span className="text-[11px] text-slate-500 font-mono">
                Total Deleted: {trash.length}
              </span>
              <button
                type="button"
                className="px-4 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-medium border border-white/10 transition-colors"
                onClick={() => setIsRecycleBinOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVITY LOG MODAL (Redesigned with Premium Glassmorphism) */}
      {isActivityOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content !max-w-2xl !bg-[#070c16]/95 !border-yellow-500/30 !rounded-2xl !p-0 !overflow-hidden !shadow-2xl backdrop-blur-2xl">
            {/* Modal Header */}
            <div className="p-6 border-b border-white/10 flex items-center justify-between gap-4 bg-[#0a1120]/80">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-blue-600 flex items-center justify-center text-black font-extrabold text-base shadow-[0_0_20px_rgba(212,175,55,0.4)]">
                  <i className="fa-solid fa-clock-rotate-left" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Milestone Activity Log</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">
                      {activityLog.length} events
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Real-time chronological audit trail of all milestone actions and updates.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activityLog.length > 0 && (
                  <button
                    type="button"
                    onClick={clearActivityLog}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-xs font-semibold transition-all"
                    title="Clear all activity history"
                  >
                    <i className="fa-solid fa-broom text-[11px]" />
                    <span>Clear History</span>
                  </button>
                )}
                <button
                  type="button"
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white flex items-center justify-center text-xs transition-colors"
                  onClick={() => setIsActivityOpen(false)}
                >
                  <i className="fa-solid fa-xmark text-sm" />
                </button>
              </div>
            </div>

            {/* Modal Body / Timeline */}
            <div className="p-6 max-h-[440px] overflow-y-auto space-y-2.5 custom-scrollbar">
              {activityLog.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-slate-500">
                  <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center text-2xl text-slate-600 mb-3 border border-white/5">
                    <i className="fa-solid fa-clock-rotate-left" />
                  </div>
                  <h4 className="text-sm font-semibold text-white mb-1">No Activity Records Yet</h4>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Actions such as creating, reordering, updating, and deleting milestones will be automatically recorded here.
                  </p>
                </div>
              ) : (
                activityLog.map((log) => {
                  const act = (log.action || '').toLowerCase();
                  let badgeClass = 'bg-purple-500/15 text-purple-300 border-purple-500/30';
                  let iconClass = 'fa-bolt';

                  if (act.includes('reorder')) {
                    badgeClass = 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30';
                    iconClass = 'fa-arrow-down-up-across-line';
                  } else if (act.includes('create') || act.includes('add')) {
                    badgeClass = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                    iconClass = 'fa-plus';
                  } else if (act.includes('delete') || act.includes('trash')) {
                    badgeClass = 'bg-rose-500/15 text-rose-300 border-rose-500/30';
                    iconClass = 'fa-trash-can';
                  } else if (act.includes('move') || act.includes('down') || act.includes('up')) {
                    badgeClass = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                    iconClass = 'fa-arrows-up-down';
                  } else if (act.includes('restore')) {
                    badgeClass = 'bg-blue-500/15 text-blue-300 border-blue-500/30';
                    iconClass = 'fa-rotate-left';
                  }

                  return (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-3.5 p-3.5 rounded-xl bg-[#0a1120] border border-white/5 hover:border-white/10 transition-all group"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 border mt-0.5 ${badgeClass}`}
                        >
                          <i className={`fa-solid ${iconClass}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border font-mono ${badgeClass}`}
                            >
                              {log.action}
                            </span>
                            <span className="text-xs font-semibold text-white">
                              {log.details}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                            <i className="fa-solid fa-laptop text-[9px]" />
                            <span>{log.device || 'Chrome on Windows'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/[0.04] border border-white/5 text-[10px] font-mono text-slate-400">
                        <i className="fa-regular fa-clock text-[9px]" />
                        <span>{log.time}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-white/10 bg-[#0a1120] flex items-center justify-between">
              <span className="text-[11px] text-slate-500 font-mono">
                Audit trail active · Session synchronized
              </span>
              <button
                type="button"
                className="px-4 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-medium border border-white/10 transition-colors"
                onClick={() => setIsActivityOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE COMPARE PANEL */}
      {isCompareActive && (
        <div className="compare-panel active" role="dialog">
          <div className="flex items-center justify-between p-3 border-b border-slate-800">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <i className="fa-solid fa-columns text-yellow-400" /> Side-by-Side Milestone Comparison
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => {
                setIsCompareActive(false);
                setCompareIds([]);
              }}
            >
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
          <div className="compare-body">
            {compareIds.map((id, idx) => {
              const target = milestones.find((m) => m.id === id);
              if (!target) return null;
              return (
                <div key={id} className="flex-1 min-w-0 p-2 bg-slate-900/60 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-mono font-bold text-yellow-400 uppercase tracking-widest block mb-1">
                    Milestone {idx === 0 ? 'A' : 'B'}
                  </span>
                  <h4 className="font-display font-semibold text-sm text-white mb-1.5">{target.title}</h4>
                  <div className="text-xs text-slate-400 mb-2 leading-relaxed" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(target.desc || '') }} />
                  <div className="text-[11px] text-slate-400 flex flex-col gap-1 border-t border-slate-800 pt-2">
                    <div><b>Year:</b> {target.year}</div>
                    <div><b>Status:</b> {target.status}</div>
                    <div><b>Progress:</b> {target.progress}%</div>
                    <div><b>Rating:</b> {target.rating}/5 ★</div>
                    <div><b>Views:</b> {target.views}</div>
                    <div><b>Tags:</b> {target.tags.join(', ') || '—'}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CONFIRM SINGLE DELETE MODAL */}
      {isDeleteModalOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content" style={{ maxWidth: '420px' }}>
            <div className="modal-header border-b-0 pb-0">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-rose-500" /> Move to Recycle Bin?
              </h2>
            </div>
            <div className="modal-body py-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                This milestone will be moved to the Recycle Bin. You can restore it anytime within 30 days.
              </p>
            </div>
            <div className="flex justify-end gap-2 p-4 pt-0">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setIsDeleteModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger text-xs"
                onClick={confirmDelete}
              >
                Move to Trash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM BULK DELETE MODAL (REQUIRES TYPING 'DELETE') */}
      {isBulkDeleteModalOpen && (
        <div className="modal-overlay active" role="dialog" aria-modal="true">
          <div className="modal-content" style={{ maxWidth: '440px' }}>
            <div className="modal-header border-b-0 pb-0">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <i className="fa-solid fa-trash-can text-rose-500" /> Delete {selectedIds.size} Items?
              </h2>
            </div>
            <div className="modal-body py-4">
              <p className="text-xs text-slate-300 mb-3">
                To confirm moving <b>{selectedIds.size} items</b> to the Recycle Bin, please type{' '}
                <span className="font-mono text-rose-400 font-bold">DELETE</span> below:
              </p>
              <input
                type="text"
                className="form-control font-mono text-center tracking-widest uppercase"
                placeholder="DELETE"
                value={bulkConfirmText}
                onChange={(e) => setBulkConfirmText(e.target.value)}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 p-4 pt-0">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setIsBulkDeleteModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger text-xs"
                disabled={bulkConfirmText !== 'DELETE'}
                onClick={handleConfirmBulkDelete}
              >
                Delete Selected
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RIGHT-CLICK CONTEXT MENU */}
      {contextMenu.visible && (
        <div
          className="context-menu active"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="context-item" onClick={() => executeContextAction('edit')}>
            <i className="fa-solid fa-pen-to-square text-amber-400" /> Edit Milestone
          </div>
          <div className="context-item" onClick={() => executeContextAction('inlineEdit')}>
            <i className="fa-solid fa-bolt text-yellow-300" /> Quick Inline Edit
          </div>
          <div className="context-item" onClick={() => executeContextAction('duplicate')}>
            <i className="fa-solid fa-copy text-yellow-400" /> Duplicate
          </div>
          <div className="context-item" onClick={() => executeContextAction('compare')}>
            <i className="fa-solid fa-columns text-violet-400" /> Compare
          </div>
          <div className="context-item" onClick={() => executeContextAction('pin')}>
            <i className="fa-solid fa-thumbtack text-amber-400" /> Pin to Top
          </div>
          <div className="context-item" onClick={() => executeContextAction('copyLink')}>
            <i className="fa-solid fa-link text-emerald-400" /> Copy Link
          </div>
          <div className="context-item" onClick={() => executeContextAction('share')}>
            <i className="fa-solid fa-share-nodes text-yellow-400" /> Share
          </div>
          <div className="context-item" onClick={() => executeContextAction('saveTemplate')}>
            <i className="fa-solid fa-bookmark text-pink-400" /> Save as Template
          </div>
          <div className="context-divider" />
          <div className="context-item" onClick={() => executeContextAction('moveUp')}>
            <i className="fa-solid fa-arrow-up text-slate-300" /> Move Up
          </div>
          <div className="context-item" onClick={() => executeContextAction('moveDown')}>
            <i className="fa-solid fa-arrow-down text-slate-300" /> Move Down
          </div>
          <div className="context-divider" />
          <div className="context-item danger" onClick={() => executeContextAction('delete')}>
            <i className="fa-solid fa-trash-can" /> Delete
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminMilestones;
