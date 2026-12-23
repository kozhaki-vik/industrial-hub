import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

/**
 * Compact circular "?" tooltip rendered in a portal so it is never clipped
 * by overflow-hidden containers or viewport edges. No backdrop-blur for GPU performance.
 */
export default function InfoTooltip({
  text,
  title,
  position = 'top',
  maxWidthClass = 'max-w-[260px]',
  size = 'sm',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);
  const tooltipRef = useRef(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;

    const tipEl = tooltipRef.current;
    const tipWidth = tipEl ? tipEl.offsetWidth : 240;
    const tipHeight = tipEl ? tipEl.offsetHeight : 64;

    let placeTop = position === 'top';
    if (placeTop && rect.top - tipHeight - gap < margin) {
      placeTop = false;
    } else if (!placeTop && rect.bottom + tipHeight + gap > vh - margin) {
      if (rect.top - tipHeight - gap >= margin) {
        placeTop = true;
      }
    }

    const top = placeTop
      ? Math.max(margin, rect.top - tipHeight - gap)
      : Math.min(vh - tipHeight - margin, rect.bottom + gap);

    const centerX = rect.left + rect.width / 2;
    const left = Math.max(margin, Math.min(vw - tipWidth - margin, centerX - tipWidth / 2));

    setCoords({ top, left, placement: placeTop ? 'top' : 'bottom' });
  }, [position]);

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();
    const rafId = requestAnimationFrame(updatePosition);
    const handleClose = () => setOpen(false);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
    };
  }, [open, updatePosition]);

  if (!text) return null;

  const sizeClass =
    size === 'xs'
      ? 'w-4 h-4 text-[10px]'
      : 'w-4.5 h-4.5 text-[11px]';

  return (
    <span className={`inline-flex items-center shrink-0 align-middle ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={title || 'Info'}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`${sizeClass} rounded-full bg-slate-200/80 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-orange-500/15 hover:text-orange-500 dark:hover:text-orange-400 hover:border-orange-400/50 transition-colors font-bold leading-none inline-flex items-center justify-center cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-orange-500/30`}
      >
        ?
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              zIndex: 9999,
            }}
            className={`${maxWidthClass} px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-slate-100 border border-slate-700/80 shadow-xl text-xs font-normal leading-relaxed pointer-events-none text-left`}
          >
            {text}
          </div>,
          document.body
        )}
    </span>
  );
}
