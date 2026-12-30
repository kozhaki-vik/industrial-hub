import React from 'react';
import { X, ShieldCheck } from 'lucide-react';

export default function UserWarningsModal({
  t,
  selectedUserForWarns,
  onClose,
  userWarningsList,
  loadingUserWarnings,
  warnModerator,
  setWarnModerator,
  rosterData,
  config,
  newWarnReason,
  setNewWarnReason,
  warnActionLoading,
  handleAddWarn,
  handleRemoveWarn,
  handleClearUserWarns,
  onGoToModeration
}) {
  if (!selectedUserForWarns) return null;

  const leaders = rosterData?.roster?.filter(m =>
    m.roles?.includes(config?.leaderRoleId) ||
    m.roles?.includes(config?.deputyLeaderRoleId) ||
    m.roles?.includes(config?.callerRoleId)
  ) || [];

  return (
    <div
      className="fixed inset-0 bg-slate-900/80 z-50 flex items-center justify-center p-3 sm:p-5 md:p-6 overflow-hidden animate-in fade-in"
      onWheel={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl w-[90vw] max-w-4xl h-[85vh] p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <img
              src={selectedUserForWarns.avatarUrl || 'https://cdn.discordapp.com/embed/avatars/0.png'}
              alt="avatar"
              className="w-10 h-10 rounded-full"
            />
            <div>
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{selectedUserForWarns.displayName}</span>
                <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  ⚠️ {userWarningsList.filter(w => w.active).length} {t('clan_active_warns_count', 'активных')}
                </span>
              </div>
              <div className="text-xs text-slate-500">@{selectedUserForWarns.username} • ID: {selectedUserForWarns.userId}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 space-y-4 overflow-y-auto overflow-x-hidden flex-1 scrollbar-thin">
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/80 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex-1 min-w-0">
                <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                  {t('clan_warn_moderator_label') || 'Модератор'}
                </label>
                <input
                  type="text"
                  value={warnModerator}
                  onChange={e => setWarnModerator(e.target.value)}
                  placeholder={t('clan_warn_moderator_ph') || 'Ваш ник / Модератор...'}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>
              {leaders.length > 0 && (
                <div className="sm:self-end pb-0.5">
                  <div className="text-[10px] text-slate-400 mb-1">{t('clan_auto_91', 'Выбрать лидера:')}</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {leaders.slice(0, 3).map(m => {
                      const name = m.displayName || m.username;
                      return (
                        <button
                          key={m.userId || m.id}
                          type="button"
                          onClick={() => setWarnModerator(name)}
                          className="px-2 py-1 rounded-md bg-slate-200/80 dark:bg-slate-700 hover:bg-orange-100 dark:hover:bg-orange-950/60 text-slate-700 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors text-[10px] font-medium cursor-pointer"
                          title={`${t('clan_specify', 'Указать')} ${name}`}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                {t('clan_warn_reason_ph') || 'Причина предупреждения'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newWarnReason}
                  onChange={e => setNewWarnReason(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddWarn(); } }}
                  placeholder={t('clan_warn_reason_ph') || 'Укажите причину предупреждения...'}
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <button
                  type="button"
                  disabled={warnActionLoading || !newWarnReason.trim()}
                  onClick={handleAddWarn}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 shadow-sm"
                >
                  {warnActionLoading ? '...' : (t('clan_warn_add_btn') || 'Выдать')}
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t('clan_warns_history_title', 'История варнов')} ({userWarningsList.length})
              </span>
              {userWarningsList.some(w => w.active) && (
                <button
                  type="button"
                  disabled={warnActionLoading}
                  onClick={() => handleClearUserWarns(selectedUserForWarns.userId)}
                  className="text-[11px] text-red-600 dark:text-red-400 hover:underline cursor-pointer font-medium disabled:opacity-50"
                >
                  {t('clan_warn_clear_all') || 'Очистить все варны'}
                </button>
              )}
            </div>

            {loadingUserWarnings ? (
              <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
                <span>{t('clan_auto_92', 'Загрузка предупреждений...')}</span>
              </div>
            ) : userWarningsList.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/20 rounded-xl">
                {t('clan_auto_93', 'У пользователя нет предупреждений.')}
              </div>
            ) : (
              <div className="space-y-2">
                {userWarningsList.map(w => (
                  <div
                    key={w.id}
                    className={`p-3 rounded-xl border flex items-start justify-between gap-3 text-xs ${
                      w.active
                        ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                        : 'bg-slate-50/50 dark:bg-slate-800/20 border-slate-200 dark:border-slate-800 opacity-60'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{w.reason}</span>
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                          w.active ? 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-200' : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                        }`}>
                          {w.active ? t('clan_auto_v2_1038', t('clan_warn_active', 'Активен')) : t('clan_auto_v2_1039', t('clan_warn_removed', 'Снят'))}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t('clan_auto_94', 'Модератор:')} <span className="font-semibold text-slate-800 dark:text-slate-200">{w.moderatorTag || t('clan_system', 'Система')}</span> • {new Date(w.createdAt).toLocaleString()}
                      </div>
                    </div>

                    {w.active && (
                      <button
                        type="button"
                        disabled={warnActionLoading}
                        onClick={() => handleRemoveWarn(w.id)}
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer shrink-0 transition-colors"
                      >
                        {t('clan_auto_v2_1041', t('clan_warn_remove', 'Снять'))}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onGoToModeration}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t('clan_warn_go_to_mod') || 'Настройки в Модерации'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
          >
            {t('clan_sync_close') || 'Закрыть'}
          </button>
        </div>
      </div>
    </div>
  );
}
