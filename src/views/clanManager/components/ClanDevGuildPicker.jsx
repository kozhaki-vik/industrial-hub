import React from 'react';
import {
  ShieldCheck, RefreshCw, Plus, ExternalLink, AlertTriangle, X, Search,
  Server, Users, ChevronDown, UserPlus, Volume2, ScrollText, UserCheck,
  Check, Copy, Link2
} from 'lucide-react';
import { DiscordIcon, BOT_INVITE_URL } from '../utils/clanConfigUtils';

export function ClanDevGuildFallbackPicker({ t, devGuilds, handleSelectDevGuild }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-8 max-w-xl w-full text-center flex flex-col items-center">
      <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4">
        <ShieldCheck className="w-7 h-7" />
      </div>
      <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
        {t('dev_admin_active_title', 'Режим администратора активен')}
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 max-w-md">
        {t('dev_admin_active_desc', 'Бот подключен к {{count}} серверам. Выберите любой сервер из списка ниже, чтобы открыть панель управления:', { count: devGuilds.length })}
      </p>
      <div className="w-full space-y-2 max-h-80 overflow-y-auto pr-1 scrollbar-thin">
        {devGuilds.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => handleSelectDevGuild(g)}
            className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border border-slate-200 dark:border-slate-700/60 hover:border-indigo-500/40 transition-colors text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              {g.icon ? (
                <img src={g.icon} alt="" className="w-9 h-9 rounded-xl shrink-0" />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-sm font-bold shrink-0">
                  {g.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                  {g.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t('dev_guild_members_count', '{{count}} участников', { count: g.memberCount })} • ID: {g.id}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {g.isConfigured ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                  {t('dev_guild_configured', 'Настроен')}
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium">
                  {t('dev_guild_new', 'Новый')}
                </span>
              )}
              <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition-transform">
                {t('dev_guild_manage_arrow', 'Управлять →')}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ClanDevGuildPicker({
  t,
  devGuilds,
  guildId,
  guildSearchQuery,
  setGuildSearchQuery,
  loadingDevGuilds,
  isDevAuthenticated,
  error,
  setError,
  setDevShowServerGrid,
  setStatus,
  handleRefreshDevGuilds,
  handleSelectDevGuild,
  openExternalUrl,
  navigate,
  linkCode,
  setLinkCode,
  handleLink,
  copiedCommand,
  handleCopyCommand
}) {
  const filteredDevGuilds = devGuilds.filter(g =>
    !guildSearchQuery.trim() ||
    (g.name && g.name.toLowerCase().includes(guildSearchQuery.toLowerCase())) ||
    (g.id && g.id.includes(guildSearchQuery.trim()))
  );

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6 animate-in fade-in duration-300">
      <div className="bg-slate-900 rounded-2xl p-6 md:p-8 border border-slate-800 relative overflow-hidden">
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center border border-orange-500/25">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold text-xs uppercase tracking-wider border border-slate-700">
                Developer Admin Mode
              </span>
              {isDevAuthenticated ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 font-medium text-xs border border-emerald-500/20">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  {t('dev_session_active', 'Сессия активна')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-400 font-medium text-xs border border-amber-500/20">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  {t('dev_not_auth', 'Не авторизован')}
                </span>
              )}
              {guildId && (
                <button
                  type="button"
                  onClick={() => {
                    setDevShowServerGrid(false);
                    setStatus('linked');
                  }}
                  className="px-3 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                >
                  {t('dev_return_curr_guild', 'Вернуться к текущему серверу →')}
                </button>
              )}
            </div>

            <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              {t('dev_guilds_mgmt_title', 'Управление Discord-серверами')}
            </h2>
            <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
              {t('dev_guilds_mgmt_desc', 'Прямой доступ ко всем серверам, на которых авторизован бот. Выберите любой сервер из списка ниже для детальной настройки ролей, каналов, динамических войсов и участников.')}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshDevGuilds}
              disabled={loadingDevGuilds}
              className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingDevGuilds ? 'animate-spin' : ''}`} />
              <span>{loadingDevGuilds ? t('loading', 'Загрузка...') : t('dev_refresh_list', 'Обновить список')}</span>
            </button>

            <button
              type="button"
              onClick={() => openExternalUrl(BOT_INVITE_URL)}
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 active:scale-98 text-slate-200 rounded-xl text-xs font-bold border border-slate-700 hover:border-slate-600 transition-[background-color,border-color,transform] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-indigo-400" />
              <span>{t('dev_invite_bot', 'Пригласить бота')}</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-60" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
            >
              {t('dev_to_settings', 'В Настройки')}
            </button>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-400 hover:text-red-200 cursor-pointer p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={guildSearchQuery}
              onChange={(e) => setGuildSearchQuery(e.target.value)}
              placeholder={t('dev_search_guild_placeholder', 'Поиск по названию или ID сервера...')}
              className="w-full pl-10 pr-9 py-2.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition-colors shadow-2xs"
            />
            {guildSearchQuery && (
              <button
                type="button"
                onClick={() => setGuildSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium self-end sm:self-auto">
            <span>{t('dev_guilds_found', 'Обнаружено серверов:')}</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {devGuilds.length}
            </span>
          </div>
        </div>

        {loadingDevGuilds ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                  </div>
                </div>
                <div className="h-9 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
              </div>
            ))}
          </div>
        ) : devGuilds.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-10 border border-slate-200 dark:border-slate-800 text-center shadow-xs space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-orange-500 mx-auto flex items-center justify-center border border-slate-200 dark:border-slate-700">
              <Server className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('dev_guilds_empty_title', 'Список серверов пока пуст')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('dev_guilds_empty_desc', 'Бот подключен к серверу, но пока не добавлен ни на один Discord-сервер, либо список ещё загружается. Добавьте бота на сервер или нажмите обновить.')}
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleRefreshDevGuilds}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                {t('dev_refresh_guilds_btn', 'Обновить список серверов')}
              </button>
              <button
                type="button"
                onClick={() => openExternalUrl(BOT_INVITE_URL)}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                {t('dev_invite_bot_btn', 'Пригласить бота в Discord')}
              </button>
            </div>
          </div>
        ) : filteredDevGuilds.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center text-slate-500 text-xs">
            {t('dev_no_guilds_matched', 'По запросу «{{query}}» серверов не найдено.', { query: guildSearchQuery })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDevGuilds.map((g) => {
              const isSelected = g.id === guildId;
              return (
                <div
                  key={g.id}
                  className={`bg-white dark:bg-slate-900 rounded-2xl p-5 border transition-[border-color,box-shadow] flex flex-col justify-between gap-4 shadow-2xs hover:shadow-md group ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/15 dark:bg-indigo-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {g.icon ? (
                          <img
                            src={g.icon}
                            alt=""
                            className="w-12 h-12 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 shadow-2xs"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-slate-800 text-white flex items-center justify-center text-lg font-extrabold shrink-0 border border-slate-700">
                            {g.name ? g.name.charAt(0).toUpperCase() : '#'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                            {g.name}
                          </h4>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono mt-0.5">
                            <span>ID: {g.id}</span>
                          </div>
                        </div>
                      </div>

                      {g.isConfigured ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20 shrink-0">
                          {t('dev_guild_configured', 'Настроен')}
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-medium border border-slate-200 dark:border-slate-700 shrink-0">
                          {t('dev_guild_new', 'Новый')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('dev_guild_members_count', '{{count}} участников', { count: g.memberCount })}</span>
                      </div>
                      {isSelected && (
                        <span className="text-indigo-500 dark:text-indigo-400 font-semibold text-[11px] ml-auto">
                          {t('dev_guild_curr_choice', '● Текущий выбор')}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectDevGuild(g)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500 text-white hover:bg-orange-600'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-orange-500 hover:text-white text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span>{t('dev_guild_manage_btn', 'Управлять сервером')}</span>
                    <span className="transition-transform group-hover:translate-x-1">→</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <details className="group border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 p-5 transition-colors">
        <summary className="cursor-pointer font-bold text-xs text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center justify-between select-none">
          <span>{t('dev_standard_link_summary', 'Стандартная привязка клана по коду (/hub_link)')}</span>
          <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180 text-slate-400" />
        </summary>
        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('clan_feature_recruit_title', 'Легкий и детальный набор')}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('clan_feature_recruit_desc', 'Удобные анкеты кандидатов с авто-проверкой часов в игре, подробными досье, фильтром по возрасту/блокировкам и приватными тикетами для собеседований.')}
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/50">
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('clan_feature_voice_title', 'Динамические войсы')}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('clan_feature_voice_desc', 'Автоматическое создание комнат для пати при входе и их мгновенное удаление, когда они освобождаются.')}
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
                    <ScrollText className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('clan_feature_logging_title', 'Логирование и модерация')}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('clan_feature_logging_desc', 'Детальный журнал всех событий клана, авто-модерация чата, система предупреждений (варнов) и прозрачный контроль прав.')}
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/50">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('clan_feature_player_history_title', 'История игрока в кланах')}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('clan_feature_player_history_desc', 'Единая база досье: привязанные Steam-аккаунты, история прошлых кланов, причины кика или ухода, черные списки.')}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-800/40 rounded-2xl shadow-md border border-slate-200 dark:border-slate-700/80 p-6 space-y-6">
              <div className="border-b border-slate-200 dark:border-slate-700 pb-3">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t('clan_quick_link_title', 'Привязка в 3 шага')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('clan_quick_link_desc', 'Займет не более 1 минуты')}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">1</div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {t('clan_step1_label', 'Пригласите бота на ваш сервер')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openExternalUrl(BOT_INVITE_URL)}
                  className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-[#5865F2] hover:bg-[#4752C4] text-white rounded-xl text-sm font-semibold shadow-md shadow-indigo-500/15 transition-colors cursor-pointer group"
                >
                  <DiscordIcon className="w-5 h-5 text-white group-hover:scale-105 transition-transform" />
                  <span>{t('clan_invite_btn', 'Пригласить бота в Discord')}</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">2</div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {t('clan_step2_label', 'Напишите в любом канале сервера:')}
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <code className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400 px-2 select-all">
                    /hub_link
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-600 shadow-2xs transition-colors cursor-pointer"
                  >
                    {copiedCommand ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-green-500" />
                        <span className="text-green-600 dark:text-green-400">{t('copied', 'Скопировано!')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('copy', 'Копировать')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">3</div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {t('clan_step3_label', 'Введите полученный 8-значный код:')}
                  </span>
                </div>
                <form onSubmit={handleLink} className="space-y-3">
                  <div className="relative">
                    <input
                      type="text"
                      required
                      placeholder="ABCD2345"
                      className="w-full px-4 py-3 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-center text-2xl tracking-[0.35em] font-mono uppercase shadow-inner transition-colors placeholder:text-slate-300 dark:placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-sans placeholder:text-lg"
                      value={linkCode}
                      onChange={(e) => setLinkCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                      minLength={6}
                      maxLength={10}
                    />
                  </div>
                  {error && !error.includes('clan_secret') && !error.includes('Unauthorized') && (
                    <div className="text-red-500 text-xs font-medium text-center">{error}</div>
                  )}
                  <button
                    type="submit"
                    className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-xl focus:ring-4 focus:ring-orange-500/20 transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>{t('clan_setup_btn', 'Привязать сервер')}</span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
