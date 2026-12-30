import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { UserPlus, AlertTriangle, Clock, ShieldOff, RotateCcw, Loader2, Check } from 'lucide-react';
import DiscordPanelChannelBar from '../../../components/DiscordPanelChannelBar';
import { showConfirm } from '../../../components/ConfirmModal';

const DURATION_PRESETS = [
  { value: 'none', minutes: null, labelKey: 'fj_dur_unlimited', fallback: 'Бессрочно' },
  { value: '30m', minutes: 30, labelKey: 'fj_dur_30m', fallback: '30 минут' },
  { value: '1h', minutes: 60, labelKey: 'fj_dur_1h', fallback: '1 час' },
  { value: '6h', minutes: 360, labelKey: 'fj_dur_6h', fallback: '6 часов' },
  { value: '12h', minutes: 720, labelKey: 'fj_dur_12h', fallback: '12 часов' },
  { value: '24h', minutes: 1440, labelKey: 'fj_dur_24h', fallback: '24 часа (сутки)' },
  { value: '3d', minutes: 4320, labelKey: 'fj_dur_3d', fallback: '3 дня' },
  { value: '7d', minutes: 10080, labelKey: 'fj_dur_7d', fallback: '7 дней' },
  { value: 'custom', minutes: null, labelKey: 'fj_dur_custom', fallback: 'Своё время...' }
];

const MAX_USES_PRESETS = [
  { value: 'none', count: null, labelKey: 'fj_uses_unlimited', fallback: 'Без лимита' },
  { value: '5', count: 5, label: '5' },
  { value: '10', count: 10, label: '10' },
  { value: '20', count: 20, label: '20' },
  { value: '30', count: 30, label: '30' },
  { value: '50', count: 50, label: '50' },
  { value: 'custom', count: null, labelKey: 'fj_uses_custom', fallback: 'Своё число...' }
];

function formatDateTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export default function FastJoinPanelCard({
  t,
  config,
  setConfig,
  discordInfo,
  queueAutoSave,
  sendProxyAction,
  isReadOnly = false
}) {
  const [publicWarn, setPublicWarn] = useState(false);
  const [durationPreset, setDurationPreset] = useState('none');
  const [customDurationValue, setCustomDurationValue] = useState('2');
  const [customDurationUnit, setCustomDurationUnit] = useState('hours'); // minutes | hours | days
  const [maxUsesPreset, setMaxUsesPreset] = useState('none');
  const [customMaxUses, setCustomMaxUses] = useState('15');
  const [actionBusy, setActionBusy] = useState(null); // 'revoke' | 'reopen' | null
  const [feedback, setFeedback] = useState(null);

  const fjConfig = useMemo(() => {
    const defaults = {
      channelId: null,
      messageId: null,
      defaultRoleId: null,
      showPhoneInRoster: 'spoiler',
      expiresAt: null,
      durationMinutes: null,
      maxUses: null,
      usesCount: 0,
      revoked: false,
      revokedAt: null,
      closedReason: null
    };
    if (!config?.fastJoinConfigJson) return defaults;
    try {
      const parsed = typeof config.fastJoinConfigJson === 'string'
        ? JSON.parse(config.fastJoinConfigJson)
        : config.fastJoinConfigJson;
      return parsed && typeof parsed === 'object'
        ? { ...defaults, ...parsed, usesCount: Math.max(0, Number(parsed.usesCount) || 0) }
        : defaults;
    } catch {
      return defaults;
    }
  }, [config?.fastJoinConfigJson]);

  // Hydrate duration/maxUses selectors from stored config once on load
  useEffect(() => {
    const mins = Number(fjConfig.durationMinutes);
    if (mins > 0) {
      const preset = DURATION_PRESETS.find(p => p.minutes === mins);
      if (preset) {
        setDurationPreset(preset.value);
      } else {
        setDurationPreset('custom');
        if (mins % 1440 === 0) {
          setCustomDurationUnit('days');
          setCustomDurationValue(String(mins / 1440));
        } else if (mins % 60 === 0) {
          setCustomDurationUnit('hours');
          setCustomDurationValue(String(mins / 60));
        } else {
          setCustomDurationUnit('minutes');
          setCustomDurationValue(String(mins));
        }
      }
    } else {
      setDurationPreset('none');
    }

    const mu = Number(fjConfig.maxUses);
    if (mu > 0) {
      const preset = MAX_USES_PRESETS.find(p => p.count === mu);
      if (preset) {
        setMaxUsesPreset(preset.value);
      } else {
        setMaxUsesPreset('custom');
        setCustomMaxUses(String(mu));
      }
    } else {
      setMaxUsesPreset('none');
    }
  }, [fjConfig.durationMinutes, fjConfig.maxUses]);

  const computeDurationMinutes = useCallback(() => {
    if (durationPreset === 'none') return null;
    if (durationPreset !== 'custom') {
      const p = DURATION_PRESETS.find(item => item.value === durationPreset);
      return p?.minutes || null;
    }
    const raw = Math.max(0, Number(customDurationValue) || 0);
    if (raw <= 0) return null;
    const mult = customDurationUnit === 'days' ? 1440 : customDurationUnit === 'hours' ? 60 : 1;
    return Math.min(43200, Math.max(5, Math.round(raw * mult)));
  }, [durationPreset, customDurationValue, customDurationUnit]);

  const computeMaxUses = useCallback(() => {
    if (maxUsesPreset === 'none') return null;
    if (maxUsesPreset !== 'custom') {
      const p = MAX_USES_PRESETS.find(item => item.value === maxUsesPreset);
      return p?.count || null;
    }
    const raw = parseInt(customMaxUses, 10);
    if (!Number.isFinite(raw) || raw < 1) return null;
    return Math.min(500, raw);
  }, [maxUsesPreset, customMaxUses]);

  const panelState = useMemo(() => {
    if (!fjConfig.channelId || !fjConfig.messageId) return { published: false, active: false, reason: null };
    if (fjConfig.revoked || fjConfig.closedReason === 'REVOKED') return { published: true, active: false, reason: 'REVOKED' };
    if (fjConfig.expiresAt && Date.now() >= new Date(fjConfig.expiresAt).getTime()) return { published: true, active: false, reason: 'EXPIRED' };
    if (Number(fjConfig.maxUses) > 0 && Number(fjConfig.usesCount || 0) >= Number(fjConfig.maxUses)) {
      return { published: true, active: false, reason: 'MAX_USES' };
    }
    if (fjConfig.closedReason === 'EXPIRED' || fjConfig.closedReason === 'MAX_USES') {
      return { published: true, active: false, reason: fjConfig.closedReason };
    }
    return { published: true, active: true, reason: null };
  }, [fjConfig]);

  const updateFjField = useCallback((key, val) => {
    const next = { ...fjConfig, [key]: val };
    queueAutoSave({ ...config, fastJoinConfigJson: JSON.stringify(next) }, true);
  }, [fjConfig, config, queueAutoSave]);

  const handlePublishOrMove = useCallback(async (targetChannelId) => {
    if (typeof sendProxyAction !== 'function') {
      return { success: false, error: 'Proxy action not available' };
    }
    setFeedback(null);
    const res = await sendProxyAction('publish_or_move_panel', {
      panelType: 'fast_join',
      targetChannelId,
      options: {
        defaultRoleId: fjConfig.defaultRoleId || null,
        showPhoneInRoster: fjConfig.showPhoneInRoster || 'spoiler',
        durationMinutes: computeDurationMinutes(),
        maxUses: computeMaxUses(),
        resetSession: true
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
  }, [sendProxyAction, fjConfig.defaultRoleId, fjConfig.showPhoneInRoster, computeDurationMinutes, computeMaxUses, setConfig, updateFjField]);

  const handleSync = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      await sendProxyAction('sync_panel', { panelType: 'fast_join' });
    }
  }, [sendProxyAction]);

  const handleDelete = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      const res = await sendProxyAction('delete_panel', { panelType: 'fast_join' });
      setPublicWarn(false);
      setFeedback(null);
      if (res?.success && res.config && typeof setConfig === 'function') {
        setConfig(res.config);
      }
    }
  }, [sendProxyAction, setConfig]);

  const handleRevoke = async () => {
    if (isReadOnly || actionBusy || !fjConfig.channelId) return;
    const confirmed = await showConfirm({
      title: t('fj_revoke_confirm_title', 'Отозвать панель быстрого вступления?'),
      message: t('fj_revoke_confirm_msg', 'Кнопки в Discord станут неактивными, и участники больше не смогут отправлять анкеты по этой панели.'),
      confirmText: t('fj_btn_revoke', 'Отозвать'),
      cancelText: t('common_cancel', 'Отмена'),
      danger: true
    });
    if (!confirmed) return;

    setActionBusy('revoke');
    setFeedback(null);
    try {
      const res = await sendProxyAction('revoke_fast_join_panel', {});
      if (res?.success) {
        if (res.config && typeof setConfig === 'function') setConfig(res.config);
        setFeedback({ type: 'success', text: t('fj_revoked_ok', 'Панель отозвана и кнопки отключены в Discord.') });
      } else {
        setFeedback({ type: 'error', text: res?.error || t('fj_revoke_err', 'Не удалось отозвать панель.') });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || t('fj_revoke_err', 'Не удалось отозвать панель.') });
    } finally {
      setActionBusy(null);
    }
  };

  const handleReopen = async () => {
    if (isReadOnly || actionBusy || !fjConfig.channelId) return;
    setActionBusy('reopen');
    setFeedback(null);
    try {
      const res = await handlePublishOrMove(fjConfig.channelId);
      if (res?.success) {
        setFeedback({ type: 'success', text: t('fj_reopened_ok', 'Панель обновлена и снова открыта с новыми лимитами.') });
      } else {
        setFeedback({ type: 'error', text: res?.error || t('fj_reopen_err', 'Не удалось открыть панель заново.') });
      }
    } finally {
      setActionBusy(null);
    }
  };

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

      {/* Live Panel Status & Revoke / Reopen Controls */}
      {panelState.published && (
        <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
          panelState.active
            ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/50'
            : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/50'
        }`}>
          <div className="flex items-center gap-2.5 flex-wrap text-xs">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
              panelState.active
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
            }`}>
              {panelState.active
                ? t('fj_status_active', 'Активна')
                : panelState.reason === 'EXPIRED'
                  ? t('fj_status_expired', 'Срок истёк')
                  : panelState.reason === 'MAX_USES'
                    ? t('fj_status_max_uses', 'Лимит исчерпан')
                    : t('fj_status_revoked', 'Отозвана')}
            </span>

            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {fjConfig.expiresAt
                ? `${t('fj_expires_until', 'до')} ${formatDateTime(fjConfig.expiresAt)}`
                : t('fj_dur_unlimited', 'Бессрочно')}
            </span>

            <span className="text-slate-700 dark:text-slate-300 font-mono font-semibold">
              {t('fj_uses_label', 'Срабатываний')}: {fjConfig.usesCount}{Number(fjConfig.maxUses) > 0 ? ` / ${fjConfig.maxUses}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {panelState.active ? (
              <>
                <button
                  type="button"
                  disabled={isReadOnly || actionBusy !== null}
                  onClick={handleReopen}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                  title={t('fj_apply_limits_tip', 'Применить новые таймер и лимит к опубликованной панели')}
                >
                  {actionBusy === 'reopen' ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3 text-blue-500" />}
                  <span>{t('fj_btn_apply_limits', 'Применить лимиты')}</span>
                </button>
                <button
                  type="button"
                  disabled={isReadOnly || actionBusy !== null}
                  onClick={handleRevoke}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === 'revoke' ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldOff className="w-3 h-3" />}
                  <span>{t('fj_btn_revoke', 'Отозвать')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isReadOnly || actionBusy !== null}
                onClick={handleReopen}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {actionBusy === 'reopen' ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                <span>{t('fj_btn_reopen', 'Открыть заново')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
          feedback.type === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
            : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
        }`}>
          {feedback.type === 'error' ? <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {publicWarn && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t('clan_fast_join_public_warn', 'Внимание: выбранный канал открыт для @everyone. Панель предназначена для закрытого канала клана.')}</span>
        </div>
      )}

      {/* Role & Phone Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_fast_join_default_role_label', 'Роль для новых участников')}
          </label>
          <select
            value={fjConfig.defaultRoleId || ''}
            onChange={e => updateFjField('defaultRoleId', e.target.value || null)}
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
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
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
          >
            <option value="spoiler">{t('clan_fast_join_phone_spoiler', 'Под спойлером (||+...||)')}</option>
            <option value="visible">{t('clan_fast_join_phone_visible', 'Показывать открыто')}</option>
            <option value="hidden">{t('clan_fast_join_phone_hidden', 'Скрывать в карточке')}</option>
          </select>
        </div>
      </div>

      {/* Timer & Max Uses Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            {t('fj_timer_label', 'Срок действия панели (таймер)')}
          </label>
          <div className="flex items-center gap-2">
            <select
              value={durationPreset}
              onChange={e => setDurationPreset(e.target.value)}
              disabled={isReadOnly}
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
            >
              {DURATION_PRESETS.map(p => (
                <option key={p.value} value={p.value}>{t(p.labelKey, p.fallback)}</option>
              ))}
            </select>
            {durationPreset === 'custom' && (
              <>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={customDurationValue}
                  onChange={e => setCustomDurationValue(e.target.value)}
                  disabled={isReadOnly}
                  className="w-16 px-2 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={customDurationUnit}
                  onChange={e => setCustomDurationUnit(e.target.value)}
                  disabled={isReadOnly}
                  className="px-2 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
                >
                  <option value="minutes">{t('fj_unit_min', 'мин')}</option>
                  <option value="hours">{t('fj_unit_hr', 'ч')}</option>
                  <option value="days">{t('fj_unit_day', 'дн')}</option>
                </select>
              </>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            {t('fj_max_uses_label', 'Лимит срабатываний (участников)')}
          </label>
          <div className="flex items-center gap-2">
            <select
              value={maxUsesPreset}
              onChange={e => setMaxUsesPreset(e.target.value)}
              disabled={isReadOnly}
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
            >
              {MAX_USES_PRESETS.map(p => (
                <option key={p.value} value={p.value}>
                  {p.label ? p.label : t(p.labelKey, p.fallback)}
                </option>
              ))}
            </select>
            {maxUsesPreset === 'custom' && (
              <input
                type="number"
                min={1}
                max={500}
                value={customMaxUses}
                onChange={e => setCustomMaxUses(e.target.value)}
                disabled={isReadOnly}
                className="w-20 px-2.5 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
