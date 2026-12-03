import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePortfolio } from '../../app/providers/ThemeProvider';
import { playTick, setSwitchPreset, getSoundSettings, startLofiAmbient, stopLofiAmbient, isLofiPlaying } from '../../utils/audio';
import { askPortfolioAi } from '../../services/api';
import { sendTelemetryEvent } from '../../utils/telemetry';

function renderAnsiText(text) {
  if (!text || typeof text !== 'string') return text;
  if (!text.includes('\x1b[')) return text;

  const parts = [];
  const regex = /\x1b\[(\d+)m/g;
  let lastIndex = 0;
  let currentColor = null;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({
        text: text.substring(lastIndex, match.index),
        color: currentColor
      });
    }
    const code = match[1];
    if (code === '0') {
      currentColor = null;
    } else if (code === '36') {
      currentColor = 'text-cyan-400 font-semibold';
    } else if (code === '32') {
      currentColor = 'text-emerald-400 font-semibold';
    } else if (code === '33') {
      currentColor = 'text-yellow-400 font-semibold';
    } else if (code === '31') {
      currentColor = 'text-rose-400 font-semibold';
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({
      text: text.substring(lastIndex),
      color: currentColor
    });
  }

  return parts.map((part, i) => (
    <span key={i} className={part.color || undefined}>
      {part.text}
    </span>
  ));
}

