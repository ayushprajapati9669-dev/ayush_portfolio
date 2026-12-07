import React, { useState, useMemo, useRef, useEffect } from 'react';
import gsap from 'gsap';
import { playTick } from '../../../utils/audio';
import { adminAiAssist } from '../../../services/api';
import AdminContextMenu, {
  computeContextMenuPosition,
  getButtonMenuCoordinates
} from './AdminContextMenu';
import { AdminPageHeaderEditor } from './AdminPageHeaderEditor';
import {
  DEFAULT_SKILLS_EYEBROW,
  DEFAULT_SKILLS_HEADING,
  DEFAULT_SKILLS_DESCRIPTION,
  resolveSkillsHeading
} from '../../../utils/editorialText';

// Curated Devicon database mapping popular technologies to Devicon classes
const DEVICON_DB = [
  { name: 'JavaScript', icon: 'devicon-javascript-plain' },
  { name: 'TypeScript', icon: 'devicon-typescript-plain' },
  { name: 'React', icon: 'devicon-react-original' },
  { name: 'Next.js', icon: 'devicon-nextjs-original' },
  { name: 'Vue.js', icon: 'devicon-vuejs-plain' },
  { name: 'Angular', icon: 'devicon-angularjs-plain' },
  { name: 'HTML5', icon: 'devicon-html5-plain' },
  { name: 'HTML', icon: 'devicon-html5-plain' },
  { name: 'CSS3', icon: 'devicon-css3-plain' },
  { name: 'CSS', icon: 'devicon-css3-plain' },
  { name: 'Tailwind CSS', icon: 'devicon-tailwindcss-original' },
  { name: 'Bootstrap', icon: 'devicon-bootstrap-plain' },
  { name: 'Node.js', icon: 'devicon-nodejs-plain' },
  { name: 'Express', icon: 'devicon-express-original' },
  { name: 'Express.js', icon: 'devicon-express-original' },
  { name: 'Python', icon: 'devicon-python-plain' },
  { name: 'Django', icon: 'devicon-django-plain' },
  { name: 'Flask', icon: 'devicon-flask-original' },
  { name: 'Java', icon: 'devicon-java-plain' },
  { name: 'Spring', icon: 'devicon-spring-plain' },
  { name: 'C', icon: 'devicon-c-plain' },
  { name: 'C++', icon: 'devicon-cplusplus-plain' },
  { name: 'C#', icon: 'devicon-csharp-plain' },
  { name: 'Go', icon: 'devicon-go-original-wordmark' },
  { name: 'Rust', icon: 'devicon-rust-plain' },
  { name: 'PHP', icon: 'devicon-php-plain' },
  { name: 'MongoDB', icon: 'devicon-mongodb-plain' },
  { name: 'MySQL', icon: 'devicon-mysql-plain' },
  { name: 'PostgreSQL', icon: 'devicon-postgresql-plain' },
  { name: 'Redis', icon: 'devicon-redis-plain' },
  { name: 'SQLite', icon: 'devicon-sqlite-plain' },
  { name: 'Docker', icon: 'devicon-docker-plain' },
  { name: 'Kubernetes', icon: 'devicon-kubernetes-plain' },
  { name: 'Amazon Web Services', icon: 'devicon-amazonwebservices-original' },
  { name: 'AWS', icon: 'devicon-amazonwebservices-original' },
  { name: 'Google Cloud', icon: 'devicon-googlecloud-plain' },
  { name: 'Azure', icon: 'devicon-azure-plain' },
  { name: 'Git', icon: 'devicon-git-plain' },
  { name: 'GitHub', icon: 'devicon-github-original' },
  { name: 'Linux', icon: 'devicon-linux-plain' },
  { name: 'Ubuntu', icon: 'devicon-ubuntu-plain' },
  { name: 'Figma', icon: 'devicon-figma-plain' },
  { name: 'Postman', icon: 'devicon-postman-plain' },
  { name: 'GraphQL', icon: 'devicon-graphql-plain' },
  { name: 'Redux', icon: 'devicon-redux-original' },
  { name: 'Vite', icon: 'devicon-vitejs-plain' },
  { name: 'Vite JS', icon: 'devicon-vitejs-plain' },
  { name: 'Firebase', icon: 'devicon-firebase-plain' },
  { name: 'Supabase', icon: 'devicon-supabase-plain' },
  { name: 'SASS', icon: 'devicon-sass-original' },
  { name: 'Jest', icon: 'devicon-jest-plain' },
  { name: 'Webpack', icon: 'devicon-webpack-plain' },
  { name: 'VS Code', icon: 'devicon-vscode-plain' },
  { name: 'PostCSS', icon: 'devicon-postcss-plain' }
];

// Helper to look up Devicon by skill name or logoKey
function lookupDevicon(name, logoKey = '') {
  const cleanName = (name || '').toLowerCase().trim();
  const cleanKey = (logoKey || '').toLowerCase().trim();

  const exact = DEVICON_DB.find(
    (d) => d.name.toLowerCase() === cleanName || d.name.toLowerCase() === cleanKey
  );
  if (exact) return exact.icon;

  const partial = DEVICON_DB.find(
    (d) =>
      cleanName.includes(d.name.toLowerCase()) ||
      d.name.toLowerCase().includes(cleanName) ||
      (cleanKey && d.name.toLowerCase().includes(cleanKey))
  );
  return partial ? partial.icon : null;
}

// Curated colors for categories (cyan, blue, purple, amber, emerald, pink, teal, indigo)
const CATEGORY_COLORS = [
  '#00D4FF', // Cyan Glow
  '#3B82F6', // Blue
  '#A855F7', // Purple
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EC4899', // Pink
  '#D4AF37', // Deep Cyan
  '#6366F1'  // Indigo
];

function getDefaultColorForIndex(idx) {
  return CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
}

