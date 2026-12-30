import React from 'react';
import {
  ShieldCheck, ChevronDown, Search, RefreshCw, X, Settings, ChevronRight,
  LifeBuoy, ArrowLeft
} from 'lucide-react';
import { BOT_CONFIG_TAB_IDS } from '../utils/clanConfigUtils';

export default function ClanSidebar({
  t,
  isDevAdminActive,
  devGuilds,
  guildId,
  isGuildDropdownOpen,
  setIsGuildDropdownOpen,
  guildSearchQuery,
  setGuildSearchQuery,
  loadingDevGuilds,
  handleSelectDevGuild,
  handleRefreshDevGuilds,
  setDevShowServerGrid,
  saveStatus,
  botSearchQuery,
  handleBotSearchChange,
  handleBotSearchClear,
  activeTab,
  setActiveTab,
  prevTabBeforeSearch,
  viewMode,
  setViewMode,
  clanTabs,
  botConfigGroups,
  modSubTabs,
  modSubTab,
  setModSubTab,
  isModExpanded,
  setIsModExpanded,
  rosterData,
  pendingAppsCount,
  openAdTicketsCount,
  adTicketsData
}) {
  return (
    <div className="clan-manager-sidebar w-full md:w-56 xl:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col justify-between overflow-y-auto scrollbar-thin h-full">
      {isDevAdminActive && (
        <div className="mb-2 shrink-0 p-2 rounded-xl bg-slate-900 border border-slate-700">
          <div className="flex items-center justify-between gap-1.5 mb-1.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-orange-400" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                Admin Mode
              </span>
            </div>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 font-mono">
              {devGuilds.length} серв.
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsGuildDropdownOpen(!isGuildDropdownOpen)}
              className="w-full flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-indigo-500/40 text-left transition-colors cursor-pointer"
            >
              {(() => {
                const currentG = devGuilds.find(g => g.id === guildId);
                return (
                  <div className="flex items-center gap-2 min-w-0">
                    {currentG?.icon ? (
                      <img src={currentG.icon} alt="" className="w-5 h-5 rounded-full shrink-0" />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                        {currentG?.name ? currentG.name.charAt(0).toUpperCase() : '#'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {currentG?.name || (guildId ? `ID: ${guildId}` : 'Выберите сервер...')}
                      </div>
                      <div className="text-[9px] text-slate-400 truncate">
                        {currentG?.memberCount !== undefined ? `${currentG.memberCount} ${t('clan_stats_members_short', 'уч.')}` : 'Discord Guild'}
                      </div>
                    </div>
                  </div>
                );
              })()}
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${isGuildDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isGuildDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-slate-900 rounded-xl shadow-2xl border border-indigo-500/40 p-2 max-h-72 flex flex-col min-w-[220px]">
                <div className="relative mb-2">
                  <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={guildSearchQuery}
                    onChange={(e) => setGuildSearchQuery(e.target.value)}
                    placeholder={t('dev_search_guild_short_placeholder', 'Поиск сервера...')}
                    autoFocus
                    className="w-full pl-7 pr-2 py-1 text-xs rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="overflow-y-auto space-y-1 scrollbar-thin flex-1 max-h-48">
                  {devGuilds
                    .filter(g => !guildSearchQuery.trim() || g.name.toLowerCase().includes(guildSearchQuery.toLowerCase()) || g.id.includes(guildSearchQuery))
                    .map((g) => {
                      const isSelected = g.id === guildId;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleSelectDevGuild(g)}
                          className={`w-full flex items-center justify-between gap-2 p-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600 text-white font-semibold'
                              : 'text-slate-300 hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {g.icon ? (
                              <img src={g.icon} alt="" className="w-5 h-5 rounded-full shrink-0" />
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                                {g.name.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-xs">{g.name}</div>
                              <div className="text-[10px] opacity-70">{t('dev_guild_members_count', '{{count}} участников', { count: g.memberCount })}</div>
                            </div>
                          </div>
                          {g.isConfigured && (
                            <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono shrink-0 ${isSelected ? 'bg-indigo-700 text-indigo-100' : 'bg-emerald-500/20 text-emerald-400'}`}>
                              {t('db_badge', 'БД')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>

                <div className="pt-2 mt-1 border-t border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleRefreshDevGuilds}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingDevGuilds ? 'animate-spin' : ''}`} />
                    {t('refresh', 'Обновить')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGuildDropdownOpen(false)}
                    className="text-[10px] text-slate-400 hover:text-slate-300 cursor-pointer"
                  >
                    {t('close', 'Закрыть')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDevShowServerGrid(true)}
            className="mt-1.5 w-full flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 hover:text-indigo-200 text-[10px] font-bold transition-colors cursor-pointer"
          >
            <span>← {t('dev_all_servers_btn', 'Все серверы ({{count}})', { count: devGuilds.length })}</span>
          </button>
        </div>
      )}

      <div className="hidden md:flex items-center justify-between px-3 py-1.5 mb-1 shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {t('clan_nav_sections') || 'Разделы'}
        </span>
        {saveStatus && (
          <span className={`text-[10px] font-medium transition-colors ${
            saveStatus === 'success'
              ? 'text-emerald-500'
              : typeof saveStatus === 'string' && saveStatus.startsWith('error')
                ? 'text-rose-500 font-semibold'
                : 'text-blue-500'
          }`}>
            {saveStatus === 'success'
              ? `✓ ${t('clan_saved_success') || 'Сохранено'}`
              : typeof saveStatus === 'string' && saveStatus.startsWith('error')
                ? (saveStatus.replace(/^error:\s*/, '') || t('clan_error') || 'Ошибка')
                : (t('clan_roles_syncing') || 'Синхронизация...')}
          </span>
        )}
      </div>

      <div className="mb-2 px-1 shrink-0 w-44 md:w-auto">
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${activeTab === 'search' ? 'text-blue-500' : 'text-slate-400'}`} />
          <input
            type="text"
            value={botSearchQuery}
            onChange={e => handleBotSearchChange(e.target.value)}
            onFocus={() => {
              if (botSearchQuery.trim() && activeTab !== 'search') {
                prevTabBeforeSearch.current = activeTab;
                setActiveTab('search');
              }
            }}
            placeholder={t('clan_search_placeholder') || 'Поиск настроек...'}
            className={`w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-slate-200/50 dark:bg-slate-850 border-0 transition-colors ${
              activeTab === 'search'
                ? 'ring-1 ring-blue-500 text-slate-900 dark:text-white font-medium'
                : 'text-slate-800 dark:text-slate-200'
            } placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500`}
          />
          {botSearchQuery && (
            <button
              type="button"
              onClick={handleBotSearchClear}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              title={t('clan_search_clear') || 'Очистить'}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {viewMode === 'clan' ? (
        <div className="flex flex-col flex-1 min-h-0 space-y-2">
          <button
            type="button"
            onClick={() => {
              setViewMode('botConfig');
              if (!BOT_CONFIG_TAB_IDS.includes(activeTab)) {
                setActiveTab('general');
              }
            }}
            className="w-full flex items-center justify-between px-3 py-2 mb-1.5 rounded-xl bg-slate-100/70 hover:bg-slate-200/70 dark:bg-slate-850 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer group"
            title={t('clan_btn_bot_config_tooltip', 'Перейти к технической настройке бота и сервера')}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 text-slate-500 group-hover:text-blue-500 transition-colors shrink-0" />
              <span className="text-xs font-semibold truncate">{t('clan_btn_bot_config', 'Настройки бота')}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
          </button>

          <div className="space-y-1 overflow-y-auto pr-1 scrollbar-thin flex-1">
            <div className="hidden md:flex items-center justify-between px-3 py-1.5 mb-1 shrink-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t('clan_nav_clan_operations', 'Управление кланом')}
              </span>
            </div>

            {clanTabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors text-left whitespace-nowrap cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-2xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`} />}
                    <span className="truncate">{tab.label}</span>
                  </div>
                  {tab.id === 'roster' && rosterData?.roster?.length > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-mono ${isActive ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>
                      {rosterData.roster.length}
                    </span>
                  )}
                  {tab.id === 'applications' && pendingAppsCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-md font-mono font-bold bg-amber-500 text-white shadow-xs">
                      {pendingAppsCount}
                    </span>
                  )}
                  {tab.id === 'ad_tickets' && (
                    openAdTicketsCount > 0 ? (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-md font-mono font-bold bg-blue-500 text-white shadow-xs">
                        {openAdTicketsCount}
                      </span>
                    ) : adTicketsData?.length > 0 ? (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-mono ${isActive ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>
                        {adTicketsData.length}
                      </span>
                    ) : null
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-auto pt-2 border-t border-slate-200/50 dark:border-slate-800/50 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('support')}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors text-left cursor-pointer shrink-0 ${
                activeTab === 'support'
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-950/30 font-semibold'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-800/40'
              }`}
              title={t('clan_tab_support', 'Поддержка и идеи')}
            >
              <LifeBuoy className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate text-[11px]">{t('clan_tab_support', 'Поддержка и идеи')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0 space-y-2">
          <button
            type="button"
            onClick={() => {
              setViewMode('clan');
              if (!['roster', 'votes', 'recruitment', 'applications', 'stats', 'ads', 'ad_tickets'].includes(activeTab)) {
                setActiveTab('roster');
              }
            }}
            className="w-full flex items-center gap-2 px-3 py-2 mb-1.5 rounded-xl bg-slate-100/70 hover:bg-slate-200/70 dark:bg-slate-850 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer group"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0 group-hover:-translate-x-0.5 transition-transform" />
            <span>{t('clan_btn_back_to_clan', 'Назад к клану')}</span>
          </button>

          <div className="space-y-3 overflow-y-auto pr-1 scrollbar-thin flex-1">
            {botConfigGroups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-1">
                <div className="px-3 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.title}
                </div>
                {group.tabs.map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const isModeration = tab.id === 'moderation';
                  const showModSub = isModeration && isModExpanded;

                  return (
                    <React.Fragment key={tab.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isModeration) {
                            if (activeTab === 'moderation') {
                              setIsModExpanded(prev => !prev);
                            } else {
                              setActiveTab('moderation');
                              setIsModExpanded(true);
                            }
                          } else {
                            setActiveTab(tab.id);
                          }
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors text-left whitespace-nowrap cursor-pointer shrink-0 ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {Icon && <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`} />}
                          <span className="truncate">{tab.label}</span>
                        </div>
                        {isModeration && (
                          <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${showModSub ? 'rotate-180' : ''} ${isActive ? 'text-white/80' : 'text-slate-400'}`} />
                        )}
                      </button>

                      {showModSub && (
                        <div className="pl-3 pr-1 py-0.5 space-y-1 flex flex-col">
                          {modSubTabs.map(sub => {
                            const isSubActive = activeTab === 'moderation' && modSubTab === sub.id;
                            const SubIcon = sub.icon;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveTab('moderation');
                                  setModSubTab(sub.id);
                                }}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors text-left whitespace-nowrap cursor-pointer ${
                                  isSubActive
                                    ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold border-l-2 border-blue-500 pl-2 shadow-2xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                {SubIcon && <SubIcon className={`w-3 h-3 shrink-0 ${isSubActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />}
                                <span className="truncate">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-auto pt-2 border-t border-slate-200/50 dark:border-slate-800/50 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('support')}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors text-left cursor-pointer shrink-0 ${
                activeTab === 'support'
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-950/30 font-semibold'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-800/40'
              }`}
              title={t('clan_tab_support', 'Поддержка и идеи')}
            >
              <LifeBuoy className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate text-[11px]">{t('clan_tab_support', 'Поддержка и идеи')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
