import React, { useState, useRef, useEffect, useMemo } from 'react';
import { playTick } from '../../../utils/audio';
import { adminAiAssist, getAdminSummary, sendAdminMessageReply } from '../../../services/api';

// Pre-crafted fast response templates for client inquiries
const QUICK_TEMPLATES = [
  {
    id: 'call',
    label: '📅 Schedule Call',
    icon: 'fa-calendar',
    getText: (name, _subject, senderName = 'Portfolio Owner') =>
      `Hi ${name || 'there'},\n\nThank you for reaching out! I would love to connect and discuss your project in detail.\n\nPlease share a few time slots that work well for you, and I will send across a meeting invite.\n\nLooking forward to speaking with you!\n\nBest regards,\n${senderName}`
  },
  {
    id: 'ack',
    label: '👋 Quick Acknowledgment',
    icon: 'fa-hand',
    getText: (name, subject, senderName = 'Portfolio Owner') =>
      `Hi ${name || 'there'},\n\nThank you for getting in touch regarding ${subject || 'your inquiry'}.\n\nI have received your message and am reviewing the details carefully. I will follow up shortly.\n\nBest regards,\n${senderName}`
  },
  {
    id: 'collab',
    label: '🚀 Project Collaboration',
    icon: 'fa-rocket',
    getText: (name, _subject, senderName = 'Portfolio Owner') =>
      `Hi ${name || 'there'},\n\nThank you for your message! This project sounds interesting and aligns well with my full-stack engineering background.\n\nCould you share your target timeline, scope, or repository details so I can review and suggest next steps?\n\nBest regards,\n${senderName}`
  },
  {
    id: 'specs',
    label: '📄 Request Details',
    icon: 'fa-file-lines',
    getText: (name, _subject, senderName = 'Portfolio Owner') =>
      `Hi ${name || 'there'},\n\nThanks for reaching out! To provide an accurate plan, could you share any existing wireframes, documentation, or core feature requirements?\n\nLooking forward to hearing from you!\n\nBest regards,\n${senderName}`
  }
];

