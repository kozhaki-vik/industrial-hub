import React, { useState, useEffect } from 'react';
import {
  Crosshair,
  Hammer,
  Package,
  Pickaxe,
  Shirt,
  Wrench,
  HeartPulse,
  Apple,
  Flame,
  ShieldAlert,
  Box,
  Cog,
  Zap,
  Sparkles,
} from 'lucide-react';
import { getRustCategoryIconUrl } from '../data/rustCategories';

const FALLBACK_ICONS = {
  weapons: Crosshair,
  construction: Hammer,
  items: Package,
  resources: Pickaxe,
  attire: Shirt,
  tools: Wrench,
  medical: HeartPulse,
  food: Apple,
  ammunition: Flame,
  traps: ShieldAlert,
  misc: Box,
  components: Cog,
  electrical: Zap,
  fun: Sparkles,
};

// Cache missing CDN category icon URLs so we never spam failed network requests
const failedIconUrls = new Set();

export default function RustCategoryIcon({
  categoryKey,
  size = 'w-5 h-5',
  className = '',
  alt = '',
}) {
  const cleanKey = String(categoryKey || '').trim().toLowerCase();
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI?.assets);
  const primaryUrl = getRustCategoryIconUrl(cleanKey, isElectron);
  const fallbackUrl = getRustCategoryIconUrl(cleanKey, false);

  const [useFallback, setUseFallback] = useState(false);
  const activeUrl = useFallback ? fallbackUrl : primaryUrl;
  const [failed, setFailed] = useState(() => !activeUrl || failedIconUrls.has(activeUrl));

  useEffect(() => {
    setUseFallback(false);
    setFailed(!primaryUrl || failedIconUrls.has(primaryUrl));
  }, [primaryUrl]);

  const FallbackIcon = FALLBACK_ICONS[cleanKey] || Box;

  if (!cleanKey || failed || !activeUrl || failedIconUrls.has(activeUrl)) {
    return <FallbackIcon className={`${size} text-slate-400 dark:text-slate-500 shrink-0 ${className}`} />;
  }

  return (
    <img
      key={activeUrl}
      src={activeUrl}
      alt={alt}
      loading="lazy"
      className={`${size} object-contain grayscale opacity-80 shrink-0 ${className}`}
      onError={() => {
        failedIconUrls.add(activeUrl);
        if (!useFallback && fallbackUrl && fallbackUrl !== activeUrl && !failedIconUrls.has(fallbackUrl)) {
          setUseFallback(true);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
