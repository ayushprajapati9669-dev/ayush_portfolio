import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { uploadImageViaCloudinary, apiRequest, adminAiAssist } from '../../../services/api';
import { validateProjectForm } from '../../../utils/validation';
import { playTick } from '../../../utils/audio';
import { ProjectCaseStudyStep } from './ProjectCaseStudyStep';
import {
  AdminContextMenu,
  computeContextMenuPosition,
  getButtonMenuCoordinates
} from './AdminContextMenu';
import { FormErrorMessage } from './common/FormErrorMessage';
import { AdminPageHeaderEditor } from './AdminPageHeaderEditor';
import {
  DEFAULT_PROJECTS_EYEBROW,
  DEFAULT_PROJECTS_HEADING,
  DEFAULT_PROJECTS_DESCRIPTION
} from '../../../utils/editorialText';

const DEFAULT_CASE_STUDY = {
  problem: '',
  approach: '',
  techDecisions: '',
  result: {
    summary: '',
    metrics: []
  },
  learnings: '',
  architectureDiagramUrl: '',
  beforeScreenshots: [],
  afterScreenshots: []
};

function createEmptyProjectForm() {
  return {
    title: '',
    category: 'Full-Stack Web App',
    status: 'published',
    shortDescription: '',
    technologies: '',
    liveDemoUrl: '',
    githubUrl: '',
    thumbnailUrl: '',
    featured: true,
    implementedFeatures: [],
    galleryImages: [],
    disclaimer: '',
    caseStudy: JSON.parse(JSON.stringify(DEFAULT_CASE_STUDY))
  };
}

function sanitizeFeatureList(list) {
  return Array.isArray(list)
    ? list.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
}

function sanitizeImageList(list) {
  return Array.isArray(list)
    ? list.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 5)
    : [];
}

function sanitizeMetricsList(list) {
  return Array.isArray(list)
    ? list
        .map((m) => ({
          label: String(m?.label || '').trim(),
          value: String(m?.value || '').trim()
        }))
        .filter((m) => m.label || m.value)
        .slice(0, 10)
    : [];
}

function hydrateProjectForm(p) {
  const rawCs = p?.caseStudy && typeof p.caseStudy === 'object' ? p.caseStudy : {};
  const gallery = sanitizeImageList(
    Array.isArray(p?.galleryImages) && p.galleryImages.length > 0
      ? p.galleryImages
      : rawCs.afterScreenshots
  );

  return {
    title: p?.title || '',
    category: p?.category || 'Full-Stack Web App',
    status: p?.status || 'published',
    shortDescription: p?.shortDescription || '',
    technologies: Array.isArray(p?.technologies) ? p.technologies.join(', ') : (p?.technologies || ''),
    liveDemoUrl: p?.liveDemoUrl || '',
    githubUrl: p?.githubUrl || '',
    thumbnailUrl: p?.thumbnailUrl || '',
    featured: Boolean(p?.featured),
    implementedFeatures: sanitizeFeatureList(p?.implementedFeatures),
    galleryImages: gallery,
    disclaimer: p?.disclaimer || '',
    caseStudy: {
      problem: p?.problemContext || rawCs.problem || '',
      approach: p?.approachArchitecture || rawCs.approach || '',
      techDecisions: rawCs.techDecisions || '',
      result: {
        summary: rawCs.result?.summary || '',
        metrics: sanitizeMetricsList(rawCs.result?.metrics)
      },
      learnings: p?.lessonsLearned || rawCs.learnings || '',
      architectureDiagramUrl: rawCs.architectureDiagramUrl || '',
      beforeScreenshots: sanitizeImageList(rawCs.beforeScreenshots),
      afterScreenshots: gallery
    }
  };
}

function projectHasCaseStudy(proj) {
  if (!proj || typeof proj !== 'object') return false;
  const cs = proj.caseStudy && typeof proj.caseStudy === 'object' ? proj.caseStudy : {};
  const features = sanitizeFeatureList(proj.implementedFeatures);
  const gallery = sanitizeImageList(proj.galleryImages);
  const afterShots = sanitizeImageList(cs.afterScreenshots);
  const metrics = sanitizeMetricsList(cs.result?.metrics);

  return Boolean(
    String(proj.problemContext || cs.problem || '').trim() ||
    String(proj.approachArchitecture || cs.approach || '').trim() ||
    String(cs.techDecisions || '').trim() ||
    String(proj.lessonsLearned || cs.learnings || '').trim() ||
    String(cs.architectureDiagramUrl || '').trim() ||
    String(cs.result?.summary || '').trim() ||
    String(proj.disclaimer || '').trim() ||
    features.length > 0 ||
    gallery.length > 0 ||
    afterShots.length > 0 ||
    metrics.length > 0
  );
}

function buildProjectCaseStudyPayload(form, overrideCaseStudy = undefined) {
  if (overrideCaseStudy === null) {
    return {
      problemContext: '',
      approachArchitecture: '',
      lessonsLearned: '',
      implementedFeatures: [],
      galleryImages: [],
      disclaimer: '',
      caseStudy: null
    };
  }

  const cs = overrideCaseStudy !== undefined ? (overrideCaseStudy || {}) : (form.caseStudy || {});
  const problem = String(cs.problem || '').trim();
  const approach = String(cs.approach || '').trim();
  const techDecisions = String(cs.techDecisions || '').trim();
  const learnings = String(cs.learnings || '').trim();
  const architectureDiagramUrl = String(cs.architectureDiagramUrl || '').trim();
  const summary = String(cs.result?.summary || '').trim();
  const metrics = sanitizeMetricsList(cs.result?.metrics);
  const implementedFeatures = sanitizeFeatureList(form.implementedFeatures);
  const galleryImages = sanitizeImageList(
    Array.isArray(form.galleryImages) && form.galleryImages.length > 0
      ? form.galleryImages
      : cs.afterScreenshots
  );
  const beforeScreenshots = sanitizeImageList(cs.beforeScreenshots);
  const disclaimer = String(form.disclaimer || '').trim();

  const hasNestedCaseStudy = Boolean(
    problem ||
    approach ||
    techDecisions ||
    learnings ||
    architectureDiagramUrl ||
    summary ||
    metrics.length > 0 ||
    beforeScreenshots.length > 0 ||
    galleryImages.length > 0
  );

  return {
    problemContext: problem,
    approachArchitecture: approach,
    lessonsLearned: learnings,
    implementedFeatures,
    galleryImages,
    disclaimer,
    caseStudy: hasNestedCaseStudy
      ? {
          problem,
          approach,
          techDecisions,
          learnings,
          architectureDiagramUrl,
          beforeScreenshots,
          afterScreenshots: galleryImages,
          result: {
            summary,
            metrics
          }
        }
      : null
  };
}

// Brand icons map for tech stack tags matching reference design
const TECH_ICONS = {
  react: { icon: 'fa-brands fa-react', color: 'text-yellow-400' },
  'react js': { icon: 'fa-brands fa-react', color: 'text-yellow-400' },
  'node.js': { icon: 'fa-brands fa-node-js', color: 'text-emerald-400' },
  node: { icon: 'fa-brands fa-node-js', color: 'text-emerald-400' },
  mongodb: { icon: 'fa-solid fa-leaf', color: 'text-green-500' },
  mongo: { icon: 'fa-solid fa-leaf', color: 'text-green-500' },
  tailwindcss: { icon: 'fa-solid fa-wind', color: 'text-yellow-400' },
  tailwind: { icon: 'fa-solid fa-wind', color: 'text-yellow-400' },
  express: { icon: 'fa-solid fa-server', color: 'text-amber-400' },
  'express.js': { icon: 'fa-solid fa-server', color: 'text-amber-400' },
  javascript: { icon: 'fa-brands fa-js', color: 'text-yellow-400' },
  js: { icon: 'fa-brands fa-js', color: 'text-yellow-400' },
  typescript: { icon: 'fa-solid fa-code', color: 'text-blue-400' },
  ts: { icon: 'fa-solid fa-code', color: 'text-blue-400' },
  python: { icon: 'fa-brands fa-python', color: 'text-yellow-300' },
  html: { icon: 'fa-brands fa-html5', color: 'text-orange-500' },
  html5: { icon: 'fa-brands fa-html5', color: 'text-orange-500' },
  css: { icon: 'fa-brands fa-css3-alt', color: 'text-blue-500' },
  css3: { icon: 'fa-brands fa-css3-alt', color: 'text-blue-500' },
  nextjs: { icon: 'fa-solid fa-n', color: 'text-white' },
  'next.js': { icon: 'fa-solid fa-n', color: 'text-white' },
  git: { icon: 'fa-brands fa-git-alt', color: 'text-red-500' },
  github: { icon: 'fa-brands fa-github', color: 'text-slate-300' },
  docker: { icon: 'fa-brands fa-docker', color: 'text-blue-400' },
  mysql: { icon: 'fa-solid fa-database', color: 'text-yellow-300' },
  redux: { icon: 'fa-solid fa-atom', color: 'text-purple-400' },
  firebase: { icon: 'fa-solid fa-fire', color: 'text-amber-500' }
};

function getTechBadgeData(rawName) {
  const clean = (rawName || '').trim().toLowerCase();
  if (TECH_ICONS[clean]) {
    return TECH_ICONS[clean];
  }
  return { icon: 'fa-solid fa-cube', color: 'text-yellow-400' };
}

const COMMON_PROJECT_CATEGORIES = [
  'Full-Stack Web App',
  'Frontend Engineering',
  'AI & Machine Learning',
  'Backend & APIs',
  'Mobile Application',
  'Cloud & DevOps'
];

const COMMON_TECH_PRESETS = [
  'React JS',
  'Node.js',
  'Express.js',
  'MongoDB',
  'TypeScript',
  'Next.js',
  'Python',
  'Tailwind CSS',
  'Docker',
  'MySQL',
  'PostgreSQL',
  'Redux',
  'Firebase'
];

const SORT_OPTIONS = [
  { id: 'manual', label: 'Manual Order', icon: 'fa-solid fa-arrow-down-short-wide' },
  { id: 'newest', label: 'Newest First', icon: 'fa-solid fa-clock-rotate-left' },
  { id: 'oldest', label: 'Oldest First', icon: 'fa-solid fa-calendar' },
  { id: 'az', label: 'Title A-Z', icon: 'fa-solid fa-arrow-down-a-z' },
  { id: 'za', label: 'Title Z-A', icon: 'fa-solid fa-arrow-up-z-a' }
];

