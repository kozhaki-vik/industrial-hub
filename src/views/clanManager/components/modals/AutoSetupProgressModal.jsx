import React from 'react';
import { Sliders, Check, AlertTriangle } from 'lucide-react';

export default function AutoSetupProgressModal({ t, autoSetupModalData, onClose }) {
  if (!autoSetupModalData || !autoSetupModalData.isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/75 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200">
        <div className="text-center mb-5">
          {autoSetupModalData.status === 'loading' && (
            <div className="relative w-16 h-16 mx-auto mb-3.5 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-orange-500/20 border-t-orange-500 animate-spin"></div>
              <div className="w-12 h-12 rounded-2xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200/80 dark:border-orange-500/30 flex items-center justify-center">
                <Sliders className="w-6 h-6 text-orange-500" />
              </div>
            </div>
          )}
          {autoSetupModalData.status === 'success' && (
            <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Check className="w-8 h-8" />
            </div>
          )}
          {autoSetupModalData.status === 'error' && (
            <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-red-100 dark:bg-red-950/50 flex items-center justify-center text-red-600 dark:text-red-400">
              <AlertTriangle className="w-8 h-8" />
            </div>
          )}

          <h4 className="text-base font-bold text-slate-900 dark:text-white">
            {autoSetupModalData.status === 'loading' && t('clan_wizard_progress_title', 'Автоматическая настройка сервера...')}
            {autoSetupModalData.status === 'success' && t('clan_wizard_success_title', 'Настройка успешно завершена!')}
            {autoSetupModalData.status === 'error' && t('clan_wizard_error_title', 'Ошибка настройки сервера')}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {autoSetupModalData.status === 'loading' && t('clan_wizard_progress_desc', 'Бот проверяет существующие роли и каналы, связывает похожие и настраивает сервер. Пожалуйста, подождите...')}
            {autoSetupModalData.status === 'success' && t('clan_wizard_success_desc', 'Все роли, категории и каналы успешно проверены, привязаны и настроены.')}
            {autoSetupModalData.status === 'error' && (autoSetupModalData.error || t('clan_wizard_error_desc', 'Не удалось завершить автоматическую настройку.'))}
          </p>
        </div>

        <div className="space-y-2 mb-5">
          {[
            { num: 1, label: t('clan_wizard_step_init', 'Синхронизация профиля и названия клана') },
            { num: 2, label: t('clan_wizard_step_roles', 'Проверка и привязка ролей клана') },
            { num: 3, label: t('clan_wizard_step_channels', 'Проверка и привязка категорий и каналов') },
            { num: 4, label: t('clan_wizard_step_perms', 'Настройка прав доступа к каналам') }
          ].map(s => {
            const isDone = autoSetupModalData.status === 'success' || (autoSetupModalData.status === 'loading' && s.num < autoSetupModalData.currentStep);
            const isCurrent = autoSetupModalData.status === 'loading' && s.num === autoSetupModalData.currentStep;
            return (
              <div
                key={s.num}
                className={`flex items-center gap-3 p-2.5 rounded-xl text-xs transition-colors ${
                  isDone
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-medium'
                    : isCurrent
                      ? 'bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800/60'
                      : 'bg-slate-50 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500'
                }`}
              >
                <div className="shrink-0">
                  {isDone ? (
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">
                      ✓
                    </div>
                  ) : isCurrent ? (
                    <div className="w-5 h-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin"></div>
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center text-[10px] font-bold">
                      {s.num}
                    </div>
                  )}
                </div>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>

        {autoSetupModalData.status === 'error' && (
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            {t('common_close', 'Закрыть')}
          </button>
        )}
        {autoSetupModalData.status === 'success' && (
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            {t('common_done', 'Готово')}
          </button>
        )}
      </div>
    </div>
  );
}
