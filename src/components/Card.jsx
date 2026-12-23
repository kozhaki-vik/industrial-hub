import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function Card({ title, description, icon: Icon, value, onClick, isGlowing, disabled = false, badge, titleAddon }) {
  const { t } = useTranslation();

  const handleClick = (e) => {
    if (disabled) return;
    if (onClick) onClick(e);
  };

  const containerClasses = disabled
    ? 'bg-white/70 dark:bg-slate-900/60 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 p-6 opacity-60 cursor-not-allowed select-none relative overflow-hidden'
    : `bg-white dark:bg-slate-900 rounded-2xl border ${isGlowing ? 'border-blue-400 dark:border-blue-500 ring-2 ring-blue-500/25 shadow-md shadow-blue-500/15' : 'border-slate-200 dark:border-slate-800'} p-6 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-orange-300 dark:hover:border-orange-500 hover:shadow-lg hover:shadow-slate-200/50 dark:hover:shadow-black/50 cursor-pointer group`;

  return (
    <div onClick={handleClick} className={containerClasses}>
      <div className="flex items-start justify-between mb-4">
        <div className={`w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center transition-colors duration-200 ${!disabled ? 'group-hover:bg-orange-50 dark:group-hover:bg-orange-500/10 group-hover:text-orange-600 dark:group-hover:text-orange-500 text-slate-400' : 'text-slate-400'}`}>
          <Icon className="w-5 h-5" />
        </div>
        {disabled ? (
          <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            {badge || t('status_inactive')}
          </span>
        ) : (
          <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 transition-[color,transform] duration-200 group-hover:text-orange-500 group-hover:translate-x-1" />
        )}
      </div>
      <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-1 flex items-center gap-2">
        <span>{title}</span>
        {titleAddon}
      </h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-4">{description}</p>
      
      {value && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{t('current_status')}</span>
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{value}</span>
        </div>
      )}
    </div>
  );
}
