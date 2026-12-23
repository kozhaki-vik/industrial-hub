import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Static skeleton block — strictly NO animate-pulse / backdrop-blur for GPU performance.
 */
export function SkeletonBox({ className = '', ...props }) {
  return (
    <div
      aria-hidden="true"
      className={`bg-slate-200/70 dark:bg-slate-800/60 rounded-lg ${className}`}
      {...props}
    />
  );
}

/**
 * Compact status pill with a single lightweight 14-16px CSS spinner next to stage text.
 */
export function LoadingStatusBadge({ text, className = '' }) {
  if (!text) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-xs ${className}`}
    >
      <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

/**
 * Generic static card skeleton.
 */
export function SkeletonCard({ lines = 2, hasIcon = true, hasFooter = false, className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-4 ${className}`}
    >
      <div className="flex items-start gap-3">
        {hasIcon && <SkeletonBox className="w-10 h-10 rounded-xl shrink-0" />}
        <div className="flex-1 space-y-2 pt-0.5">
          <SkeletonBox className="h-4 w-3/5" />
          {Array.from({ length: Math.max(1, lines - 1) }).map((_, i) => (
            <SkeletonBox key={i} className={`h-3 ${i % 2 === 0 ? 'w-4/5' : 'w-2/3'}`} />
          ))}
        </div>
      </div>
      {hasFooter && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <SkeletonBox className="h-3.5 w-20" />
          <SkeletonBox className="h-9 w-28 rounded-xl" />
        </div>
      )}
    </div>
  );
}

/**
 * Generic static list row skeleton.
 */
export function SkeletonRow({ hasIcon = true, hasAction = true, className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {hasIcon && <SkeletonBox className="w-9 h-9 rounded-lg shrink-0" />}
        <div className="space-y-1.5 flex-1">
          <SkeletonBox className="h-4 w-1/2 max-w-[240px]" />
          <SkeletonBox className="h-3 w-3/4 max-w-[360px]" />
        </div>
      </div>
      {hasAction && <SkeletonBox className="h-6 w-16 shrink-0" />}
    </div>
  );
}

/**
 * Storage & Cleaner structural skeleton (mirrors metrics + 3 quick cards + cache + Steam list).
 */
export function CleanerSkeleton({ statusText }) {
  return (
    <div className="space-y-6">
      {statusText && (
        <div>
          <LoadingStatusBadge text={statusText} />
        </div>
      )}

      {/* Summary metrics strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <SkeletonBox className="h-3.5 w-32" />
            <SkeletonBox className="h-7 w-24" />
          </div>
        ))}
      </div>

      {/* 3 quick cleanup cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <SkeletonBox className="w-10 h-10 rounded-xl" />
            <div className="space-y-2">
              <SkeletonBox className="h-4 w-2/3" />
              <SkeletonBox className="h-3 w-full" />
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <SkeletonBox className="h-3 w-20" />
                <SkeletonBox className="h-5 w-16" />
              </div>
              <SkeletonBox className="h-10 w-full rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {/* Safe cache block */}
      <div
        aria-hidden="true"
        className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex items-center justify-between pb-2">
          <div className="flex items-center gap-3">
            <SkeletonBox className="w-10 h-10 rounded-xl" />
            <div className="space-y-1.5">
              <SkeletonBox className="h-4 w-44" />
              <SkeletonBox className="h-3 w-64" />
            </div>
          </div>
          <SkeletonBox className="h-7 w-24" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonRow key={i} />
        ))}
      </div>

      {/* Steam games list block */}
      <div
        aria-hidden="true"
        className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          <div className="flex items-center gap-3">
            <SkeletonBox className="w-10 h-10 rounded-xl" />
            <SkeletonBox className="h-4 w-48" />
          </div>
          <div className="flex gap-2">
            <SkeletonBox className="h-9 w-44 rounded-xl" />
            <SkeletonBox className="h-9 w-44 rounded-xl" />
          </div>
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonRow key={i} hasIcon={false} />
        ))}
      </div>
    </div>
  );
}

/**
 * Devices battery monitor skeleton (2-column grid matching device cards).
 */
