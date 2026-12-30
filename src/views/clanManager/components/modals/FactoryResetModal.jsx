import React from 'react';
import { RotateCcw } from 'lucide-react';

const ALL_RESET_SECTIONS = [
  'roles', 'channels', 'permissions', 'voice', 'recruitment', 'applications', 'ads', 'logging', 'moderation', 'general'
];

export default function FactoryResetModal({
  t,
  showResetModal,
  setShowResetModal,
  resetSections,
  setResetSections,
  isResetting,
  handleExecuteFactoryReset
}) {
  if (!showResetModal) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/75 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-100 dark:bg-amber-950/50 rounded-xl text-amber-600 dark:text-amber-400">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                {t('clan_reset_modal_title') || 'Сброс к заводским настройкам'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('clan_reset_modal_desc') || 'Выберите разделы, которые требуется сбросить'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowResetModal(false)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors p-1 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex items-center justify-between mb-2.5 text-xs shrink-0">
          <span className="text-slate-500 dark:text-slate-400 font-medium">
            {t('clan_reset_select_sections') || 'Разделы для сброса:'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setResetSections(ALL_RESET_SECTIONS)}
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
            >
              {t('clan_reset_select_all') || 'Выбрать все'}
            </button>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <button
              type="button"
              onClick={() => setResetSections([])}
              className="text-slate-500 dark:text-slate-400 hover:underline font-medium cursor-pointer"
            >
              {t('clan_reset_deselect_all') || 'Снять все'}
            </button>
          </div>
        </div>

        <div className="space-y-2 mb-4 overflow-y-auto flex-1 min-h-0 pr-1.5 scrollbar-thin">
          {[
            { id: 'roles', title: t('clan_reset_sec_roles_title') || 'Роли', desc: t('clan_reset_sec_roles_desc') || 'Восстановление стандартных ролей, удаление кастомных ролей и отвязка ID ролей Discord' },
            { id: 'channels', title: t('clan_reset_sec_channels_title') || 'Каналы', desc: t('clan_reset_sec_channels_desc') || 'Сброс привязок категорий и текстовых каналов (тикеты, заявки, логи)' },
            { id: 'permissions', title: t('clan_reset_sec_permissions_title') || 'Права доступа', desc: t('clan_reset_sec_permissions_desc') || 'Сброс всех настроек разрешений и правил приватности каналов' },
            { id: 'voice', title: t('clan_reset_sec_voice_title') || 'Динамические войсы', desc: t('clan_reset_sec_voice_desc') || 'Отключение Join-to-Create, сброс триггер-канала и категории временных комнат' },
            { id: 'logging', title: t('clan_reset_sec_logging_title') || 'Логирование', desc: t('clan_reset_sec_logging_desc') || 'Сброс настроек каналов логирования и отключение отслеживаемых событий аудита' },
            { id: 'moderation', title: t('clan_reset_sec_moderation_title') || 'Модерация', desc: t('clan_reset_sec_moderation_desc') || 'Сброс правил анти-спама, фильтрации упоминаний и белых списков' },
            { id: 'recruitment', title: t('clan_reset_sec_recruitment_title') || t('clan_rec_base', 'Набор в клан'), desc: t('clan_reset_sec_recruitment_desc') || 'Сброс требований к возрасту и часам в игре, параметров авто-отклонений, тикетов и очистка заявок' },
            { id: 'applications', title: t('clan_reset_sec_applications_title') || 'Журнал заявок', desc: t('clan_reset_sec_applications_desc') || 'Очистка всех поданных анкет, истории рассмотрения заявок и архива тикетов' },
            { id: 'ads', title: t('clan_reset_sec_ads_title') || 'Реклама и партнерство', desc: t('clan_reset_sec_ads_desc') || 'Сброс текста авто-объявлений, интервалов рассылки и привязанных каналов' },
            { id: 'general', title: t('clan_reset_sec_general_title') || 'Основные настройки', desc: t('clan_reset_sec_general_desc') || 'Сброс названия клана, ссылки Discord и закрытие набора в клан' },
          ].map(sec => {
            const isChecked = resetSections.includes(sec.id);
            return (
              <label
                key={sec.id}
                className={`flex items-start gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
                  isChecked
                    ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/60'
                    : 'bg-slate-50/60 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-80 hover:opacity-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={e => {
                    if (e.target.checked) {
                      setResetSections(prev => [...prev, sec.id]);
                    } else {
                      setResetSections(prev => prev.filter(x => x !== sec.id));
                    }
                  }}
                  className="w-4 h-4 mt-0.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-slate-900 dark:bg-slate-700 dark:border-slate-600"
                />
                <div className="flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{sec.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{sec.desc}</div>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setShowResetModal(false)}
            disabled={isResetting}
            className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            {t('clan_reset_cancel') || 'Отмена'}
          </button>
          <button
            type="button"
            onClick={handleExecuteFactoryReset}
            disabled={isResetting || resetSections.length === 0}
            className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold shadow-sm hover:shadow transition-[background-color,box-shadow] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
          >
            {isResetting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>{t('clan_reset_processing') || 'Сброс...'}</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('clan_reset_submit') || 'Сбросить выбранное'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