export function AdminMessages({
  appState,
  updateAppState,
  session,
  showToast,
  openConfirmModal
}) {
  const messages = appState.messages || [];
  const [activeMailId, setActiveMailId] = useState(() => messages[0]?.id || null);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'replied' | 'starred'
  const [searchQuery, setSearchQuery] = useState('');
  const [leftPanelWidth, setLeftPanelWidth] = useState(380);
  const [replySubject, setReplySubject] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replyMode, setReplyMode] = useState('email'); // 'email' | 'note'
  const [sendCopyToSelf, setSendCopyToSelf] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [emailCapabilities, setEmailCapabilities] = useState(null);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isGeneratingAiReply, setIsGeneratingAiReply] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [aiReplyTone, setAiReplyTone] = useState('professional');
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'detail' for mobile screens

  useEffect(() => {
    let active = true;
    getAdminSummary()
      .then((res) => {
        if (active && res?.capabilities?.email) {
          setEmailCapabilities(res.capabilities.email);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setAiAnalysis(null);
    setReplyError('');
    const current = messages.find((m) => m.id === activeMailId);
    setReplySubject(current ? `Re: ${current.subject || 'Your Portfolio Inquiry'}` : '');
  }, [activeMailId]);
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, targetId: null });

  const isResizingRef = useRef(false);
  const searchInputRef = useRef(null);
  const splitContainerRef = useRef(null);

  // Auto select first mail if none selected or deleted
  useEffect(() => {
    if (!activeMailId && messages.length > 0) {
      setActiveMailId(messages[0].id);
    } else if (activeMailId && !messages.some((m) => m.id === activeMailId)) {
      setActiveMailId(messages[0]?.id || null);
    }
  }, [messages, activeMailId]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // External message selection from notifications or shortcuts
  useEffect(() => {
    const handleSelectMessage = (e) => {
      if (e.detail?.messageId) {
        setActiveMailId(e.detail.messageId);
      }
    };
    window.addEventListener('ams-select-message', handleSelectMessage);
    return () => window.removeEventListener('ams-select-message', handleSelectMessage);
  }, []);

  // Close context menu on outside click
  useEffect(() => {
    const handleDocClick = () => {
      setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
    };
    document.addEventListener('click', handleDocClick);
    return () => document.removeEventListener('click', handleDocClick);
  }, []);

  // KPI Statistics
  const totalCount = messages.length;
  const unreadCount = useMemo(() => messages.filter((m) => m.status === 'unread').length, [messages]);
  const repliedCount = useMemo(
    () => messages.filter((m) => m.status === 'replied' || (Array.isArray(m.replies) && m.replies.length > 0)).length,
    [messages]
  );
  const starredCount = useMemo(() => messages.filter((m) => Boolean(m.starred)).length, [messages]);
  const responseRate = useMemo(() => {
    if (totalCount === 0) return 100;
    return Math.round((repliedCount / totalCount) * 100);
  }, [totalCount, repliedCount]);

  // Filter messages
  const filteredMessages = useMemo(() => {
    return messages.filter((m) => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        (m.name || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.subject || '').toLowerCase().includes(q) ||
        (m.message || '').toLowerCase().includes(q);

      let matchFilter = true;
      if (filter === 'unread') matchFilter = m.status === 'unread';
      else if (filter === 'replied') matchFilter = m.status === 'replied' || (Array.isArray(m.replies) && m.replies.length > 0);
      else if (filter === 'starred') matchFilter = Boolean(m.starred);

      return matchSearch && matchFilter;
    });
  }, [messages, filter, searchQuery]);

  // Group messages by Date (Today, Yesterday, Older)
  const groupedMessages = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = yesterday.toDateString();

    const groups = { Today: [], Yesterday: [], Older: [] };

    filteredMessages.forEach((m) => {
      const mDate = m.createdAt ? new Date(m.createdAt) : now;
      const mDateStr = mDate.toDateString();
      if (mDateStr === todayStr) {
        groups.Today.push(m);
      } else if (mDateStr === yesterdayStr) {
        groups.Yesterday.push(m);
      } else {
        groups.Older.push(m);
      }
    });

    return Object.entries(groups).filter(([_, list]) => list.length > 0);
  }, [filteredMessages]);

  const activeMail = useMemo(() => {
    return messages.find((m) => m.id === activeMailId) || null;
  }, [messages, activeMailId]);

  // Selection & Read handlers
  const csrfOrToken = session?.csrfToken || session?.token;

  const handleSelectMail = (id) => {
    playTick();
    setActiveMailId(id);
    setMobileView('detail');
    const target = messages.find((m) => m.id === id);
    if (target && target.status === 'unread') {
      updateAppState(
        (prev) => ({
          ...prev,
          messages: (prev.messages || []).map((m) =>
            m.id === id ? { ...m, status: 'read' } : m
          )
        }),
        csrfOrToken
      );
    }
  };

  const handleToggleStatus = async (msgId, nextStatus) => {
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.id === msgId ? { ...m, status: nextStatus } : m
        )
      }),
      csrfOrToken
    );
    if (res?.ok) showToast(`Marked as ${nextStatus}.`, 'fa-check');
  };

  const handleToggleStar = async (e, msgId) => {
    e.stopPropagation();
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.id === msgId ? { ...m, starred: !m.starred } : m
        )
      }),
      csrfOrToken
    );
    if (res?.ok) showToast('Updated star bookmark.', 'fa-star');
  };

  const handleMarkAllRead = async () => {
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) => ({ ...m, status: 'read' }))
      }),
      csrfOrToken
    );
    if (res?.ok) showToast('All messages marked as read.', 'fa-check-double');
  };

  const handleExportMessages = () => {
    playTick();
    try {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(messages, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `portfolio_messages_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      showToast('Exported messages to JSON file.', 'fa-download');
    } catch (e) {
      showToast('Could not export messages.', 'fa-circle-exclamation');
    }
  };

  const handleDelete = (msgId) => {
    playTick();
    const target = messages.find((m) => m.id === msgId);
    if (!target) return;
    openConfirmModal(
      'Delete Message',
      `Are you sure you want to delete the message from "${target.name || target.email}"?`,
      async () => {
        const res = await updateAppState(
          (prev) => ({
            ...prev,
            messages: (prev.messages || []).filter((m) => m.id !== msgId)
          }),
          csrfOrToken
        );
        if (!res?.ok) return;
        if (activeMailId === msgId) {
          const remaining = messages.filter((m) => m.id !== msgId);
          setActiveMailId(remaining[0]?.id || null);
        }
        showToast('Message deleted.', 'fa-trash-can');
      }
    );
  };

  const handleQuickDelete = async (e, msgId) => {
    e.stopPropagation();
    playTick();
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        messages: (prev.messages || []).filter((m) => m.id !== msgId)
      }),
      csrfOrToken
    );
    if (!res?.ok) return;
    if (activeMailId === msgId) {
      const remaining = messages.filter((m) => m.id !== msgId);
      setActiveMailId(remaining[0]?.id || null);
    }
    showToast('Message deleted.', 'fa-trash-can');
  };

  const handleQuickRead = async (e, msgId) => {
    e.stopPropagation();
    playTick();
    const target = messages.find((m) => m.id === msgId);
    const nextStatus = target?.status === 'unread' ? 'read' : 'unread';
    const res = await updateAppState(
      (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.id === msgId ? { ...m, status: nextStatus } : m
        )
      }),
      csrfOrToken
    );
    if (res?.ok) showToast(`Marked as ${nextStatus}.`, 'fa-check');
  };

  // Reply submission (direct email dispatch + DB persistence)
  const handleSendReply = async () => {
    const text = replyText.trim();
    if (!text || !activeMail) return;
    const isEmailMode = replyMode === 'email';
    const subjectLine = (replySubject || `Re: ${activeMail.subject || 'Portfolio Inquiry'}`).trim();

    playTick();
    setIsSendingReply(true);
    setReplyError('');

    try {
      const res = await sendAdminMessageReply(activeMail.id, {
        subject: subjectLine,
        replyText: text,
        sendEmail: isEmailMode,
        sendCopyToSelf: isEmailMode && sendCopyToSelf
      });

      if (res?.message) {
        await updateAppState((prev) => ({
          ...prev,
          messages: (prev.messages || []).map((m) =>
            m.id === activeMail.id ? res.message : m
          )
        }));
      }

      setReplyText('');
      if (res?.emailSent) {
        showToast(
          res.copySentToOwner
            ? `Email reply sent to ${activeMail.email} (+ copy sent to you)!`
            : `Email reply sent directly to ${activeMail.email}!`,
          'fa-paper-plane'
        );
      } else {
        showToast('Internal note saved in conversation history.', 'fa-note-sticky');
      }
    } catch (err) {
      const msg = err?.message || 'Could not send reply right now.';
      setReplyError(msg);
      showToast(msg, 'fa-triangle-exclamation');
    } finally {
      setIsSendingReply(false);
    }
  };

  // Quick Template insertion
  const handleInsertTemplate = (tmpl) => {
    playTick();
    if (!activeMail) return;
    const senderName = (appState.profile?.displayName || appState.profile?.name || 'Ayush Prajapati').trim();
    const filled = tmpl.getText(activeMail.name, activeMail.subject, senderName);
    setReplyText(filled);
    showToast(`Template "${tmpl.label}" applied!`, 'fa-pen');
  };

  // Context Menu
  const handleContextMenu = (e, msgId) => {
    e.preventDefault();
    playTick();
    const x = Math.min(e.clientX, window.innerWidth - 200);
    const y = Math.min(e.clientY, window.innerHeight - 150);
    setContextMenu({ visible: true, x, y, targetId: msgId });
  };

  const handleContextAction = (action) => {
    const id = contextMenu.targetId;
    setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
    if (!id) return;

    if (action === 'read') {
      handleToggleStatus(id, 'read');
    } else if (action === 'unread') {
      handleToggleStatus(id, 'unread');
    } else if (action === 'star') {
      handleToggleStar({ stopPropagation: () => {} }, id);
    } else if (action === 'delete') {
      handleDelete(id);
    }
  };

  // Drag resizer
  const handleMouseDownResize = (e) => {
    e.preventDefault();
    isResizingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent) => {
      if (!isResizingRef.current || !splitContainerRef.current) return;
      const containerLeft = splitContainerRef.current.getBoundingClientRect().left;
      const pointerOffset = moveEvent.clientX - containerLeft;
      if (pointerOffset >= 280 && pointerOffset <= 600) {
        setLeftPanelWidth(pointerOffset);
      }
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Helper avatar colors
  const getAvatarColor = (name = '') => {
    const colors = [
      'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
      'bg-orange-500/20 text-orange-400 border-orange-500/30',
      'bg-purple-500/20 text-purple-400 border-purple-500/30',
      'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
      'bg-pink-500/20 text-pink-400 border-pink-500/30'
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash += name.charCodeAt(i);
    return colors[hash % colors.length];
  };

  return (
    <div className="admin-messages-root space-y-6 flex flex-col min-h-[700px]">
      {/* 1. Top KPI Stat Cards (Matching AdminProjects & AdminMilestones) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {/* Total Inquiries */}
        <div className="admin-messages-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-yellow-500/30 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm group">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1 group-hover:text-yellow-400/80 transition-colors">
              TOTAL INQUIRIES
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-white">
              {totalCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <i className="fa-solid fa-inbox text-xl text-yellow-400 drop-shadow-[0_0_10px_rgba(212,175,55,0.4)]" />
          </div>
        </div>

        {/* Action Required / Unread */}
        <div className="admin-messages-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-amber-500/30 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm group">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1 group-hover:text-amber-400/80 transition-colors">
              ACTION REQUIRED
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-amber-400 flex items-center gap-2">
              <span>{unreadCount}</span>
              {unreadCount > 0 && <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping inline-block" />}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <i className="fa-solid fa-envelope-open-text text-xl text-amber-400 drop-shadow-[0_0_10px_rgba(251,191,36,0.4)]" />
          </div>
        </div>

        {/* Replied Threads */}
        <div className="admin-messages-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-emerald-500/30 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm group">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1 group-hover:text-emerald-400/80 transition-colors">
              REPLIED THREADS
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-emerald-400">
              {repliedCount}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <i className="fa-solid fa-paper-plane text-xl text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.4)]" />
          </div>
        </div>

        {/* Response Rate */}
        <div className="admin-messages-stat-card bg-[#0b1322]/90 border border-white/[0.08] hover:border-purple-500/30 rounded-2xl p-4 flex items-center justify-between transition-all shadow-sm group">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-1 group-hover:text-purple-400/80 transition-colors">
              RESPONSE RATE
            </div>
            <div className="text-3xl font-bold font-mono tracking-tight text-purple-400">
              {responseRate}%
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <i className="fa-solid fa-bolt text-xl text-purple-400 drop-shadow-[0_0_10px_rgba(192,132,252,0.4)]" />
          </div>
        </div>
      </div>

      {/* 2. Top Action Banner */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Inbox &amp; Inquiries</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Read and reply to incoming portfolio inquiries.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Export JSON Button */}
          <button
            type="button"
            onClick={handleExportMessages}
            className="px-3 py-1.5 rounded-xl bg-[#0c1424] border border-white/10 hover:border-white/20 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition-all"
            title="Export messages to JSON"
          >
            <i className="fa-solid fa-file-export text-yellow-400 text-xs" />
            <span>Export</span>
          </button>

          {/* Mark All Read Button */}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-3 py-1.5 rounded-xl bg-[#0c1424] border border-white/10 hover:border-white/20 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition-all"
              title="Mark all as read"
            >
              <i className="fa-solid fa-check-double text-emerald-400 text-xs" />
              <span>Mark All Read</span>
            </button>
          )}

          {/* Search Input (⌘K) */}
          <div className="relative flex items-center">
            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages (⌘K)..."
              className="w-48 sm:w-60 bg-black/40 border border-white/10 rounded-xl pl-8 pr-12 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-yellow-400 transition-all font-sans"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 bg-white/5 px-1.5 py-0.5 rounded border border-white/10 font-mono pointer-events-none">
              ⌘K
            </kbd>
          </div>
        </div>
      </div>

      {/* 3. Split-View Container */}
      <div
        ref={splitContainerRef}
        className="admin-messages-workspace flex-1 flex overflow-hidden rounded-2xl border border-white/10 bg-[#080d17]/80 backdrop-blur-xl shadow-2xl relative min-h-[580px] h-[calc(100vh-280px)]"
      >
        {/* =========================================================================
            LEFT PANEL: Message List with Filter Tabs & Date Groups
            ========================================================================= */}
        <div
          className={`admin-messages-list-panel flex flex-col bg-[#070c14]/90 border-r border-white/5 overflow-hidden shrink-0 relative transition-all ${
            mobileView === 'detail' ? 'hidden md:flex' : 'flex w-full md:w-auto'
          }`}
          style={{ width: window.innerWidth >= 768 ? `${leftPanelWidth}px` : '100%' }}
        >
          {/* Inbox Filter Header */}
          <div className="admin-messages-filter-header p-3 border-b border-white/10 bg-[#070c14]/95 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white tracking-wide">Inbox</span>
              {unreadCount > 0 && (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'rgba(212,175,55,0.15)',
                    color: 'var(--brand-color, #d4af37)',
                    border: '1px solid rgba(212,175,55,0.3)'
                  }}
                >
                  {unreadCount} new
                </span>
              )}
            </div>

            {/* Filter Toggle Pills */}
            <div className="admin-messages-filter-pills flex items-center rounded-lg bg-black/40 border border-white/10 p-0.5">
              <button
                type="button"
                onClick={() => { playTick(); setFilter('all'); }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  filter === 'all'
                    ? 'bg-white/10 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => { playTick(); setFilter('unread'); }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  filter === 'unread'
                    ? 'bg-white/10 text-yellow-300 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
                style={filter === 'unread' ? { color: 'var(--brand-color, #d4af37)' } : undefined}
              >
                Unread ({unreadCount})
              </button>
              <button
                type="button"
                onClick={() => { playTick(); setFilter('replied'); }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  filter === 'replied'
                    ? 'bg-white/10 text-emerald-300 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Replied ({repliedCount})
              </button>
              <button
                type="button"
                onClick={() => { playTick(); setFilter('starred'); }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  filter === 'starred'
                    ? 'bg-white/10 text-amber-300 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Starred inquiries"
              >
                <i className="fa-solid fa-star text-[10px]" /> ({starredCount})
              </button>
            </div>
          </div>

          {/* Mail List Scroll Area */}
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {groupedMessages.length === 0 ? (
              <div className="admin-messages-empty-list flex flex-col items-center justify-center h-full p-8 text-center text-slate-500">
                <i className="fa-regular fa-envelope-open text-3xl mb-2 opacity-40" />
                <p className="text-xs">No messages match your search or filters.</p>
              </div>
            ) : (
              groupedMessages.map(([groupName, groupItems]) => (
                <div key={groupName}>
                  {/* Sticky Date Group Header */}
                  <div className="admin-messages-date-header sticky top-0 z-10 px-4 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-[#070c14]/95 backdrop-blur-md border-b border-white/5 flex items-center justify-between">
                    <span>{groupName}</span>
                    <span className="text-[9px] text-slate-500 font-mono">{groupItems.length}</span>
                  </div>

                  {/* Mail Item Cards */}
                  {groupItems.map((m) => {
                    const isActive = m.id === activeMailId;
                    const isUnread = m.status === 'unread';
                    const isReplied = m.status === 'replied' || (Array.isArray(m.replies) && m.replies.length > 0);
                    const isStarred = Boolean(m.starred);
                    const avatarStyle = getAvatarColor(m.name || m.email);

                    return (
                      <div
                        key={m.id}
                        onClick={() => handleSelectMail(m.id)}
                        onContextMenu={(e) => handleContextMenu(e, m.id)}
                        className={`group relative p-3.5 border-b border-white/5 flex gap-3 cursor-pointer transition-all ${
                          isActive
                            ? 'bg-white/[0.07]'
                            : 'hover:bg-white/[0.03]'
                        }`}
                        style={isActive ? { borderLeft: '3px solid var(--brand-color, #d4af37)' } : { borderLeft: '3px solid transparent' }}
                      >
                        {/* Avatar */}
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border ${avatarStyle} relative`}
                        >
                          {(m.name || m.email || 'A')[0].toUpperCase()}
                          {isStarred && (
                            <i className="fa-solid fa-star text-[9px] text-amber-400 absolute -top-1 -right-1 drop-shadow" />
                          )}
                        </div>

                        {/* Text details */}
                        <div className="flex-1 min-w-0 pr-4">
                          <div className="flex items-center justify-between mb-0.5">
                            <div className="flex items-center gap-1.5 truncate">
                              {isUnread && (
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: 'var(--brand-color, #d4af37)',
                                    boxShadow: '0 0 8px var(--brand-glow, rgba(212,175,55,0.8))'
                                  }}
                                />
                              )}
                              <h4
                                className={`text-xs truncate ${
                                  isUnread ? 'font-bold text-white' : 'font-medium text-slate-300'
                                }`}
                              >
                                {m.name || 'Anonymous'}
                              </h4>
                            </div>
                            <span
                              className={`text-[10px] shrink-0 ml-2 font-mono ${
                                isActive ? 'text-yellow-400 font-semibold' : 'text-slate-500'
                              }`}
                            >
                              {m.createdAt
                                ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                : 'Recent'}
                            </span>
                          </div>

                          <p
                            className={`text-xs truncate mb-1 ${
                              isUnread ? 'text-white font-semibold' : 'text-slate-300 font-normal'
                            }`}
                          >
                            {m.subject || 'Portfolio Inquiry'}
                          </p>

                          <p className="text-[11px] text-slate-400 truncate">
                            {(m.message || '').replace(/\n/g, ' ')}
                          </p>

                          {/* Status badges */}
                          <div className="flex items-center gap-1.5 mt-1.5">
                            {isReplied && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                <i className="fa-solid fa-paper-plane text-[8px]" /> Replied
                              </span>
                            )}
                            {isUnread && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">
                                New
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Quick Actions Hover Strip */}
                        <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-[#070c14]/95 backdrop-blur-md border border-white/10 rounded-lg p-0.5 shadow-md">
                          <button
                            type="button"
                            onClick={(e) => handleToggleStar(e, m.id)}
                            className="w-5 h-5 rounded hover:bg-amber-500/20 text-slate-400 hover:text-amber-400 flex items-center justify-center text-[10px] transition-colors"
                            title={isStarred ? 'Unstar' : 'Star message'}
                          >
                            <i className={`fa-${isStarred ? 'solid text-amber-400' : 'regular'} fa-star`} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleQuickRead(e, m.id)}
                            className="w-5 h-5 rounded hover:bg-yellow-500/20 text-slate-400 hover:text-yellow-400 flex items-center justify-center text-[9px] transition-colors"
                            title={isUnread ? 'Mark as read' : 'Mark as unread'}
                          >
                            <i className="fa-solid fa-check" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleQuickDelete(e, m.id)}
                            className="w-5 h-5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 flex items-center justify-center text-[9px] transition-colors"
                            title="Delete"
                          >
                            <i className="fa-regular fa-trash-can" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Resizer Divider Bar */}
        <div
          onMouseDown={handleMouseDownResize}
          className="hidden md:flex w-1.5 hover:w-2 bg-transparent hover:bg-yellow-500/20 active:bg-yellow-500/40 cursor-col-resize transition-all relative z-20 items-center justify-center shrink-0"
          title="Drag to resize panels"
        >
          <div className="w-0.5 h-6 bg-white/20 rounded-full" />
        </div>

        {/* =========================================================================
            RIGHT PANEL: Message Reader View & Interactive Reply Thread
            ========================================================================= */}
        <div
          className={`admin-messages-reader-panel flex-1 bg-[#0a111c] flex flex-col overflow-hidden relative ${
            mobileView === 'list' ? 'hidden md:flex' : 'flex w-full'
          }`}
        >
          {!activeMail ? (
            <div className="admin-messages-empty-state flex flex-col items-center justify-center h-full p-8 text-center text-slate-500">
              <div className="admin-messages-empty-icon w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-3">
                <i className="fa-regular fa-envelope-open text-2xl text-slate-600" />
              </div>
              <h3 className="text-white font-medium text-sm">No message selected</h3>
              <p className="text-xs text-slate-400 mt-1">Select an inquiry from the left to view the thread.</p>
            </div>
          ) : (
            <div className="flex flex-col h-full animate-in fade-in duration-200">
              {/* Reader Header Actions */}
              <div className="admin-messages-reader-header h-14 px-4 sm:px-6 border-b border-white/10 flex items-center justify-between bg-[#080d17]/80 backdrop-blur-md shrink-0">
                <div className="flex items-center gap-2">
                  {/* Mobile Back Button */}
                  <button
                    type="button"
                    onClick={() => { playTick(); setMobileView('list'); }}
                    className="md:hidden w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center text-xs mr-1"
                    title="Back to Messages List"
                  >
                    <i className="fa-solid fa-arrow-left" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => handleToggleStar(e, activeMail.id)}
                    className="w-8 h-8 rounded-lg hover:bg-amber-500/10 hover:text-amber-400 flex items-center justify-center text-slate-400 transition-colors border border-transparent hover:border-amber-500/20"
                    title={activeMail.starred ? 'Starred' : 'Star message'}
                  >
                    <i className={`fa-${activeMail.starred ? 'solid text-amber-400' : 'regular'} fa-star text-xs`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(activeMail.id, activeMail.status === 'unread' ? 'read' : 'unread')}
                    className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors border border-transparent hover:border-white/10"
                    title={activeMail.status === 'unread' ? 'Mark as read' : 'Mark as unread'}
                  >
                    <i className="fa-regular fa-envelope text-xs" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(activeMail.id)}
                    className="w-8 h-8 rounded-lg hover:bg-rose-500/10 hover:text-rose-400 flex items-center justify-center text-slate-400 transition-colors border border-transparent hover:border-rose-500/20"
                    title="Delete Message"
                  >
                    <i className="fa-regular fa-trash-can text-xs" />
                  </button>

                  <a
                    href={`mailto:${activeMail.email}?subject=Re: ${encodeURIComponent(activeMail.subject || 'Portfolio Inquiry')}`}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-medium transition-colors"
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                    <span>Open in Mail</span>
                  </a>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      activeMail.status === 'replied'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : activeMail.status === 'unread'
                        ? 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                        : 'bg-white/10 text-slate-300 border border-white/10'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        activeMail.status === 'replied'
                          ? 'bg-emerald-400'
                          : activeMail.status === 'unread'
                          ? 'bg-yellow-400'
                          : 'bg-slate-400'
                      }`}
                    />
                    {activeMail.status ? activeMail.status.toUpperCase() : 'READ'}
                  </span>
                </div>
              </div>

              {/* Reader Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-7 custom-scrollbar space-y-6">
                {/* Subject Title */}
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  {activeMail.subject || 'Portfolio Inquiry'}
                </h2>

                {/* Sender Details Row */}
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/5 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm border shadow-sm shrink-0 ${getAvatarColor(
                        activeMail.name || activeMail.email
                      )}`}
                    >
                      {(activeMail.name || activeMail.email || 'A')[0].toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <span>{activeMail.name || 'Anonymous Sender'}</span>
                      </h3>
                      <p className="text-xs text-slate-400 font-mono mt-0.5">
                        &lt;{activeMail.email}&gt;
                      </p>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-400 font-mono">
                      {activeMail.createdAt
                        ? new Date(activeMail.createdAt).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          })
                        : 'Recent'}
                    </p>
                  </div>
                </div>

                {/* Message Body Content */}
                <div className="text-slate-300 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap pl-3 border-l-2 border-yellow-500/40 py-1 bg-white/[0.01] rounded-r-lg">
                  {activeMail.message}
                </div>

                {/* Reply Thread (Displays past replies) */}
                {Array.isArray(activeMail.replies) && activeMail.replies.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-white/10">
                    <span className="text-xs font-mono text-yellow-400 font-bold uppercase tracking-wider block">
                      Conversation History ({activeMail.replies.length})
                    </span>
                    {activeMail.replies.map((reply, rIdx) => (
                      <div
                        key={reply.id || rIdx}
                        className="rounded-xl border border-white/10 bg-[#070c14]/90 p-4 space-y-1.5 relative overflow-hidden"
                      >
                        <div className={`absolute left-0 top-0 bottom-0 w-1 ${reply.sentViaEmail ? 'bg-emerald-400' : 'bg-yellow-400'}`} />
                        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-yellow-300">{reply.sender}</span>
                            {reply.sentViaEmail ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                                <i className="fa-solid fa-envelope-circle-check text-[9px]" />
                                Emailed{reply.recipientEmail ? ` to ${reply.recipientEmail}` : ''}
                                {reply.ccOwner ? ' + Copy to You' : ''}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-[10px] font-mono text-amber-300">
                                <i className="fa-regular fa-note-sticky text-[9px]" />
                                Saved Note Only
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">{reply.time || reply.date}</span>
                        </div>
                        {reply.subject && (
                          <div className="text-[11px] font-mono text-slate-400 pl-1">
                            Subject: {reply.subject}
                          </div>
                        )}
                        <p className="text-xs text-slate-300 leading-relaxed pl-1 whitespace-pre-wrap">
                          {reply.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Fast Template Response Chips & AI Reply */}
                <div className="pt-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                      <i className="fa-solid fa-wand-magic-sparkles text-yellow-400" />
                      <span>Quick Response Templates</span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={aiReplyTone}
                        onChange={(e) => setAiReplyTone(e.target.value)}
                        aria-label="AI reply tone"
                        className="rounded-lg border border-white/10 bg-black/50 px-2 py-1 font-mono text-[10px] text-slate-300 outline-none focus:border-amber-400/50 cursor-pointer"
                      >
                        <option value="professional">Professional</option>
                        <option value="concise">Concise</option>
                        <option value="warm">Warm</option>
                      </select>
                      <button
                        type="button"
                        disabled={isGeneratingAiReply}
                        onClick={async () => {
                          if (isGeneratingAiReply || !activeMail) return;
                          playTick();
                          setIsGeneratingAiReply(true);
                          try {
                            const res = await adminAiAssist('message_assist', {
                              name: activeMail.name,
                              subject: activeMail.subject,
                              message: activeMail.message,
                              tone: aiReplyTone
                            });
                            setAiAnalysis({
                              intent: res.intent,
                              priority: res.priority,
                              summary: res.summary,
                              source: res.source
                            });
                            if (res.replyDraft) setReplyText(res.replyDraft);
                            showToast(
                              res.source === 'gemini' ? 'AI reply draft crafted with Gemini!' : 'Smart reply draft prepared!',
                              'fa-wand-magic-sparkles'
                            );
                          } catch (_err) {
                            showToast('Unable to analyze message right now.', 'fa-triangle-exclamation');
                          } finally {
                            setIsGeneratingAiReply(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 font-mono text-[11px] font-bold transition disabled:opacity-50"
                      >
                        <i className={`fa-solid ${isGeneratingAiReply ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[10px]`} />
                        <span>{isGeneratingAiReply ? 'Drafting...' : 'AI Analyze & Reply'}</span>
                      </button>
                    </div>
                  </div>

                  {aiAnalysis && (
                    <div className="rounded-xl border border-amber-400/25 bg-amber-500/5 px-3.5 py-2.5 text-xs space-y-1">
                      <div className="flex items-center gap-2 flex-wrap font-mono text-[10px]">
                        <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 font-bold">
                          Intent: {aiAnalysis.intent}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">
                          Priority: {aiAnalysis.priority}
                        </span>
                      </div>
                      {aiAnalysis.summary && (
                        <p className="text-[11px] text-slate-300 leading-relaxed">{aiAnalysis.summary}</p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {QUICK_TEMPLATES.map((tmpl) => (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => handleInsertTemplate(tmpl)}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 hover:border-yellow-500/40 text-slate-300 hover:text-white text-[11px] font-medium transition-all"
                      >
                        {tmpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interactive Reply Box (⌘ + Enter to Send) */}
                <div className="pt-1 space-y-2.5">
                  {emailCapabilities && !emailCapabilities.configured && replyMode === 'email' && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-200 flex items-center justify-between gap-3 flex-wrap">
                      <span>
                        <i className="fa-solid fa-triangle-exclamation text-amber-400 mr-1.5" />
                        Server email transport isn&apos;t configured yet (<code className="font-mono">BREVO_API_KEY</code> or <code className="font-mono">SMTP_USER/PASS</code>). Use <strong>Save Note Only</strong> or <strong>Open in Mail</strong> until keys are added.
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyMode('note')}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 font-mono text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
                      >
                        Switch to Note Only
                      </button>
                    </div>
                  )}

                  {replyError && (
                    <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300 flex items-center justify-between gap-3 flex-wrap">
                      <span>{replyError}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyMode('note');
                          setReplyError('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-mono text-white"
                      >
                        Save as Note Only instead
                      </button>
                    </div>
                  )}

                  <div className="rounded-xl border border-white/15 bg-[#070c14] overflow-hidden focus-within:border-yellow-400/60 focus-within:ring-1 focus-within:ring-yellow-400/60 transition-all shadow-inner">
                    {/* Delivery Mode & Editable Subject Bar */}
                    <div className="px-3.5 py-2.5 bg-black/35 border-b border-white/10 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center rounded-lg bg-black/50 border border-white/10 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              playTick();
                              setReplyMode('email');
                              setReplyError('');
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-all ${
                              replyMode === 'email'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            <i className="fa-solid fa-envelope text-[10px]" />
                            <span>Send Email to {activeMail.email}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              playTick();
                              setReplyMode('note');
                              setReplyError('');
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-all ${
                              replyMode === 'note'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            <i className="fa-regular fa-note-sticky text-[10px]" />
                            <span>Save Note Only</span>
                          </button>
                        </div>

                        {replyMode === 'email' && (
                          <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={sendCopyToSelf}
                              onChange={(e) => setSendCopyToSelf(e.target.checked)}
                              className="rounded border-white/25 bg-black/60 accent-yellow-400"
                            />
                            <span>Send copy to my email</span>
                          </label>
                        )}
                      </div>

                      {replyMode === 'email' && (
                        <div className="flex items-center gap-2">
                          <label htmlFor="reply-subject-input" className="text-[11px] font-mono text-slate-400 shrink-0">
                            Subject:
                          </label>
                          <input
                            id="reply-subject-input"
                            type="text"
                            value={replySubject}
                            onChange={(e) => setReplySubject(e.target.value)}
                            placeholder={`Re: ${activeMail.subject || 'Portfolio Inquiry'}`}
                            className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 outline-none focus:border-yellow-400/60"
                          />
                        </div>
                      )}
                    </div>

                    <textarea
                      rows={4}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleSendReply();
                        }
                      }}
                      placeholder={
                        replyMode === 'email'
                          ? `Write your email reply to ${activeMail.email}...`
                          : 'Write an internal note for this inquiry (not emailed)...'
                      }
                      className="w-full bg-transparent p-4 text-xs text-white placeholder-slate-500 outline-none resize-none leading-relaxed font-sans"
                    />

                    <div className="px-4 py-2.5 bg-black/40 border-t border-white/5 flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                        <i className="fa-regular fa-keyboard text-[9px]" /> Press ⌘ + Enter to dispatch
                      </span>
                      <button
                        type="button"
                        onClick={handleSendReply}
                        disabled={!replyText.trim() || isSendingReply}
                        className="flex items-center gap-2 px-5 py-2 rounded-xl text-black font-bold text-xs transition-all shadow-md cursor-pointer hover:opacity-95 disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--brand-color, #d4af37)',
                          boxShadow: '0 4px 15px var(--brand-glow, rgba(212,175,55,0.3))'
                        }}
                      >
                        {isSendingReply ? (
                          <>
                            <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                            <span>{replyMode === 'email' ? 'Sending Email...' : 'Saving Note...'}</span>
                          </>
                        ) : (
                          <>
                            <span>{replyMode === 'email' ? 'Send Email Reply' : 'Save Internal Note'}</span>
                            <i className={`fa-solid ${replyMode === 'email' ? 'fa-paper-plane' : 'fa-bookmark'} text-[10px]`} />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Custom Context Menu on Right Click */}
      {contextMenu.visible && (
        <div
          className="fixed z-50 bg-[#0a111c] border border-white/15 rounded-xl shadow-2xl p-1.5 w-48 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
        >
          <button
            type="button"
            onClick={() => handleContextAction('read')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors text-left"
          >
            <i className="fa-solid fa-check text-[10px] text-yellow-400 w-4" />
            <span>Mark as Read</span>
          </button>
          <button
            type="button"
            onClick={() => handleContextAction('unread')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors text-left"
          >
            <i className="fa-regular fa-envelope text-[10px] text-amber-400 w-4" />
            <span>Mark as Unread</span>
          </button>
          <button
            type="button"
            onClick={() => handleContextAction('star')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors text-left"
          >
            <i className="fa-solid fa-star text-[10px] text-amber-400 w-4" />
            <span>Toggle Star</span>
          </button>
          <div className="h-px bg-white/10 my-1" />
          <button
            type="button"
            onClick={() => handleContextAction('delete')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors text-left"
          >
            <i className="fa-regular fa-trash-can text-[10px] w-4" />
            <span>Delete Message</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default AdminMessages;
