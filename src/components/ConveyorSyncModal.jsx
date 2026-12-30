import React from 'react';
import { useTranslation } from 'react-i18next';
import { Cloud, GitMerge, Download, Upload, Loader2, X } from 'lucide-react';
import { useAccount } from '../contexts/AccountContext';
import { countCustomTemplates } from '../utils/conveyorSync';
import { useBackdropClose } from '../utils/useBackdropClose';

export default function ConveyorSyncModal() {
  const { t } = useTranslation();
  const { pendingMerge, syncStatus, resolveMerge, cancelMerge } = useAccount();

  const isBusy = syncStatus === 'syncing';
  const backdropHandlers = useBackdropClose(cancelMerge, isBusy);

  if (!pendingMerge) return null;

  const localTotal = pendingMerge.localTemplates?.length || 0;
  const localCustom = countCustomTemplates(pendingMerge.localTemplates);
  const cloudTotal = pendingMerge.cloudTemplates?.length || 0;
  const cloudCustom = countCustomTemplates(pendingMerge.cloudTemplates);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/75 animate-main-fade-in"
      {...backdropHandlers}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-orange-500" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {t('conv_sync_modal_title', 'Синхронизация шаблонов')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('conv_sync_modal_subtitle', 'Найдены шаблоны на ПК и в вашем аккаунте на сайте')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={cancelMerge}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t('conv_sync_local_label', 'На этом ПК')}
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {localTotal}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('conv_sync_custom_count', 'Своих: {{count}}', { count: localCustom })}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t('conv_sync_cloud_label', 'В облаке (сайт)')}
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {cloudTotal}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('conv_sync_custom_count', 'Своих: {{count}}', { count: cloudCustom })}
              </div>
            </div>
          </div>

          {/* Choices */}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => resolveMerge('merge')}
              className="w-full text-left p-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white transition-colors shadow-sm shadow-orange-500/20 disabled:opacity-50 flex items-start gap-3 cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-white/15 shrink-0 mt-0.5">
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
              </div>
              <div>
                <div className="text-sm font-bold flex items-center gap-2">
                  <span>{t('conv_sync_choice_merge', 'Объединить')}</span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/20">
                    {t('conv_sync_recommended', 'Рекомендуется')}
                  </span>
                </div>
                <p className="text-xs text-white/85 mt-0.5 leading-snug">
                  {t('conv_sync_choice_merge_desc', 'Безопасно объединит локальные и облачные шаблоны без потери данных.')}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => resolveMerge('download')}
              className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors disabled:opacity-50 flex items-start gap-3 cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 shrink-0 mt-0.5">
                <Download className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('conv_sync_choice_download', 'Загрузить с сайта')}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {t('conv_sync_choice_download_desc', 'Заменит шаблоны на этом ПК версией из личного кабинета.')}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => resolveMerge('upload')}
              className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors disabled:opacity-50 flex items-start gap-3 cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0 mt-0.5">
                <Upload className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('conv_sync_choice_upload', 'Отправить на сайт')}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {t('conv_sync_choice_upload_desc', 'Перезапишет облачные шаблоны текущими шаблонами с этого ПК.')}
                </p>
              </div>
            </button>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={cancelMerge}
            className="w-full py-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {t('conv_sync_later', 'Позже')}
          </button>
        </div>
      </div>
    </div>
  );
}
