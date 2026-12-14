import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/App';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import './styles/globals.css';

if (typeof window !== 'undefined') {
  // Load external font & icon stylesheets asynchronously right after first paint (non-render-blocking)
  const loadFonts = () => {
    if (!document.querySelector('link[href*="fonts.googleapis.com"]')) {
      const gf = document.createElement('link');
      gf.rel = 'stylesheet';
      gf.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=JetBrains+Mono:wght@400;500;700&family=Jost:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
      document.head.appendChild(gf);
    }
  };

  const loadIcons = () => {
    if (!document.querySelector('link[href*="font-awesome"]')) {
      const fa = document.createElement('link');
      fa.rel = 'stylesheet';
      fa.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css';
      document.head.appendChild(fa);
    }
  };

  const deferredEvents = ['scroll', 'wheel', 'pointerdown', 'touchstart', 'keydown'];
  const cleanupDeferred = () => {
    deferredEvents.forEach((evt) => window.removeEventListener(evt, loadDeferredStyles));
    window.removeEventListener('mousemove', loadDeferredOnRealMove);
  };
  const loadDeferredStyles = () => {
    window.__earlyUserInteraction = true;
    loadFonts();
    loadIcons();
    cleanupDeferred();
  };
  const loadDeferredOnRealMove = (e) => {
    if (e && !(e.clientX > 0 || e.clientY > 0)) return;
    loadDeferredStyles();
  };

  deferredEvents.forEach((evt) => window.addEventListener(evt, loadDeferredStyles, { passive: true, once: true }));
  window.addEventListener('mousemove', loadDeferredOnRealMove, { passive: true });

  window.requestAnimationFrame(() => {
    loadIcons();
    loadFonts();
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
