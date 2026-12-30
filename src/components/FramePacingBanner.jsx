import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertTriangle, RotateCcw, Settings2, X, Check } from 'lucide-react';
import { subscribeConfig } from '../services/store';
import { useNotification } from '../contexts/NotificationContext';
import {
  getFramePacingStatus,
  applyFramePacingLimit,
  revertFramePacingLimit,
  dismissFramePacingBanner
} from '../services/framePacing';

function formatCurrentLimit(t, currentFpsLimit) {
  if (currentFpsLimit === null || currentFpsLimit === undefined) {
    return t('fp_limit_not_set', 'Не задан');
  }
  if (currentFpsLimit <= 0) {
    return t('fp_limit_uncapped', 'Без лимита ({{val}})', { val: currentFpsLimit });
  }
  return t('fp_limit_fps', '{{val}} FPS', { val: currentFpsLimit });
}

export default function FramePacingBanner() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const next = await getFramePacingStatus();
      setStatus(next || null);
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    const unsub = subscribeConfig((_cfg, changed) => {
      if (changed && Object.prototype.hasOwnProperty.call(changed, 'rustPath')) {
        loadStatus();
      }
    });
    return unsub;
  }, [loadStatus]);

  if (!status || !status.rustFound || status.bannerMode === 'none') {
    return null;
  }

  const handleApply = async () => {
    if (busy || !status.recommendedFpsLimit) return;
    setBusy(true);
    try {
      const res = await applyFramePacingLimit({
        targetFps: status.recommendedFpsLimit,
        displayId: status.activeDisplay?.id,
        isCustom: false
      });
      if (res?.success) {
        setStatus(res.status || null);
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

  const handleDismiss = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await dismissFramePacingBanner(status.bannerMode, true);
      if (res?.status) {
        setStatus(res.status);
      } else {
        setStatus((prev) => (prev ? { ...prev, bannerMode: 'none' } : null));
      }
    } finally {
      setBusy(false);
    }
  };

  if (status.bannerMode === 'revert') {
    const appliedFps = status.savedState?.appliedFpsLimit ?? status.currentFpsLimit;
    return (
      <div className="mb-6 rounded-2xl border border-orange-300/80 dark:border-orange-500/40 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('fp_banner_revert_title', 'Обнаружен возврат на старый движок Rust')}
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 cursor-default">
                  {t('fp_banner_revert_badge', 'Откат')}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('fp_banner_revert_desc', 'Ранее был включён лимит {{fps}} FPS для нового движка. Сейчас установлен старый движок — рекомендуется вернуть прежнее значение.', { fps: appliedFps })}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 mt-3.5">
                <button
                  type="button"
                  onClick={handleRevert}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t('fp_banner_revert_btn', 'Вернуть прежний лимит')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/graphics')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                >
                  <Settings2 className="w-4 h-4" />
                  {t('fp_banner_configure_btn', 'Настроить')}
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            disabled={busy}
            aria-label={t('fp_banner_dismiss_aria', 'Скрыть подсказку')}
            title={t('fp_banner_dismiss_aria', 'Скрыть подсказку')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const hz = status.activeDisplay?.refreshRate || 0;
  const recommended = status.recommendedFpsLimit;

  return (
    <div className="mb-6 rounded-2xl border border-amber-300/80 dark:border-amber-500/40 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {t('fp_banner_optimize_title', 'Обнаружен новый движок Rust — можно улучшить плавность кадров')}
              </h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 cursor-default">
                {t('fp_banner_badge_new_engine', 'Новый движок')}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {t('fp_banner_optimize_desc', 'Когда игра выдаёт больше кадров, чем {{hz}} Гц монитора, новый движок может давать рывки. Ограничение чуть ниже герцовки выравнивает время кадра.', { hz })}
            </p>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-3 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium cursor-default">
                <span className="text-slate-500 dark:text-slate-400">{t('fp_metric_monitor', 'Монитор')}:</span>
                <strong className="text-slate-900 dark:text-slate-100">{hz} Hz</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium cursor-default">
                <span className="text-slate-500 dark:text-slate-400">{t('fp_metric_current', 'Сейчас')}:</span>
                <strong className="text-amber-700 dark:text-amber-300">{formatCurrentLimit(t, status.currentFpsLimit)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-medium cursor-default">
                <span>{t('fp_metric_recommended', 'Рекомендуется')}:</span>
                <strong>{recommended} FPS</strong>
              </span>
            </div>

            {status.steamLaunchOverride?.detected && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200/80 dark:border-amber-700/50 rounded-lg px-2.5 py-1.5 cursor-default">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('fp_steam_override_warning', 'В параметрах запуска Steam найден «{{raw}}» — он может перебивать настройку client.cfg.', { raw: status.steamLaunchOverride.raw })}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 mt-3.5">
              <button
                type="button"
                onClick={handleApply}
                disabled={busy || !recommended}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {t('fp_banner_optimize_btn', 'Оптимизировать ({{fps}} FPS)', { fps: recommended })}
              </button>
              <button
                type="button"
                onClick={() => navigate('/graphics')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <Settings2 className="w-4 h-4" />
                {t('fp_banner_configure_btn', 'Настроить')}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={busy}
          aria-label={t('fp_banner_dismiss_aria', 'Скрыть подсказку')}
          title={t('fp_banner_dismiss_aria', 'Скрыть подсказку')}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