export function AdminSkills({
  appState,
  updateAppState,
  session,
  showToast,
  isCategoryModalOpen = false,
  setIsCategoryModalOpen = () => {}
}) {
  // 1. Categories & Skills extraction from appState
  const rawCategories = appState.skills || [];

  const categories = useMemo(() => {
    return rawCategories.map((cat, idx) => ({
      id: cat.id || `cat-${idx}`,
      name: cat.category || cat.categoryName || cat.name || `Category ${idx + 1}`,
      color: cat.color || getDefaultColorForIndex(idx),
      tabIcon: cat.tabIcon || 'code',
      description: cat.description || '',
      displayOrder: typeof cat.displayOrder === 'number' ? cat.displayOrder : idx + 1,
      items: (cat.items || []).map((item, itemIdx) => ({
        id: item.id || `skill-${cat.id}-${itemIdx}-${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        name: item.name || '',
        logoKey: item.logoKey || item.name.toLowerCase(),
        icon: item.icon || lookupDevicon(item.name, item.logoKey),
        category: cat.id || `cat-${idx}`,
        isVisible: item.isVisible !== false,
        createdAt: item.createdAt || (Date.now() - (itemIdx * 5000))
      }))
    }));
  }, [rawCategories]);

  // Flattened skills list
  const allSkills = useMemo(() => {
    return categories.flatMap((cat) =>
      cat.items.map((item) => ({
        ...item,
        categoryName: cat.name,
        categoryColor: cat.color
      }))
    );
  }, [categories]);

  // UI state
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('custom'); // custom, az, za, newest
  const [selectedSkills, setSelectedSkills] = useState(new Set());
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  // Form state
  const [skillNameInput, setSkillNameInput] = useState('');
  const [selectedFormCategory, setSelectedFormCategory] = useState('');
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [duplicateError, setDuplicateError] = useState('');

  // Category Modal state (managed locally with fallback to prop)
  const [localCategoryModal, setLocalCategoryModal] = useState(false);
  const isCatModalVisible = isCategoryModalOpen || localCategoryModal;
  const setCatModalVisible = (val) => {
    setLocalCategoryModal(val);
    if (setIsCategoryModalOpen) setIsCategoryModalOpen(val);
  };

  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#00D4FF');

  // Drag & drop state for reordering
  const [draggedSkillId, setDraggedSkillId] = useState(null);
  const [dragOverSkillId, setDragOverSkillId] = useState(null);

  // Inline editing & context menu state (skills + categories)
  const [inlineSkillId, setInlineSkillId] = useState(null);
  const [inlineSkillForm, setInlineSkillForm] = useState({ name: '', categoryId: '', isVisible: true });
  const [inlineSkillError, setInlineSkillError] = useState('');
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, skillId: null });

  const [inlineCatId, setInlineCatId] = useState(null);
  const [inlineCatForm, setInlineCatForm] = useState({ name: '', color: '#00D4FF' });
  const [inlineCatError, setInlineCatError] = useState('');

  // Refs
  const skillsListRef = useRef(null);
  const suggestionsBoxRef = useRef(null);
  const nameInputRef = useRef(null);

  // Set default selected form category
  useEffect(() => {
    if (!selectedFormCategory && categories.length > 0) {
      setSelectedFormCategory(categories[0].id);
    }
  }, [categories, selectedFormCategory]);

  // Simulate smooth skeleton on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoadingInitial(false);
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  // GSAP animation when category or sort changes
  useEffect(() => {
    if (!skillsListRef.current) return;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    gsap.fromTo(
      skillsListRef.current.querySelectorAll('.skill-row-item'),
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.25, stagger: 0.03, ease: 'power2.out' }
    );
  }, [activeCategory, sortOrder, searchQuery]);

  // 3D Card Hover Physics for top stat cards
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
      duration: 0.8,
      ease: 'elastic.out(1, 0.3)'
    });
  };

  // Close suggestions on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        suggestionsBoxRef.current &&
        !suggestionsBoxRef.current.contains(e.target) &&
        nameInputRef.current &&
        !nameInputRef.current.contains(e.target)
      ) {
        setIsSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Close inline editors on Escape
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        if (inlineSkillId) {
          setInlineSkillId(null);
          setInlineSkillError('');
        } else if (inlineCatId) {
          setInlineCatId(null);
          setInlineCatError('');
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [inlineSkillId, inlineCatId]);

  // Filter and sort skills
  const filteredSkills = useMemo(() => {
    let list = allSkills.filter((skill) => {
      const matchCat = activeCategory === 'all' || skill.category === activeCategory;
      const matchSearch =
        !searchQuery.trim() ||
        skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        skill.categoryName.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });

    if (sortOrder === 'az') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortOrder === 'za') {
      list.sort((a, b) => b.name.localeCompare(a.name));
    } else if (sortOrder === 'newest') {
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    // 'custom' maintains category list order

    return list;
  }, [allSkills, activeCategory, searchQuery, sortOrder]);

  // Suggestions for auto-complete
  const matchingSuggestions = useMemo(() => {
    if (!skillNameInput.trim()) return [];
    const query = skillNameInput.toLowerCase().trim();
    return DEVICON_DB.filter((d) => d.name.toLowerCase().includes(query)).slice(0, 6);
  }, [skillNameInput]);

  // Live preview matching
  const livePreviewIcon = useMemo(() => {
    if (!skillNameInput.trim()) return null;
    return lookupDevicon(skillNameInput);
  }, [skillNameInput]);

  // Current category for live preview
  const previewCategory = useMemo(() => {
    const cat = categories.find((c) => c.id === selectedFormCategory);
    return cat || { name: 'Category', color: '#00D4FF' };
  }, [categories, selectedFormCategory]);

  // AI Skill Sync & Gaps State
  const [aiGapResult, setAiGapResult] = useState(null);
  const [isScanningAiGaps, setIsScanningAiGaps] = useState(false);

  const handleScanSkillGaps = async () => {
    if (isScanningAiGaps) return;
    playTick();
    setIsScanningAiGaps(true);
    try {
      const res = await adminAiAssist('skills_assist', {});
      setAiGapResult(res);
      showToast(
        res?.recommendations?.length > 0
          ? `Found ${res.recommendations.length} project/certificate tech stack item(s) missing from Skills.`
          : 'Your Skills section already aligns with all Projects & Certificates!',
        res?.recommendations?.length > 0 ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err.message || 'Unable to scan portfolio skill gaps right now.', 'error');
    } finally {
      setIsScanningAiGaps(false);
    }
  };

  const handleQuickAddRecommendedSkill = async (rec) => {
    const clean = String(rec?.name || '').trim();
    if (!clean) return;
    if (allSkills.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      showToast(`"${clean}" is already listed in Skills.`, 'info');
      return;
    }
    playTick();
    const detectedIcon = lookupDevicon(clean);
    const newSkillItem = {
      id: 'skill_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: clean,
      logoKey: clean.toLowerCase().replace(/[^a-z0-9]/g, ''),
      icon: detectedIcon,
      isVisible: true,
      createdAt: Date.now()
    };

    const preferredCatName = String(rec?.suggestedCategory || '').trim().toLowerCase();
    let targetCat = categories.find((c) => c.name.toLowerCase() === preferredCatName) || categories[0];

    let updated;
    if (targetCat) {
      updated = categories.map((cat) =>
        cat.id === targetCat.id ? { ...cat, items: [newSkillItem, ...cat.items] } : cat
      );
    } else {
      const newCat = {
        id: 'cat_' + Date.now(),
        name: rec?.suggestedCategory || 'General',
        color: '#00D4FF',
        tabIcon: 'code',
        description: '',
        displayOrder: 1,
        items: [newSkillItem]
      };
      updated = [newCat];
    }

    const res = await syncCategories(updated);
    if (res?.ok) {
      setAiGapResult((prev) =>
        prev
          ? {
              ...prev,
              recommendations: (prev.recommendations || []).filter(
                (item) => item.name.toLowerCase() !== clean.toLowerCase()
              )
            }
          : prev
      );
      showToast(`Added "${clean}" to ${targetCat?.name || rec?.suggestedCategory || 'Skills'}!`, 'success');
    }
  };

  // Helper to commit state changes back to appState.skills
  const syncCategories = async (updatedCategories) => {
    return await updateAppState(
      (prev) => ({
        ...prev,
        skills: updatedCategories.map((cat) => ({
          id: cat.id,
          category: cat.name,
          categoryName: cat.name,
          color: cat.color,
          tabIcon: cat.tabIcon || 'code',
          description: cat.description || '',
          displayOrder: cat.displayOrder,
          items: cat.items.map((item) => ({
            id: item.id,
            name: item.name,
            logoKey: item.logoKey || item.name.toLowerCase().replace(/[^a-z0-9]/g, ''),
            icon: item.icon || lookupDevicon(item.name, item.logoKey),
            isVisible: item.isVisible !== false,
            createdAt: item.createdAt || Date.now()
          }))
        }))
      }),
      session?.csrfToken || session?.token
    );
  };

  // Inline Skill Editing & Context Menu Handlers
  const handleStartInlineSkill = (skill) => {
    playTick();
    setInlineSkillId(skill.id);
    setInlineSkillForm({
      name: skill.name || '',
      categoryId: skill.category || categories[0]?.id || '',
      isVisible: skill.isVisible !== false
    });
    setInlineSkillError('');
    setContextMenu((prev) => ({ ...prev, visible: false }));
  };

  const handleCancelInlineSkill = () => {
    setInlineSkillId(null);
    setInlineSkillError('');
  };

  const handleSaveInlineSkill = async (origSkill, e) => {
    if (e) e.preventDefault();
    const trimmedName = inlineSkillForm.name.trim();
    if (!trimmedName) {
      setInlineSkillError('Skill name cannot be empty.');
      return;
    }

    const dup = allSkills.some(
      (s) => s.id !== origSkill.id && s.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (dup) {
      setInlineSkillError(`"${trimmedName}" already exists in your stack.`);
      return;
    }

    const targetCatId = inlineSkillForm.categoryId || origSkill.category;
    const newLogoKey = trimmedName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const resolvedIcon =
      trimmedName.toLowerCase() === origSkill.name.toLowerCase() && origSkill.icon
        ? origSkill.icon
        : lookupDevicon(trimmedName, newLogoKey);

    const updatedItem = {
      id: origSkill.id,
      name: trimmedName,
      logoKey: newLogoKey,
      icon: resolvedIcon,
      isVisible: inlineSkillForm.isVisible,
      createdAt: origSkill.createdAt || Date.now()
    };

    const updatedCategories =
      targetCatId === origSkill.category
        ? categories.map((cat) =>
            cat.id === origSkill.category
              ? {
                  ...cat,
                  items: cat.items.map((item) => (item.id === origSkill.id ? updatedItem : item))
                }
              : cat
          )
        : categories.map((cat) => {
            if (cat.id === origSkill.category) {
              return { ...cat, items: cat.items.filter((item) => item.id !== origSkill.id) };
            }
            if (cat.id === targetCatId) {
              return { ...cat, items: [...cat.items, updatedItem] };
            }
            return cat;
          });

    playTick();
    const res = await syncCategories(updatedCategories);
    if (res?.ok) {
      setInlineSkillId(null);
      setInlineSkillError('');
      if (showToast) showToast(`Updated "${trimmedName}"`, 'fa-check');
    }
  };

  const handleDuplicateSkill = async (origSkill) => {
    const baseName = origSkill.name.trim();
    let copyName = `${baseName} Copy`;
    let suffix = 2;
    while (allSkills.some((s) => s.name.toLowerCase() === copyName.toLowerCase())) {
      copyName = `${baseName} (${suffix})`;
      suffix += 1;
    }
    const newLogoKey = copyName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const clonedItem = {
      id: `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      logoKey: newLogoKey,
      icon: origSkill.icon || lookupDevicon(copyName, newLogoKey),
      isVisible: origSkill.isVisible !== false,
      createdAt: Date.now()
    };

    const updatedCategories = categories.map((cat) => {
      if (cat.id !== origSkill.category) return cat;
      const idx = cat.items.findIndex((i) => i.id === origSkill.id);
      const nextItems = [...cat.items];
      nextItems.splice(idx >= 0 ? idx + 1 : nextItems.length, 0, clonedItem);
      return { ...cat, items: nextItems };
    });

    playTick();
    const res = await syncCategories(updatedCategories);
    if (res?.ok && showToast) showToast(`Duplicated "${origSkill.name}"`, 'fa-copy');
  };

  const handleStartInlineCategory = (cat) => {
    playTick();
    setInlineCatId(cat.id);
    setInlineCatForm({ name: cat.name || '', color: cat.color || '#00D4FF' });
    setInlineCatError('');
  };

  const handleCancelInlineCategory = () => {
    setInlineCatId(null);
    setInlineCatError('');
  };

  const handleSaveInlineCategory = async (catId, e) => {
    if (e) e.preventDefault();
    const trimmedName = inlineCatForm.name.trim();
    if (!trimmedName) {
      setInlineCatError('Category name cannot be empty.');
      return;
    }
    const dupCat = categories.some(
      (c) => c.id !== catId && c.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupCat) {
      setInlineCatError(`Category "${trimmedName}" already exists.`);
      return;
    }

    const updatedCategories = categories.map((cat) =>
      cat.id === catId ? { ...cat, name: trimmedName, color: inlineCatForm.color } : cat
    );
    playTick();
    const res = await syncCategories(updatedCategories);
    if (res?.ok) {
      setInlineCatId(null);
      setInlineCatError('');
      if (showToast) showToast(`Category updated to "${trimmedName}"`, 'fa-check');
    }
  };

  const openSkillContextMenu = (e, skillId, fromButton = false) => {
    e.preventDefault();
    e.stopPropagation();
    playTick();
    const coords = fromButton
      ? getButtonMenuCoordinates(e)
      : computeContextMenuPosition(e.clientX, e.clientY);
    setContextMenu({
      visible: true,
      x: coords.x,
      y: coords.y,
      skillId
    });
  };

  // --- ACTIONS ---

  // Handle skill input changes
  const handleNameInputChange = (val) => {
    setSkillNameInput(val);
    const isDup = allSkills.some(
      (s) => s.name.toLowerCase().trim() === val.toLowerCase().trim()
    );
    if (isDup) {
      setDuplicateError('This skill already exists in your portfolio.');
    } else {
      setDuplicateError('');
    }
    setIsSuggestionsOpen(Boolean(val.trim() && !isDup));
  };

  // Select a suggestion
  const handleSelectSuggestion = (suggestion) => {
    playTick();
    setSkillNameInput(suggestion.name);
    setDuplicateError('');
    setIsSuggestionsOpen(false);
  };

  // Add new skill
  const handleAddSkill = async (e) => {
    e.preventDefault();
    const clean = skillNameInput.trim();
    if (!clean) return;

    if (categories.length === 0) {
      showToast('Please create a category first.', 'fa-triangle-exclamation');
      setCatModalVisible(true);
      return;
    }

    if (allSkills.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setDuplicateError('This skill already exists in your portfolio.');
      showToast(`"${clean}" already exists.`, 'fa-triangle-exclamation');
      return;
    }

    playTick();
    setIsAdding(true);

    try {
      const detectedIcon = lookupDevicon(clean);
      const newSkillItem = {
        id: 'skill_' + Date.now(),
        name: clean,
        logoKey: clean.toLowerCase().replace(/[^a-z0-9]/g, ''),
        icon: detectedIcon,
        isVisible: true,
        createdAt: Date.now()
      };

      const targetCatId = selectedFormCategory || categories[0].id;
      const updated = categories.map((cat) => {
        if (cat.id === targetCatId) {
          return {
            ...cat,
            items: [newSkillItem, ...cat.items]
          };
        }
        return cat;
      });

      const res = await syncCategories(updated);
      if (res?.ok) {
        setSkillNameInput('');
        setDuplicateError('');
        showToast(`Added "${clean}" to ${previewCategory.name}!`, 'fa-circle-check');
      }
    } finally {
      setIsAdding(false);
    }
  };

  // Toggle Visibility switch
  const handleToggleVisibility = async (skillId) => {
    playTick();
    const updated = categories.map((cat) => ({
      ...cat,
      items: cat.items.map((item) =>
        item.id === skillId ? { ...item, isVisible: !item.isVisible } : item
      )
    }));
    await syncCategories(updated);
  };

  // Delete Skill
  const handleDeleteSkill = async (skill) => {
    playTick();
    const updated = categories.map((cat) =>
      cat.id === skill.category
        ? { ...cat, items: cat.items.filter((item) => item.id !== skill.id) }
        : cat
    );

    const res = await syncCategories(updated);
    if (res?.ok) {
      setSelectedSkills((prev) => {
        const next = new Set(prev);
        next.delete(skill.id);
        return next;
      });
      showToast(`Removed "${skill.name}".`, 'fa-trash-can');
    }
  };

  // Checkbox multi-select
  const handleToggleSelect = (skillId) => {
    playTick();
    setSelectedSkills((prev) => {
      const next = new Set(prev);
      if (next.has(skillId)) next.delete(skillId);
      else next.add(skillId);
      return next;
    });
  };

  // Toggle select all visible filtered skills
  const handleSelectAllVisible = () => {
    playTick();
    if (selectedSkills.size === filteredSkills.length && filteredSkills.length > 0) {
      setSelectedSkills(new Set());
    } else {
      setSelectedSkills(new Set(filteredSkills.map((s) => s.id)));
    }
  };

  // Bulk Delete Selected
  const handleBulkDelete = async () => {
    if (selectedSkills.size === 0) return;
    playTick();
    const count = selectedSkills.size;

    const updated = categories.map((cat) => ({
      ...cat,
      items: cat.items.filter((item) => !selectedSkills.has(item.id))
    }));

    const res = await syncCategories(updated);
    if (res?.ok) {
      setSelectedSkills(new Set());
      showToast(`Deleted ${count} selected skill(s).`, 'fa-trash-can');
    }
  };

  // Drag and drop reordering handlers
  const handleDragStart = (e, skillId) => {
    if (sortOrder !== 'custom') {
      e.preventDefault();
      showToast('Switch to "Custom Order" to drag and reorder skills.', 'fa-info-circle');
      return;
    }
    setDraggedSkillId(skillId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', skillId);
  };

  const handleDragOver = (e, skillId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSkillId !== skillId) {
      setDragOverSkillId(skillId);
    }
  };

  const handleDrop = async (e, targetSkillId) => {
    e.preventDefault();
    if (!draggedSkillId || draggedSkillId === targetSkillId) {
      setDraggedSkillId(null);
      setDragOverSkillId(null);
      return;
    }

    playTick();
    const sourceSkill = allSkills.find((s) => s.id === draggedSkillId);
    const targetSkill = allSkills.find((s) => s.id === targetSkillId);

    if (!sourceSkill || !targetSkill) {
      setDraggedSkillId(null);
      setDragOverSkillId(null);
      return;
    }

    // Reorder inside the same category or across categories
    const updated = categories.map((cat) => {
      let items = [...cat.items];
      const hasSource = items.some((i) => i.id === sourceSkill.id);
      const hasTarget = items.some((i) => i.id === targetSkill.id);

      if (hasSource && hasTarget) {
        // Same category reorder
        const srcIdx = items.findIndex((i) => i.id === sourceSkill.id);
        const tgtIdx = items.findIndex((i) => i.id === targetSkill.id);
        const [moved] = items.splice(srcIdx, 1);
        items.splice(tgtIdx, 0, moved);
        return { ...cat, items };
      }

      if (hasSource) {
        return { ...cat, items: items.filter((i) => i.id !== sourceSkill.id) };
      }

      if (hasTarget) {
        const tgtIdx = items.findIndex((i) => i.id === targetSkill.id);
        items.splice(tgtIdx, 0, { ...sourceSkill, category: cat.id });
        return { ...cat, items };
      }

      return cat;
    });

    const res = await syncCategories(updated);
    setDraggedSkillId(null);
    setDragOverSkillId(null);
    if (res?.ok) showToast(`Reordered "${sourceSkill.name}".`, 'fa-arrows-up-down');
  };

  // --- CATEGORY MODAL LOGIC ---

  const handleCreateCategory = async (e) => {
    e?.preventDefault();
    const cleanName = newCatName.trim();
    if (!cleanName) {
      showToast('Category name cannot be empty.', 'fa-triangle-exclamation');
      return;
    }

    if (categories.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      showToast('Category already exists!', 'fa-triangle-exclamation');
      return;
    }

    playTick();
    const newCatId = 'cat_' + Date.now();
    const newCategory = {
      id: newCatId,
      name: cleanName,
      color: newCatColor,
      tabIcon: 'code',
      description: '',
      displayOrder: categories.length + 1,
      items: []
    };

    const updated = [...categories, newCategory];
    const res = await syncCategories(updated);
    if (res?.ok) {
      setNewCatName('');
      setSelectedFormCategory(newCatId);
      showToast(`Created category "${cleanName}"!`, 'fa-folder-plus');
    }
  };

  const handleDeleteCategory = async (catId, catName, skillCount) => {
    playTick();
    if (skillCount > 0) {
      showToast(
        `Cannot delete "${catName}" because it contains ${skillCount} skills. Remove or move skills first.`,
        'fa-triangle-exclamation'
      );
      return;
    }

    const updated = categories.filter((c) => c.id !== catId);
    const res = await syncCategories(updated);
    if (res?.ok) {
      if (activeCategory === catId) {
        setActiveCategory('all');
      }
      if (selectedFormCategory === catId) {
        setSelectedFormCategory(updated[0]?.id || '');
      }
      showToast(`Category "${catName}" removed.`, 'fa-check-circle');
    }
  };

  const totalActiveCount = allSkills.filter((s) => s.isVisible).length;
  const totalHiddenCount = allSkills.length - totalActiveCount;

  return (
    <div className="space-y-8 w-full max-w-full min-w-0">
      {/* ========================================================
          0. TOP ACTION BANNER (Matching Projects & Certificates)
         ======================================================== */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Skills &amp; Tech Stack</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Organize your technical skills, categories, display order, and visibility.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleScanSkillGaps}
            disabled={isScanningAiGaps}
            className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2 font-mono text-xs font-semibold text-amber-300 hover:bg-amber-500/20 hover:border-amber-400/60 transition-all inline-flex items-center gap-2 disabled:opacity-50"
            title="Compare Project & Certificate tech stacks against your Skills list"
          >
            <i className={`fa-solid ${isScanningAiGaps ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
            <span>{isScanningAiGaps ? 'Scanning...' : 'AI Skill Sync'}</span>
          </button>
          <a
            href="/skills"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 font-mono text-xs font-semibold text-slate-300 hover:border-white/30 hover:text-white transition-all inline-flex items-center gap-2"
            title="Preview live public skills page"
          >
            <i className="fa-solid fa-arrow-up-right-from-square text-yellow-400" />
            <span>Preview Live</span>
          </a>
          <button
            type="button"
            onClick={() => {
              playTick();
              setCatModalVisible(true);
            }}
            className="btn-create-project"
          >
            <i className="fa-solid fa-tags" />
            <span>Manage Categories ({categories.length})</span>
          </button>
        </div>
      </div>

      {/* ========================================================
          1. TOP 4 METRICS DASHBOARD (Overview Aesthetic)
         ======================================================== */}
      <div className="stats-grid">
        {/* Card 1: Total Skills */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Total Skills</div>
            <div className="stat-icon icon-cyan">
              <i className="fa-solid fa-code" />
            </div>
          </div>
          <div>
            <div className="stat-value cyan">{allSkills.length}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-layer-group text-yellow-400" />
              <span>{categories.length} Categories</span>
            </div>
          </div>
        </div>

        {/* Card 2: Active on Portfolio */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Active Stack</div>
            <div className="stat-icon icon-green">
              <i className="fa-solid fa-circle-check" />
            </div>
          </div>
          <div>
            <div className="stat-value green">{totalActiveCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-eye text-emerald-400" />
              <span>Visible on Site</span>
            </div>
          </div>
        </div>

        {/* Card 3: Categories */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Categories</div>
            <div className="stat-icon icon-purple">
              <i className="fa-solid fa-tags" />
            </div>
          </div>
          <div>
            <div className="stat-value purple">{categories.length}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-folder-tree text-purple-400" />
              <span>Domain Groups</span>
            </div>
          </div>
        </div>

        {/* Card 4: Hidden Stack */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">Hidden / Draft</div>
            <div className="stat-icon icon-orange">
              <i className="fa-solid fa-eye-slash" />
            </div>
          </div>
          <div>
            <div className="stat-value orange">{totalHiddenCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-toggle-off text-amber-400" />
              <span>Unpublished</span>
            </div>
          </div>
        </div>
      </div>

      {/* AI Skill Gap & Sync Panel (shown on demand) */}
      {aiGapResult && (
        <div className="rounded-2xl border border-amber-400/30 bg-[#0b1120]/90 p-5 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center text-xs">
                <i className="fa-solid fa-wand-magic-sparkles" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  Project &amp; Certificate Tech Sync
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                    {aiGapResult.source === 'gemini' ? 'Gemini AI' : 'Context Diff'}
                  </span>
                </h3>
                <p className="text-xs text-slate-400">{aiGapResult.summary}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAiGapResult(null)}
              className="text-xs font-mono text-slate-400 hover:text-white px-2.5 py-1 rounded-lg border border-white/10 hover:bg-white/5 transition"
            >
              Close
            </button>
          </div>

          {Array.isArray(aiGapResult.recommendations) && aiGapResult.recommendations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {aiGapResult.recommendations.map((rec, idx) => (
                <div
                  key={`${rec.name}-${idx}`}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-black/40 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{rec.name}</div>
                    <div className="text-[10px] font-mono text-amber-300/90 truncate">
                      {rec.suggestedCategory || 'Skills'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate" title={rec.note || rec.origin}>
                      {rec.origin || rec.note}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickAddRecommendedSkill(rec)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black font-mono text-[10px] font-bold transition"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-emerald-300 font-mono">
              All published project and certificate technologies are already represented in your Skills section.
            </p>
          )}
        </div>
      )}

      {/* Section Header Customizer */}
      <AdminPageHeaderEditor
        title="Skills Page Header"
        subtitle="Customize the eyebrow label, editorial heading, and intro paragraph displayed on the public Skills page."
        accent="cyan"
        eyebrowKey="homeSkillsEyebrow"
        headingKey="homeSkillsHeading"
        descriptionKey="skillsDescription"
        defaultEyebrow={DEFAULT_SKILLS_EYEBROW}
        defaultHeading={DEFAULT_SKILLS_HEADING}
        defaultDescription={DEFAULT_SKILLS_DESCRIPTION}
        resolveEyebrow={(raw) =>
          typeof raw === 'string' && raw.trim() ? raw.trim().replace(/^03\b/, '02') : DEFAULT_SKILLS_EYEBROW
        }
        resolveHeading={resolveSkillsHeading}
        previewPath="/skills"
        appState={appState}
        updateAppState={updateAppState}
        session={session}
        showToast={showToast}
      />

      {/* ========================================================
          2. UNIFIED CONTROLS TOOLBAR (Matching Image 3)
         ======================================================== */}
      <div className="flex flex-wrap md:flex-nowrap items-center rounded-2xl border border-white/10 bg-[#070b12]/60 px-3 py-1.5 w-full gap-2">
        {/* Search Input */}
        <div className="flex-1 min-w-[220px] relative flex items-center">
          <i className="fa-solid fa-magnifying-glass text-yellow-400 text-xs pl-1 pr-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter skills by name or category..."
            className="w-full bg-transparent border-0 outline-none text-xs text-white placeholder-slate-500 font-sans py-2"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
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

        {/* Divider */}
        <div className="hidden md:block h-6 w-px bg-white/10" />

        {/* Category Dropdown */}
        <div className="admin-select-wrapper relative flex items-center min-w-[170px]">
          <i className="fa-solid fa-layer-group text-yellow-400 text-xs absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
          <select
            value={activeCategory}
            onChange={(e) => {
              playTick();
              setActiveCategory(e.target.value);
            }}
            className="admin-select-field has-icon-left appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
            title="Filter by Skill Category"
          >
            <option value="all" className="bg-[#0b101b] text-white">
              All Skills ({allSkills.length})
            </option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id} className="bg-[#0b101b] text-white">
                {cat.name} ({cat.items.length})
              </option>
            ))}
          </select>
          <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
        </div>

        {/* Divider */}
        <div className="hidden md:block h-6 w-px bg-white/10" />

        {/* Sort Controls */}
        <div className="admin-select-wrapper relative flex items-center min-w-[210px]">
          <i className="fa-solid fa-arrow-down-up-across-line text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
          <select
            value={sortOrder}
            onChange={(e) => {
              playTick();
              setSortOrder(e.target.value);
            }}
            className="admin-select-field has-icon-left appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all"
            title="Sort Order"
          >
            <option value="custom" className="bg-[#0b101b] text-white">Custom Order (Drag & Drop)</option>
            <option value="az" className="bg-[#0b101b] text-white">Alphabetical (A-Z)</option>
            <option value="za" className="bg-[#0b101b] text-white">Alphabetical (Z-A)</option>
            <option value="newest" className="bg-[#0b101b] text-white">Newest First</option>
          </select>
          <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
        </div>

        {/* New Category Button */}
        <button
          type="button"
          onClick={() => {
            playTick();
            setCatModalVisible(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 px-4 py-2 font-mono text-xs font-bold text-slate-950 transition-all shadow-md shadow-cyan-400/20 cursor-pointer whitespace-nowrap ml-auto"
          title="Create new skill category"
        >
          <i className="fa-solid fa-plus text-xs" />
          <span>New Category</span>
        </button>
      </div>

      {/* ========================================================
          3. MAIN GRID (Left: Add Skill Form, Right: Current Skills)
         ======================================================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start w-full max-w-full min-w-0">
        {/* LEFT COLUMN: Add New Skill Card */}
        <div className="lg:col-span-5 glass-card-admin rounded-3xl border border-white/10 p-5 sm:p-6 space-y-5 relative lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <i className="fa-solid fa-plus-circle text-yellow-400" />
              <span>Add New Skill</span>
            </h3>
            <span className="font-mono text-[10px] text-yellow-400">
              Auto-detects Devicon
            </span>
          </div>

          <form onSubmit={handleAddSkill} className="space-y-4">
            {/* Skill Name Input with Auto-Suggestion */}
            <div className="space-y-1.5 relative">
              <label className="block font-mono text-xs font-semibold text-slate-300">
                Skill Name <span className="text-yellow-400">*</span>
              </label>
              <input
                ref={nameInputRef}
                type="text"
                value={skillNameInput}
                onChange={(e) => handleNameInputChange(e.target.value)}
                onFocus={() => {
                  if (skillNameInput.trim() && !duplicateError) {
                    setIsSuggestionsOpen(true);
                  }
                }}
                placeholder="e.g. React, Docker, Python, MongoDB"
                autoComplete="off"
                required
                className={`w-full rounded-xl border bg-black/50 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition-all font-sans ${
                  duplicateError
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-white/15 focus:border-yellow-400'
                }`}
              />

              {/* Duplicate Error Message */}
              {duplicateError && (
                <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-red-400">
                  <i className="fa-solid fa-circle-exclamation" />
                  <span>{duplicateError}</span>
                </p>
              )}

              {/* Auto Suggestions Dropdown */}
              {isSuggestionsOpen && matchingSuggestions.length > 0 && (
                <div ref={suggestionsBoxRef} className="skills-suggestions-box">
                  <div className="px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500 border-b border-white/5">
                    Devicon Suggestions
                  </div>
                  {matchingSuggestions.map((m) => (
                    <div
                      key={m.name}
                      onClick={() => handleSelectSuggestion(m)}
                      className="skills-suggestion-item"
                    >
                      <i className={`${m.icon} colored text-lg`} />
                      <span className="font-medium">{m.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Target Category Select */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300 font-sans">
                Target Category
              </label>
              <div className="admin-select-wrapper w-full relative flex items-center">
                <select
                  value={selectedFormCategory}
                  onChange={(e) => setSelectedFormCategory(e.target.value)}
                  className="admin-select-field appearance-none bg-[#050a14] border border-white/10 rounded-xl pl-3 pr-8 py-2.5 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 outline-none cursor-pointer transition-all w-full font-sans"
                >
                  {categories.length === 0 ? (
                    <option value="" className="bg-[#0b101b] text-white">No categories available - click New Category</option>
                  ) : (
                    categories.map((cat) => (
                      <option key={cat.id} value={cat.id} className="bg-[#0b101b] text-white">
                        {cat.name}
                      </option>
                    ))
                  )}
                </select>
                <i className="admin-select-icon fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Live Preview Box */}
            <div
              className={`skills-live-preview ${!skillNameInput.trim() ? 'empty' : ''}`}
            >
              {skillNameInput.trim() ? (
                <>
                  <div className="skill-icon-box">
                    {typeof livePreviewIcon === 'string' &&
                    (livePreviewIcon.startsWith('http') || livePreviewIcon.startsWith('/') || livePreviewIcon.startsWith('data:')) ? (
                      <img src={livePreviewIcon} alt={skillNameInput} className="w-6 h-6 object-contain" />
                    ) : livePreviewIcon ? (
                      <i className={`${livePreviewIcon} colored`} />
                    ) : (
                      <span className="initials text-yellow-400">
                        {skillNameInput.substring(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-white truncate">
                      {skillNameInput}
                    </h4>
                    <p
                      className="font-mono text-[11px] uppercase tracking-wider font-semibold"
                      style={{ color: previewCategory.color }}
                    >
                      {previewCategory.name} Preview
                    </p>
                  </div>
                  <span className="rounded-full border border-yellow-400/30 bg-yellow-500/10 px-2 py-0.5 font-mono text-[10px] text-yellow-300">
                    Live Preview
                  </span>
                </>
              ) : (
                <span>Live Preview will appear here as you type</span>
              )}
            </div>

            {/* Add Skill Button */}
            <button
              type="submit"
              disabled={isAdding || Boolean(duplicateError) || !skillNameInput.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 to-indigo-500 px-5 py-3 font-mono text-xs font-bold text-black hover:opacity-95 transition-all shadow-md shadow-cyan-400/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isAdding ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin" />
                  <span>Adding Skill...</span>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-plus" />
                  <span>Add Skill to Portfolio</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* RIGHT COLUMN: Current Skills List */}
        <div className="admin-skills-list-panel lg:col-span-7 glass-card-admin rounded-3xl border border-white/10 p-5 sm:p-6 space-y-4 relative flex flex-col">
          <div className="admin-skills-list-header flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-white">Current Skills</h3>
              <span className="rounded-full border border-yellow-400/30 bg-yellow-500/10 px-2.5 py-0.5 font-mono text-[11px] text-yellow-400">
                {totalActiveCount} active
              </span>
            </div>
            
            <div className="flex items-center gap-2.5">
              {filteredSkills.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-yellow-500/10 hover:border-yellow-400/40 text-slate-300 hover:text-yellow-300 font-mono text-[11px] transition-all cursor-pointer"
                  title={selectedSkills.size === filteredSkills.length && filteredSkills.length > 0 ? "Deselect all visible skills" : "Select all visible skills"}
                >
                  <i className={`fa-solid ${selectedSkills.size === filteredSkills.length && filteredSkills.length > 0 ? 'fa-check-double text-yellow-400' : 'fa-list-check'}`} />
                  <span>{selectedSkills.size === filteredSkills.length && filteredSkills.length > 0 ? 'Deselect All' : 'Select All'}</span>
                </button>
              )}
              <span className="font-mono text-xs text-slate-400">
                Showing {filteredSkills.length} of {allSkills.length}
              </span>
            </div>
          </div>

          {/* Skeleton Shimmer Loading */}
          {isLoadingInitial ? (
            <div className="space-y-2">
              <div className="skill-skeleton-item" />
              <div className="skill-skeleton-item" />
              <div className="skill-skeleton-item" />
            </div>
          ) : filteredSkills.length === 0 ? (
            /* Empty State */
            <div className="py-12 text-center flex flex-col items-center justify-center space-y-3">
              <i className="fa-solid fa-box-open text-4xl text-slate-600" />
              <h3 className="text-base font-bold text-white">No skills found</h3>
              <p className="text-xs text-slate-400 max-w-sm">
                {searchQuery
                  ? `No skills match "${searchQuery}". Try a different search.`
                  : "You haven't added any skills to this category yet. Use the form on the left to add one."}
              </p>
            </div>
          ) : (
            /* Skills List with custom sleek scrollbar */
            <div
              ref={skillsListRef}
              className="space-y-2 max-h-[520px] overflow-y-auto pr-1.5 custom-admin-scrollbar min-h-[140px]"
            >
              {filteredSkills.map((skill) => {
                const isSelected = selectedSkills.has(skill.id);
                const isDragging = draggedSkillId === skill.id;
                const isDragOver = dragOverSkillId === skill.id;
                const isInlineEditing = inlineSkillId === skill.id;

                if (isInlineEditing) {
                  return (
                    <form
                      key={skill.id}
                      onSubmit={(e) => handleSaveInlineSkill(skill, e)}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      className="admin-inline-edit-box space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-amber-300 flex items-center gap-1.5">
                          <i className="fa-solid fa-pen-to-square" /> Inline Skill Edit
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={inlineSkillForm.isVisible}
                            onChange={(e) =>
                              setInlineSkillForm((f) => ({ ...f, isVisible: e.target.checked }))
                            }
                            className="accent-amber-400"
                          />
                          Visible
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                            Skill Name
                          </label>
                          <input
                            type="text"
                            value={inlineSkillForm.name}
                            onChange={(e) => {
                              setInlineSkillForm((f) => ({ ...f, name: e.target.value }));
                              setInlineSkillError('');
                            }}
                            autoFocus
                            className="admin-inline-input"
                            placeholder="Skill name..."
                          />
                        </div>
                        <div>
                          <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                            Category
                          </label>
                          <select
                            value={inlineSkillForm.categoryId}
                            onChange={(e) =>
                              setInlineSkillForm((f) => ({ ...f, categoryId: e.target.value }))
                            }
                            className="admin-inline-select"
                          >
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {inlineSkillError && (
                        <div className="text-[11px] text-rose-400 font-mono">{inlineSkillError}</div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleCancelInlineSkill}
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
                    </form>
                  );
                }

                return (
                  <div
                    key={skill.id}
                    draggable={sortOrder === 'custom'}
                    onDragStart={(e) => handleDragStart(e, skill.id)}
                    onDragOver={(e) => handleDragOver(e, skill.id)}
                    onDrop={(e) => handleDrop(e, skill.id)}
                    onDragEnd={() => {
                      setDraggedSkillId(null);
                      setDragOverSkillId(null);
                    }}
                    onContextMenu={(e) => openSkillContextMenu(e, skill.id)}
                    className={`skill-row-item ${isSelected ? 'selected' : ''} ${
                      isDragOver ? 'border-2 border-yellow-400 bg-yellow-500/20' : ''
                    } ${isDragging ? 'opacity-40 scale-95 border-dashed border-yellow-400' : ''}`}
                  >
                    {/* Drag Handle */}
                    <div
                      className="skill-drag-handle"
                      title={sortOrder === 'custom' ? 'Drag to reorder' : 'Switch to Custom Order to reorder'}
                    >
                      <i className="fa-solid fa-grip-vertical text-sm" />
                    </div>

                    {/* Custom Checkbox */}
                    <div
                      onClick={() => handleToggleSelect(skill.id)}
                      className="skill-custom-checkbox"
                      title={isSelected ? 'Deselect' : 'Select for bulk delete'}
                    >
                      <i className="fa-solid fa-check" />
                    </div>

                    {/* Skill Icon */}
                    <div className="skill-icon-box">
                      {typeof skill.icon === 'string' &&
                      (skill.icon.startsWith('http') || skill.icon.startsWith('/') || skill.icon.startsWith('data:')) ? (
                        <img src={skill.icon} alt={skill.name} className="w-5 h-5 object-contain" />
                      ) : skill.icon ? (
                        <i className={`${skill.icon} colored`} />
                      ) : (
                        <span className="initials text-yellow-400">
                          {skill.name.substring(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Skill Details (double-click to inline edit) */}
                    <div
                      className="ml-2.5 sm:ml-3 flex-1 min-w-0 cursor-pointer"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleStartInlineSkill(skill);
                      }}
                      title="Double-click to inline edit skill name & category"
                    >
                      <div className="text-sm font-semibold text-white truncate hover:text-amber-300 transition-colors">
                        {skill.name}
                      </div>
                      <div
                        className="font-mono text-[10px] uppercase tracking-wider font-semibold truncate"
                        style={{ color: skill.categoryColor }}
                      >
                        {skill.categoryName}
                      </div>
                    </div>

                    {/* Visibility Toggle Switch */}
                    <label className="skill-toggle-switch shrink-0 !mx-1.5 sm:!mx-2.5" title="Toggle visibility on public site">
                      <input
                        type="checkbox"
                        checked={skill.isVisible}
                        onChange={() => handleToggleVisibility(skill.id)}
                      />
                      <span className="skill-slider" />
                    </label>

                    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                      {/* Quick Inline Edit Button (desktop quick access; mobile via ⋮ menu) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartInlineSkill(skill);
                        }}
                        className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-lg transition-all"
                        title={`Inline edit "${skill.name}"`}
                      >
                        <i className="fa-solid fa-pen text-[11px]" />
                      </button>

                      {/* Quick Actions Context Menu Trigger */}
                      <button
                        type="button"
                        onClick={(e) => openSkillContextMenu(e, skill.id, true)}
                        className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-yellow-300 hover:bg-white/10 rounded-lg transition-all"
                        title={`More actions for "${skill.name}"`}
                        aria-label={`Actions for ${skill.name}`}
                      >
                        <i className="fa-solid fa-ellipsis-vertical text-xs" />
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        onClick={() => handleDeleteSkill(skill)}
                        className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                        title={`Delete "${skill.name}"`}
                      >
                        <i className="fa-solid fa-trash-can text-xs" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ========================================================
          4. FLOATING BULK ACTIONS BAR
         ======================================================== */}
      <div className={`skills-bulk-bar ${selectedSkills.size > 0 ? 'show' : ''}`}>
        <div className="font-mono text-xs font-bold text-white flex items-center gap-2">
          <i className="fa-solid fa-check-double text-yellow-400" />
          <span>{selectedSkills.size} skills selected</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleBulkDelete}
            className="inline-flex items-center gap-1.5 rounded-full bg-red-500 px-4 py-1.5 font-mono text-xs font-bold text-white shadow-md shadow-red-500/30 hover:bg-red-600 transition-all"
          >
            <i className="fa-solid fa-trash text-[10px]" />
            <span>Delete Selected</span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedSkills(new Set())}
            className="rounded-full border border-white/20 bg-white/5 px-3 py-1 font-mono text-xs text-slate-300 hover:text-white transition-all"
          >
            Clear
          </button>
        </div>
      </div>

      {/* ========================================================
          5. CATEGORY MANAGEMENT MODAL (Project Glassmorphic Theme)
         ======================================================== */}
      {isCatModalVisible && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl border border-white/15 bg-[#0B101B]/95 p-6 backdrop-blur-2xl shadow-2xl shadow-black/80 space-y-5">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <i className="fa-solid fa-tags text-yellow-400" />
                <span>Manage Skill Categories</span>
              </h3>
              <button
                type="button"
                onClick={() => setCatModalVisible(false)}
                className="text-slate-400 hover:text-white text-lg transition-colors"
                title="Close modal"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* Add New Category Box */}
            <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3">
              <div>
                <label className="block font-mono text-xs font-semibold text-slate-300 mb-1">
                  New Category Name
                </label>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. DevOps, Cloud & Tools, Mobile App"
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all font-sans"
                />
              </div>

              <div>
                <label className="block font-mono text-xs font-semibold text-slate-300 mb-1.5">
                  Color Tag Accent
                </label>
                <div className="category-color-picker">
                  {CATEGORY_COLORS.map((col) => (
                    <div
                      key={col}
                      onClick={() => setNewCatColor(col)}
                      className={`category-color-dot ${newCatColor === col ? 'active' : ''}`}
                      style={{ background: col }}
                      title={`Select ${col}`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateCategory}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 to-indigo-500 px-4 py-2 font-mono text-xs font-bold text-black hover:opacity-90 transition-all shadow-md shadow-cyan-400/20 mt-1"
              >
                <i className="fa-solid fa-plus" />
                <span>Create Category</span>
              </button>
            </div>

            {/* Existing Categories List */}
            <div className="space-y-2">
              <div className="font-mono text-[11px] uppercase tracking-wider font-bold text-slate-400">
                Existing Categories ({categories.length})
              </div>
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
                {categories.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-3 text-center">
                    No categories defined. Create your first one above!
                  </p>
                ) : (
                  categories.map((cat) => {
                    const skillCount = cat.items.length;
                    const isCatEditing = inlineCatId === cat.id;

                    if (isCatEditing) {
                      return (
                        <form
                          key={cat.id}
                          onSubmit={(e) => handleSaveInlineCategory(cat.id, e)}
                          className="admin-inline-edit-box space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={inlineCatForm.name}
                              onChange={(e) => {
                                setInlineCatForm((f) => ({ ...f, name: e.target.value }));
                                setInlineCatError('');
                              }}
                              autoFocus
                              className="admin-inline-input flex-1"
                              placeholder="Category name..."
                            />
                            <span className="rounded-full bg-white/5 border border-white/10 px-2 py-1 font-mono text-[10px] text-slate-400 shrink-0">
                              {skillCount}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {CATEGORY_COLORS.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setInlineCatForm((f) => ({ ...f, color: c }))}
                                  className={`h-4 w-4 rounded-full border transition-transform ${
                                    inlineCatForm.color === c
                                      ? 'border-white scale-125'
                                      : 'border-white/20 opacity-75 hover:opacity-100'
                                  }`}
                                  style={{ background: c }}
                                  title={`Select color ${c}`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleCancelInlineCategory}
                                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:text-white transition-all"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="rounded-lg bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 hover:bg-amber-500/30 transition-all"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                          {inlineCatError && (
                            <div className="text-[11px] font-mono text-rose-400">{inlineCatError}</div>
                          )}
                        </form>
                      );
                    }

                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5"
                      >
                        <div
                          className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                          onDoubleClick={() => handleStartInlineCategory(cat)}
                          title="Double-click to inline rename category"
                        >
                          <div
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ background: cat.color }}
                          />
                          <span className="text-xs font-semibold text-white truncate hover:text-amber-300 transition-colors">
                            {cat.name}
                          </span>
                          <span className="rounded-full bg-white/5 border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                            {skillCount} skills
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartInlineCategory(cat)}
                            className="text-slate-400 hover:text-amber-300 p-1.5 transition-colors"
                            title={`Rename "${cat.name}"`}
                          >
                            <i className="fa-solid fa-pen text-[11px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id, cat.name, skillCount)}
                            className="text-slate-400 hover:text-red-400 p-1.5 transition-colors"
                            title={`Delete "${cat.name}" category`}
                          >
                            <i className="fa-solid fa-trash-can text-xs" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="border-t border-white/10 pt-3 flex justify-end">
              <button
                type="button"
                onClick={() => setCatModalVisible(false)}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-1.5 font-mono text-xs text-slate-300 hover:text-white transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Skill Quick Actions Context Menu */}
      {(() => {
        const ctxSkill = allSkills.find((s) => s.id === contextMenu.skillId) || null;
        return (
          <AdminContextMenu
            visible={contextMenu.visible && Boolean(ctxSkill)}
            x={contextMenu.x}
            y={contextMenu.y}
            title={ctxSkill ? ctxSkill.name : ''}
            onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
            items={
              ctxSkill
                ? [
                    {
                      id: 'inline-edit',
                      label: 'Quick Inline Edit',
                      icon: 'fa-solid fa-pen-to-square',
                      iconClass: 'text-amber-400',
                      onClick: () => handleStartInlineSkill(ctxSkill)
                    },
                    {
                      id: 'duplicate',
                      label: 'Duplicate Skill',
                      icon: 'fa-solid fa-copy',
                      iconClass: 'text-yellow-400',
                      onClick: () => handleDuplicateSkill(ctxSkill)
                    },
                    {
                      id: 'toggle-visible',
                      label: ctxSkill.isVisible ? 'Hide from Public Site' : 'Show on Public Site',
                      icon: ctxSkill.isVisible ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye',
                      iconClass: 'text-emerald-400',
                      onClick: () => handleToggleVisibility(ctxSkill.id)
                    },
                    {
                      id: 'manage-cats',
                      label: 'Rename Categories',
                      icon: 'fa-solid fa-layer-group',
                      iconClass: 'text-amber-300',
                      dividerAfter: true,
                      onClick: () => setCatModalVisible(true)
                    },
                    {
                      id: 'delete',
                      label: 'Delete Skill',
                      icon: 'fa-solid fa-trash-can',
                      danger: true,
                      onClick: () => handleDeleteSkill(ctxSkill)
                    }
                  ]
                : []
            }
          />
        );
      })()}
    </div>
  );
}

export default AdminSkills;
