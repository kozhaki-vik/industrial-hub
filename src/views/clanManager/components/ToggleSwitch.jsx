import React from 'react';
import { useTranslation } from 'react-i18next';

export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
  activeColor = 'blue',
  title
}) {
  const { t } = useTranslation();
  const onText = t('common_on') || 'Вкл';
  const offText = t('common_off') || 'Выкл';
  const displayLabel = label !== undefined ? label : (checked ? onText : offText);

  const isSmall = size === 'sm';
  const activeBg = activeColor === 'orange' ? 'peer-checked:bg-orange-500' : 'peer-checked:bg-blue-600';
  const activeText = activeColor === 'orange' ? 'text-orange-600 dark:text-orange-400' : 'text-blue-600 dark:text-blue-400';

  return (
    <label
      title={title}
      className={`relative inline-flex items-center gap-2 select-none shrink-0 ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={e => {
          if (!disabled && onChange) {
            onChange(e.target.checked);
          }
        }}
        disabled={disabled}
        className="sr-only peer"
      />
      <div
        className={`${
          isSmall ? 'w-9 h-5 after:h-4 after:w-4' : 'w-11 h-6 after:h-5 after:w-5'
        } bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 dark:after:border-slate-600 after:border after:rounded-full after:transition-transform after:duration-200 transition-colors duration-200 shadow-inner ${activeBg}`}
      ></div>
      {displayLabel !== null && (
        <span className={`text-xs font-semibold select-none transition-colors ${
          checked ? activeText : 'text-slate-400 dark:text-slate-500'
        }`}>
          {displayLabel}
        </span>
      )}
    </label>
  );
}

export default ToggleSwitch;