export function DeveloperCliDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [inputVal, setInputVal] = useState('');
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [logs, setLogs] = useState(() => [
    {
      type: 'banner',
      content: [
        '  █████╗ ██╗   ██╗██╗   ██╗███████╗██╗  ██╗   ████████╗███████╗██████╗ ███╗   ███╗',
        ' ██╔══██╗╚██╗ ██╔╝██║   ██║██╔════╝██║  ██║   ╚══██╔══╝██╔════╝██╔══██╗████╗ ████║',
        ' ███████║ ╚████╔╝ ██║   ██║███████╗███████║█████╗██║   █████╗  ██████╔╝██╔████╔██║',
        ' ██╔══██║  ╚██╔╝  ██║   ██║╚════██║██╔══██║╚════╝██║   ██╔══╝  ██╔══██╗██║╚██╔╝██║',
        ' ██║  ██║   ██║   ╚██████╔╝███████║██║  ██║      ██║   ███████╗██║  ██║██║ ╚═╝ ██║',
        ' ╚═╝  ╚═╝   ╚═╝    ╚═════╝ ╚══════╝╚═╝  ╚═╝      ╚═╝   ╚══════╝╚═╝  ╚═╝╚═╝     ╚═╝'
      ].join('\n')
    },
    {
      type: 'info',
      content: '⚡ Welcome to Ayush\'s High-Performance Developer Terminal v2.4 (x86_64-apple-darwin/linux-gnu)'
    },
    {
      type: 'system',
      content: 'Type \x1b[36m"help"\x1b[0m for available commands, or try \x1b[32m"sudo hire"\x1b[0m / \x1b[33m"whoami"\x1b[0m.'
    }
  ]);

  const { appState, showToast } = usePortfolio();
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef(null);
  const terminalEndRef = useRef(null);
  const containerRef = useRef(null);
  const wasOpenRef = useRef(false);
  const currentPathRef = useRef('/');
  currentPathRef.current = location.pathname || '/';

  // Toggle terminal listener: Ctrl + ~ / Ctrl + ` or custom event
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Toggle with Ctrl+` or Ctrl+~ or Cmd+`
      if ((e.ctrlKey || e.metaKey) && (e.key === '`' || e.key === '~' || e.code === 'Backquote')) {
        e.preventDefault();
        playTick('click');
        setIsOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    const handleCustomOpen = () => {
      playTick('click');
      setIsOpen((prev) => !prev);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('ams-open-terminal', handleCustomOpen);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('ams-open-terminal', handleCustomOpen);
    };
  }, [isOpen]);

  // Focus input on open and record telemetry when launched on public pages
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      sendTelemetryEvent({
        type: 'cli_launch',
        path: currentPathRef.current || '/',
        title: 'Terminal CLI Opened'
      });
    }
    wasOpenRef.current = isOpen;

    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
        terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [isOpen]);

  // Auto-scroll when logs change
  useEffect(() => {
    if (isOpen) {
      terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isOpen]);

  const addLog = (entry) => {
    setLogs((prev) => [...prev, entry]);
  };

  const handleCommand = async (rawCmd) => {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;

    // Save to history
    setHistory((prev) => [...prev, trimmed]);
    setHistoryIndex(-1);

    // Echo input
    addLog({ type: 'input', content: trimmed });

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (cmd) {
      case 'help': {
        addLog({
          type: 'output',
          content: [
            'AVAILABLE COMMANDS:',
            '  help                      → Show this list of available commands',
            '  whoami                    → Telemetry & visitor environment diagnostics',
            '  cat bio.txt               → View Ayush\'s engineering bio & mission statement',
            '  projects [--tag=NAME]     → List featured full-stack & systems projects',
            '  ask <question>            → Ask Ayush AI about stack, projects, CGPA, or hiring',
            '  skills                    → Interactive matrix of technical proficiencies',
            '  leetcode                  → Pull live verified LeetCode problem-solving metrics',
            '  architecture              → High-level microservices & portfolio blueprint',
            '  api                       → Explore interactive API sandbox endpoints',
            '  sudo hire                 → Instant trigger: Hire & Direct Engagement modal',
            '  theme <name>              → Switch theme: cyberpunk | midnight | ocean | synthwave | tokyo',
            '  sound <preset>            → Switch keyboard preset: blue | brown | cream | default | mute',
            '  lofi <on|off>             → Toggle ambient Lo-Fi generative binaural soundscape',
            '  clear                     → Clear terminal buffer',
            '  exit                      → Close this developer CLI drawer'
          ].join('\n')
        });
        break;
      }

      case 'whoami': {
        const nav = typeof window !== 'undefined' ? window.navigator : {};
        const screenRes = typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height} (${window.devicePixelRatio}x DPR)` : 'Unknown';
        const tz = Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || 'UTC';
        const conn = nav.connection ? `${nav.connection.effectiveType || '4g'} (~${nav.connection.downlink || 10}Mbps)` : 'Broadband / Ethernet';
        const browser = nav.userAgent ? nav.userAgent.split(') ')[nav.userAgent.split(') ').length - 1] : 'Modern Browser';
        const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
        const protoLabel = isHttps ? 'HTTPS Encrypted Transport' : 'HTTP Local / Dev Context';
        const secLabel = isHttps
          ? 'Secure HTTPS Origin (HSTS / CSP Enforced)'
          : 'Localhost Browser Context (Plain HTTP)';

        addLog({
          type: 'output',
          content: [
            'VISITOR TELEMETRY & CLIENT DIAGNOSTICS:',
            `  • Remote Host:       ${window.location.hostname} (${protoLabel})`,
            `  • Client Platform:   ${nav.platform || 'Client Device'}`,
            `  • Viewport Matrix:   ${window.innerWidth}x${window.innerHeight} on ${screenRes}`,
            `  • Timezone Offset:   ${tz} (${new Date().toLocaleTimeString()})`,
            `  • Network Link:      ${conn}`,
            `  • User-Agent Node:   ${browser}`,
            `  • Security State:    ${secLabel}`
          ].join('\n')
        });
        break;
      }

      case 'cat': {
        if (args[0] === 'bio.txt' || args[0] === 'bio') {
          const profile = appState.profile || {};
          const degreeLine = [profile.education?.degree, profile.education?.college].filter(Boolean).join(' · ') || 'B.Tech in Computer Science & Engineering';
          const bioSnippet = Array.isArray(profile.aboutBio) && profile.aboutBio[0] ? profile.aboutBio[0] : 'Building full-stack MERN applications and modern AI integrations.';
          addLog({
            type: 'output',
            content: [
              `======================= [ BIO.TXT ] =======================`,
              `Name:        ${profile.displayName || profile.name || 'Ayush Prajapati'}`,
              `Headline:    ${profile.headline || 'From blank screen to live product.'}`,
              `Location:    ${profile.location || profile.education?.location || 'Bhopal, Madhya Pradesh, India'}`,
              `Education:   ${degreeLine}${profile.education?.cgpa ? ` (${profile.education.cgpa})` : ''}`,
              `Status:      ${profile.availabilityLabel || 'Open to Full-Stack & Software Engineering roles'}`,
              `Summary:     ${bioSnippet}`,
              `============================================================`
            ].join('\n')
          });
        } else {
          addLog({ type: 'error', content: `cat: ${args[0] || 'file'}: No such file. Try 'cat bio.txt'.` });
        }
        break;
      }

      case 'projects': {
        const tagArg = args.find((a) => a.startsWith('--tag='));
        const tagFilter = tagArg ? tagArg.replace('--tag=', '').toLowerCase() : null;
        let projs = (appState.projects || []).filter((p) => !p.status || p.status === 'published');
        if (tagFilter) {
          projs = projs.filter(
            (p) =>
              (Array.isArray(p.technologies) && p.technologies.some((t) => t.toLowerCase().includes(tagFilter))) ||
              (Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(tagFilter))) ||
              (p.category && p.category.toLowerCase().includes(tagFilter))
          );
        }

        if (projs.length === 0) {
          addLog({ type: 'output', content: `No projects found matching tag: "${tagFilter}". Showing top 3 featured:` });
          projs = (appState.projects || []).filter((p) => !p.status || p.status === 'published').slice(0, 3);
        }

        const projectLines = projs.slice(0, 6).map((p, i) => {
          const stack = Array.isArray(p.technologies) && p.technologies.length > 0 ? p.technologies : (Array.isArray(p.tags) ? p.tags : []);
          const tagsStr = stack.slice(0, 3).join(', ');
          const titleStr = String(p.title || 'Untitled').padEnd(28);
          return `  [${i + 1}] ${titleStr} | ${tagsStr.padEnd(30)} | ${p.liveDemoUrl || p.githubUrl || 'Internal'}`;
        });

        addLog({
          type: 'output',
          content: [
            `PROJECT DIRECTORY (${projs.length} verified repositories):`,
            '  #   Project Title                 Stack/Tags                      Endpoint / Repo',
            '  --- ---------------------------- ------------------------------ ------------------',
            ...projectLines,
            '',
            '  * Navigate to /projects or /projects/:id for comprehensive deep-dive case studies.'
          ].join('\n')
        });
        break;
      }

      case 'skills': {
        const skills = appState.skills || [];
        const byCat = {};
        skills.forEach((s) => {
          if (!s || typeof s !== 'object') return;
          if (Array.isArray(s.items)) {
            const c = s.category || s.categoryName || s.name || 'Core Technologies';
            const visibleNames = s.items
              .filter((item) => item && item.isVisible !== false && item.name)
              .map((item) => item.name);
            if (visibleNames.length > 0) {
              byCat[c] = [...(byCat[c] || []), ...visibleNames];
            }
          } else if (s.name) {
            const c = s.category || 'Core Technologies';
            if (!byCat[c]) byCat[c] = [];
            byCat[c].push(s.name);
          }
        });

        const lines = Object.entries(byCat).map(([cat, list]) => {
          return `  ▸ ${cat.toUpperCase()}:\n    ${list.join(' • ')}`;
        });

        addLog({
          type: 'output',
          content: [
            'TECHNICAL PROFICIENCY MATRIX (Production-Tested Stack):',
            ...lines
          ].join('\n')
        });
        break;
      }

      case 'leetcode': {
        addLog({ type: 'output', content: 'Fetching live LeetCode stats for @ayush7162...' });
        try {
          const res = await fetch('/api/public/leetcode-stats');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const s = data.stats;
          if (!s || s.totalSolved === undefined) throw new Error('Stats unavailable');
          addLog({
            type: 'output',
            content: [
              `LEETCODE PROBLEM SOLVING METRICS (Live Profile: ${s.username || 'ayush7162'}):`,
              `  • Problems Solved:     ${s.totalSolved} / ${s.totalQuestions || 'N/A'}`,
              `  • Easy / Med / Hard:   ${s.easySolved ?? '-'} / ${s.mediumSolved ?? '-'} / ${s.hardSolved ?? '-'}`,
              `  • Global Ranking:      ${s.ranking ? `#${Number(s.ranking).toLocaleString()}` : 'N/A'}`,
              `  • Acceptance Rate:     ${s.acceptanceRate !== undefined ? `${s.acceptanceRate}%` : 'N/A'}`,
              `  • Verified Live URL:   ${s.profileUrl || 'https://leetcode.com/u/ayush7162/'}`
            ].join('\n')
          });
        } catch (_e) {
          addLog({
            type: 'error',
            content: 'Unable to fetch live LeetCode metrics right now. View profile directly: https://leetcode.com/u/ayush7162/'
          });
        }
        break;
      }

      case 'sudo': {
        if (args[0] === 'hire' || args[0] === 'contact') {
          addLog({
            type: 'system',
            content: '⚡ [ROOT ELEVATION GRANTED]: Direct contact dispatch sequence initialized...'
          });
          playTick('notification');
          setTimeout(() => {
            setIsOpen(false);
            navigate('/contact');
            showToast('Direct recruiter hotline opened! Let\'s build together.');
          }, 800);
        } else {
          addLog({ type: 'error', content: `sudo: ${args.join(' ')}: Operation not permitted. Did you mean "sudo hire"?` });
        }
        break;
      }

      case 'hire':
      case 'contact': {
        addLog({ type: 'system', content: 'Redirecting to Direct Engagement & Contact Form...' });
        playTick('notification');
        setTimeout(() => {
          setIsOpen(false);
          navigate('/contact');
        }, 600);
        break;
      }

      case 'architecture': {
        addLog({
          type: 'output',
          content: [
            'PORTFOLIO SYSTEM ARCHITECTURE (MERN + Three.js):',
            '',
            '  [React 18 + Vite]  <-- HTTPS JSON + Cookie Auth -->  [Express API Server]',
            '     (Three.js WebGL + Tailwind)                        ├── Validation & Rate Limits',
            '                                                        ├── Gemini AI Assistant',
            '                                                        └── Visitor Telemetry',
            '                                                                │',
            '                                        ┌───────────────────────┴───────────────────────┐',
            '                                        ▼                                               ▼',
            '                               [MongoDB Persistence]                           [Cloudinary / Uploads]',
            '',
            '  * Interactive case study deep-dives available inside /projects/:slug.'
          ].join('\n')
        });
        break;
      }

      case 'api': {
        addLog({
          type: 'output',
          content: [
            'PORTFOLIO PUBLIC API ENDPOINTS:',
            '  • GET  /api/health                  Server status & DB connection state',
            '  • GET  /api/public/bootstrap        Profile, published projects, skills, certificates & settings',
            '  • GET  /api/public/projects/:slug   Published project case study detail',
            '  • GET  /api/public/leetcode-stats   Live LeetCode problem-solving telemetry',
            '  • POST /api/public/contact          Validated visitor inquiry persistence',
            '  • POST /api/public/ask-ai           Context-aware AI portfolio assistant'
          ].join('\n')
        });
        break;
      }

      case 'theme': {
        addLog({
          type: 'info',
          content: 'Portfolio is locked to the unified Luxury Obsidian & Gold editorial design system. Theme palette feature has been removed.'
        });
        showToast('Unified Luxury Gold Design System Active');
        break;
      }

      case 'sound': {
        const preset = args[0]?.toLowerCase();
        const validPresets = ['blue', 'brown', 'cream', 'default', 'mute'];
        if (validPresets.includes(preset)) {
          setSwitchPreset(preset);
          playTick('click');
          addLog({
            type: 'system',
            content: `Mechanical switch preset updated to: \x1b[33m${preset.toUpperCase()}\x1b[0m`
          });
          showToast(`Sound preset: ${preset.toUpperCase()}`);
        } else {
          addLog({
            type: 'error',
            content: `Invalid preset. Available: ${validPresets.join(' | ')}. Example: "sound cream"`
          });
        }
        break;
      }

      case 'lofi': {
        const action = args[0]?.toLowerCase();
        if (action === 'on' || action === 'play') {
          startLofiAmbient();
          addLog({ type: 'system', content: '🎵 Ambient Lo-Fi generative binaural soundscape started.' });
          showToast('Lo-Fi coder music enabled');
        } else if (action === 'off' || action === 'stop') {
          stopLofiAmbient();
          addLog({ type: 'system', content: '🔇 Ambient Lo-Fi coder soundscape paused.' });
          showToast('Lo-Fi coder music paused');
        } else {
          const playing = isLofiPlaying();
          if (playing) {
            stopLofiAmbient();
            addLog({ type: 'system', content: '🔇 Lo-Fi coder soundscape turned OFF.' });
          } else {
            startLofiAmbient();
            addLog({ type: 'system', content: '🎵 Lo-Fi coder soundscape turned ON.' });
          }
        }
        break;
      }

      case 'ask':
      case 'ai': {
        const question = args.join(' ').replace(/^["']|["']$/g, '').trim();
        if (!question) {
          addLog({
            type: 'system',
            content: 'Usage: ask <your question>  (Example: ask What stack did Ayush use in Airbnb Clone?)'
          });
          break;
        }
        addLog({ type: 'system', content: '✨ Querying Ask Ayush AI...' });
        try {
          const data = await askPortfolioAi({ question });
          const cleanText = (data.answer || data.reply || 'No response available.').replace(/\*\*/g, '');
          addLog({
            type: 'output',
            content: `\x1b[33m[AI • ${data.source === 'gemini' ? 'Gemini' : 'Hybrid RAG'}]\x1b[0m\n${cleanText}`
          });
        } catch (err) {
          addLog({
            type: 'error',
            content: `AI query failed: ${err.message}`
          });
        }
        break;
      }

      case 'clear':
      case 'cls': {
        setLogs([]);
        break;
      }

      case 'exit':
      case 'quit': {
        setIsOpen(false);
        break;
      }

      default: {
        addLog({
          type: 'error',
          content: `zsh: command not found: ${cmd}. Type "help" to view all accessible developer routines.`
        });
        break;
      }
    }
  };

  const handleKeyDown = (e) => {
    // Keystroke sound
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') {
      playTick('click');
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommand(inputVal);
      setInputVal('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length > 0) {
        const nextIdx = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
        setHistoryIndex(nextIdx);
        setInputVal(history[nextIdx] || '');
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (history.length > 0 && historyIndex !== -1) {
        const nextIdx = historyIndex + 1;
        if (nextIdx >= history.length) {
          setHistoryIndex(-1);
          setInputVal('');
        } else {
          setHistoryIndex(nextIdx);
          setInputVal(history[nextIdx] || '');
        }
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const available = ['help', 'whoami', 'cat bio.txt', 'projects', 'ask ', 'skills', 'leetcode', 'architecture', 'api', 'sudo hire', 'theme', 'sound', 'lofi', 'clear', 'exit'];
      const match = available.find((c) => c.startsWith(inputVal.trim().toLowerCase()));
      if (match) {
        setInputVal(match);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="Developer CLI Terminal"
      className="terminal-drawer-panel fixed inset-0 !z-[9999999] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md transition-all animate-fadeIn"
      style={{ zIndex: 9999999 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsOpen(false);
      }}
    >
      <div
        ref={containerRef}
        className={`w-full ${
          isMaximized ? 'h-full max-w-full rounded-none' : 'max-w-4xl h-[82vh] sm:h-[580px] max-h-[calc(100vh-5.5rem)] rounded-2xl'
        } bg-[#080d14]/98 border border-yellow-500/35 shadow-[0_25px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(212,175,55,0.12)] flex flex-col font-mono text-xs overflow-hidden backdrop-blur-2xl transition-all duration-200 mt-6 sm:mt-10`}
      >
        {/* Terminal Title Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#0e1622]/90 border-b border-yellow-500/20 select-none">
          <div className="flex items-center gap-2">
            {/* Traffic Lights */}
            <button
              onClick={() => setIsOpen(false)}
              className="w-3 h-3 rounded-full bg-rose-500/80 hover:bg-rose-400 transition-colors flex items-center justify-center group"
              title="Close terminal (Esc)"
              aria-label="Close terminal"
            >
              <i className="fa-solid fa-xmark text-[8px] text-black opacity-0 group-hover:opacity-100" />
            </button>
            <button
              onClick={() => setIsMaximized((prev) => !prev)}
              className="w-3 h-3 rounded-full bg-amber-500/80 hover:bg-amber-400 transition-colors flex items-center justify-center group"
              title="Toggle maximize"
              aria-label="Toggle maximize terminal"
            >
              <i className="fa-solid fa-up-right-and-down-left-from-center text-[7px] text-black opacity-0 group-hover:opacity-100" />
            </button>
            <button
              onClick={() => setLogs([])}
              className="w-3 h-3 rounded-full bg-emerald-500/80 hover:bg-emerald-400 transition-colors flex items-center justify-center group"
              title="Clear terminal buffer"
              aria-label="Clear terminal buffer"
            >
              <i className="fa-solid fa-broom text-[7px] text-black opacity-0 group-hover:opacity-100" />
            </button>
            <span className="ml-2 text-yellow-400/80 text-[11px] font-semibold tracking-wide flex items-center gap-1.5">
              <i className="fa-solid fa-terminal text-[10px]" />
              ayush@portfolio: ~ (zsh - interactive)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              CONNECTED
            </span>
            <span className="text-[10px] text-white/40 hidden md:inline">Ctrl + ~ to toggle</span>
            <button
              onClick={() => setIsOpen(false)}
              className="text-white/40 hover:text-white px-1.5 py-0.5 rounded hover:bg-white/10 transition"
              aria-label="Close terminal"
            >
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
        </div>

        {/* Terminal Body / Output */}
        <div
          className="flex-1 p-4 overflow-y-auto space-y-2 selection:bg-yellow-500/30 selection:text-yellow-200"
          style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(0,240,255,0.2) transparent' }}
          onClick={() => inputRef.current?.focus()}
        >
          {logs.map((log, index) => {
            if (log.type === 'banner') {
              return (
                <pre
                  key={index}
                  className="text-yellow-400/90 font-mono text-[9px] sm:text-[10px] leading-tight select-none overflow-x-auto"
                >
                  {log.content}
                </pre>
              );
            }
            if (log.type === 'input') {
              return (
                <div key={index} className="flex items-center gap-2 text-yellow-300">
                  <span className="text-emerald-400 font-bold select-none">➜</span>
                  <span className="text-yellow-400 select-none">~</span>
                  <span className="text-white font-medium">{log.content}</span>
                </div>
              );
            }
            if (log.type === 'system') {
              return (
                <div key={index} className="text-emerald-400/90 whitespace-pre-wrap">
                  {renderAnsiText(log.content)}
                </div>
              );
            }
            if (log.type === 'error') {
              return (
                <div key={index} className="text-rose-400 whitespace-pre-wrap">
                  {renderAnsiText(log.content)}
                </div>
              );
            }
            return (
              <div key={index} className="text-white/80 whitespace-pre-wrap leading-relaxed">
                {renderAnsiText(log.content)}
              </div>
            );
          })}

          {/* Active Input Line */}
          <div className="flex items-center gap-2 pt-1">
            <span className="text-emerald-400 font-bold select-none">➜</span>
            <span className="text-yellow-400 select-none">~</span>
            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent text-white outline-none border-none font-mono text-xs focus:ring-0 p-0"
              placeholder="Type a command (try 'help' or 'sudo hire')..."
              autoComplete="off"
              spellCheck="false"
            />
          </div>
          <div ref={terminalEndRef} />
        </div>

        {/* Terminal Status / Footer Bar */}
        <div className="px-4 py-1.5 bg-[#0b121c] border-t border-yellow-500/10 flex items-center justify-between text-[10px] text-white/50 select-none">
          <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto">
            <button
              onClick={() => handleCommand('help')}
              className="hover:text-yellow-400 transition underline underline-offset-2"
            >
              help
            </button>
            <button
              onClick={() => handleCommand('whoami')}
              className="hover:text-yellow-400 transition underline underline-offset-2"
            >
              whoami
            </button>
            <button
              onClick={() => handleCommand('projects')}
              className="hover:text-yellow-400 transition underline underline-offset-2"
            >
              projects
            </button>
            <button
              onClick={() => handleCommand('leetcode')}
              className="hover:text-yellow-400 transition underline underline-offset-2"
            >
              leetcode
            </button>
            <button
              onClick={() => handleCommand('sudo hire')}
              className="text-amber-400 hover:text-amber-300 font-semibold transition underline underline-offset-2"
            >
              sudo hire
            </button>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-white/40">
            <span>[Tab] autocomplete</span>
            <span>•</span>
            <span>[↑↓] history</span>
          </div>
        </div>
      </div>
    </div>
  );
}
