import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playTick } from '../../../utils/audio';

export function computeContextMenuPosition(clientX, clientY) {
  if (typeof window === 'undefined') return { x: clientX, y: clientY };
  const pad = 12;
  const approxW = 228;
  const approxH = 360;
  const x = Math.max(pad, Math.min(clientX, window.innerWidth - approxW - pad));
  const y = Math.max(pad, Math.min(clientY, window.innerHeight - approxH - pad));
  return { x, y };
}

export function getButtonMenuCoordinates(event) {
  if (!event || !event.currentTarget) return { x: 20, y: 20 };
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: rect.right - 220,
    y: rect.bottom + 6
  };
}

export function AdminContextMenu({
  visible = false,
  x = 0,
  y = 0,
  title = '',
  items = [],
  onClose
}) {
  const menuRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [coords, setCoords] = useState({ left: x, top: y });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!visible || typeof window === 'undefined') return;
    const el = menuRef.current;
    const width = el ? el.offsetWidth : 224;
    const height = el ? el.offsetHeight : 320;
    const pad = 12;
    const clampedLeft = Math.max(pad, Math.min(x, window.innerWidth - width - pad));
    const clampedTop = Math.max(pad, Math.min(y, window.innerHeight - height - pad));
    setCoords({ left: clampedLeft, top: clampedTop });
  }, [visible, x, y, items.length]);

  useEffect(() => {
    if (!visible) return undefined;
    const handleOutside = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      onCloseRef.current?.();
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    const handleScrollOrResize = () => onCloseRef.current?.();

    const timer = setTimeout(() => {
      document.addEventListener('click', handleOutside);
      document.addEventListener('contextmenu', handleOutside);
    }, 0);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleOutside);
      document.removeEventListener('contextmenu', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [visible]);

  if (!visible || typeof document === 'undefined' || items.length === 0) {
    return null;
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={title || 'Item actions'}
      className="admin-context-menu"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {title && (
        <div className="admin-context-menu-header">
          <span className="truncate">{title}</span>
        </div>
      )}
      {items.map((item, idx) => (
        <React.Fragment key={item.id || idx}>
          <button
            type="button"
            role="menuitem"
            disabled={Boolean(item.disabled)}
            onClick={(e) => {
              e.stopPropagation();
              if (item.disabled) return;
              playTick();
              onClose?.();
              item.onClick?.();
            }}
            className={`admin-context-item ${item.danger ? 'danger' : ''}`}
          >
            {item.icon && <i className={`${item.icon} ${item.iconClass || ''}`} />}
            <span className="flex-1 text-left truncate">{item.label}</span>
            {item.badge && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400">
                {item.badge}
              </span>
            )}
          </button>
          {item.dividerAfter && <div className="admin-context-divider" />}
        </React.Fragment>
      ))}
    </div>,
    document.body
  );
}

export default AdminContextMenu;
