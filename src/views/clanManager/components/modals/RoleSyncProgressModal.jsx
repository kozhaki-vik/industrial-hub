import React from 'react';
import { AlertTriangle } from 'lucide-react';

export default function RoleSyncProgressModal({ t, syncModalData, onClose }) {
  if (!syncModalData || !syncModalData.isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/75 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3 mb-4">
          {syncModalData.isFailed ? (
            <div className="p-3 bg-red-100 dark:bg-red-950/50 rounded-xl text-red-600 dark:text-red-400 shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
          ) : (
            <div className="p-3 bg-blue-100 dark:bg-blue-950/50 rounded-xl text-blue-600 dark:text-blue-400 shrink-0">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
            </div>
          )}
          <div>
            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              {syncModalData.isFailed
                ? (t('clan_sync_failed_title') || 'Ошибка синхронизации роли')
                : (t('clan_sync_in_progress') || 'Синхронизация языка ролей...')}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {syncModalData.isFailed
                ? (t('clan_sync_failed_desc') || 'Не удалось применить новое название роли в Discord.')
                : `${t('clan_sync_step') || 'Обработка'}: ${syncModalData.currentStep} / ${syncModalData.totalSteps}`}
            </p>
          </div>
        </div>

        {!syncModalData.isFailed ? (
          <div className="space-y-4">
            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-blue-600 h-2.5 rounded-full transition-[width] duration-300"
                style={{ width: `${Math.round((syncModalData.currentStep / Math.max(syncModalData.totalSteps, 1)) * 100)}%` }}
              ></div>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between">
              <span className="font-medium text-slate-500 dark:text-slate-400">{t('clan_sync_current_role') || 'Роль'}:</span>
              <span className="font-semibold text-slate-900 dark:text-white">{syncModalData.currentRoleName}</span>
            </div>
            <p className="text-[11px] text-slate-400 text-center">
              {t('clan_sync_verifying_hint') || 'Бот меняет имя, верифицирует изменения и в случае ошибки выполняет повторную попытку.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-700 dark:text-red-300 space-y-1.5">
              <div className="font-semibold">{syncModalData.failedRoleName}</div>
              <div className="font-mono text-[11px] opacity-90">{syncModalData.errorText}</div>
            </div>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
              <span className="shrink-0 text-base">⚠️</span>
              <span>{t('clan_sync_telegram_reported') || 'Отчет об ошибке автоматически отправлен в Telegram разработчикам.'}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              {t('clan_sync_close') || 'Закрыть'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
