import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Snowflake,
  Leaf,
  Sparkles,
  Calendar,
  PowerOff,
  Volume2,
  VolumeX,
  Gamepad2,
  ShieldCheck,
  Trash2,
  Square,
  Play,
  Wrench,
  Monitor,
  Layers
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useNotification } from '../contexts/NotificationContext';
import { useDevMode } from './hooks/useDevMode';

const DEFAULT_SETTINGS = {
  enabled: false,
  mode: 'auto',
  intensity: 60,
  maxSnowHeightPx: 34,
  targetFps: 60,
  fireworksEnabled: true,
  fireworksVolume: 70,
  lastFireworksYear: null
};

const FPS_OPTIONS = [30, 60, 120];

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function pxToCmString(px) {
  // 96 CSS px = 1 inch = 2.54 cm -> 38 px ≈ 1.0 cm
  return (px / 37.8).toFixed(2);
}

export default function SeasonalEffects() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const { isDevAdminActive } = useDevMode();

  const hasElectronSeasonal = Boolean(window.electronAPI?.seasonal);

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [status, setStatus] = useState({
    effectiveEffect: 'none',
    detectedSeason: 'none',
    ambientActive: false,
    fireworksActive: false,
    fireworksIsTest: false,
    fireworksRemainingSec: 0,
    previewMode: null,
    pausedByGame: false,
    pausedGameName: null,
    overlayCount: 0,
    trackedWindowCount: 0,
    trackerRunning: false
  });
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const sliderDebounceRef = useRef(null);
  const pendingPatchRef = useRef({});

  const applyStatusPayload = useCallback((payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.settings && typeof payload.settings === 'object') {
      setSettings((prev) => ({ ...prev, ...payload.settings }));
    }
    setStatus((prev) => ({
      ...prev,
      effectiveEffect: payload.effectiveEffect ?? prev.effectiveEffect,
      detectedSeason: payload.detectedSeason ?? prev.detectedSeason,
      ambientActive: typeof payload.ambientActive === 'boolean' ? payload.ambientActive : prev.ambientActive,
      fireworksActive: typeof payload.fireworksActive === 'boolean' ? payload.fireworksActive : prev.fireworksActive,
      fireworksIsTest: typeof payload.fireworksIsTest === 'boolean' ? payload.fireworksIsTest : prev.fireworksIsTest,
      fireworksRemainingSec: typeof payload.fireworksRemainingSec === 'number' ? payload.fireworksRemainingSec : prev.fireworksRemainingSec,
      previewMode: payload.previewMode !== undefined ? payload.previewMode : prev.previewMode,
      pausedByGame: typeof payload.pausedByGame === 'boolean' ? payload.pausedByGame : prev.pausedByGame,
      pausedGameName: payload.pausedGameName !== undefined ? payload.pausedGameName : prev.pausedGameName,
      overlayCount: typeof payload.overlayCount === 'number' ? payload.overlayCount : prev.overlayCount,
      trackedWindowCount: typeof payload.trackedWindowCount === 'number' ? payload.trackedWindowCount : prev.trackedWindowCount,
      trackerRunning: typeof payload.trackerRunning === 'boolean' ? payload.trackerRunning : prev.trackerRunning
    }));
  }, []);

  useEffect(() => {
    if (!hasElectronSeasonal) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    Promise.all([
      window.electronAPI.seasonal.getSettings().catch(() => null),
      window.electronAPI.seasonal.getStatus().catch(() => null)
    ]).then(([cfg, st]) => {
      if (cancelled) return;
      if (cfg && typeof cfg === 'object') {
        setSettings((prev) => ({ ...prev, ...cfg }));
      }
      if (st) applyStatusPayload(st);
      setIsLoading(false);
    });

    const unsubscribe = window.electronAPI.seasonal.onStatus?.((payload) => {
      applyStatusPayload(payload);
    });

    return () => {
      cancelled = true;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [hasElectronSeasonal, applyStatusPayload]);

  const updateSettings = useCallback(async (patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (!hasElectronSeasonal) return;
    try {
      const res = await window.electronAPI.seasonal.updateSettings(patch);
      if (res?.status) {
        applyStatusPayload(res.status);
      } else if (res?.settings) {
        setSettings((prev) => ({ ...prev, ...res.settings }));
      }
    } catch (err) {
      addNotification(err?.message || t('seasonal_save_error', 'Не удалось сохранить настройки'), 'error');
    }
  }, [hasElectronSeasonal, applyStatusPayload, addNotification, t]);

  const updateSettingsDebounced = useCallback((patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (!hasElectronSeasonal) return;
    pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
    if (sliderDebounceRef.current) {
      clearTimeout(sliderDebounceRef.current);
    }
    sliderDebounceRef.current = setTimeout(() => {
      sliderDebounceRef.current = null;
      const toSend = pendingPatchRef.current;
      pendingPatchRef.current = {};
      if (Object.keys(toSend).length > 0) {
        updateSettings(toSend);
      }
    }, 80);
  }, [hasElectronSeasonal, updateSettings]);

  useEffect(() => {
    return () => {
      if (sliderDebounceRef.current) {
        clearTimeout(sliderDebounceRef.current);
        sliderDebounceRef.current = null;
        const toSend = pendingPatchRef.current;
        pendingPatchRef.current = {};
        if (hasElectronSeasonal && Object.keys(toSend).length > 0) {
          window.electronAPI.seasonal.updateSettings(toSend).catch(() => {});
        }
      }
    };
  }, [hasElectronSeasonal]);

  const handleClearDrifts = async () => {
    if (!hasElectronSeasonal) return;
    await window.electronAPI.seasonal.clearSnowdrifts();
    addNotification(t('seasonal_drifts_cleared', 'Сугробы очищены'), 'info');
  };

  const handleToggleFireworksTest = async () => {
    if (!hasElectronSeasonal || busyAction) return;
    setBusyAction(true);
    try {
      if (status.fireworksActive) {
        const res = await window.electronAPI.seasonal.stopFireworks();
        if (res?.status) applyStatusPayload(res.status);
        addNotification(t('seasonal_fireworks_stopped', 'Фейерверк остановлен'), 'info');
      } else {
        const res = await window.electronAPI.seasonal.testFireworks();
        if (res?.pausedByGame) {
          addNotification(
            t('seasonal_game_pause_toast', 'Невозможно запустить во время игры ({{game}})', {
              game: res.gameName || 'Steam'
            }),
            'warning'
          );
        } else if (res?.success) {
          if (res.status) applyStatusPayload(res.status);
          addNotification(t('seasonal_fireworks_started', 'Новогодний фейерверк запущен (2 мин)'), 'success');
        }
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handlePreviewToggle = async (effect) => {
    if (!hasElectronSeasonal || busyAction) return;
    setBusyAction(true);
    try {
      if (status.previewMode === effect) {
        const res = await window.electronAPI.seasonal.stopPreview();
        if (res?.status) applyStatusPayload(res.status);
      } else {
        const res = await window.electronAPI.seasonal.startPreview(effect);
        if (res?.status) applyStatusPayload(res.status);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleStopPreview = async () => {
    if (!hasElectronSeasonal) return;
    const res = await window.electronAPI.seasonal.stopPreview();
    if (res?.status) applyStatusPayload(res.status);
  };

  const detectedSeasonLabel = useMemo(() => {
    if (status.detectedSeason === 'snow') return t('seasonal_season_winter', 'Зима (снег)');
    if (status.detectedSeason === 'leaves') return t('seasonal_season_autumn', 'Осень (листья)');
    return t('seasonal_season_offseason', 'Весна / лето (эффект не активен)');
  }, [status.detectedSeason, t]);

  const statusBadge = useMemo(() => {
    if (status.pausedByGame) {
      return {
        label: t('seasonal_status_game_paused', 'Пауза (игра)'),
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
        dot: 'bg-amber-500'
      };
    }
    if (status.fireworksActive) {
      return {
        label: `${t('seasonal_status_fireworks', 'Фейерверк')} ${formatCountdown(status.fireworksRemainingSec)}`,
        cls: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-500/30',
        dot: 'bg-fuchsia-500'
      };
    }
    if (status.effectiveEffect === 'snow') {
      return {
        label: status.previewMode === 'snow'
          ? t('seasonal_status_preview_snow', 'Тест: Снег')
          : t('seasonal_status_snow', 'Активен: Снег'),
        cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
        dot: 'bg-sky-500'
      };
    }
    if (status.effectiveEffect === 'leaves') {
      return {
        label: status.previewMode === 'leaves'
          ? t('seasonal_status_preview_leaves', 'Тест: Листья')
          : t('seasonal_status_leaves', 'Активно: Листья'),
        cls: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300 border-orange-200 dark:border-orange-500/30',
        dot: 'bg-orange-500'
      };
    }
    if (settings.enabled) {
      return {
        label: t('seasonal_status_standby', 'Ожидание сезона'),
        cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
        dot: 'bg-emerald-500'
      };
    }
    return {
      label: t('seasonal_status_disabled', 'Выключено'),
      cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700',
      dot: 'bg-slate-400'
    };
  }, [status, settings.enabled, t]);

  const HeaderIcon = status.fireworksActive
    ? Sparkles
    : status.effectiveEffect === 'leaves'
    ? Leaf
    : Snowflake;

  const modeOptions = [
    {
      id: 'auto',
      title: t('seasonal_mode_auto', 'Авто по месяцу'),
      desc: t('seasonal_mode_auto_desc', 'Зима — снег, осень — листья'),
      icon: Calendar,
      accent: 'text-indigo-500',
      activeBorder: 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10'
    },
    {
      id: 'snow',
      title: t('seasonal_mode_snow', 'Снег'),
      desc: t('seasonal_mode_snow_desc', 'Снежинки и сугробы на окнах'),
      icon: Snowflake,
      accent: 'text-sky-500',
      activeBorder: 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
    },
    {
      id: 'leaves',
      title: t('seasonal_mode_leaves', 'Листья'),
      desc: t('seasonal_mode_leaves_desc', 'Осенний листопад вокруг окон'),
      icon: Leaf,
      accent: 'text-orange-500',
      activeBorder: 'border-orange-500 bg-orange-50/70 dark:bg-orange-500/10'
    },
    {
      id: 'off',
      title: t('seasonal_mode_off', 'Выкл'),
      desc: t('seasonal_mode_off_desc', 'Только новогодний фейерверк'),
      icon: PowerOff,
      accent: 'text-slate-500',
      activeBorder: 'border-slate-500 bg-slate-100/80 dark:bg-slate-800/80'
    }
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-300 dark:hover:border-orange-500 hover:text-orange-500 transition-colors cursor-pointer"
            title={t('back', 'Назад')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-11 h-11 rounded-2xl bg-sky-500/10 dark:bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <HeaderIcon className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t('seasonal_title', 'Сезонные эффекты')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('seasonal_subtitle', 'Снег с сугробами на окнах, осенние листья и новогодний фейерверк')}
            </p>
          </div>
        </div>

        <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border self-start sm:self-auto ${statusBadge.cls}`}>
          <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
          <span>{statusBadge.label}</span>
        </div>
      </div>

      {/* Desktop-only fallback notice */}
      {!hasElectronSeasonal && !isLoading && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-sm text-amber-800 dark:text-amber-200">
          {t('seasonal_desktop_only', 'Сезонные эффекты доступны только в десктоп-приложении Industrial Hub.')}
        </div>
      )}

      {/* Game Auto-Pause Banner */}
      {status.pausedByGame && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-start gap-3">
          <Gamepad2 className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold text-amber-900 dark:text-amber-200">
              {t('seasonal_game_paused_title', 'Автопауза: запущена игра')}
              {status.pausedGameName ? ` (${status.pausedGameName})` : ''}
            </div>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-0.5">
              {t('seasonal_game_paused_desc', 'Оверлей и трекер окон полностью отключены (0% CPU/GPU). Эффекты автоматически вернутся после закрытия игры.')}
            </p>
          </div>
        </div>
      )}

      {/* Active Fireworks Banner */}
      {status.fireworksActive && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-fuchsia-500/15 via-violet-500/15 to-amber-500/15 border border-fuchsia-300/60 dark:border-fuchsia-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-300 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {status.fireworksIsTest
                  ? t('seasonal_fireworks_banner_test', 'Идёт тестовый новогодний фейерверк')
                  : t('seasonal_fireworks_banner_live', 'С Новым годом! Идёт праздничный фейерверк')}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {t('seasonal_fireworks_remaining', 'Осталось времени')}:{' '}
                <span className="font-mono font-bold">{formatCountdown(status.fireworksRemainingSec)}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleFireworksTest}
            disabled={busyAction}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>{t('seasonal_fireworks_stop_btn', 'Остановить фейерверк')}</span>
          </button>
        </div>
      )}

      {/* Main Effects Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-6 shadow-xs">
        {/* Master Enable Switch */}
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('seasonal_enable_title', 'Включить сезонные эффекты')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('seasonal_enable_desc', 'Прозрачный клик-сквозной оверлей поверх рабочего стола с автоматической паузой во время игр')}
            </p>
          </div>
          <button
            type="button"
            disabled={!hasElectronSeasonal}
            onClick={() => updateSettings({ enabled: !settings.enabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
              settings.enabled ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
            }`}
            aria-pressed={settings.enabled}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                settings.enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Mode Selector */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t('seasonal_mode_label', 'Режим эффекта')}
            </label>
            {settings.mode === 'auto' && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t('seasonal_current_season', 'Текущий сезон')}:{' '}
                <strong className="text-slate-700 dark:text-slate-200">{detectedSeasonLabel}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {modeOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = settings.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!hasElectronSeasonal}
                  onClick={() => updateSettings({ mode: opt.id })}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? `${opt.activeBorder} ring-1 ring-inset ring-current/10`
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <Icon className={`w-4 h-4 ${opt.accent}`} />
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{opt.title}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sliders: Intensity & Max Snowdrift Height */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          {/* Intensity */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('seasonal_intensity_label', 'Интенсивность / плотность')}
              </span>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400">
                {settings.intensity}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={settings.intensity}
              disabled={!hasElectronSeasonal}
              onChange={(e) => updateSettingsDebounced({ intensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>{t('seasonal_intensity_low', 'Лёгкий')}</span>
              <span>{t('seasonal_intensity_mid', 'Умеренный')}</span>
              <span>{t('seasonal_intensity_high', 'Снегопад')}</span>
            </div>
          </div>

          {/* Max Snowdrift Height */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('seasonal_snowdrift_label', 'Макс. высота сугроба (до 1 см)')}
              </span>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400">
                {settings.maxSnowHeightPx} px (~{pxToCmString(settings.maxSnowHeightPx)} {t('seasonal_unit_cm', 'см')})
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={38}
              step={2}
              value={settings.maxSnowHeightPx}
              disabled={!hasElectronSeasonal}
              onChange={(e) => updateSettingsDebounced({ maxSnowHeightPx: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                {t('seasonal_snowdrift_hint', 'Адаптируется под DPI экрана')}
              </span>
              {status.effectiveEffect === 'snow' && !status.pausedByGame && (
                <button
                  type="button"
                  onClick={handleClearDrifts}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('seasonal_clear_drifts', 'Очистить сугробы')}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compact Snow FPS Selector */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t('seasonal_fps_label', 'Частота кадров (FPS)')}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {t('seasonal_fps_hint', 'Выше FPS — плавнее анимация, выше нагрузка на GPU')}
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 self-start sm:self-auto">
            {FPS_OPTIONS.map((fps) => {
              const active = (settings.targetFps ?? 60) === fps;
              return (
                <button
                  key={fps}
                  type="button"
                  disabled={!hasElectronSeasonal}
                  onClick={() => updateSettings({ targetFps: fps })}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {fps}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* New Year Fireworks Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('seasonal_fireworks_title', 'Новогодний фейерверк (00:00 1 января)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t('seasonal_fireworks_desc', 'Автоматически запускается ровно в 00:00 1 января по локальному времени ПК на 2 минуты (00:00–00:02) со встроенным офлайн-звуком салюта. Срабатывает один раз в год.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!hasElectronSeasonal}
            onClick={() => updateSettings({ fireworksEnabled: !settings.fireworksEnabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
              settings.fireworksEnabled ? 'bg-fuchsia-500' : 'bg-slate-300 dark:bg-slate-700'
            }`}
            aria-pressed={settings.fireworksEnabled}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                settings.fireworksEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Fireworks Volume */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-4">
          <button
            type="button"
            disabled={!hasElectronSeasonal}
            onClick={() => updateSettings({ fireworksVolume: settings.fireworksVolume > 0 ? 0 : 70 })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:text-fuchsia-600 dark:hover:text-fuchsia-400 transition-colors cursor-pointer shrink-0"
          >
            {settings.fireworksVolume > 0 ? (
              <Volume2 className="w-4 h-4 text-fuchsia-500" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            <span>{t('seasonal_fireworks_volume', 'Громкость фейерверка')}</span>
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.fireworksVolume}
            disabled={!hasElectronSeasonal}
            onChange={(e) => updateSettingsDebounced({ fireworksVolume: Number(e.target.value) })}
            className="flex-1 accent-fuchsia-500 cursor-pointer"
          />
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-fuchsia-600 dark:text-fuchsia-400 w-14 text-center">
            {settings.fireworksVolume}%
          </span>
        </div>
      </div>

      {/* Developer Mode Testing Section */}
      {isDevAdminActive && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-indigo-200 dark:border-indigo-500/35 p-6 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('seasonal_dev_title', 'Инструменты тестирования (Режим разработчика)')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('seasonal_dev_desc', 'Запуск новогоднего фейерверка и сезонных эффектов в любой день года без изменения расписания')}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 self-start sm:self-auto">
              DEV MODE
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!hasElectronSeasonal || busyAction}
              onClick={handleToggleFireworksTest}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                status.fireworksActive
                  ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-600/20'
                  : 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 text-white shadow-sm shadow-fuchsia-600/25'
              }`}
            >
              {status.fireworksActive ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {t('seasonal_fireworks_stop_btn', 'Остановить фейерверк')} ({formatCountdown(status.fireworksRemainingSec)})
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{t('seasonal_dev_test_fireworks', 'Проверить новогодний фейерверк (тест)')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!hasElectronSeasonal || busyAction}
              onClick={() => handlePreviewToggle('snow')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border disabled:opacity-50 ${
                status.previewMode === 'snow'
                  ? 'bg-sky-500 text-white border-sky-500 shadow-sm shadow-sky-500/25'
                  : 'bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
              }`}
            >
              <Snowflake className="w-4 h-4" />
              <span>{t('seasonal_dev_test_snow', 'Быстрый тест: Снег')}</span>
            </button>

            <button
              type="button"
              disabled={!hasElectronSeasonal || busyAction}
              onClick={() => handlePreviewToggle('leaves')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border disabled:opacity-50 ${
                status.previewMode === 'leaves'
                  ? 'bg-orange-500 text-white border-orange-500 shadow-sm shadow-orange-500/25'
                  : 'bg-orange-50 dark:bg-orange-500/10 hover:bg-orange-100 dark:hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30'
              }`}
            >
              <Leaf className="w-4 h-4" />
              <span>{t('seasonal_dev_test_leaves', 'Быстрый тест: Листья')}</span>
            </button>

            {status.previewMode && (
              <button
                type="button"
                onClick={handleStopPreview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 rotate-180" />
                <span>{t('seasonal_dev_stop_preview', 'Сбросить тест')}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-indigo-400" />
              {t('seasonal_dev_overlays', 'Оверлеев')}: <strong className="text-slate-700 dark:text-slate-200">{status.overlayCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-400" />
              {t('seasonal_dev_windows', 'Окон')}: <strong className="text-slate-700 dark:text-slate-200">{status.trackedWindowCount}</strong>
            </span>
            <span>
              {t('seasonal_dev_tracker', 'Трекер')}:{' '}
              <strong className={status.trackerRunning ? 'text-emerald-500' : 'text-slate-400'}>
                {status.trackerRunning ? 'ON' : 'OFF'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Safety & How It Works Card */}
      <div className="bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {t('seasonal_safety_title', 'Производительность и безопасность')}
          </h4>
        </div>
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-disc pl-4">
          <li>{t('seasonal_safety_1', 'Снежинки и листья облетают открытые окна снаружи и никогда не перекрывают текст, видео или кнопки внутри окон.')}</li>
          <li>{t('seasonal_safety_2', 'Сугробы привязаны к каждому окну: при перетаскивании снег едет вместе с окном, а при сворачивании или закрытии мягко осыпается.')}</li>
          <li>{t('seasonal_safety_3', 'При запуске Rust или любой игры в Steam оверлей и трекер окон полностью отключаются (0% CPU/GPU) и возвращаются после выхода из игры.')}</li>
          <li>{t('seasonal_safety_4', 'Используются только стандартные read-only Win32 API (EnumWindows, DwmGetWindowAttribute) — без хуков и инъекций, 100% безопасно для античитов.')}</li>
        </ul>
      </div>
    </div>
  );
}
