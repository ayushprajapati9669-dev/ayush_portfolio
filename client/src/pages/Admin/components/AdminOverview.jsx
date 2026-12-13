import React, { useState, useEffect, useRef } from 'react';
import { getGsap, getGsapWithScrollTrigger } from '../../../utils/lazyGsap';
import { playTick } from '../../../utils/audio';
import { apiRequest, adminAiAssist, getAdminAiStatus } from '../../../services/api';

export function AdminOverview({
  appState,
  onSelectTab,
  onOpenAddProject,
  onOpenDetailModal,
  showToast
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(4);
  const [systemStatus, setSystemStatus] = useState({ health: 'Checking...', db: '', aiLabel: '' });
  const [auditResult, setAuditResult] = useState(null);
  const [isAuditing, setIsAuditing] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/api/health')
      .then((healthVal) => {
        if (!active) return;
        const healthOk = healthVal?.status === 'ok';
        setSystemStatus((prev) => ({
          ...prev,
          health: healthOk ? 'Healthy' : 'Degraded',
          db: healthOk ? 'API & Store Connected' : 'Check server connection'
        }));
      })
      .catch(() => {
        if (!active) return;
        setSystemStatus((prev) => ({
          ...prev,
          health: 'Degraded',
          db: 'Check server connection'
        }));
      });

    getAdminAiStatus()
      .then((aiVal) => {
        if (!active) return;
        const aiLabel = aiVal?.aiConfigured
          ? `Gemini (${aiVal.model || 'active'})`
          : 'Local Rule Engine';
        setSystemStatus((prev) => ({ ...prev, aiLabel }));
      })
      .catch(() => {
        if (!active) return;
        setSystemStatus((prev) => ({ ...prev, aiLabel: prev.aiLabel || 'AI Status Unavailable' }));
      });

    return () => {
      active = false;
    };
  }, []);

  const handleRunReadinessAudit = async () => {
    if (isAuditing) return;
    playTick();
    setIsAuditing(true);
    try {
      const res = await adminAiAssist('overview_audit', {});
      setAuditResult(res);
      showToast(`Portfolio readiness check complete (${res.score}/100).`, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to run AI readiness audit right now.', 'error');
    } finally {
      setIsAuditing(false);
    }
  };

  const statsGridRef = useRef(null);
  const recentActivityRef = useRef(null);
  const quickActionsRef = useRef(null);
  const activityListRef = useRef(null);

  const projects = appState.projects || [];
  const certificates = appState.certificates || [];
  const messages = appState.messages || [];

  const publishedCount = projects.filter((p) => p.status === 'published').length;
  const certCount = certificates.length;
  const unreadMsgCount = messages.filter((m) => m.status === 'unread').length;

  // ScrollTrigger & GSAP Entrance Animations (lazy-loaded post-first-paint on tablet/desktop; instant render on mobile)
  useEffect(() => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobileDevice = typeof window !== 'undefined' && window.innerWidth < 768;
    if (reduceMotion || isMobileDevice) return;

    let cancelled = false;
    let ctx = null;
    let refreshTimer = null;
    const isMobileOrTablet = typeof window !== 'undefined' && window.innerWidth < 1024;

    const loader = isMobileOrTablet
      ? getGsap().then((gsap) => ({ gsap, ScrollTrigger: null }))
      : getGsapWithScrollTrigger();

    loader
      .then(({ gsap, ScrollTrigger }) => {
        if (cancelled) return;
        ctx = gsap.context(() => {
          // 1. Stat cards entrance stagger
          if (statsGridRef.current) {
            const cards = statsGridRef.current.querySelectorAll('.stat-card');
            if (cards.length > 0) {
              gsap.fromTo(
                cards,
                { y: 20, opacity: 0.7 },
                {
                  y: 0,
                  opacity: 1,
                  duration: 0.5,
                  stagger: 0.08,
                  ease: 'power2.out',
                  clearProps: 'all'
                }
              );
            }
          }

          // 2. Recent Activity glass card entrance
          if (recentActivityRef.current) {
            if (isMobileOrTablet || !ScrollTrigger) {
              gsap.set(recentActivityRef.current, { clearProps: 'all' });
            } else {
              gsap.from(recentActivityRef.current, {
                y: 20,
                opacity: 0.8,
                duration: 0.5,
                ease: 'power2.out',
                clearProps: 'all',
                scrollTrigger: {
                  trigger: recentActivityRef.current,
                  start: 'top 95%',
                  once: true
                }
              });
            }
          }

          // 3. Quick Actions glass card entrance
          if (quickActionsRef.current) {
            if (isMobileOrTablet || !ScrollTrigger) {
              gsap.set(quickActionsRef.current, { clearProps: 'all' });
            } else {
              gsap.from(quickActionsRef.current, {
                y: 20,
                opacity: 0.8,
                duration: 0.5,
                ease: 'power2.out',
                clearProps: 'all',
                scrollTrigger: {
                  trigger: quickActionsRef.current,
                  start: 'top 98%',
                  once: true
                }
              });
            }
          }
        });

        if (ScrollTrigger) {
          refreshTimer = setTimeout(() => {
            if (!cancelled) ScrollTrigger.refresh();
          }, 150);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      if (ctx) ctx.revert();
    };
  }, []);

  // 3D Card Hover Physics
  const handleCardMouseMove = (e) => {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateX = ((y - rect.height / 2) / rect.height) * -8;
    const rotateY = ((x - rect.width / 2) / rect.width) * 8;

    getGsap()
      .then((gsap) => {
        gsap.to(card, {
          rotateX,
          rotateY,
          transformPerspective: 1000,
          duration: 0.3,
          ease: 'power2.out'
        });
      })
      .catch(() => {});
  };

  const handleCardMouseLeave = (e) => {
    const card = e.currentTarget;
    getGsap()
      .then((gsap) => {
        gsap.to(card, {
          rotateX: 0,
          rotateY: 0,
          duration: 0.6,
          ease: 'elastic.out(1, 0.4)'
        });
      })
      .catch(() => {});
  };

  // Animate activity items when filters change or more items are loaded
  useEffect(() => {
    const isMobileDevice = typeof window !== 'undefined' && window.innerWidth < 768;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isMobileDevice || reduceMotion || !activityListRef.current) return;
    let cancelled = false;
    const items = activityListRef.current.querySelectorAll('.activity-item');
    if (items.length > 0) {
      getGsap()
        .then((gsap) => {
          if (cancelled || !activityListRef.current) return;
          gsap.from(items, {
            opacity: 0,
            y: 10,
            duration: 0.35,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'all'
          });
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [activeFilter, visibleCount]);

  // Assemble dynamic activities strictly from real database entities (zero mock items)
  const allActivities = [
    ...projects.slice(0, 5).map((p) => ({
      id: 'proj-' + p.id,
      type: 'project',
      title: p.title || 'Portfolio Project',
      sub: p.category || 'Full-Stack Application',
      iconElement: <i className="fa-solid fa-layer-group text-yellow-400" />,
      iconBg: 'rgba(0, 240, 255, 0.1)',
      iconBorder: '1px solid rgba(0, 240, 255, 0.2)',
      badgeClass: 'success',
      badgeIcon: 'fa-check-circle',
      badgeText: p.status === 'published' ? 'Live' : 'Draft',
      time: p.updatedAt ? new Date(p.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently',
      actionLabel: 'Manage Projects',
      actionTab: 'projects',
      source: p.liveDemoUrl || 'Live Deployment'
    })),
    ...certificates.slice(0, 5).map((c) => {
      const isAws = (c.title || '').toLowerCase().includes('aws') || (c.issuer || '').toLowerCase().includes('amazon');
      return {
        id: 'cert-' + c.id,
        type: 'certificate',
        title: c.title || 'Technical Certificate',
        sub: `${c.issuer || 'Credential'} · ${c.issueDate || 'Verified'}`,
        iconElement: <i className={`fa-solid ${isAws ? 'fa-award text-amber-400' : 'fa-certificate text-purple-400'}`} />,
        iconBg: 'rgba(162,89,255,0.1)',
        iconBorder: '1px solid rgba(162,89,255,0.2)',
        badgeClass: 'info',
        badgeIcon: 'fa-shield-halved',
        badgeText: 'Verified',
        time: c.issueDate || 'Verified',
        actionLabel: 'Manage Certificates',
        actionTab: 'certificates',
        source: c.issuer || 'Online Certification'
      };
    }),
    ...messages.slice(0, 5).map((m) => ({
      id: 'msg-' + m.id,
      type: 'message',
      title: `Message: ${m.subject || 'Portfolio Inquiry'}`,
      sub: `from ${m.email || m.name || 'visitor'}`,
      iconElement: <i className="fa-solid fa-envelope" style={{ color: '#f59e0b' }} />,
      iconBg: 'rgba(245,158,11,0.1)',
      iconBorder: '1px solid rgba(245,158,11,0.2)',
      badgeClass: 'warn',
      badgeIcon: 'fa-envelope-open',
      badgeText: m.status === 'unread' ? 'New' : 'Read',
      time: m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
      actionLabel: 'Open Messages Inbox',
      actionTab: 'messages',
      source: m.email || 'Contact Form'
    }))
  ];

  // Filtering by chip & search query
  const filteredActivities = allActivities.filter((item) => {
    const matchesFilter = activeFilter === 'all' || item.type === activeFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      q === '' ||
      item.title.toLowerCase().includes(q) ||
      item.sub.toLowerCase().includes(q) ||
      item.type.toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  const displayedActivities = filteredActivities.slice(0, visibleCount);
  const canLoadMore = visibleCount < filteredActivities.length;

  const handleLoadMore = () => {
    playTick();
    setVisibleCount((prev) => prev + 2);
    setTimeout(() => {
      if (activityListRef.current) {
        activityListRef.current.scrollBy({ top: 110, behavior: 'smooth' });
      }
      try {
        if (typeof window !== 'undefined' && window.ScrollTrigger) window.ScrollTrigger.refresh();
      } catch (_e) {}
    }, 120);
  };

  const handleShowLess = () => {
    playTick();
    setVisibleCount(4);
    if (activityListRef.current) {
      activityListRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setTimeout(() => {
      try {
        if (typeof window !== 'undefined' && window.ScrollTrigger) window.ScrollTrigger.refresh();
      } catch (_e) {}
    }, 120);
  };

  return (
    <div className="space-y-8">
      {/* 0. TOP ACTION BANNER — consistent with all other admin tabs */}
      <div className="admin-proj-top-banner">
        <div>
          <h1 className="text-xl font-bold text-white">Portfolio Dashboard</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Overview of portfolio metrics, recent activity, and quick actions.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleRunReadinessAudit}
            disabled={isAuditing}
            className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2 font-mono text-xs font-semibold text-amber-300 hover:bg-amber-500/20 hover:border-amber-400/60 transition-all inline-flex items-center gap-2 disabled:opacity-50"
          >
            <i className={`fa-solid ${isAuditing ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
            <span>{isAuditing ? 'Auditing...' : 'AI Readiness Audit'}</span>
          </button>
          <div className="md:hidden">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="btn-create-project"
              onClick={() => showToast('Live portfolio opened in new tab')}
            >
              <i className="fa-solid fa-arrow-up-right-from-square" />
              <span>View Live Site</span>
            </a>
          </div>
        </div>
      </div>

      {/* 4 STATS CARDS */}
      <div className="stats-grid" ref={statsGridRef}>
        {/* Card 1: Live Projects */}
        <div
          className="stat-card"
          onClick={() => {
            playTick();
            onSelectTab('projects');
          }}
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-header">
            <div className="stat-label">Live Projects</div>
            <div className="stat-icon icon-cyan">
              <i className="fa-solid fa-layer-group" />
            </div>
          </div>
          <div>
            <div className="stat-value cyan">{publishedCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-arrow-trend-up" style={{ color: 'var(--accent-2)' }} />
              <span>{projects.length} total registered</span>
            </div>
          </div>
        </div>

        {/* Card 2: Certificates */}
        <div
          className="stat-card"
          onClick={() => {
            playTick();
            onSelectTab('certificates');
          }}
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-header">
            <div className="stat-label">Certificates</div>
            <div className="stat-icon icon-purple">
              <i className="fa-solid fa-certificate" />
            </div>
          </div>
          <div>
            <div className="stat-value purple">{certCount}</div>
            <div className="stat-trend">
              <i className="fa-solid fa-check-double" style={{ color: 'var(--accent-1)' }} />
              <span>Verified credentials</span>
            </div>
          </div>
        </div>

        {/* Card 3: Messages */}
        <div
          className="stat-card"
          onClick={() => {
            playTick();
            onSelectTab('messages');
          }}
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-header">
            <div className="stat-label">Messages</div>
            <div className="stat-icon icon-orange">
              <i className="fa-regular fa-envelope" />
            </div>
          </div>
          <div>
            <div className="stat-value orange">{unreadMsgCount}</div>
            <div className="stat-trend">
              {unreadMsgCount > 0 ? (
                <>
                  <i className="fa-solid fa-bell" style={{ color: '#f59e0b' }} />
                  <span>{unreadMsgCount} unread incoming</span>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-circle-check" style={{ color: 'var(--accent-2)' }} />
                  <span>Inbox all caught up</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Card 4: System & AI Engine */}
        <div
          className="stat-card"
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
        >
          <div className="stat-header">
            <div className="stat-label">System &amp; AI</div>
            <div className="stat-icon icon-green">
              <i className="fa-solid fa-server" />
            </div>
          </div>
          <div>
            <div
              className={`stat-value ${systemStatus.health === 'Degraded' ? '' : 'green'}`}
              style={{ fontSize: '22px', color: systemStatus.health === 'Degraded' ? '#f59e0b' : undefined }}
            >
              {systemStatus.health}
            </div>
            <div className="stat-trend">
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  background: systemStatus.health === 'Degraded' ? '#f59e0b' : 'var(--accent-2)',
                  borderRadius: '50%',
                  display: 'inline-block',
                  boxShadow: systemStatus.health === 'Degraded' ? 'none' : '0 0 10px var(--accent-2)'
                }}
              />
              <span>{systemStatus.aiLabel || systemStatus.db || 'Verifying...'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* AI PORTFOLIO READINESS AUDIT PANEL */}
      {auditResult && (
        <div className="glass-card-admin p-5 rounded-2xl border border-amber-400/30 bg-[#0b1120]/90 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-amber-400/15 text-amber-300 border border-amber-400/30">
                  Score: {auditResult.score}/100
                </span>
                <span className="text-xs font-semibold text-white">{auditResult.headline}</span>
              </div>
              {auditResult.topPriority && (
                <p className="text-xs text-slate-400 mt-1">{auditResult.topPriority}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setAuditResult(null)}
              className="text-xs font-mono text-slate-400 hover:text-white px-2.5 py-1 rounded-lg border border-white/10"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {(auditResult.checks || []).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  playTick();
                  if (c.tab) onSelectTab(c.tab);
                }}
                className="text-left rounded-xl border border-white/10 hover:border-amber-400/40 bg-black/35 p-3 transition group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white group-hover:text-amber-300 transition">
                    {c.title}
                  </span>
                  <span className="text-[10px] font-mono uppercase text-amber-400">Open →</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{c.detail}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* RECENT ACTIVITY GLASS CARD */}
      <div className="glass-card-admin" ref={recentActivityRef}>
        <div className="card-header">
          <h2 className="card-title">
            <i className="fa-solid fa-wave-square" />
            <span>Recent Activity</span>
          </h2>
          <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)' }}>
            Live feed
          </span>
        </div>

        {/* Filter Chips & Search Input */}
        <div className="activity-controls">
          <div className="activity-filters">
            {[
              { id: 'all', label: 'All' },
              { id: 'project', label: 'Projects' },
              { id: 'certificate', label: 'Certificates' },
              { id: 'message', label: 'Messages' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`filter-chip ${activeFilter === f.id ? 'active' : ''}`}
                onClick={() => {
                  playTick();
                  setActiveFilter(f.id);
                  setVisibleCount(4);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="activity-search-wrap">
            <i className="fa-solid fa-magnifying-glass activity-search-icon" />
            <input
              type="text"
              className="activity-search-input"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(4);
              }}
              placeholder="Search activity..."
            />
          </div>
        </div>

        {/* Activity Items List */}
        <div className="activity-list" ref={activityListRef}>
          {displayedActivities.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)', fontSize: '13px' }}>
              <i className="fa-solid fa-search" style={{ fontSize: '24px', opacity: 0.3, marginBottom: '12px', display: 'block' }} />
              No activity matches your criteria.
            </div>
          ) : (
            displayedActivities.map((act) => (
              <div
                key={act.id}
                className="activity-item"
                onClick={() => {
                  playTick();
                  onOpenDetailModal(act);
                }}
              >
                <div
                  className="table-icon"
                  style={{
                    background: act.iconBg,
                    border: act.iconBorder
                  }}
                >
                  {act.iconElement}
                </div>
                <div style={{ flexGrow: 1, minWidth: 0 }}>
                  <div className="table-title truncate">{act.title}</div>
                  <div className="table-sub truncate">{act.sub}</div>
                </div>
                <span className={`badge ${act.badgeClass}`}>
                  {act.badgeIcon && <i className={`fa-solid ${act.badgeIcon}`} />}
                  {act.badgeText}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Load More & Show Less Controls */}
        <div className="load-more-wrap">
          {canLoadMore ? (
            <button
              type="button"
              className="load-more-btn"
              onClick={handleLoadMore}
            >
              <span>Load more</span>
              <i className="fa-solid fa-chevron-down" />
            </button>
          ) : (
            <span className="activity-all-loaded-pill">
              <i className="fa-solid fa-check-circle" style={{ color: 'var(--accent-2)' }} />
              <span>All activity loaded ({filteredActivities.length})</span>
            </span>
          )}

          {visibleCount > 4 && (
            <button
              type="button"
              className="load-more-btn show-less-btn"
              onClick={handleShowLess}
              title="Collapse to 4 items"
            >
              <span>Show less</span>
              <i className="fa-solid fa-chevron-up" />
            </button>
          )}
        </div>
      </div>

      {/* QUICK ACTIONS ROW */}
      <div className="glass-card-admin quick-actions-card" ref={quickActionsRef} style={{ padding: '24px' }}>
        <div className="quick-actions">
          <div
            className="action-btn"
            role="button"
            tabIndex={0}
            onClick={() => {
              playTick();
              onOpenAddProject();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                playTick();
                onOpenAddProject();
              }
            }}
          >
            <div className="action-icon">
              <i className="fa-solid fa-plus" />
            </div>
            <div className="action-info">
              <h3>Add New Project</h3>
              <p>Showcase your latest work</p>
            </div>
          </div>

          <div
            className="action-btn"
            role="button"
            tabIndex={0}
            onClick={() => {
              playTick();
              onSelectTab('messages');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                playTick();
                onSelectTab('messages');
              }
            }}
          >
            <div className="action-icon" style={{ color: '#f59e0b' }}>
              <i className="fa-regular fa-envelope-open" />
            </div>
            <div className="action-info">
              <h3>Check Messages</h3>
              <p>{unreadMsgCount} unread messages</p>
            </div>
          </div>

          <div
            className="action-btn"
            role="button"
            tabIndex={0}
            onClick={() => {
              playTick();
              onSelectTab('profile');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                playTick();
                onSelectTab('profile');
              }
            }}
          >
            <div className="action-icon" style={{ color: 'var(--accent-2)' }}>
              <i className="fa-solid fa-user-pen" />
            </div>
            <div className="action-info">
              <h3>Update Profile</h3>
              <p>Edit bio and social links</p>
            </div>
          </div>

          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="action-btn"
            onClick={() => {
              playTick();
              showToast('Live site opened in new tab');
            }}
          >
            <div className="action-icon" style={{ color: 'var(--accent-3)' }}>
              <i className="fa-solid fa-arrow-up-right-from-square" />
            </div>
            <div className="action-info">
              <h3>View Live Site</h3>
              <p>Check deployed version</p>
            </div>
          </a>
        </div>
      </div>
    </div>
  );
}

export default AdminOverview;
