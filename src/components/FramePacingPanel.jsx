import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, AlertTriangle, CheckCircle, Info, Monitor, RefreshCcw, RotateCcw } from 'lucide-react';
import InfoTooltip from './InfoTooltip';
import { useNotification } from '../contexts/NotificationContext';
import {
  getFramePacingStatus,
  applyFramePacingLimit,
  revertFramePacingLimit,
  selectFramePacingDisplay
} from '../services/framePacing';

function formatLimitText(t, limitValue) {
  if (limitValue === null || limitValue === undefined) {
    return t('fp_limit_not_set', 'Не задан');
  }
  if (limitValue <= 0) {
    return t('fp_limit_uncapped', 'Без лимита ({{val}})', { val: limitValue });
  }
  return t('fp_limit_fps', '{{val}} FPS', { val: limitValue });
}

export default function FramePacingPanel({ refreshTrigger = 0, onBackupsChanged }) {
  const { t } = useTranslation();
  const { addNotification } = useNotification();
  const [status, setStatus] = useState(null);
  const [targetFpsInput, setTargetFpsInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const syncInputFromStatus = useCallback((nextStatus) => {
    if (!nextStatus || !nextStatus.rustFound) return;
    if (nextStatus.savedState?.enabled && Number.isFinite(nextStatus.savedState.appliedFpsLimit)) {
      setTargetFpsInput(String(nextStatus.savedState.appliedFpsLimit));
    } else if (Number.isFinite(nextStatus.recommendedFpsLimit)) {
      setTargetFpsInput(String(nextStatus.recommendedFpsLimit));
    } else if (Number.isFinite(nextStatus.currentFpsLimit) && nextStatus.currentFpsLimit > 0) {
      setTargetFpsInput(String(nextStatus.currentFpsLimit));
    } else {
      setTargetFpsInput('');
    }
  }, []);

  const loadStatus = useCallback(async ({ keepInput = false } = {}) => {
    setLoading(true);
    try {
      const next = await getFramePacingStatus();
      setStatus(next || null);
      if (!keepInput) {
        syncInputFromStatus(next);
      }
    } finally {
      setLoading(false);
    }
  }, [syncInputFromStatus]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, refreshTrigger]);

  if (loading && !status) {
    return null;
  }

  if (!status || !status.rustFound) {
    return null;
  }

  const engine = status.engineInfo?.engine || 'unknown';
  const displays = Array.isArray(status.displays) ? status.displays : [];
  const activeDisplay = status.activeDisplay;
  const recommended = status.recommendedFpsLimit;
  const isApplied = Boolean(status.savedState?.enabled && Number.isFinite(status.savedState?.appliedFpsLimit));
  const appliedLimit = isApplied ? status.savedState.appliedFpsLimit : null;
  const parsedInput = Number(targetFpsInput);
  const isInputValid =
    targetFpsInput !== '' &&
    Number.isFinite(parsedInput) &&
    Number.isInteger(parsedInput) &&
    parsedInput >= 30 &&
    parsedInput <= 500;

  const engineBadge =
    engine === 'new'
      ? {
          text: t('fp_engine_new', 'Новый движок'),
          cls: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
        }
      : engine === 'legacy'
        ? {
            text: t('fp_engine_legacy', 'Старый движок (Unity)'),
            cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }
        : {
            text: t('fp_engine_unknown', 'Движок не определён'),
            cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
          };

  const cfgPill = status.vsyncEnabled
    ? {
        text: t('fp_status_vsync', 'V-Sync включён'),
        cls: 'bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300'
      }
    : status.isOptimizedNow
      ? {
          text: t('fp_status_optimal', 'Оптимально'),
          cls: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
        }
      : status.isUncapped
        ? {
            text: t('fp_status_uncapped', 'Без ограничения'),
            cls: engine === 'new'
              ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }
        : {
            text: t('fp_status_above_hz', 'Выше или равно Hz'),
            cls: engine === 'new'
              ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          };

  const handleDisplayChange = async (e) => {
    const nextId = e.target.value;
    if (busy || !nextId) return;
    setBusy(true);
    try {
      const res = await selectFramePacingDisplay(nextId);
      if (res?.status) {
        setStatus(res.status);
        if (Number.isFinite(res.status.recommendedFpsLimit)) {
          setTargetFpsInput(String(res.status.recommendedFpsLimit));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (busy) return;
    if (!isInputValid) {
      addNotification(t('fp_toast_invalid_limit', 'Введите корректный лимит FPS от 30 до 500.'), 'error');
      return;
    }
    const isCustom = recommended == null || parsedInput !== recommended;
    setBusy(true);
    try {
      const res = await applyFramePacingLimit({
        targetFps: parsedInput,
        displayId: activeDisplay?.id,
        isCustom
      });
      if (res?.success) {
        setStatus(res.status || null);
        setTargetFpsInput(String(res.appliedFpsLimit));
        await onBackupsChanged?.();
        addNotification(
          t('fp_toast_applied', 'Лимит {{fps}} FPS применён в client.cfg', { fps: res.appliedFpsLimit }),
          'success'
        );
      } else if (res?.error === 'rust_running') {
        addNotification(t('rust_running_error'), 'error');
      } else if (res?.error === 'invalid_limit') {
        addNotification(t('fp_toast_invalid_limit', 'Введите корректный лимит FPS от 30 до 500.'), 'error');
      } else {
        addNotification(t('fp_toast_error', 'Не удалось обновить client.cfg. Проверьте путь к Rust.'), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevert = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await revertFramePacingLimit();
      if (res?.success) {
        setStatus(res.status || null);
        if (Number.isFinite(res.status?.recommendedFpsLimit)) {
          setTargetFpsInput(String(res.status.recommendedFpsLimit));
        }
        await onBackupsChanged?.();
        addNotification(t('fp_toast_reverted', 'Прежний лимит FPS восстановлен в client.cfg'), 'success');
      } else if (res?.error === 'rust_running') {
        addNotification(t('rust_running_error'), 'error');
      } else {
        addNotification(t('fp_toast_error', 'Не удалось обновить client.cfg. Проверьте путь к Rust.'), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const formatDisplayOption = (d) => {
    const res = d.width > 0 && d.height > 0 ? ` · ${d.width}×${d.height}` : '';
    const hzText = d.refreshRate > 0 ? ` · ${d.refreshRate} Hz` : '';
    const primary = d.isPrimary ? ` (${t('fp_monitor_primary', 'Основной')})` : '';
    return `#${d.index}${res}${hzText}${primary}`;
  };

  return (
    <div className="mb-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Activity className="w-4.5 h-4.5" />
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {t('fp_panel_title', 'Плавность кадров (Новый движок)')}
            </h3>
            <InfoTooltip
              text={t(
                'fp_panel_tooltip',
                'Определяет установленный движок Rust и частоту монитора в режиме только чтения, затем безопасно обновляет fps.limit в client.cfg при закрытом Rust с автобэкапом.'
              )}
            />
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-default ${engineBadge.cls}`}>
              {engineBadge.text}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadStatus({ keepInput: false })}
          disabled={loading || busy}
          title={t('fp_refresh_title', 'Перепроверить движок и конфиг')}
          className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCcw className="w-4 h-4" />
        </button>
      </div>

      {engine === 'legacy' && isApplied && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300/80 dark:border-amber-600/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {t(
              'fp_engine_revert_reminder',
              'Сейчас установлен старый движок (Unity), но лимит {{fps}} FPS для нового движка всё ещё активен. Рекомендуется вернуть прежнее значение.',
              { fps: appliedLimit }
            )}
          </span>
        </div>
      )}

      {engine === 'legacy' && !isApplied && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
          <span>
            {t(
              'fp_engine_legacy_note',
              'Эта настройка рассчитана в первую очередь на новый движок Rust. На старом движке (Unity) применять её необязательно, но вы можете задать лимит FPS вручную.'
            )}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
            <Monitor className="w-3.5 h-3.5" />
            <span>{t('fp_monitor_label', 'Монитор')}</span>
          </div>
          {displays.length > 1 ? (
            <select
              value={activeDisplay?.id || ''}
              onChange={handleDisplayChange}
              disabled={busy}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
            >
              {displays.map((d) => (
                <option key={d.id} value={d.id}>
                  {formatDisplayOption(d)}
                </option>
              ))}
            </select>
          ) : activeDisplay ? (
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-default">
              {formatDisplayOption(activeDisplay)}
            </p>
          ) : (
            <p className="text-xs text-slate-500 cursor-default">
              {t('fp_monitor_unknown', 'Не удалось определить монитор')}
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
            {t('fp_current_cfg_label', 'Текущий client.cfg')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 cursor-default">
              fps.limit: {formatLimitText(t, status.currentFpsLimit)}
            </span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-default ${cfgPill.cls}`}>
              {cfgPill.text}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
            {t('fp_target_label', 'Лимит FPS')}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={30}
              max={500}
              step={1}
              value={targetFpsInput}
              onChange={(e) => setTargetFpsInput(e.target.value)}
              disabled={busy}
              className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            {Number.isFinite(recommended) && (
              <button
                type="button"
                onClick={() => setTargetFpsInput(String(recommended))}
                disabled={busy}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {t('fp_auto_btn', 'Авто ({{fps}})', { fps: recommended })}
              </button>
            )}
          </div>
        </div>
      </div>

      {status.steamLaunchOverride?.detected && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/80 dark:border-amber-600/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {t('fp_steam_override_warning', 'В параметрах запуска Steam найден «{{raw}}» — он может перебивать настройку client.cfg.', { raw: status.steamLaunchOverride.raw })}
          </span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        {!isApplied ? (
          <button
            type="button"
            onClick={handleApply}
            disabled={busy || !isInputValid}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            {t('fp_apply_btn', 'Применить лимит ({{fps}} FPS)', { fps: isInputValid ? parsedInput : recommended || '—' })}
          </button>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-default">
              <CheckCircle className="w-4 h-4" />
              {t('fp_active_badge', 'Активно: {{fps}} FPS', { fps: appliedLimit })}
            </span>
            {isInputValid && parsedInput !== appliedLimit && (
              <button
                type="button"
                onClick={handleApply}
                disabled={busy}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {t('fp_update_btn', 'Обновить ({{fps}} FPS)', { fps: parsedInput })}
              </button>
            )}
            <button
              type="button"
              onClick={handleRevert}
              disabled={busy}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('fp_revert_btn', 'Отключить и вернуть')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