export function DevicesSkeleton({ statusText }) {
  return (
    <div className="space-y-4">
      {statusText && (
        <div>
          <LoadingStatusBadge text={statusText} />
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <SkeletonBox className="w-11 h-11 rounded-xl" />
                <div className="space-y-2">
                  <SkeletonBox className="h-4 w-36" />
                  <SkeletonBox className="h-3 w-24" />
                </div>
              </div>
              <SkeletonBox className="h-7 w-14" />
            </div>
            <SkeletonBox className="h-2.5 w-full rounded-full" />
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <SkeletonBox className="h-5 w-32" />
              <SkeletonBox className="h-5 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Power Outages skeleton (status + location + 24h timeline cards).
 */
export function PowerOutagesSkeleton({ statusText }) {
  return (
    <div className="space-y-5">
      {statusText && (
        <div>
          <LoadingStatusBadge text={statusText} />
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          aria-hidden="true"
          className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5"
        >
          <div className="flex items-center gap-4">
            <SkeletonBox className="w-14 h-14 rounded-2xl" />
            <div className="space-y-2 flex-1">
              <SkeletonBox className="h-3 w-24" />
              <SkeletonBox className="h-6 w-48" />
              <SkeletonBox className="h-3.5 w-36" />
            </div>
          </div>
          <SkeletonBox className="h-16 w-full rounded-xl" />
        </div>
        <div
          aria-hidden="true"
          className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <SkeletonBox className="h-4 w-36" />
          <SkeletonBox className="h-10 w-full rounded-xl" />
          <div className="grid grid-cols-4 gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <SkeletonBox key={i} className="h-9 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
      {[0, 1].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <SkeletonBox className="h-4 w-28" />
            <SkeletonBox className="h-6 w-32 rounded-full" />
          </div>
          <SkeletonBox className="h-9 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

/**
 * Schemes catalog sidebar skeleton.
 */
export function SchemesSidebarSkeleton({ statusText, count = 3 }) {
  return (
    <div className="space-y-2.5">
      {statusText && <LoadingStatusBadge text={statusText} className="w-full justify-center" />}
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2.5"
        >
          <SkeletonBox className="h-4 w-3/4" />
          <div className="flex items-center gap-1.5">
            <SkeletonBox className="h-4 w-16" />
            <SkeletonBox className="h-4 w-14" />
            <SkeletonBox className="h-4 w-12 ml-auto" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Conveyors template list skeleton.
 */
export function ConveyorsSkeleton({ statusText, count = 4 }) {
  return (
    <div className="space-y-4">
      {statusText && (
        <div>
          <LoadingStatusBadge text={statusText} />
        </div>
      )}
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-col sm:flex-row gap-3"
        >
          <div className="flex-1 space-y-3">
            <SkeletonBox className="h-5 w-44" />
            <div className="grid grid-cols-10 gap-1.5 max-w-[560px]">
              {Array.from({ length: 10 }).map((__, j) => (
                <SkeletonBox key={j} className="aspect-square rounded-md" />
              ))}
            </div>
          </div>
          <div className="sm:w-36 shrink-0 space-y-2 sm:border-l border-slate-100 dark:border-slate-800 sm:pl-3">
            <SkeletonBox className="h-4 w-12 ml-auto" />
            <SkeletonBox className="h-9 w-full rounded-lg" />
            <SkeletonBox className="h-9 w-full rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Seasonal Effects settings skeleton.
 */
export function SeasonalSkeleton({ statusText }) {
  return (
    <div className="space-y-5">
      {statusText && (
        <div>
          <LoadingStatusBadge text={statusText} />
        </div>
      )}
      <div
        aria-hidden="true"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-6"
      >
        <div className="flex items-center justify-between pb-5 border-b border-slate-100 dark:border-slate-800">
          <SkeletonBox className="h-5 w-56" />
          <SkeletonBox className="h-7 w-12 rounded-full" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBox key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SkeletonBox className="h-24 rounded-xl" />
          <SkeletonBox className="h-24 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Account section skeleton inside Settings.
 */
export function AccountSettingsSkeleton({ statusText }) {
  return (
    <div className="space-y-3">
      {statusText && <LoadingStatusBadge text={statusText} />}
      <div
        aria-hidden="true"
        className="flex items-center justify-between gap-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/70 dark:border-slate-800 p-3.5"
      >
        <div className="flex items-center gap-3 flex-1">
          <SkeletonBox className="w-11 h-11 rounded-full shrink-0" />
          <div className="space-y-1.5 flex-1">
            <SkeletonBox className="h-4 w-36" />
            <SkeletonBox className="h-3 w-48" />
          </div>
        </div>
        <SkeletonBox className="h-8 w-28 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * Generic config section skeleton (Binds / Graphics while reading cfgs).
 */
export function ConfigSectionSkeleton({ statusText }) {
  return (
    <div className="space-y-4 py-2">
      {statusText && <LoadingStatusBadge text={statusText} />}
      <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SkeletonBox className="h-28 rounded-xl" />
        <SkeletonBox className="h-28 rounded-xl" />
        <SkeletonBox className="h-28 rounded-xl" />
        <SkeletonBox className="h-28 rounded-xl" />
      </div>
    </div>
  );
}
