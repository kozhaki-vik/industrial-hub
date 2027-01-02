import React, { useState, useMemo } from 'react';
import { Zap, Cpu, Box } from 'lucide-react';
import { getRustItemIconUrls } from '../services/schemesService';

/**
 * Reusable Rust item/component icon with `hub-asset://` -> GitHub CDN -> Lucide fallback.
 */
export default function RustItemIcon({
  shortname,
  alt = '',
  className = 'w-7 h-7',
  fallbackIcon: FallbackProp = null,
  fallbackType = 'cpu',
  fallbackClassName = '',
}) {
  const cleanName = typeof shortname === 'string' ? shortname.trim() : '';
  const urls = useMemo(() => getRustItemIconUrls(cleanName), [cleanName]);
  const [imgState, setImgState] = useState({ key: cleanName, stage: 0 });
  const stage = imgState.key === cleanName ? imgState.stage : 0;

  const src = stage === 0 ? urls.primary : stage === 1 ? urls.fallback : '';

  if (!src || stage >= 2) {
    if (FallbackProp) {
      return (
        <FallbackProp
          className={`${className} ${fallbackClassName}`}
          aria-hidden="true"
        />
      );
    }
    const FallbackIcon = fallbackType === 'zap' ? Zap : fallbackType === 'box' ? Box : Cpu;
    return (
      <span
        className={`inline-flex items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800 text-orange-500 shrink-0 ${className} ${fallbackClassName}`}
        aria-hidden="true"
      >
        <FallbackIcon className="w-3/5 h-3/5" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      loading="lazy"
      onError={() => {
        if (stage === 0 && urls.primary !== urls.fallback && urls.fallback) {
          setImgState({ key: cleanName, stage: 1 });
        } else {
          setImgState({ key: cleanName, stage: 2 });
        }
      }}
      className={`object-contain select-none shrink-0 ${className}`}
    />
  );
}
