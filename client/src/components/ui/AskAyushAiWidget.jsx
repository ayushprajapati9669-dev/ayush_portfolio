import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { playTick } from '../../utils/audio';
import { useSmoothScroll } from '../common/SmoothScrollProvider';
import { MarkdownView } from '../common/MarkdownView';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { askPortfolioAi } from '../../services/api';

export function AskAyushAiWidget() {
  const location = useLocation();
  const { appState } = usePortfolio();
  const isAdmin = location.pathname.startsWith('/admin') || location.pathname.startsWith('/login');
  const lenis = useSmoothScroll();
  const [isOpen, setIsOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isScrollingDown, setIsScrollingDown] = useState(false);
  const [activeProjectContext, setActiveProjectContext] = useState(null);
  const [aiModeBadge, setAiModeBadge] = useState('AI Assistant');

  const routeSuggestions = useMemo(() => {
    const publishedProjects = (appState.projects || []).filter((p) => !p.status || p.status === 'published');
    const firstProj = publishedProjects[0]?.title;
    const path = location.pathname || '/';
    if (path.startsWith('/skills')) {
      return [
        'What are all the skills listed in his portfolio?',
        'Check fit for a Backend / MERN Developer role',
        firstProj ? `Tell me about ${firstProj}` : 'What projects has he built?'
      ];
    }
    if (path.startsWith('/certificates')) {
      return [
        'Which verified certificates has he earned?',
        'What skills are covered across his credentials?',
        'What is his academic background & CGPA?'
      ];
    }
    if (path.startsWith('/projects')) {
      return [
        firstProj ? `Tell me about ${firstProj}` : 'Show all published projects',
        'What backend technologies does he use?',
        'How can I contact him?'
      ];
    }
    if (path.startsWith('/journey') || path.startsWith('/about')) {
      return [
        'What is his academic background & CGPA?',
        'What are his LeetCode problem solving stats?',
        'Summarize his milestones and highlights'
      ];
    }
    return [
      firstProj ? `Tell me about ${firstProj}` : 'What projects has he built?',
      'What skills are listed in his portfolio?',
      'What is his academic background & CGPA?',
      'What are his LeetCode problem solving stats?'
    ];
  }, [appState.projects, location.pathname]);

  useEffect(() => {
    let lastY = window.scrollY || 0;
    let ticking = false;
    let idleRestoreTimer = null;

    const handleScroll = () => {
      const currentScroll = window.scrollY || 0;
      setShowScrollTop(currentScroll > 80);

      if (!ticking) {
        window.requestAnimationFrame(() => {
          const diff = currentScroll - lastY;
          if (window.innerWidth < 768 && !isOpen) {
            if (diff > 12 && currentScroll > 80) {
              setIsScrollingDown(true);
              if (idleRestoreTimer) clearTimeout(idleRestoreTimer);
              idleRestoreTimer = setTimeout(() => setIsScrollingDown(false), 900);
            } else if (diff < -8 || currentScroll <= 80) {
              if (idleRestoreTimer) clearTimeout(idleRestoreTimer);
              setIsScrollingDown(false);
            }
          } else {
            if (idleRestoreTimer) clearTimeout(idleRestoreTimer);
            setIsScrollingDown(false);
          }
          lastY = Math.max(0, currentScroll);
          ticking = false;
        });
        ticking = true;
      }
    };

    setShowScrollTop((window.scrollY || 0) > 80);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (idleRestoreTimer) clearTimeout(idleRestoreTimer);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isOpen]);

  const scrollToTop = () => {
    playTick('click');
    if (lenis) {
      lenis.scrollTo(0, {
        duration: 1.25,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const [messages, setMessages] = useState(() => [
    {
      id: 'msg-init',
      sender: 'ai',
      text: "Hi! I'm **Ask Ayush AI**, grounded strictly in his live published portfolio data. Ask about his skills, projects, certificates, LeetCode stats, or paste a job description to check role fit.",
      timestamp: 'Just now',
      followUps: routeSuggestions
    }
  ]);
  const [inputVal, setInputVal] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const handleSendRef = useRef(null);

  useEffect(() => {
    const handleOpenAi = (e) => {
      playTick('click');
      setIsOpen(true);
      const detail = e?.detail || {};
      if (detail.projectSlug || detail.projectTitle) {
        setActiveProjectContext({
          slug: detail.projectSlug || '',
          title: detail.projectTitle || detail.projectSlug || 'Selected Project'
        });
      }
      if (detail.question && handleSendRef.current) {
        setTimeout(() => {
          handleSendRef.current(detail.question, detail.projectSlug || '');
        }, 120);
      }
    };
    window.addEventListener('ams-open-ask-ai', handleOpenAi);
    if (typeof window !== 'undefined' && window.__pendingAskAiDetail) {
      const pendingDetail = window.__pendingAskAiDetail;
      delete window.__pendingAskAiDetail;
      handleOpenAi({ detail: pendingDetail });
    }
    return () => window.removeEventListener('ams-open-ask-ai', handleOpenAi);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [isOpen, messages]);

  const handleSend = async (queryText, overrideProjectSlug) => {
    const q = (queryText || inputVal).trim();
    if (!q || loading) return;

    playTick('click');
    const userMsg = {
      id: 'msg-' + Date.now(),
      sender: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const historySnapshot = messages.slice(-4).map((m) => ({
      sender: m.sender,
      text: m.text
    }));
    const targetSlug = overrideProjectSlug !== undefined ? overrideProjectSlug : (activeProjectContext?.slug || '');

    setMessages((prev) => [...prev, userMsg]);
    setInputVal('');
    setLoading(true);

    try {
      const data = await askPortfolioAi({
        question: q,
        projectSlug: targetSlug,
        history: historySnapshot
      });
      playTick('notification');
      if (data?.source === 'gemini') {
        setAiModeBadge('Gemini AI');
      } else {
        setAiModeBadge('Portfolio AI');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: 'msg-ai-' + Date.now(),
          sender: 'ai',
          text: data.answer || data.reply || "I found relevant details in Ayush's portfolio context.",
          followUps: data.followUps || [],
          relatedProject: data.relatedProject || null,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (err) {
      const errMsg = err?.message && /too many ai requests/i.test(err.message)
        ? err.message
        : 'Unable to reach the portfolio AI assistant right now. Please try again in a moment, or explore the Projects, Skills, and Contact pages directly.';
      setMessages((prev) => [
        ...prev,
        {
          id: 'msg-err-' + Date.now(),
          sender: 'ai',
          text: errMsg,
          retryPayload: { question: q, projectSlug: targetSlug },
          followUps: routeSuggestions.slice(0, 2),
          timestamp: 'Just now'
        }
      ]);
    } finally {
      setLoading(false);
    }
  };
  handleSendRef.current = handleSend;

  if (isAdmin) return null;

  return (
    <>
      {/* Floating Trigger Control (Bottom Center: Ask Ayush AI) */}
      {!isOpen && (
        <div
          className={`fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-[990] flex items-center transition-all duration-300 ease-out ${
            isScrollingDown ? 'translate-y-20 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'
          }`}
        >
          <button
            onClick={() => {
              playTick('click');
              setIsOpen(true);
            }}
            className="group relative flex items-center gap-2 sm:gap-2.5 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full bg-[#080e1a]/92 hover:bg-[#0c1526] border border-yellow-500/35 hover:border-yellow-400 text-white shadow-[0_10px_35px_rgba(0,0,0,0.6),0_0_15px_rgba(212,175,55,0.1)] backdrop-blur-xl transition-all duration-300 hover:scale-105 active:scale-95"
            aria-label="Open Ask Ayush AI Assistant"
          >
            {/* Pulsing indicator */}
            <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-yellow-500" />
            </span>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <i className="fa-solid fa-wand-magic-sparkles text-xs text-yellow-400 group-hover:rotate-12 transition-transform" />
              <span className="font-mono text-xs font-semibold tracking-wide whitespace-nowrap">
                <span className="inline sm:hidden">Ask AI</span>
                <span className="hidden sm:inline">Ask Ayush AI</span>
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Floating Back to Top Button (Right Side: bottom-right corner) */}
      <div
        className={`fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[990] transition-all duration-300 ease-out ${
          isScrollingDown ? 'translate-y-20 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
      >
        <button
          type="button"
          onClick={scrollToTop}
          className={`group relative flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#080e1a]/92 hover:bg-[#0c1526] border border-yellow-500/35 hover:border-yellow-400 text-yellow-400 hover:text-white shadow-[0_10px_35px_rgba(0,0,0,0.6),0_0_15px_rgba(212,175,55,0.1)] backdrop-blur-xl transition-all duration-300 hover:scale-110 active:scale-95 ${
            showScrollTop ? 'opacity-100 shadow-[0_0_20px_rgba(234,179,8,0.25)]' : 'opacity-85'
          }`}
          title="Back to Top"
          aria-label="Back to top"
        >
          <i className="fa-solid fa-arrow-up text-xs transition-transform duration-300 group-hover:-translate-y-0.5" />
        </button>
      </div>

      {/* Floating Chat Drawer */}
      {isOpen && (
        <div className="fixed bottom-4 sm:bottom-6 right-3 sm:right-6 z-[995] w-[calc(100vw-24px)] max-w-[420px] h-[560px] max-h-[85vh] flex flex-col rounded-2xl bg-[#070c16]/95 border border-yellow-500/30 shadow-[0_20px_60px_rgba(0,0,0,0.8),0_0_40px_rgba(0,240,255,0.15)] backdrop-blur-2xl overflow-hidden font-sans animate-fadeIn">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3 bg-[#0c1424] border-b border-yellow-500/20">
            <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden" data-testid="ai-header-left">
              <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-lg bg-gradient-to-br from-yellow-500/20 to-blue-600/20 border border-yellow-500/30 flex items-center justify-center text-yellow-400 shadow-inner">
                <i className="fa-solid fa-brain text-xs" />
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <h4 className="text-white text-xs font-bold flex items-center gap-1.5 min-w-0">
                  <span className="truncate">Ask Ayush AI</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 whitespace-nowrap">
                    {aiModeBadge}
                  </span>
                </h4>
                <p
                  className="text-[10px] text-white/40 font-mono truncate"
                  title={activeProjectContext ? `Focus: ${activeProjectContext.title}` : 'Live Portfolio Context'}
                >
                  {activeProjectContext ? `Focus: ${activeProjectContext.title}` : 'Live Portfolio Context'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" data-testid="ai-header-right">
              <button
                type="button"
                onClick={() => {
                  playTick('click');
                  setInputVal('Check fit for this job description: ');
                  setTimeout(() => inputRef.current?.focus(), 40);
                }}
                className="px-2 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-[10px] font-mono text-cyan-300 hover:bg-cyan-500/20 transition whitespace-nowrap shrink-0"
                title="Paste a Job Description to check grounded skills match & gaps"
              >
                JD Fit
              </button>
              {activeProjectContext && (
                <button
                  type="button"
                  onClick={() => setActiveProjectContext(null)}
                  className="px-1.5 py-0.5 rounded bg-yellow-500/10 border border-yellow-500/25 text-[9px] font-mono text-yellow-300 hover:bg-yellow-500/20 transition whitespace-nowrap shrink-0"
                  title="Clear focused project filter"
                >
                  <span className="hidden sm:inline">Clear Focus ✕</span>
                  <span className="sm:hidden">Clear ✕</span>
                </button>
              )}
              <button
                onClick={() => {
                  playTick('click');
                  setIsOpen(false);
                }}
                className="w-7 h-7 shrink-0 rounded-lg hover:bg-white/10 text-white/50 hover:text-white transition flex items-center justify-center"
                title="Close AI Assistant"
                aria-label="Close AI Assistant"
              >
                <i className="fa-solid fa-xmark text-xs" />
              </button>
            </div>
          </div>

          {/* Chat Messages Body */}
          <div
            className="flex-1 p-4 overflow-y-auto space-y-3.5 text-xs"
            style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(0,240,255,0.15) transparent' }}
          >
            {messages.map((m, mIdx) => {
              const isAi = m.sender === 'ai';
              const activeFollowUps = m.id === 'msg-init' ? routeSuggestions : (m.followUps || []);
              const isLatestAiMsg = mIdx === messages.length - 1;
              return (
                <div key={m.id} className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl p-3 leading-relaxed ${
                      isAi
                        ? 'bg-[#0f1a2e] text-slate-200 border border-yellow-500/20 rounded-tl-sm'
                        : 'bg-gradient-to-r from-yellow-500 to-blue-600 text-black font-medium rounded-tr-sm shadow-md'
                    }`}
                  >
                    {isAi ? (
                      <MarkdownView
                        content={m.text}
                        className="ask-ai-markdown !text-xs !leading-relaxed text-slate-200 [&_p]:mb-1.5 [&_p:last-child]:mb-0 [&_ul]:my-1.5 [&_ul]:pl-4 [&_ul]:list-disc [&_ol]:my-1.5 [&_ol]:pl-4 [&_ol]:list-decimal [&_li]:my-0.5 [&_h1]:text-sm [&_h1]:font-bold [&_h1]:text-white [&_h1]:mt-2 [&_h1]:mb-1 [&_h2]:text-xs [&_h2]:font-bold [&_h2]:text-white [&_h2]:mt-2 [&_h2]:mb-1 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-yellow-300 [&_h3]:mt-1.5 [&_h3]:mb-1 [&_a]:text-yellow-300 [&_a]:underline [&_code]:bg-white/10 [&_code]:px-1 [&_code]:rounded [&_strong]:text-white"
                      />
                    ) : (
                      <p className="whitespace-pre-wrap">{m.text}</p>
                    )}

                    {/* Related Project Preview Pill */}
                    {m.relatedProject && (
                      <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] font-mono">
                        <span className="text-yellow-300 font-medium truncate">
                          📁 {m.relatedProject.title}
                        </span>
                        <Link
                          to={m.relatedProject.slug ? `/projects/${encodeURIComponent(m.relatedProject.slug)}` : '/projects'}
                          onClick={() => {
                            playTick('click');
                            setIsOpen(false);
                          }}
                          className="text-white hover:text-yellow-300 underline underline-offset-2 shrink-0 ml-2"
                        >
                          {m.relatedProject.slug ? 'View Case Study →' : 'View Projects →'}
                        </Link>
                      </div>
                    )}
                  </div>

                  <span className="text-[9px] text-white/30 font-mono mt-1 px-1">
                    {m.timestamp}
                  </span>

                  {/* Follow-up / Suggestion Chips for latest AI message */}
                  {isAi && isLatestAiMsg && (activeFollowUps.length > 0 || m.retryPayload) && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {m.retryPayload && (
                        <button
                          type="button"
                          onClick={() => handleSend(m.retryPayload.question, m.retryPayload.projectSlug)}
                          className="text-[10px] font-mono px-2 py-1 rounded-lg bg-yellow-500/15 hover:bg-yellow-500/25 border border-yellow-500/35 text-yellow-300 transition text-left"
                        >
                          Retry ↻
                        </button>
                      )}
                      {activeFollowUps.map((chip, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSend(chip)}
                          className="text-[10px] font-mono px-2 py-1 rounded-lg bg-white/5 hover:bg-yellow-500/15 border border-white/10 hover:border-yellow-500/30 text-white/70 hover:text-yellow-300 transition text-left"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-yellow-400 text-xs font-mono p-2">
                <i className="fa-solid fa-circle-notch animate-spin" />
                <span>Thinking...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="p-3 bg-[#0a101d] border-t border-white/5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend(inputVal);
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={() => playTick('tick')}
                placeholder="Ask about MongoDB, projects, hiring..."
                className="flex-1 bg-[#050810] border border-white/10 focus:border-yellow-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 outline-none font-mono focus:ring-1 focus:ring-yellow-500/30 transition"
              />
              <button
                type="submit"
                disabled={!inputVal.trim() || loading}
                className="w-9 h-9 rounded-xl bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-black flex items-center justify-center transition-all shadow-[0_0_15px_rgba(0,240,255,0.3)] shrink-0"
              aria-label="Send message"
              >
                <i className="fa-solid fa-paper-plane text-xs" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
