import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { runOnIdle, cancelIdle } from '../../utils/idle';
import { isAdminOrLoginPath, consumeSessionReferrer, sendTelemetryEvent } from '../../utils/telemetry';

export function TelemetryTracker() {
  const location = useLocation();
  const lastPathRef = useRef('');

  useEffect(() => {
    const currentPath = location.pathname || '/';
    if (isAdminOrLoginPath(currentPath)) {
      lastPathRef.current = currentPath;
      return undefined;
    }

    if (currentPath === lastPathRef.current) return undefined;
    lastPathRef.current = currentPath;

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    let handle = null;
    const timer = setTimeout(() => {
      handle = runOnIdle(() => {
        const type = currentPath.startsWith('/projects/') ? 'project_view' : 'page_view';
        const referrer = consumeSessionReferrer();
        sendTelemetryEvent({
          type,
          path: currentPath,
          title: (typeof document !== 'undefined' && document.title) || currentPath,
          referrer
        });
      }, { timeout: 1500 });
    }, isMobile ? 1200 : 750);

    return () => {
      clearTimeout(timer);
      cancelIdle(handle);
    };
  }, [location.pathname]);

  return null;
}
