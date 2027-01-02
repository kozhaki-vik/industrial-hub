import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import RustItemIcon from './RustItemIcon';

export default function Card({ title, description, icon: Icon, rustIcon, value, onClick, disabled = false, badge, titleAddon }) {
  const { t } = useTranslation();

  const handleClick = (e) => {
    if (disabled) return;
    if (onClick) onClick(e);
  };

  const containerClasses = disabled
    ? 'bg-white/70 dark:bg-slate-900/60 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 p-6 opacity-60 cursor-not-allowed select-none relative overflow-hidden'
    : 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-orange-400 dark:hover:border-orange-500 cursor-pointer group';

  return (
    <div onClick={handleClick} className={containerClasses}>
      <div className="flex items-start justify-between mb-4">
        {rustIcon ? (
          <div className={`w-11 h-11 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center transition-colors duration-200 ${!disabled ? 'group-hover:border-orange-500/40 group-hover:bg-orange-500/10 text-slate-500 dark:text-slate-400 group-hover:text-orange-500' : 'text-slate-400'}`}>
            <RustItemIcon
              shortname={rustIcon}
              alt={typeof title === 'string' ? title : ''}
              fallbackIcon={Icon}
              className="w-7 h-7"
            />
          </div>
        ) : (
          <div className={`w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center transition-colors duration-200 ${!disabled ? 'group-hover:bg-orange-50 dark:group-hover:bg-orange-500/10 group-hover:text-orange-600 dark:group-hover:text-orange-500 text-slate-400' : 'text-slate-400'}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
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
