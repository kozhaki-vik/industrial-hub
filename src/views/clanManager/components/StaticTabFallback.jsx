import React from 'react';

export default function StaticTabFallback() {
  return (
    <div className="space-y-4 w-full max-w-5xl 2xl:max-w-6xl py-2">
      <div className="h-7 w-56 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
      <div className="h-4 w-80 max-w-full rounded-lg bg-slate-200/50 dark:bg-slate-800/40" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        <div className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800" />
        <div className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800" />
      </div>
      <div className="h-44 rounded-2xl bg-slate-100 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800" />
    </div>
  );
}
