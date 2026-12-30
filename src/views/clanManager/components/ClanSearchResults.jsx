import React from 'react';
import { Search, Filter, ExternalLink } from 'lucide-react';
import { BOT_CONFIG_TAB_IDS } from '../utils/clanConfigUtils';

export default function ClanSearchResults({
  t,
  botSearchQuery,
  filteredBotSettings,
  handleBotSearchClear,
  setViewMode,
  setIsModExpanded,
  setModSubTab,
  setActiveTab
}) {
  return (
    <div className="space-y-6 max-w-4xl animate-main-fade-in">
      <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Search className="w-5 h-5 text-blue-500" />
            {t('clan_search_results_title') || 'Результаты поиска настроек'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {filteredBotSettings.length > 0
              ? `${t('clan_search_found') || 'Найдено настроек'}: ${filteredBotSettings.length} ${botSearchQuery ? `по запросу «${botSearchQuery}»` : ''}`
              : (t('clan_search_no_results') || 'Ничего не найдено')}
          </p>
        </div>
        {botSearchQuery && (
          <button
            type="button"
            onClick={handleBotSearchClear}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors shadow-sm cursor-pointer"
          >
            {t('clan_search_clear') || 'Очистить поиск'}
          </button>
        )}
      </div>

      {!botSearchQuery.trim() ? (
        <div className="text-center py-12 bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
          <Search className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
            {t('clan_search_hint_title') || 'Введите запрос для быстрого поиска'}
          </h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {t('clan_search_hint_desc') || 'Ищите по ролям (лидер, коллер, фармер), каналам (логи, тикеты), модерации (варны, спам, мат), войсам и правам.'}
          </p>
        </div>
      ) : filteredBotSettings.length === 0 ? (
        <div className="text-center py-12 bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
          <Filter className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
            {t('clan_search_not_found_title') || 'По вашему запросу ничего не найдено'}
          </h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {t('clan_search_not_found_desc') || 'Попробуйте изменить формулировку, например: «роли», «варн», «стим», «канал», «войс» или «логи».'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredBotSettings.map((item) => {
            const TabIcon = item.tabIcon;
            return (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 hover:shadow-md transition-[border-color,box-shadow] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 group"
              >
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                    <TabIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                        {item.tabName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode(BOT_CONFIG_TAB_IDS.includes(item.tabId) ? 'botConfig' : 'clan');
                    if (item.tabId === 'moderation') {
                      setIsModExpanded(true);
                      if (item.modSubTab) setModSubTab(item.modSubTab);
                    }
                    setActiveTab(item.tabId);
                  }}
                  className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-blue-600 dark:bg-slate-800 dark:hover:bg-blue-600 text-slate-700 dark:text-slate-300 hover:text-white dark:hover:text-white transition-colors flex items-center justify-center gap-1.5 shadow-sm shrink-0 cursor-pointer"
                >
                  <span>{t('clan_search_open_tab') || 'Перейти к разделу'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