export function AdminProjects({
  appState,
  updateAppState,
  session,
  showToast,
  openConfirmModal,
  initialCreateNew,
  onResetCreate
}) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [isUploading, setIsUploading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(createEmptyProjectForm);
  const [errors, setErrors] = useState({});

  const openWizardAndFocus = useCallback((initialStep = 1) => {
    setEditingId(null);
    setForm(createEmptyProjectForm());
    setMarkdownPreviews({
      problem: false,
      approach: false,
      techDecisions: false,
      learnings: false
    });
    setErrors({});
    setCurrentStep(initialStep);
    setIsFormOpen(true);
    setTimeout(() => {
      if (formRef.current) {
        const top = formRef.current.getBoundingClientRect().top + window.pageYOffset - 85;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        formRef.current.querySelector('input')?.focus();
      }
    }, 150);
  }, []);

  useEffect(() => {
    if (initialCreateNew) {
      openWizardAndFocus();
      if (onResetCreate) onResetCreate();
    }
  }, [initialCreateNew, onResetCreate, openWizardAndFocus]);

  useEffect(() => {
    window.addEventListener('ams-create-project', openWizardAndFocus);
    return () => window.removeEventListener('ams-create-project', openWizardAndFocus);
  }, [openWizardAndFocus]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isDraftingCaseStudy, setIsDraftingCaseStudy] = useState(false);
  const [markdownPreviews, setMarkdownPreviews] = useState({
    problem: false,
    approach: false,
    techDecisions: false,
    learnings: false
  });

  // Search, tabs, sorting, selection
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState('manual');
  const [selectedIds, setSelectedIds] = useState([]);
  const [draggedProjIndex, setDraggedProjIndex] = useState(null);
  const [dragOverProjIndex, setDragOverProjIndex] = useState(null);
  const [activeCardId, setActiveCardId] = useState(null);
  const [inlineEditId, setInlineEditId] = useState(null);
  const [inlineForm, setInlineForm] = useState({
    title: '',
    category: '',
    status: 'published',
    shortDescription: '',
    technologies: '',
    liveDemoUrl: '',
    githubUrl: '',
    featured: false
  });
  const [contextMenu, setContextMenu] = useState({
    visible: false,
    x: 0,
    y: 0,
    projectId: null
  });

  const fileInputRef = useRef(null);
  const formRef = useRef(null);

  const projects = appState.projects || [];

  // Parse current tech list for easy tag display and toggling
  const currentTechList = useMemo(() => {
    if (!form.technologies) return [];
    return form.technologies.split(',').map((t) => t.trim()).filter(Boolean);
  }, [form.technologies]);

  const handleToggleTechPreset = (tech) => {
    playTick();
    const exists = currentTechList.some((t) => t.toLowerCase() === tech.toLowerCase());
    let nextList;
    if (exists) {
      nextList = currentTechList.filter((t) => t.toLowerCase() !== tech.toLowerCase());
    } else {
      nextList = [...currentTechList, tech];
    }
    setForm((prev) => ({ ...prev, technologies: nextList.join(', ') }));
    if (errors.technologies) {
      setErrors((prev) => ({ ...prev, technologies: '' }));
    }
  };

  // Step-by-step validation helper
  const validateStep = (stepNumber) => {
    const newErrors = {};
    if (stepNumber === 1) {
      if (!form.title || form.title.trim().length < 3) {
        newErrors.title = 'Project title is required (minimum 3 characters).';
      }
      if (!form.category || !form.category.trim()) {
        newErrors.category = 'Project category is required.';
      }
    } else if (stepNumber === 2) {
      if (!form.shortDescription || form.shortDescription.trim().length < 10) {
        newErrors.shortDescription = 'Please provide a clear project description (at least 10 characters).';
      }
    } else if (stepNumber === 3) {
      if (!form.technologies || !form.technologies.trim()) {
        newErrors.technologies = 'Please specify at least one technology.';
      }
      if (form.liveDemoUrl && form.liveDemoUrl.trim() && !/^https?:\/\//i.test(form.liveDemoUrl.trim())) {
        newErrors.liveDemoUrl = 'Valid Live Demo URL starting with https:// or http:// is required.';
      }
      if (form.githubUrl && form.githubUrl.trim() && !/^https?:\/\//i.test(form.githubUrl.trim())) {
        newErrors.githubUrl = 'Valid GitHub repository URL starting with https:// or http:// is required.';
      }
    } else if (stepNumber === 4) {
      if (!form.thumbnailUrl || !form.thumbnailUrl.trim()) {
        newErrors.thumbnailUrl = 'Please upload a project cover image or paste an image URL.';
      }
    }

    setErrors((prev) => ({ ...prev, ...newErrors }));
    return Object.keys(newErrors).length === 0;
  };

  const handleNextStep = () => {
    playTick();
    if (validateStep(currentStep)) {
      setErrors({});
      setCurrentStep((prev) => Math.min(prev + 1, 5));
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handlePrevStep = () => {
    playTick();
    setErrors({});
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleJumpToStep = (targetStep) => {
    playTick();
    if (targetStep <= currentStep) {
      setErrors({});
      setCurrentStep(targetStep);
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    for (let s = currentStep; s < targetStep; s++) {
      if (!validateStep(s)) {
        setCurrentStep(s);
        return;
      }
    }

    setErrors({});
    setCurrentStep(targetStep);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Available Categories for filtration
  const availableCategories = useMemo(() => {
    const set = new Set();
    projects.forEach((p) => {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    });
    ['Full-Stack Web App', 'AI & Machine Learning', 'Frontend Engineering', 'Backend & APIs'].forEach((c) => set.add(c));
    return ['all', ...Array.from(set)];
  }, [projects]);

  // Close sort menu on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (sortRef.current && !sortRef.current.contains(e.target)) {
        setIsSortOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  // Compute status counts
  const counts = useMemo(() => {
    return {
      all: projects.filter((p) => p.status !== 'trash').length,
      active: projects.filter((p) => p.status === 'published' || p.status === 'active' || !p.status).length,
      draft: projects.filter((p) => p.status === 'draft').length,
      archived: projects.filter((p) => p.status === 'archived').length,
      trash: projects.filter((p) => p.status === 'trash').length
    };
  }, [projects]);

  // Filtered & sorted projects
  const filteredProjects = useMemo(() => {
    let result = [...projects];

    // Filter by tab
    if (activeTab === 'all') {
      result = result.filter((p) => p.status !== 'trash');
    } else if (activeTab === 'active') {
      result = result.filter((p) => p.status === 'published' || p.status === 'active' || !p.status);
    } else if (activeTab === 'draft') {
      result = result.filter((p) => p.status === 'draft');
    } else if (activeTab === 'archived') {
      result = result.filter((p) => p.status === 'archived');
    } else if (activeTab === 'trash') {
      result = result.filter((p) => p.status === 'trash');
    }

    // Filter by category
    if (selectedCategory !== 'all') {
      const qCat = selectedCategory.toLowerCase().trim();
      result = result.filter((p) => {
        const pCat = (p.category || '').toLowerCase().trim();
        if (qCat === 'full-stack' || qCat.includes('full-stack')) {
          return pCat.includes('full') || pCat.includes('stack');
        }
        if (qCat === 'ai-ml' || qCat.includes('ai') || qCat.includes('machine')) {
          return pCat.includes('ai') || pCat.includes('ml') || pCat.includes('learning');
        }
        return pCat.includes(qCat) || qCat.includes(pCat);
      });
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((p) => {
        const titleMatch = (p.title || '').toLowerCase().includes(q);
        const catMatch = (p.category || '').toLowerCase().includes(q);
        const descMatch = (p.shortDescription || '').toLowerCase().includes(q);
        const techStr = Array.isArray(p.technologies) ? p.technologies.join(' ') : (p.technologies || '');
        const techMatch = techStr.toLowerCase().includes(q);
        return titleMatch || catMatch || descMatch || techMatch;
      });
    }

    // Sort
    if (sortBy === 'newest') {
      result.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    } else if (sortBy === 'oldest') {
      result.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    } else if (sortBy === 'az') {
      result.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sortBy === 'za') {
      result.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    } else {
      // manual / displayOrder
      result.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    }

    return result;
  }, [projects, activeTab, selectedCategory, searchQuery, sortBy]);

  // Select all state
  const isAllSelected = useMemo(() => {
    if (filteredProjects.length === 0) return false;
    return filteredProjects.every((p) => selectedIds.includes(p.id));
  }, [filteredProjects, selectedIds]);

  const handleToggleSelectAll = () => {
    playTick();
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredProjects.map((p) => p.id));
    }
  };

  const handleToggleSelect = (id) => {
    playTick();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Drag-and-drop Reordering Handlers for Projects
  const handleProjDragStart = (e, index) => {
    setDraggedProjIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleProjDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverProjIndex !== index) {
      setDragOverProjIndex(index);
    }
  };

  const handleProjDragLeave = (index) => {
    if (dragOverProjIndex === index) {
      setDragOverProjIndex(null);
    }
  };

  const handleProjDropReorder = async (targetIndex) => {
    if (draggedProjIndex === null || draggedProjIndex === targetIndex) {
      setDraggedProjIndex(null);
      setDragOverProjIndex(null);
      return;
    }
    playTick();

    const sourceProj = filteredProjects[draggedProjIndex];
    const targetProj = filteredProjects[targetIndex];
    if (!sourceProj || !targetProj) {
      setDraggedProjIndex(null);
      setDragOverProjIndex(null);
      return;
    }

    const sourceGlobalIdx = projects.findIndex((p) => p.id === sourceProj.id);
    const targetGlobalIdx = projects.findIndex((p) => p.id === targetProj.id);

    if (sourceGlobalIdx === -1 || targetGlobalIdx === -1) {
      setDraggedProjIndex(null);
      setDragOverProjIndex(null);
      return;
    }

    const updated = [...projects];
    const [moved] = updated.splice(sourceGlobalIdx, 1);
    updated.splice(targetGlobalIdx, 0, moved);

    // Assign displayOrder based on new positions
    const ordered = updated.map((p, i) => ({ ...p, displayOrder: i + 1 }));

    // Auto-set sortBy to manual so the user immediately sees the custom order
    setSortBy('manual');

    const res = await updateAppState(
      (prev) => ({
        ...prev,
        projects: ordered
      }),
      session?.csrfToken || session?.token
    );

    setDraggedProjIndex(null);
    setDragOverProjIndex(null);
    if (res?.ok) showToast(`Project "${moved.title || 'Project'}" moved to position #${targetIndex + 1}!`, 'fa-arrows-up-down');
  };

  // 1-Click Move Up / Down
  const handleMoveOrder = async (proj, direction) => {
    playTick();
    const currentIdx = filteredProjects.findIndex((p) => p.id === proj.id);
    const targetIdx = currentIdx + direction;
    if (targetIdx < 0 || targetIdx >= filteredProjects.length) return;

    const sourceGlobalIdx = projects.findIndex((p) => p.id === proj.id);
    const targetProj = filteredProjects[targetIdx];
    const targetGlobalIdx = projects.findIndex((p) => p.id === targetProj.id);

    if (sourceGlobalIdx === -1 || targetGlobalIdx === -1) return;

    const updated = [...projects];
    const [moved] = updated.splice(sourceGlobalIdx, 1);
    updated.splice(targetGlobalIdx, 0, moved);

    const ordered = updated.map((p, i) => ({ ...p, displayOrder: i + 1 }));
    setSortBy('manual');

    const res = await updateAppState(
      (prev) => ({
        ...prev,
        projects: ordered
      }),
      session?.csrfToken || session?.token
    );

    if (res?.ok) showToast(`Project moved ${direction < 0 ? 'up' : 'down'}!`, 'fa-arrow-up');
  };

  // Inline Quick Edit & Context Menu Actions
  const handleStartInlineEdit = (proj) => {
    playTick();
    setActiveCardId(proj.id);
    setInlineEditId(proj.id);
    setInlineForm({
      title: proj.title || '',
      category: proj.category || 'Full-Stack Web App',
      status: proj.status || 'published',
      shortDescription: proj.shortDescription || '',
      technologies: Array.isArray(proj.technologies) ? proj.technologies.join(', ') : (proj.technologies || ''),
      liveDemoUrl: proj.liveDemoUrl || '',
      githubUrl: proj.githubUrl || '',
      featured: Boolean(proj.featured)
    });
  };

  const handleCancelInlineEdit = () => {
    playTick();
    setInlineEditId(null);
  };

  const handleSaveInlineEdit = async (projId, e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanTitle = (inlineForm.title || '').trim();
    if (cleanTitle.length < 3) {
      showToast('Project title must be at least 3 characters.', 'fa-triangle-exclamation');
      return;
    }
    const cleanDemo = (inlineForm.liveDemoUrl || '').trim();
    const cleanRepo = (inlineForm.githubUrl || '').trim();
    if (cleanDemo && !/^https?:\/\//i.test(cleanDemo)) {
      showToast('Live Demo URL must start with https:// or http://', 'fa-triangle-exclamation');
      return;
    }
    if (cleanRepo && !/^https?:\/\//i.test(cleanRepo)) {
      showToast('GitHub URL must start with https:// or http://', 'fa-triangle-exclamation');
      return;
    }

    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const technologies = (inlineForm.technologies || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        projects: (prev.projects || []).map((p) =>
          p.id === projId
            ? {
                ...p,
                title: cleanTitle,
                slug: slug || p.slug,
                category: (inlineForm.category || '').trim() || p.category || 'Full-Stack Web App',
                status: inlineForm.status || 'published',
                shortDescription: (inlineForm.shortDescription || '').trim() || p.shortDescription,
                technologies: technologies.length > 0 ? technologies : p.technologies,
                liveDemoUrl: cleanDemo,
                githubUrl: cleanRepo,
                featured: Boolean(inlineForm.featured),
                updatedAt: new Date().toISOString()
              }
            : p
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) {
      setInlineEditId(null);
      showToast(`Saved "${cleanTitle}" permanently!`, 'fa-check');
    }
  };

  const handleQuickUpdateProject = async (proj, patch, toastMessage) => {
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        projects: (prev.projects || []).map((p) =>
          p.id === proj.id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
        )
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok && toastMessage) showToast(toastMessage, 'fa-check');
  };

  const handleDuplicateProject = async (proj) => {
    playTick();
    const copyTitle = `${proj.title || 'Project'} (Copy)`;
    const copySlug = copyTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const cloned = {
      ...JSON.parse(JSON.stringify(proj)),
      id: `proj-${Date.now()}`,
      title: copyTitle,
      slug: `${copySlug}-${Date.now().toString().slice(-4)}`,
      status: 'draft',
      featured: false,
      displayOrder: projects.length + 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        projects: [cloned, ...(prev.projects || [])]
      }),
      session?.csrfToken || session?.token
    );
    if (res?.ok) {
      setActiveCardId(cloned.id);
      showToast(`Duplicated "${proj.title}" as Draft!`, 'fa-copy');
    }
  };

  const openProjectContextMenu = (e, projId, fromButton = false) => {
    e.preventDefault();
    e.stopPropagation();
    playTick();
    setActiveCardId(projId);
    const pos = fromButton
      ? getButtonMenuCoordinates(e)
      : computeContextMenuPosition(e.clientX, e.clientY);
    setContextMenu({
      visible: true,
      x: pos.x,
      y: pos.y,
      projectId: projId
    });
  };

  // Image upload handling with instant preview
  const handleImageFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please upload an image file (PNG, JPG, WebP)', 'fa-triangle-exclamation');
      return;
    }

    // Instant local preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setForm((prev) => ({ ...prev, thumbnailUrl: e.target.result }));
    };
    reader.readAsDataURL(file);

    try {
      setIsUploading(true);
      showToast('Uploading cover image to cloud...');
      const uploadedUrl = await uploadImageViaCloudinary(file, {
        role: 'projects',
        alt: form.title || 'Project Cover'
      });
      if (uploadedUrl) {
        setForm((prev) => ({ ...prev, thumbnailUrl: uploadedUrl }));
        setErrors((prev) => ({ ...prev, thumbnailUrl: '' }));
        showToast('Cover image ready!', 'fa-circle-check');
      }
    } catch {
      showToast('Failed to upload image. You can paste a direct URL.', 'fa-circle-exclamation');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageFile(e.dataTransfer.files[0]);
    }
  };

  // Edit action (supports jumping straight to a specific wizard step like Case Study step 5)
  const handleEdit = (p, initialStep = 1) => {
    playTick();
    setEditingId(p.id);
    setCurrentStep(initialStep);
    setIsFormOpen(true);
    setForm(hydrateProjectForm(p));
    setMarkdownPreviews({
      problem: false,
      approach: false,
      techDecisions: false,
      learnings: false
    });
    setErrors({});

    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const handleCancelEdit = () => {
    playTick();
    setEditingId(null);
    setIsFormOpen(false);
    setCurrentStep(1);
    setForm(createEmptyProjectForm());
    setMarkdownPreviews({
      problem: false,
      approach: false,
      techDecisions: false,
      learnings: false
    });
    setErrors({});
  };

  // Delete single project (moves to trash or permanent delete if in trash)
  const handleDelete = (proj) => {
    playTick();
    const isTrashTab = activeTab === 'trash' || proj.status === 'trash';

    if (isTrashTab) {
      openConfirmModal(
        'Delete Project Permanently',
        `Are you sure you want to permanently delete "${proj.title}"? This action cannot be undone.`,
        async () => {
          const res = await updateAppState((prev) => ({
            ...prev,
            projects: prev.projects.filter((p) => p.id !== proj.id)
          }), session?.csrfToken || session?.token);
          if (!res?.ok) return;
          setSelectedIds((prev) => prev.filter((id) => id !== proj.id));
          if (editingId === proj.id) handleCancelEdit();
          showToast(`Project "${proj.title}" permanently deleted.`);
        }
      );
    } else {
      openConfirmModal(
        'Move to Trash',
        `Are you sure you want to move "${proj.title}" to Trash? You can restore it anytime from the Trash tab.`,
        async () => {
          const res = await updateAppState((prev) => ({
            ...prev,
            projects: prev.projects.map((p) =>
              p.id === proj.id
                ? {
                    ...p,
                    previousStatus: p.status && p.status !== 'trash' ? p.status : (p.previousStatus || 'draft'),
                    status: 'trash',
                    updatedAt: new Date().toISOString()
                  }
                : p
            )
          }), session?.csrfToken || session?.token);
          if (!res?.ok) return;
          setSelectedIds((prev) => prev.filter((id) => id !== proj.id));
          if (editingId === proj.id) handleCancelEdit();
          showToast(`Project "${proj.title}" moved to Trash.`);
        }
      );
    }
  };

  // Restore project from trash (never accidentally publishes; preserves archived status or lands safely in draft)
  const handleRestore = async (proj) => {
    playTick();
    const candidatePrev = proj?.previousStatus;
    const restoredStatus = candidatePrev === 'archived' ? 'archived' : 'draft';
    const res = await updateAppState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== proj.id) return p;
        const { previousStatus: _ignoredPrev, ...rest } = p;
        return { ...rest, status: restoredStatus, updatedAt: new Date().toISOString() };
      })
    }), session?.csrfToken || session?.token);
    if (res?.ok) {
      setSelectedIds((prev) => prev.filter((id) => id !== proj.id));
      showToast(`Project "${proj.title}" restored as ${restoredStatus}!`, 'fa-rotate-left');
    }
  };

  // Restore multiple selected projects from trash cleanly without accidentally publishing
  const handleBatchRestore = async () => {
    if (selectedIds.length === 0) return;
    playTick();
    const count = selectedIds.length;
    const res = await updateAppState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (!selectedIds.includes(p.id)) return p;
        const candidatePrev = p.previousStatus;
        const restoredStatus = candidatePrev === 'archived' ? 'archived' : 'draft';
        const { previousStatus: _ignoredPrev, ...rest } = p;
        return { ...rest, status: restoredStatus, updatedAt: new Date().toISOString() };
      })
    }), session?.csrfToken || session?.token);
    if (res?.ok) {
      setSelectedIds([]);
      showToast(`${count} project(s) restored cleanly!`, 'fa-rotate-left');
    }
  };

    // Bulk feature selected projects
  const handleBulkToggleFeatured = async (targetFeatured) => {
    if (selectedIds.length === 0) return;
    playTick();
    const res = await updateAppState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        selectedIds.includes(p.id) ? { ...p, featured: targetFeatured, updatedAt: new Date().toISOString() } : p
      )
    }), session?.csrfToken || session?.token);
    if (res?.ok) {
      showToast(targetFeatured ? `Marked ${selectedIds.length} projects as Featured.` : `Unmarked ${selectedIds.length} projects.`, 'fa-star');
      setSelectedIds([]);
    }
  };

  // Batch delete selected projects
  const handleBatchDelete = () => {
    if (selectedIds.length === 0) return;
    playTick();
    const isTrashTab = activeTab === 'trash';

    if (isTrashTab) {
      openConfirmModal(
        'Permanently Delete Selected',
        `Are you sure you want to permanently delete ${selectedIds.length} selected project(s)? This cannot be undone.`,
        async () => {
          const res = await updateAppState((prev) => ({
            ...prev,
            projects: prev.projects.filter((p) => !selectedIds.includes(p.id))
          }), session?.csrfToken || session?.token);
          if (!res?.ok) return;
          setSelectedIds([]);
          showToast(`${selectedIds.length} projects permanently deleted.`);
        }
      );
    } else {
      openConfirmModal(
        'Move Selected to Trash',
        `Are you sure you want to move ${selectedIds.length} selected project(s) to Trash?`,
        async () => {
          const res = await updateAppState((prev) => ({
            ...prev,
            projects: prev.projects.map((p) =>
              selectedIds.includes(p.id)
                ? {
                    ...p,
                    previousStatus: p.status && p.status !== 'trash' ? p.status : (p.previousStatus || 'draft'),
                    status: 'trash',
                    updatedAt: new Date().toISOString()
                  }
                : p
            )
          }), session?.csrfToken || session?.token);
          if (!res?.ok) return;
          setSelectedIds([]);
          showToast(`${selectedIds.length} projects moved to Trash.`);
        }
      );
    }
  };

  // Save / Update project
  const handleSave = async (e, overrideCaseStudy = undefined) => {
    if (e && e.preventDefault) e.preventDefault();
    playTick();
    const check = validateProjectForm(form);
    if (!check.isValid) {
      setErrors(check.errors);
      if (check.errors.title || check.errors.category) {
        setCurrentStep(1);
      } else if (check.errors.shortDescription) {
        setCurrentStep(2);
      } else if (check.errors.technologies || check.errors.liveDemoUrl || check.errors.githubUrl) {
        setCurrentStep(3);
      } else {
        setCurrentStep(4);
      }
      showToast('Please check the highlighted fields.', 'fa-triangle-exclamation');
      return;
    }

    const slug = form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const technologies = form.technologies.split(',').map((s) => s.trim()).filter(Boolean);
    const syncedCaseStudyFields = buildProjectCaseStudyPayload(form, overrideCaseStudy);

    const saveRes = await updateAppState((prev) => {
      if (editingId) {
        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === editingId
              ? {
                  ...p,
                  title: form.title.trim(),
                  slug,
                  category: form.category.trim(),
                  status: form.status || 'published',
                  shortDescription: form.shortDescription.trim(),
                  technologies,
                  thumbnailType: 'image',
                  thumbnailUrl: form.thumbnailUrl.trim(),
                  liveDemoUrl: form.liveDemoUrl.trim(),
                  githubUrl: form.githubUrl.trim(),
                  featured: Boolean(form.featured),
                  ...syncedCaseStudyFields,
                  updatedAt: new Date().toISOString()
                }
              : p
          )
        };
      }
      return {
        ...prev,
        projects: [
          ...prev.projects,
          {
            id: 'proj-' + Date.now(),
            title: form.title.trim(),
            slug,
            category: form.category.trim(),
            status: form.status || 'published',
            shortDescription: form.shortDescription.trim(),
            technologies,
            thumbnailType: 'image',
            thumbnailUrl: form.thumbnailUrl.trim(),
            githubUrl: form.githubUrl.trim(),
            liveDemoUrl: form.liveDemoUrl.trim(),
            featured: Boolean(form.featured),
            ...syncedCaseStudyFields,
            displayOrder: prev.projects.length + 1,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        ]
      };
    }, session?.csrfToken || session?.token);

    if (saveRes?.ok) {
      showToast(editingId ? `Project "${form.title}" updated!` : `Project "${form.title}" published!`, 'fa-rocket');
      handleCancelEdit();
      setIsFormOpen(false);
    }
  };

  const toggleMarkdownPreview = (field) => {
    playTick();
    setMarkdownPreviews((prev) => ({
      ...prev,
      [field]: !prev[field]
    }));
  };

  const handleAiAutofillProject = async () => {
    if (isGeneratingAi) return;
    if (!form.title || form.title.trim().length < 2) {
      showToast('Enter a Project Title in Step 1 first so AI can draft accurately.', 'error');
      return;
    }
    playTick();
    setIsGeneratingAi(true);
    try {
      const res = await adminAiAssist('project_autofill', {
        title: form.title,
        category: form.category,
        technologies: currentTechList,
        notes: form.shortDescription,
        githubUrl: form.githubUrl
      });
      if (res?.shortDescription) {
        setForm((prev) => ({
          ...prev,
          shortDescription: res.shortDescription || prev.shortDescription,
          technologies:
            Array.isArray(res.suggestedTags) && res.suggestedTags.length > 0 && !prev.technologies.trim()
              ? res.suggestedTags.join(', ')
              : prev.technologies,
          implementedFeatures:
            Array.isArray(res.implementedFeatures) && res.implementedFeatures.length > 0
              ? res.implementedFeatures
              : (prev.implementedFeatures || []),
          caseStudy: {
            ...(prev.caseStudy || JSON.parse(JSON.stringify(DEFAULT_CASE_STUDY))),
            problem: res.problemContext || prev.caseStudy?.problem || '',
            approach: res.approachArchitecture || prev.caseStudy?.approach || '',
            learnings: res.lessonsLearned || prev.caseStudy?.learnings || ''
          }
        }));
        setErrors((prev) => ({ ...prev, shortDescription: '' }));
        showToast(
          res.source === 'gemini'
            ? 'Project description & architecture notes crafted with Gemini AI!'
            : 'Project description & architecture draft populated!',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Unable to generate project draft right now.', 'error');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleAiDraftCaseStudy = async () => {
    if (isDraftingCaseStudy) return;
    if (!form.title || form.title.trim().length < 2) {
      showToast('Enter a Project Title in Step 1 first so AI can draft an accurate Case Study.', 'error');
      return;
    }
    playTick();
    setIsDraftingCaseStudy(true);
    try {
      const res = await adminAiAssist('project_case_study', {
        title: form.title,
        category: form.category,
        tags: currentTechList,
        shortDescription: form.shortDescription,
        githubUrl: form.githubUrl
      });
      if (res?.problemStatement || res?.strategy) {
        const layersText = Array.isArray(res.architectureBreakdown) && res.architectureBreakdown.length > 0
          ? '\n\n**Architecture Layers:**\n' +
            res.architectureBreakdown
              .map((b) => `- **${b.layer}** (${b.tech}): ${b.responsibility}`)
              .join('\n')
          : '';
        setForm((prev) => ({
          ...prev,
          implementedFeatures:
            Array.isArray(res.implementedFeatures) && res.implementedFeatures.length > 0
              ? res.implementedFeatures
              : (prev.implementedFeatures || []),
          caseStudy: {
            ...(prev.caseStudy || JSON.parse(JSON.stringify(DEFAULT_CASE_STUDY))),
            problem: res.problemStatement || prev.caseStudy?.problem || '',
            approach: res.strategy ? `${res.strategy}${layersText}` : (prev.caseStudy?.approach || ''),
            techDecisions: res.tradeoffs || prev.caseStudy?.techDecisions || '',
            learnings: res.learnings || prev.caseStudy?.learnings || '',
            result: {
              summary: res.impactSummary || prev.caseStudy?.result?.summary || '',
              metrics: prev.caseStudy?.result?.metrics || []
            }
          }
        }));
        showToast(
          res.source === 'gemini'
            ? 'Case Study drafted with Gemini AI! Add your real metrics below if desired.'
            : 'Case Study draft populated! Add your real metrics below if desired.',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Unable to draft Case Study right now.', 'error');
    } finally {
      setIsDraftingCaseStudy(false);
    }
  };

  const handleClearCaseStudy = () => {
    playTick();
    setForm((prev) => ({
      ...prev,
      implementedFeatures: [],
      galleryImages: [],
      disclaimer: '',
      caseStudy: JSON.parse(JSON.stringify(DEFAULT_CASE_STUDY))
    }));
    setMarkdownPreviews({
      problem: false,
      approach: false,
      techDecisions: false,
      learnings: false
    });
    showToast('Case Study fields cleared. Click Update Project to save.');
  };

  const hasCaseStudyFormContent = useMemo(() => projectHasCaseStudy(form), [form]);

  const activeProjectsCount = projects.filter((p) => p.status === 'published' || p.status === 'active' || !p.status).length;

  return (
    <div className="space-y-6">
      {/* 0. TOP ACTION BANNER — consistent with all other admin tabs */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Projects Portfolio Studio</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Create, edit, organize, filter, and maintain projects showcased across your portfolio.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-4 bg-black/40 border border-white/10 rounded-xl px-4 py-2 font-mono text-xs">
            <div>
              <span className="text-slate-400">TOTAL: </span>
              <span className="font-bold text-white">{projects.length}</span>
            </div>
            <div className="w-px h-4 bg-white/10" />
            <div>
              <span className="text-slate-400">ACTIVE: </span>
              <span className="font-bold text-emerald-400">{activeProjectsCount}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playTick();
              openWizardAndFocus(1);
            }}
            className="btn-create-project"
          >
            <i className="fa-solid fa-plus font-bold" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* ========================================================
          2. LIVE SECTION HEADINGS CUSTOMIZER (COLLAPSIBLE)
         ======================================================== */}
      <AdminPageHeaderEditor
        title="Projects Section Headings"
        subtitle="Customize the eyebrow label, editorial heading, and intro paragraph displayed on the public Projects page."
        accent="yellow"
        eyebrowKey="homeProjectsEyebrow"
        headingKey="homeProjectsHeading"
        descriptionKey="projectsDescription"
        defaultEyebrow={DEFAULT_PROJECTS_EYEBROW}
        defaultHeading={DEFAULT_PROJECTS_HEADING}
        defaultDescription={DEFAULT_PROJECTS_DESCRIPTION}
        previewPath="/projects"
        appState={appState}
        updateAppState={updateAppState}
        session={session}
        showToast={showToast}
      />

      {/* Project Form Modal (Matching Milestones Studio Reference Photo 1) */}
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
                <i className={editingId ? 'fa-solid fa-pen-to-square text-amber-400' : 'fa-solid fa-rocket text-yellow-400'} />
                <span>{editingId ? 'Edit Project' : 'Create New Live Project'}</span>
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={handleCancelEdit}
                aria-label="Close project modal"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* 5-Step Wizard Progress Tabs */}
            <div className="wizard-progress">
              {[
                { num: 1, label: 'Core Info' },
                { num: 2, label: 'Description' },
                { num: 3, label: 'Tech & Links' },
                { num: 4, label: 'Media & Status' },
                { num: 5, label: 'Case Study' }
              ].map((s) => (
                <div
                  key={s.num}
                  onClick={() => handleJumpToStep(s.num)}
                  className={`wizard-step cursor-pointer ${
                    currentStep === s.num ? 'active' : currentStep > s.num ? 'completed' : ''
                  }`}
                >
                  <div className="wizard-step-circle">{s.num}</div>
                  <div className="wizard-step-label">{s.label}</div>
                </div>
              ))}
            </div>

            <form
              ref={formRef}
              onSubmit={handleSave}
              noValidate
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="wizard-body">
                <div className="wizard-panel-intro">
                  <strong>Step {currentStep} of 5:</strong>{' '}
                  {currentStep === 1 && 'Start with essentials. Provide a clear title and project category.'}
                  {currentStep === 2 && 'Write a compelling project overview and description for portfolio visitors.'}
                  {currentStep === 3 && 'Specify technologies, live deployment URL, and GitHub repository links.'}
                  {currentStep === 4 && 'Upload project cover media, preview the live card, save directly, or continue to Case Study.'}
                  {currentStep === 5 && 'Optional deep-dive rendered when visitors open your project Case Study page.'}
                </div>

                {/* STEP 1: Core Information */}
          {currentStep === 1 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-3 duration-200">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <i className="fa-solid fa-file-lines text-yellow-400"></i>
                  <span>Project Identity & Classification</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Required fields marked with *</span>
              </div>

              {/* Title Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-mono text-xs text-slate-300 font-semibold">
                    Project Title *
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {form.title.length} characters
                  </span>
                </div>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => {
                    setForm({ ...form, title: e.target.value });
                    if (errors.title) setErrors((prev) => ({ ...prev, title: '' }));
                  }}
                  placeholder="e.g. Airbnb Clone — Vacation Rental Platform"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                />
                <FormErrorMessage message={errors.title} />
                <p className="text-[11px] text-slate-400 mt-1 font-mono">
                  Project link: <span className="text-yellow-400">/projects/{form.title ? form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : 'project-name'}</span>
                </p>
              </div>

              {/* Category Input & Quick Presets */}
              <div className="space-y-2">
                <label className="block font-mono text-xs text-slate-300 font-semibold">
                  Category *
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => {
                    setForm({ ...form, category: e.target.value });
                    if (errors.category) setErrors((prev) => ({ ...prev, category: '' }));
                  }}
                  placeholder="e.g. Full-Stack Web App, AI & Machine Learning, Mobile..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                />
                <FormErrorMessage message={errors.category} />

                {/* Quick Presets */}
                <div className="pt-1">
                  <span className="font-mono text-[11px] text-slate-400 block mb-1.5">Quick Category Presets:</span>
                  <div className="flex flex-wrap gap-2">
                    {COMMON_PROJECT_CATEGORIES.map((cat) => {
                      const isSelected = form.category.trim().toLowerCase() === cat.toLowerCase();
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            playTick();
                            setForm({ ...form, category: cat });
                            if (errors.category) setErrors((prev) => ({ ...prev, category: '' }));
                          }}
                          className={`font-mono text-xs px-3 py-1.5 rounded-lg border transition-all ${
                            isSelected
                              ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300 font-bold shadow-sm shadow-cyan-500/20'
                              : 'border-white/10 bg-black/30 text-slate-400 hover:text-white hover:border-white/25'
                          }`}
                        >
                          {isSelected && <i className="fa-solid fa-check text-[10px] mr-1.5 text-yellow-400"></i>}
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Description */}
          {currentStep === 2 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-3 duration-200">
              <div className="flex items-center justify-between gap-3 border-b border-white/5 pb-2 flex-wrap">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <i className="fa-solid fa-align-left text-yellow-400"></i>
                  <span>Project Overview & Short Description</span>
                </div>
                <button
                  type="button"
                  onClick={handleAiAutofillProject}
                  disabled={isGeneratingAi}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 font-mono text-[11px] font-bold text-amber-300 transition disabled:opacity-50"
                  title="Generate description & architecture case study draft from title and tech stack"
                >
                  <i className={`fa-solid ${isGeneratingAi ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[10px]`} />
                  <span>{isGeneratingAi ? 'Generating...' : 'AI Draft Overview'}</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-mono text-xs text-slate-300 font-semibold">
                    Project Overview Description *
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {form.shortDescription.length} characters (min 10)
                  </span>
                </div>
                <textarea
                  rows="6"
                  value={form.shortDescription}
                  onChange={(e) => {
                    setForm({ ...form, shortDescription: e.target.value });
                    if (errors.shortDescription) setErrors((prev) => ({ ...prev, shortDescription: '' }));
                  }}
                  placeholder="Describe the application value proposition, core engineering highlights, and primary user workflow. This is shown on project cards and hero sections..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                />
                <FormErrorMessage message={errors.shortDescription} />
                <p className="text-[11px] text-slate-400 mt-2">
                  This summary appears on the public Projects listing page and home highlights.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: Tech Stack & Links */}
          {currentStep === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-3 duration-200">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <i className="fa-solid fa-code text-yellow-400"></i>
                  <span>Tech Stack & Project Links</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Required fields marked with *</span>
              </div>

              {/* Technologies Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block font-mono text-xs text-slate-300 font-semibold">
                    Technologies Used (comma-separated) *
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {currentTechList.length} technologies selected
                  </span>
                </div>

                <input
                  type="text"
                  value={form.technologies}
                  onChange={(e) => {
                    setForm({ ...form, technologies: e.target.value });
                    if (errors.technologies) setErrors((prev) => ({ ...prev, technologies: '' }));
                  }}
                  placeholder="React JS, Node.js, Express.js, MongoDB, Tailwind CSS..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                />
                <FormErrorMessage message={errors.technologies} />

                {/* Selected Badges Preview */}
                {currentTechList.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-white/10 bg-black/25">
                    <span className="font-mono text-[11px] text-slate-400 mr-1">Active Tags:</span>
                    {currentTechList.map((tech) => {
                      const badge = getTechBadgeData(tech);
                      return (
                        <span
                          key={tech}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-xs text-slate-200 font-mono group"
                        >
                          <i className={`${badge.icon} ${badge.color}`}></i>
                          <span>{tech}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleTechPreset(tech)}
                            className="text-slate-400 hover:text-red-400 ml-0.5 transition-colors"
                            title={`Remove ${tech}`}
                          >
                            <i className="fa-solid fa-xmark text-[10px]"></i>
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Quick Add Tech Chips */}
                <div>
                  <span className="font-mono text-[11px] text-slate-400 block mb-2">
                    Click to add / remove common technologies:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {COMMON_TECH_PRESETS.map((tech) => {
                      const isSelected = currentTechList.some((t) => t.toLowerCase() === tech.toLowerCase());
                      const badge = getTechBadgeData(tech);
                      return (
                        <button
                          key={tech}
                          type="button"
                          onClick={() => handleToggleTechPreset(tech)}
                          className={`font-mono text-xs px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
                            isSelected
                              ? 'border-yellow-400 bg-yellow-500/20 text-yellow-300 font-bold shadow-sm shadow-amber-500/20'
                              : 'border-white/10 bg-black/30 text-slate-400 hover:text-white hover:border-white/25'
                          }`}
                        >
                          <i className={`${badge.icon} ${badge.color}`}></i>
                          <span>{tech}</span>
                          {isSelected && <i className="fa-solid fa-check text-[10px] text-yellow-400 ml-0.5"></i>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* URLs: Live Demo & GitHub */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 pt-2">
                {/* Live Demo URL */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-mono text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                      <i className="fa-solid fa-arrow-up-right-from-square text-yellow-400"></i>
                      <span>Live Demo URL <span className="text-slate-500 font-normal">(Optional)</span></span>
                    </label>
                    {form.liveDemoUrl && /^https?:\/\//i.test(form.liveDemoUrl) && (
                      <a
                        href={form.liveDemoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[11px] text-yellow-400 hover:underline flex items-center gap-1"
                      >
                        <span>Test Link</span>
                        <i className="fa-solid fa-arrow-up-right-from-square text-[9px]"></i>
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    value={form.liveDemoUrl}
                    onChange={(e) => {
                      setForm({ ...form, liveDemoUrl: e.target.value });
                      if (errors.liveDemoUrl) setErrors((prev) => ({ ...prev, liveDemoUrl: '' }));
                    }}
                    placeholder="https://airbnbclone2-8519.onrender.com"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                  />
                  <FormErrorMessage message={errors.liveDemoUrl} />
                  <p className="text-[11px] text-slate-400 font-mono">
                    Must begin with <span className="text-yellow-400">https://</span> or <span className="text-yellow-400">http://</span>
                  </p>
                </div>

                {/* GitHub Code URL */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-mono text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                      <i className="fa-brands fa-github text-slate-300"></i>
                      <span>GitHub Repository URL <span className="text-slate-500 font-normal">(Optional)</span></span>
                    </label>
                    {form.githubUrl && /^https?:\/\//i.test(form.githubUrl) && (
                      <a
                        href={form.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[11px] text-yellow-400 hover:underline flex items-center gap-1"
                      >
                        <span>Open Repo</span>
                        <i className="fa-solid fa-arrow-up-right-from-square text-[9px]"></i>
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    value={form.githubUrl}
                    onChange={(e) => {
                      setForm({ ...form, githubUrl: e.target.value });
                      if (errors.githubUrl) setErrors((prev) => ({ ...prev, githubUrl: '' }));
                    }}
                    placeholder="https://github.com/ayushprajapati9669-dev/project-repo"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 shadow-inner"
                  />
                  <FormErrorMessage message={errors.githubUrl} />
                  <p className="text-[11px] text-slate-400 font-mono">
                    Public or open-source GitHub repository URL
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Media, Visibility & Live Card Preview */}
          {currentStep === 4 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-3 duration-200">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <i className="fa-solid fa-photo-film text-yellow-400"></i>
                  <span>Media Upload, Visibility & Card Preview</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Step 4 of 5</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Image Dropzone & Settings */}
                <div className="lg:col-span-7 space-y-5">
                  {/* Cover Image Upload */}
                  <div className="space-y-2">
                    <label className="block font-mono text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                      <i className="fa-solid fa-image text-yellow-400"></i>
                      <span>Project Cover Image *</span>
                    </label>

                    {/* Drag and Drop Zone */}
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`admin-dropzone ${isDraggingFile ? 'dragging' : ''}`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleImageFile(e.target.files[0]);
                          }
                        }}
                        className="hidden"
                      />
                      <div className="w-12 h-12 rounded-full bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center text-yellow-400 text-lg shadow-inner">
                        {isUploading ? (
                          <i className="fa-solid fa-circle-notch fa-spin"></i>
                        ) : (
                          <i className="fa-solid fa-cloud-arrow-up"></i>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-white">
                          {isUploading ? 'Uploading to cloud...' : 'Drag & Drop cover image here, or '}
                          {!isUploading && <span className="text-yellow-400 underline cursor-pointer">browse</span>}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                          PNG, JPG, WebP up to 10MB (Cloudinary automated optimization)
                        </p>
                      </div>
                    </div>

                    {/* Direct Image URL input */}
                    <div className="space-y-1 pt-1">
                      <input
                        type="text"
                        value={form.thumbnailUrl}
                        onChange={(e) => {
                          setForm({ ...form, thumbnailUrl: e.target.value });
                          if (errors.thumbnailUrl) setErrors((prev) => ({ ...prev, thumbnailUrl: '' }));
                        }}
                        placeholder="Or paste direct image URL (https://...)"
                        className="w-full rounded-xl border border-white/15 bg-black/60 px-3.5 py-2 text-xs text-white outline-none focus:border-yellow-400 transition-all placeholder-slate-500 font-mono"
                      />
                      <FormErrorMessage message={errors.thumbnailUrl} />
                    </div>
                  </div>

                  {/* Publish Status Selection */}
                  <div className="space-y-2">
                    <label className="block font-mono text-xs text-slate-300 font-semibold">
                      Publish Status
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                          form.status === 'published' || form.status === 'active'
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                            : 'border-white/10 bg-black/30 text-slate-400 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <input
                          type="radio"
                          name="projStatus"
                          value="published"
                          checked={form.status === 'published' || form.status === 'active'}
                          onChange={() => setForm({ ...form, status: 'published' })}
                          className="accent-emerald-400"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-emerald-400 flex items-center gap-1">
                            <i className="fa-solid fa-circle-check"></i> Published
                          </p>
                          <p className="text-[10px] text-slate-400">Live on public site</p>
                        </div>
                      </label>

                      <label
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                          form.status === 'draft'
                            ? 'border-amber-500/50 bg-amber-500/10 text-white'
                            : 'border-white/10 bg-black/30 text-slate-400 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <input
                          type="radio"
                          name="projStatus"
                          value="draft"
                          checked={form.status === 'draft'}
                          onChange={() => setForm({ ...form, status: 'draft' })}
                          className="accent-amber-400"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-amber-400 flex items-center gap-1">
                            <i className="fa-solid fa-file-pen"></i> Draft
                          </p>
                          <p className="text-[10px] text-slate-400">Hidden from visitors</p>
                        </div>
                      </label>

                      <label
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                          form.status === 'archived'
                            ? 'border-indigo-500/50 bg-indigo-500/10 text-white'
                            : 'border-white/10 bg-black/30 text-slate-400 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <input
                          type="radio"
                          name="projStatus"
                          value="archived"
                          checked={form.status === 'archived'}
                          onChange={() => setForm({ ...form, status: 'archived' })}
                          className="accent-indigo-400"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-indigo-400 flex items-center gap-1">
                            <i className="fa-solid fa-box-archive"></i> Archived
                          </p>
                          <p className="text-[10px] text-slate-400">Stored in archive</p>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Featured on Homepage */}
                  <div className="flex items-center gap-3 p-3.5 rounded-xl border border-white/10 bg-black/30">
                    <input
                      type="checkbox"
                      id="projFeatured"
                      checked={form.featured}
                      onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                      className="h-4 w-4 rounded accent-cyan-400 cursor-pointer"
                    />
                    <label htmlFor="projFeatured" className="text-xs text-slate-200 select-none cursor-pointer flex-1">
                      <span className="font-semibold block text-white flex items-center gap-1.5">
                        <i className="fa-solid fa-star text-amber-400 text-xs"></i>
                        Feature on Homepage & Live Portfolio Hero
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Pins this project with priority badges in top carousels and highlight sections.
                      </span>
                    </label>
                  </div>
                </div>

                {/* Right Column: Real-time Live Project Card Preview */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-yellow-400 font-semibold flex items-center gap-1.5">
                      <i className="fa-solid fa-eye"></i> Live Portfolio Card Preview
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">What visitors will see</span>
                  </div>

                  <div className="rounded-2xl border border-yellow-500/30 bg-black/60 overflow-hidden shadow-2xl backdrop-blur-md">
                    {/* Preview Thumbnail */}
                    <div className="relative aspect-video w-full bg-slate-900 overflow-hidden group">
                      {form.thumbnailUrl ? (
                        <img
                          src={form.thumbnailUrl}
                          alt={form.title || 'Project Preview'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-600 gap-2 bg-gradient-to-br from-black/80 to-slate-900">
                          <i className="fa-regular fa-image text-3xl"></i>
                          <span className="font-mono text-xs text-slate-400">Upload cover image to preview</span>
                        </div>
                      )}

                      {/* Top badging on card */}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-yellow-300 border border-yellow-400/30">
                          {form.category || 'Category'}
                        </span>
                        {form.featured && (
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1 backdrop-blur-md">
                            <i className="fa-solid fa-star text-[9px]"></i> Featured
                          </span>
                        )}
                        
                      </div>

                      {/* Remove image button if has thumbnail */}
                      {form.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, thumbnailUrl: '' }))}
                          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/80 text-red-400 flex items-center justify-center text-xs hover:bg-red-500 hover:text-white transition-all"
                          title="Remove cover image"
                        >
                          <i className="fa-solid fa-trash-can"></i>
                        </button>
                      )}
                    </div>

                    {/* Preview Content */}
                    <div className="p-4 space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-white line-clamp-1">
                          {form.title || 'Project Title Preview'}
                        </h4>
                        <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                          {form.shortDescription || 'Your short project overview description will appear here on the public website.'}
                        </p>
                      </div>

                      {/* Tech badges */}
                      <div className="flex flex-wrap gap-1.5">
                        {currentTechList.slice(0, 4).map((tech) => {
                          const badge = getTechBadgeData(tech);
                          return (
                            <span
                              key={tech}
                              className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-300 flex items-center gap-1"
                            >
                              <i className={`${badge.icon} ${badge.color}`}></i>
                              <span>{tech}</span>
                            </span>
                          );
                        })}
                        {currentTechList.length > 4 && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">
                            +{currentTechList.length - 4} more
                          </span>
                        )}
                      </div>

                      {/* Action buttons preview */}
                      <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                        <span className="flex-1 py-1.5 rounded-lg bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 text-center text-xs font-semibold flex items-center justify-center gap-1.5">
                          <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                          <span>Live Demo</span>
                        </span>
                        <span className="px-3 py-1.5 rounded-lg bg-white/5 text-slate-300 border border-white/15 text-center text-xs font-semibold flex items-center justify-center gap-1.5">
                          <i className="fa-brands fa-github"></i>
                          <span>GitHub</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

                {/* STEP 5: Engineering Case Study (Optional) */}
                {currentStep === 5 && (
                  <ProjectCaseStudyStep
                    form={form}
                    setForm={setForm}
                    markdownPreviews={markdownPreviews}
                    onToggleMarkdownPreview={toggleMarkdownPreview}
                    onAiDraftCaseStudy={handleAiDraftCaseStudy}
                    isDraftingCaseStudy={isDraftingCaseStudy}
                    onClearCaseStudy={handleClearCaseStudy}
                    hasCaseStudyContent={hasCaseStudyFormContent}
                    showToast={showToast}
                  />
                )}

              </div>

              {/* Wizard Footer */}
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

                  {currentStep === 4 && (
                    <button
                      type="submit"
                      disabled={isUploading}
                      className="px-4 py-2 rounded-xl border border-yellow-400/40 bg-yellow-500/15 hover:bg-yellow-500/25 text-yellow-300 font-bold text-xs transition-all disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <i className={editingId ? 'fa-solid fa-floppy-disk text-[11px]' : 'fa-solid fa-rocket text-[11px]'} />
                      <span>{editingId ? 'Save Now' : 'Publish Now'}</span>
                    </button>
                  )}

                  {currentStep < 5 ? (
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="wizard-btn-next px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5"
                    >
                      <span>{currentStep === 4 ? 'Next: Case Study' : 'Next'}</span>
                      <i className="fa-solid fa-chevron-right text-xs" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={isUploading}
                      className="wizard-btn-submit px-6 py-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:opacity-95 text-slate-950 font-bold text-xs transition-all shadow-lg shadow-yellow-500/20 disabled:opacity-50 flex items-center gap-2"
                    >
                      {isUploading ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin" />
                          <span>Uploading Media...</span>
                        </>
                      ) : (
                        <>
                          <i className={editingId ? 'fa-solid fa-floppy-disk' : 'fa-solid fa-rocket'} />
                          <span>{editingId ? 'Update Project' : 'Publish Project'}</span>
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

      {/* =========================================================================
          Existing Projects Section (Matching Reference Images 2 & 3)
          ========================================================================= */}
      {/* =========================================================================
          Existing Projects Section (Clean, Structured, and Admin-Friendly)
          ========================================================================= */}
      <div className="glass-card-admin p-6 sm:p-8 space-y-6">
        {/* Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-yellow-400/30 bg-yellow-500/10 text-yellow-400 shadow-sm shadow-amber-500/10">
              <i className="fa-solid fa-layer-group text-base" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-xl font-bold text-white tracking-tight">
                  Existing Projects
                </h3>
                <span className="font-mono text-xs font-bold text-yellow-400 bg-yellow-500/10 border border-yellow-400/20 px-2.5 py-0.5 rounded-full">
                  {filteredProjects.length} / {projects.length}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Drag to reorder, multi-select for batch actions, or filter your portfolio.
              </p>
            </div>
          </div>
        </div>

        {/* Search, Category, Sort & Status Tabs Bar (Matching Photo 2) */}
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between rounded-2xl border border-white/10 bg-[#070b12]/80 px-3.5 py-2 w-full gap-3 shadow-lg shadow-black/20">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            {/* Search Input */}
            <div className="flex-1 min-w-[200px] max-w-sm relative flex items-center">
              <i className="fa-solid fa-magnifying-glass text-xs text-slate-400 pl-1 pr-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects, tech stack..."
                className="w-full bg-transparent border-0 outline-none text-xs text-white placeholder-slate-500 font-sans py-1.5"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    playTick();
                    setSearchQuery('');
                  }}
                  className="text-xs text-slate-400 hover:text-white pr-2 cursor-pointer"
                  title="Clear search"
                >
                  ×
                </button>
              ) : (
                <kbd className="border border-white/10 bg-white/5 text-[10px] text-slate-400 px-1.5 py-0.5 rounded font-mono mr-2 hidden sm:inline-block">
                  ⌘K
                </kbd>
              )}
            </div>

            {/* Category Dropdown */}
            <div className="admin-select-wrapper relative flex items-center">
              <select
                value={selectedCategory}
                onChange={(e) => {
                  playTick();
                  setSelectedCategory(e.target.value);
                }}
                className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
              >
                <option value="all" className="bg-[#0b101b] text-white">
                  All Categories
                </option>
                {availableCategories
                  .filter((c) => c !== 'all')
                  .map((cat) => (
                    <option key={cat} value={cat} className="bg-[#0b101b] text-white">
                      {cat}
                    </option>
                  ))}
              </select>
              <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
            </div>

            {/* Sort Selector */}
            <div className="admin-select-wrapper relative flex items-center">
              <select
                value={sortBy}
                onChange={(e) => {
                  playTick();
                  setSortBy(e.target.value);
                }}
                className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#0b101b] text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
              <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Status Filter Tabs (Matching Photo 2 Right Side) */}
          <div className="flex items-center flex-wrap rounded-xl bg-black/40 border border-white/10 p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => { playTick(); setSelectedIds([]); setActiveTab('all'); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-white/10 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>All</span>
              <span className="text-[11px] font-bold text-slate-300">{counts.all}</span>
            </button>

            <button
              type="button"
              onClick={() => { playTick(); setSelectedIds([]); setActiveTab('active'); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'active'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              <span>Active</span>
              <span className="text-[11px] text-slate-400">{counts.active}</span>
            </button>

            <button
              type="button"
              onClick={() => { playTick(); setSelectedIds([]); setActiveTab('draft'); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'draft'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" />
              <span>Draft</span>
              <span className="text-[11px] text-slate-400">{counts.draft}</span>
            </button>

            <button
              type="button"
              onClick={() => { playTick(); setSelectedIds([]); setActiveTab('archived'); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'archived'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 inline-block" />
              <span>Archived</span>
              <span className="text-[11px] text-slate-400">{counts.archived}</span>
            </button>

            <button
              type="button"
              onClick={() => { playTick(); setSelectedIds([]); setActiveTab('trash'); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'trash'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
              title="View Trashed Projects (Restore or Permanently Delete)"
            >
              <i className="fa-solid fa-trash-can text-[10px] text-rose-400" />
              <span>Trash</span>
              <span className={`text-[11px] font-bold ${counts.trash > 0 ? 'text-rose-300' : 'text-slate-400'}`}>{counts.trash}</span>
            </button>
          </div>
        </div>

        {/* FLOATING MULTI-SELECT BOTTOM DOCK — Matching Image 4 */}
        {selectedIds.length > 0 && typeof document !== 'undefined' && createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#091120]/95 backdrop-blur-xl border border-white/20 shadow-2xl animate-fade-in shadow-black/80">
            <span className="text-xs font-bold text-white px-2">
              {selectedIds.length} selected
            </span>
            {activeTab === 'trash' ? (
              <button
                type="button"
                onClick={handleBatchRestore}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 text-xs font-medium text-emerald-400 transition-all"
                title="Restore selected projects to previous / draft status"
              >
                <i className="fa-solid fa-rotate-left text-xs" /> Restore
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleBulkToggleFeatured(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 text-xs font-medium text-emerald-400 transition-all"
                title="Mark selected projects as Featured"
              >
                <i className="fa-solid fa-check text-xs" /> Feature
              </button>
            )}
            <button
              type="button"
              onClick={handleBatchDelete}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-xs font-medium text-rose-400 transition-all"
              title={activeTab === 'trash' ? 'Permanently Delete Selected' : 'Move Selected to Trash'}
            >
              <i className="fa-solid fa-trash-can text-xs" /> {activeTab === 'trash' ? 'Delete Permanently' : 'Delete'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors ml-1"
              title="Clear Selection"
            >
              <i className="fa-solid fa-xmark text-xs" />
            </button>
          </div>,
          document.body
        )}

        {/* Project Cards Grid (Matching Image 3) */}
        {filteredProjects.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-dashed border-white/10 bg-black/20 space-y-3">
            <div className="w-12 h-12 rounded-full bg-white/5 mx-auto flex items-center justify-center text-slate-500 text-xl">
              <i className="fa-solid fa-folder-open"></i>
            </div>
            <h4 className="text-sm font-bold text-white">No projects found</h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {searchQuery
                ? `No projects matching "${searchQuery}". Try a different keyword.`
                : activeTab === 'trash'
                ? 'Trash is empty.'
                : 'No projects in this category. Click "New Project" to add one.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((proj, idx) => {
              const isSelected = selectedIds.includes(proj.id);
              const isCardActive = activeCardId === proj.id;
              const isInlineEditing = inlineEditId === proj.id;
              const indexStr = String(idx + 1).padStart(2, '0');
              const techList = Array.isArray(proj.technologies)
                ? proj.technologies
                : (proj.technologies || '').split(',').map((s) => s.trim()).filter(Boolean);

              const isLive = proj.status === 'published' || proj.status === 'active' || !proj.status;

              return (
                <div
                  key={proj.id}
                  onClick={() => {
                    playTick();
                    setActiveCardId(proj.id);
                  }}
                  onContextMenu={(e) => openProjectContextMenu(e, proj.id, false)}
                  onDragOver={(e) => handleProjDragOver(e, idx)}
                  onDragLeave={() => handleProjDragLeave(idx)}
                  onDrop={() => handleProjDropReorder(idx)}
                  className={`group relative flex flex-col rounded-2xl border bg-[#0a111c] transition-all duration-300 overflow-hidden shadow-xl ${
                    isInlineEditing
                      ? 'border-yellow-400/80 ring-2 ring-yellow-400/35 shadow-[0_0_28px_rgba(212,175,55,0.22)]'
                      : isSelected
                      ? 'border-yellow-400/70 ring-2 ring-yellow-400'
                      : isCardActive
                      ? 'border-yellow-500/75 shadow-[0_0_24px_rgba(212,175,55,0.18)]'
                      : 'border-white/5 hover:border-yellow-500/35'
                  } ${
                    dragOverProjIndex === idx
                      ? 'border-yellow-400 bg-yellow-500/10 shadow-lg shadow-cyan-400/20 scale-[1.01]'
                      : ''
                  } ${draggedProjIndex === idx ? 'opacity-40 cursor-grabbing' : ''}`}
                >
                  {/* Top Cover Image */}
                  <div className="h-48 w-full relative overflow-hidden bg-black/40">
                    {proj.thumbnailUrl ? (
                      <img
                        src={proj.thumbnailUrl}
                        alt={proj.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#0a0f1d] via-[#101728] to-[#070a12] flex flex-col items-center justify-center text-center p-4 relative overflow-hidden transition-all duration-500 group-hover:scale-105">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(250,204,21,0.08),transparent_70%)] pointer-events-none" />
                        <div className="w-12 h-12 rounded-xl bg-amber-400/10 border border-amber-400/20 flex items-center justify-center text-amber-400 mb-2 shadow-lg shadow-amber-400/10">
                          <i className="fa-solid fa-code text-lg"></i>
                        </div>
                        <span className="font-mono text-[10px] font-semibold text-amber-300/80 uppercase tracking-wider">{proj.category || 'Live Project'}</span>
                        <span className="text-xs text-slate-400 mt-1 line-clamp-1">{proj.title}</span>
                      </div>
                    )}

                    {/* Top-Left Drag Handle Badge & Checkbox */}
                    <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          handleToggleSelect(proj.id);
                        }}
                        className="w-4 h-4 rounded bg-[#070d18] border-white/20 text-yellow-500 focus:ring-0 cursor-pointer accent-yellow-400 shadow-sm"
                        aria-label={`Select ${proj.title}`}
                      />
                      <div
                        draggable={true}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          handleProjDragStart(e, idx);
                        }}
                        onDragEnd={() => {
                          setDraggedProjIndex(null);
                          setDragOverProjIndex(null);
                        }}
                        className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#050a14]/80 backdrop-blur-md border border-white/10 text-white text-xs font-semibold cursor-grab active:cursor-grabbing hover:border-yellow-400/40 transition-all select-none shadow-sm"
                        title="Drag handle to reorder project"
                      >
                        <i className="fa-solid fa-grip-vertical text-slate-400 text-xs pointer-events-none" />
                        <span className="truncate max-w-[105px] pointer-events-none">{proj.title}</span>
                      </div>
                    </div>

                    {/* Top-Right Actions & Interactive Quick Menu Trigger */}
                    <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                      <div className={`flex items-center gap-1 transition-opacity duration-200 ${proj.status === 'trash' ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'}`}>
                        {proj.status === 'trash' ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRestore(proj);
                            }}
                            className="px-2 h-7 rounded-lg bg-[#050a14]/90 hover:bg-emerald-500/20 border border-emerald-500/30 hover:border-emerald-400 text-emerald-300 flex items-center justify-center gap-1 text-[10px] font-bold transition-all shadow-sm"
                            title="Restore Project from Trash"
                          >
                            <i className="fa-solid fa-rotate-left text-[10px]" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isInlineEditing) handleCancelInlineEdit();
                              else handleStartInlineEdit(proj);
                            }}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-all shadow-sm ${
                              isInlineEditing
                                ? 'bg-yellow-400 border-yellow-300 text-black'
                                : 'bg-[#050a14]/90 hover:bg-yellow-500/20 border-white/10 hover:border-yellow-400/40 text-slate-300 hover:text-yellow-300'
                            }`}
                            title={isInlineEditing ? 'Cancel Inline Edit' : 'Quick Inline Edit'}
                          >
                            <i className={`fa-solid ${isInlineEditing ? 'fa-xmark' : 'fa-pen'} text-[10px]`} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(proj);
                          }}
                          className="w-7 h-7 rounded-lg bg-[#050a14]/90 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-400 flex items-center justify-center text-xs transition-all shadow-sm"
                          title={proj.status === 'trash' ? 'Delete Permanently' : 'Move to Trash'}
                        >
                          <i className="fa-solid fa-trash-can text-[10px]" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => openProjectContextMenu(e, proj.id, true)}
                        aria-label={`Open quick actions for ${proj.title}`}
                        title="More quick actions (Right-click anywhere on card)"
                        className={`w-7 h-7 rounded-lg bg-[#050a14]/85 backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer ${
                          contextMenu.visible && contextMenu.projectId === proj.id
                            ? 'border-yellow-400 text-yellow-300 bg-yellow-500/15'
                            : 'border-white/10 text-slate-300 hover:text-white hover:border-yellow-400/40'
                        }`}
                      >
                        <i className={`fa-solid fa-chevron-down text-[10px] transition-transform ${contextMenu.visible && contextMenu.projectId === proj.id ? 'rotate-180' : ''}`} />
                      </button>
                    </div>

                    {/* Bottom Status Pill on Image */}
                    <div className="absolute right-3 bottom-3 z-10 flex items-center gap-1.5">
                      {proj.featured && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/25 backdrop-blur-md border border-amber-400/40 text-amber-300 text-[9px] font-bold">
                          <i className="fa-solid fa-star text-[8px]" />
                          FEATURED
                        </span>
                      )}
                      {proj.status === 'trash' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 backdrop-blur-md border border-rose-500/30 text-rose-300 text-[10px] font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                          TRASHED
                        </span>
                      ) : proj.status === 'archived' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/20 backdrop-blur-md border border-purple-500/30 text-purple-300 text-[10px] font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                          ARCHIVED
                        </span>
                      ) : isLive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-500/30 text-emerald-300 text-[10px] font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)]">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          LIVE DEPLOYED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 backdrop-blur-md border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          DRAFT
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body Details or Inline Editor */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {isInlineEditing ? (
                      <form
                        onSubmit={(e) => handleSaveInlineEdit(proj.id, e)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            handleCancelInlineEdit();
                          }
                        }}
                        className="admin-inline-edit-box space-y-2.5 flex-1 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                              <i className="fa-solid fa-pen-to-square mr-1" /> Inline Edit · Project {indexStr}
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
                              placeholder="Project title"
                            />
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
                              <label className="block font-mono text-[10px] text-slate-400 mb-1">Visibility</label>
                              <select
                                value={inlineForm.status}
                                onChange={(e) => setInlineForm((prev) => ({ ...prev, status: e.target.value }))}
                                className="admin-inline-select"
                              >
                                <option value="published">Live Deployed</option>
                                <option value="draft">Draft (Hidden)</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Short Summary</label>
                            <textarea
                              rows={2}
                              value={inlineForm.shortDescription}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, shortDescription: e.target.value }))}
                              className="admin-inline-input resize-none leading-relaxed"
                              placeholder="Brief summary..."
                            />
                          </div>

                          <div>
                            <label className="block font-mono text-[10px] text-slate-400 mb-1">Tech Stack (comma separated)</label>
                            <input
                              type="text"
                              value={inlineForm.technologies}
                              onChange={(e) => setInlineForm((prev) => ({ ...prev, technologies: e.target.value }))}
                              className="admin-inline-input font-mono"
                              placeholder="React JS, Node.js, MongoDB"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block font-mono text-[10px] text-slate-400 mb-1">Live URL</label>
                              <input
                                type="url"
                                value={inlineForm.liveDemoUrl}
                                onChange={(e) => setInlineForm((prev) => ({ ...prev, liveDemoUrl: e.target.value }))}
                                className="admin-inline-input"
                                placeholder="https://..."
                              />
                            </div>
                            <div>
                              <label className="block font-mono text-[10px] text-slate-400 mb-1">GitHub URL</label>
                              <input
                                type="url"
                                value={inlineForm.githubUrl}
                                onChange={(e) => setInlineForm((prev) => ({ ...prev, githubUrl: e.target.value }))}
                                className="admin-inline-input"
                                placeholder="https://github.com/..."
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              handleCancelInlineEdit();
                              handleEdit(proj);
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
                        <div>
                          {/* Meta Line: PROJECT 01 + Case Study Pill + Click to Visit */}
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-yellow-400 tracking-wider">
                                PROJECT {indexStr}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEdit(proj, 5);
                                }}
                                title={projectHasCaseStudy(proj) ? 'Edit Case Study details' : 'Add Case Study details'}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border transition-colors ${
                                  projectHasCaseStudy(proj)
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-yellow-300 hover:border-yellow-400/30'
                                }`}
                              >
                                <i className={`fa-solid ${projectHasCaseStudy(proj) ? 'fa-book-open' : 'fa-plus'} text-[9px]`} />
                                <span>{projectHasCaseStudy(proj) ? 'Case Study' : 'Add Case Study'}</span>
                              </button>
                            </div>
                            {proj.liveDemoUrl && (
                              <a
                                href={proj.liveDemoUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
                              >
                                <span>Click to Visit</span>
                                <i className="fa-solid fa-arrow-up-right-from-square text-[9px]" />
                              </a>
                            )}
                          </div>

                          {/* Card Title (Double-click for instant inline edit) */}
                          <h4
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleStartInlineEdit(proj);
                            }}
                            title="Double-click to edit inline"
                            className="text-[16px] font-bold text-white mb-1 hover:text-yellow-300 transition-colors cursor-text"
                          >
                            {proj.title}
                          </h4>

                          {/* Description (Double-click for instant inline edit) */}
                          <p
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleStartInlineEdit(proj);
                            }}
                            title="Double-click to edit inline"
                            className="text-xs text-slate-400 line-clamp-2 leading-relaxed cursor-text"
                          >
                            {proj.shortDescription || 'Interactive full-stack web application.'}
                          </p>

                          {/* Tech Stack Pills with Real Brand Icons */}
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            {techList.map((tech, tIdx) => {
                              const badge = getTechBadgeData(tech);
                              return (
                                <span
                                  key={tIdx}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#050a14] border border-white/5 text-[11px] font-medium text-slate-300 hover:border-white/15 transition-colors"
                                >
                                  <i className={`${badge.icon} ${badge.color}`} />
                                  <span>{tech}</span>
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        {/* Card Bottom Actions: Trash mode (Restore + Delete Permanently) vs Standard mode */}
                        {proj.status === 'trash' ? (
                          <div className="flex items-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRestore(proj);
                              }}
                              className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-xs transition-all"
                            >
                              <i className="fa-solid fa-rotate-left text-[10px]" />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(proj);
                              }}
                              className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-xs transition-all"
                            >
                              <i className="fa-solid fa-trash-can text-[10px]" />
                              <span>Delete Forever</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 pt-2">
                            <a
                              href={proj.liveDemoUrl || '#'}
                              target={proj.liveDemoUrl ? '_blank' : '_self'}
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold text-xs transition-all shadow-[0_0_20px_-5px_rgba(212,175,55,0.4)]"
                            >
                              <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                              <span>Live Demo</span>
                            </a>
                            {proj.githubUrl && (
                              <a
                                href={proj.githubUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-[#050a14] hover:bg-white/10 border border-white/10 text-white font-semibold text-xs transition-all"
                              >
                                <i className="fa-brands fa-github text-xs" />
                                <span>Code</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartInlineEdit(proj);
                              }}
                              title="Quick Inline Edit"
                              aria-label={`Inline edit ${proj.title}`}
                              className="px-3 py-2 rounded-xl bg-[#050a14] hover:bg-yellow-500/15 border border-white/10 hover:border-yellow-400/40 text-slate-300 hover:text-yellow-300 font-mono font-semibold text-xs transition-all shrink-0"
                            >
                              <i className="fa-solid fa-pen-to-square" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PORTAL CONTEXT MENU (Matching Milestones Right-Click & Quick Actions) */}
      {(() => {
        const targetProj = projects.find((p) => p.id === contextMenu.projectId);
        if (!contextMenu.visible || !targetProj) return null;
        const targetIsLive = targetProj.status === 'published' || targetProj.status === 'active' || !targetProj.status;
        const targetFilteredIdx = filteredProjects.findIndex((p) => p.id === targetProj.id);

        return (
          <AdminContextMenu
            visible={contextMenu.visible}
            x={contextMenu.x}
            y={contextMenu.y}
            title={targetProj.title || 'Project Actions'}
            onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
            items={[
              {
                id: 'inline',
                label: 'Quick Inline Edit',
                icon: 'fa-solid fa-pen',
                iconClass: 'text-amber-400',
                onClick: () => handleStartInlineEdit(targetProj)
              },
              {
                id: 'wizard',
                label: 'Edit Full Details',
                icon: 'fa-solid fa-pen-to-square',
                iconClass: 'text-yellow-400',
                onClick: () => handleEdit(targetProj, 1)
              },
              {
                id: 'caseStudyEdit',
                label: 'Edit Case Study',
                icon: 'fa-solid fa-diagram-project',
                iconClass: 'text-emerald-400',
                onClick: () => handleEdit(targetProj, 5)
              },
              {
                id: 'viewCaseStudy',
                label: 'Open Case Study Page',
                icon: 'fa-solid fa-arrow-up-right-from-square',
                iconClass: 'text-sky-400',
                onClick: () => {
                  window.open(`/projects/${targetProj.slug || targetProj.id}`, '_blank', 'noopener,noreferrer');
                }
              },
              {
                id: 'duplicate',
                label: 'Duplicate Project',
                icon: 'fa-solid fa-copy',
                iconClass: 'text-sky-400',
                onClick: () => handleDuplicateProject(targetProj),
                dividerAfter: true
              },
              targetProj.status === 'trash'
                ? {
                    id: 'restoreFromTrash',
                    label: 'Restore from Trash',
                    icon: 'fa-solid fa-rotate-left',
                    iconClass: 'text-emerald-400',
                    onClick: () => handleRestore(targetProj)
                  }
                : {
                    id: 'toggleStatus',
                    label: targetIsLive ? 'Move to Draft' : 'Publish Live',
                    icon: targetIsLive ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye',
                    iconClass: targetIsLive ? 'text-slate-300' : 'text-emerald-400',
                    onClick: () =>
                      handleQuickUpdateProject(
                        targetProj,
                        { status: targetIsLive ? 'draft' : 'published' },
                        targetIsLive ? `"${targetProj.title}" moved to Draft.` : `"${targetProj.title}" is now Live!`
                      )
                  },
              {
                id: 'toggleFeatured',
                label: targetProj.featured ? 'Remove Featured' : 'Mark Featured',
                icon: 'fa-solid fa-star',
                iconClass: targetProj.featured ? 'text-amber-400' : 'text-slate-400',
                onClick: () =>
                  handleQuickUpdateProject(
                    targetProj,
                    { featured: !targetProj.featured },
                    targetProj.featured ? 'Removed from Featured.' : 'Marked as Featured Flagship!'
                  )
              },
              {
                id: 'copyLink',
                label: 'Copy Live Link',
                icon: 'fa-solid fa-link',
                iconClass: 'text-emerald-400',
                onClick: () => {
                  const link = targetProj.liveDemoUrl || `${window.location.origin}/projects/${targetProj.slug || ''}`;
                  navigator.clipboard?.writeText(link);
                  showToast('Project URL copied!', 'fa-link');
                },
                dividerAfter: true
              },
              {
                id: 'moveUp',
                label: 'Move Up',
                icon: 'fa-solid fa-arrow-up',
                iconClass: 'text-slate-300',
                disabled: targetFilteredIdx <= 0,
                onClick: () => handleMoveOrder(targetProj, -1)
              },
              {
                id: 'moveDown',
                label: 'Move Down',
                icon: 'fa-solid fa-arrow-down',
                iconClass: 'text-slate-300',
                disabled: targetFilteredIdx === -1 || targetFilteredIdx >= filteredProjects.length - 1,
                onClick: () => handleMoveOrder(targetProj, 1),
                dividerAfter: true
              },
              {
                id: 'delete',
                label: targetProj.status === 'trash' ? 'Delete Permanently' : 'Move to Trash',
                icon: 'fa-solid fa-trash-can',
                danger: true,
                onClick: () => handleDelete(targetProj)
              }
            ]}
          />
        );
      })()}
    </div>
  );
}

export default AdminProjects;
