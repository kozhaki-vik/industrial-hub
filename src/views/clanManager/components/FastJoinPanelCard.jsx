import React, { useMemo, useState, useCallback } from 'react';
import { UserPlus, AlertTriangle } from 'lucide-react';
import DiscordPanelChannelBar from '../../../components/DiscordPanelChannelBar';

export default function FastJoinPanelCard({
  t,
  config,
  setConfig,
  discordInfo,
  queueAutoSave,
  sendProxyAction
}) {
  const [publicWarn, setPublicWarn] = useState(false);

  const fjConfig = useMemo(() => {
    const defaults = {
      channelId: null,
      messageId: null,
      defaultRoleId: null,
      showPhoneInRoster: 'spoiler'
    };
    if (!config?.fastJoinConfigJson) return defaults;
    try {
      const parsed = typeof config.fastJoinConfigJson === 'string'
        ? JSON.parse(config.fastJoinConfigJson)
        : config.fastJoinConfigJson;
      return parsed && typeof parsed === 'object' ? { ...defaults, ...parsed } : defaults;
    } catch {
      return defaults;
    }
  }, [config?.fastJoinConfigJson]);

  const updateFjField = useCallback((key, val) => {
    const next = { ...fjConfig, [key]: val };
    queueAutoSave({ ...config, fastJoinConfigJson: JSON.stringify(next) }, true);
  }, [fjConfig, config, queueAutoSave]);

  const handlePublishOrMove = useCallback(async (targetChannelId) => {
    if (typeof sendProxyAction !== 'function') {
      return { success: false, error: 'Proxy action not available' };
    }
    const res = await sendProxyAction('publish_or_move_panel', {
      panelType: 'fast_join',
      targetChannelId,
      options: {
        defaultRoleId: fjConfig.defaultRoleId || null,
        showPhoneInRoster: fjConfig.showPhoneInRoster || 'spoiler'
      }
    });
    if (res?.success) {
      setPublicWarn(Boolean(res.isPublicChannel));
      if (res.config && typeof setConfig === 'function') {
        setConfig(res.config);
      } else {
        updateFjField('channelId', targetChannelId);
      }
      return { success: true };
    }
    return { success: false, error: res?.error };
  }, [sendProxyAction, fjConfig.defaultRoleId, fjConfig.showPhoneInRoster, setConfig, updateFjField]);

  const handleSync = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      await sendProxyAction('sync_panel', { panelType: 'fast_join' });
    }
  }, [sendProxyAction]);

  const handleDelete = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      const res = await sendProxyAction('delete_panel', { panelType: 'fast_join' });
      setPublicWarn(false);
      if (res?.success && res.config && typeof setConfig === 'function') {
        setConfig(res.config);
      }
    }
  }, [sendProxyAction, setConfig]);

  const roles = useMemo(() => discordInfo?.roles || [], [discordInfo?.roles]);

  return (
    <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
      <div>
        <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-emerald-500" />
          <span>{t('clan_fast_join_card_title', 'Панель быстрого вступления в состав')}</span>
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {t('clan_fast_join_card_desc', 'Интерактивная панель для своих участников: анкета без тикетов, привязка Telegram и телефона, назначение админом.')}
        </p>
      </div>

      <DiscordPanelChannelBar
        title={t('clan_fast_join_panel_title', 'Панель быстрого вступления')}
        channelId={fjConfig.channelId}
        discordChannels={discordInfo?.channels || []}
        onPublishOrMove={handlePublishOrMove}
        onSync={handleSync}
        onDelete={handleDelete}
        activeDesc={t('clan_fast_join_panel_active_desc', 'Участники клана заполняют профиль состава и привязывают Telegram прямо в этом канале.')}
        promptText={t('clan_fast_join_panel_prompt', 'Выберите закрытый канал клана для публикации панели быстрого вступления.')}
        deleteConfirmDesc={t('clan_fast_join_delete_confirm', 'Вы уверены, что хотите удалить панель быстрого вступления из канала Discord?')}
        icon={UserPlus}
        accentColor="emerald"
      />

      {publicWarn && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t('clan_fast_join_public_warn', 'Внимание: выбранный канал открыт для @everyone. Панель предназначена для закрытого канала клана.')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_fast_join_default_role_label', 'Роль для новых участников')}
          </label>
          <select
            value={fjConfig.defaultRoleId || ''}
            onChange={e => updateFjField('defaultRoleId', e.target.value || null)}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="">{t('clan_fast_join_default_role_auto', 'По умолчанию (Основной состав / Триал)')}</option>
            {roles.map(r => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_fast_join_phone_mode_label', 'Телефон в карточке состава')}
          </label>
          <select
            value={fjConfig.showPhoneInRoster || 'spoiler'}
            onChange={e => updateFjField('showPhoneInRoster', e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="spoiler">{t('clan_fast_join_phone_spoiler', 'Под спойлером (||+...||)')}</option>
            <option value="visible">{t('clan_fast_join_phone_visible', 'Показывать открыто')}</option>
            <option value="hidden">{t('clan_fast_join_phone_hidden', 'Скрывать в карточке')}</option>
          </select>
        </div>
      </div>
    </div>
  );
}
