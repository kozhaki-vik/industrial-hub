import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  RefreshCw,
  Mouse,
  Keyboard,
  Headphones,
  Mic,
  Cpu,
  Zap,
  Bell,
  BellRing,
  BellOff,
  Monitor,
  Bluetooth,
  Radio,
  Volume2,
  VolumeX,
  Send,
  Info,
  AlertTriangle,
  Clock,
  ClipboardCopy,
  Loader2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { useNotification } from '../contexts/NotificationContext';
import InfoTooltip from '../components/InfoTooltip';
import RustItemIcon from '../components/RustItemIcon';
import { DevicesSkeleton, LoadingStatusBadge } from '../components/SkeletonLoader';

const THRESHOLD_ITEMS = [
  { value: 15, critical: false },
  { value: 10, critical: false },
  { value: 5, critical: true },
  { value: 3, critical: true }
];

const DEFAULT_SETTINGS = {
  enabled: true,
  showTrayIcons: true,
  pollIntervalSec: 60,
  deviceTrayVisibility: {},
  deviceNotifyEnabled: {},
  customNames: {},
  lowBatteryThreshold: 15,
  lowBatteryNotify: true,
  lowBatteryThresholds: {
    '15': true,
    '10': true,
    '5': true,
    '3': true
  },
  overlaySound: true
};

function getDeviceIcon(type) {
  switch (type) {
    case 'mouse':
      return Mouse;
    case 'keyboard':
      return Keyboard;
    case 'headset':
      return Headphones;
    case 'microphone':
      return Mic;
    default:
      return Cpu;
  }
}

function getBatteryStyle(level, isCharging) {
  if (isCharging) {
    return {
      text: 'text-sky-600 dark:text-sky-400',
      bar: 'bg-sky-500',
      iconBg: 'bg-sky-500/10 border-sky-500/25 text-sky-500'
    };
  }
  if (level === null || level === undefined) {
    return {
      text: 'text-slate-400 dark:text-slate-500',
      bar: 'bg-slate-300 dark:bg-slate-700',
      iconBg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
    };
  }
  if (level > 30) {
    return {
      text: 'text-emerald-600 dark:text-emerald-400',
      bar: 'bg-emerald-500',
      iconBg: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
    };
  }
  if (level >= 16) {
    return {
      text: 'text-amber-600 dark:text-amber-400',
      bar: 'bg-amber-400 dark:bg-amber-500',
      iconBg: 'bg-amber-500/10 border-amber-500/25 text-amber-500'
    };
  }
  if (level >= 11) {
    return {
      text: 'text-orange-600 dark:text-orange-400',
      bar: 'bg-orange-500',
      iconBg: 'bg-orange-500/10 border-orange-500/25 text-orange-500'
    };
  }
  return {
    text: 'text-rose-600 dark:text-rose-400',
    bar: 'bg-rose-500',
    iconBg: 'bg-rose-500/10 border-rose-500/25 text-rose-500'
  };
}

export default function Devices() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { addNotification } = useNotification();

  const [devices, setDevices] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [lastError, setLastError] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [pausedByGame, setPausedByGame] = useState(false);
  const [pausedGameName, setPausedGameName] = useState(null);
  const [nextPollIntervalSec, setNextPollIntervalSec] = useState(600);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [testingOverlay, setTestingOverlay] = useState(false);
  const [copyingDiag, setCopyingDiag] = useState(false);
  const [highlightedId, setHighlightedId] = useState(location.state?.highlightDeviceId || null);

  const hasElectronBattery = Boolean(window.electronAPI?.battery);

  const locale = useMemo(() => {
    const lang = (i18n.language || 'ru').toLowerCase();
    if (lang.startsWith('ua') || lang.startsWith('uk')) return 'uk-UA';
    if (lang.startsWith('en')) return 'en-US';
    return 'ru-RU';
  }, [i18n.language]);

  useEffect(() => {
    if (!location.state?.highlightDeviceId) return;
    setHighlightedId(location.state.highlightDeviceId);
    const timer = setTimeout(() => setHighlightedId(null), 3500);
    return () => clearTimeout(timer);
  }, [location.state?.highlightDeviceId]);

  const applyPayload = useCallback((payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (Array.isArray(payload.devices)) setDevices(payload.devices);
    if (payload.lastUpdatedAt !== undefined) setLastUpdatedAt(payload.lastUpdatedAt);
    if (payload.lastError !== undefined) setLastError(payload.lastError);
    if (typeof payload.isScanning === 'boolean') setIsScanning(payload.isScanning);
    if (typeof payload.pausedByGame === 'boolean') setPausedByGame(payload.pausedByGame);
    if (payload.pausedGameName !== undefined) setPausedGameName(payload.pausedGameName);
    if (Number.isFinite(Number(payload.nextPollIntervalSec)) && Number(payload.nextPollIntervalSec) > 0) {
      setNextPollIntervalSec(Math.round(Number(payload.nextPollIntervalSec)));
    }
    if (payload.settings && typeof payload.settings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...payload.settings,
        lowBatteryThresholds: {
          ...DEFAULT_SETTINGS.lowBatteryThresholds,
          ...(payload.settings.lowBatteryThresholds || {})
        }
      }));
    }
  }, []);

  useEffect(() => {
    if (!hasElectronBattery) {
      setIsInitialLoading(false);
      return;
    }

    let cancelled = false;
    Promise.all([
      window.electronAPI.battery.getDevices().catch(() => null),
      window.electronAPI.battery.getSettings().catch(() => null)
    ]).then(([devState, cfg]) => {
      if (cancelled) return;
      if (devState) applyPayload(devState);
      if (cfg) {
        setSettings((prev) => ({
          ...prev,
          ...cfg,
          lowBatteryThresholds: {
            ...DEFAULT_SETTINGS.lowBatteryThresholds,
            ...(cfg.lowBatteryThresholds || {})
          }
        }));
      }
      setIsInitialLoading(false);
    });

    const unsubscribe = window.electronAPI.battery.onUpdate?.((payload) => {
      applyPayload(payload);
    });

    return () => {
      cancelled = true;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [hasElectronBattery, applyPayload]);

  const handleRefresh = useCallback(async () => {
    if (!hasElectronBattery) return;
    setIsScanning(true);
    try {
      const res = await window.electronAPI.battery.refresh();
      applyPayload(res);
    } catch (err) {
      setLastError(err?.message || t('devices_refresh_error', 'Не удалось обновить список устройств'));
    } finally {
      setIsScanning(false);
    }
  }, [hasElectronBattery, applyPayload, t]);

  const updateSettingsPatch = useCallback(async (patch) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      deviceTrayVisibility: patch.deviceTrayVisibility
        ? { ...prev.deviceTrayVisibility, ...patch.deviceTrayVisibility }
        : prev.deviceTrayVisibility,
      deviceNotifyEnabled: patch.deviceNotifyEnabled
        ? { ...prev.deviceNotifyEnabled, ...patch.deviceNotifyEnabled }
        : prev.deviceNotifyEnabled,
      lowBatteryThresholds: patch.lowBatteryThresholds
        ? { ...prev.lowBatteryThresholds, ...patch.lowBatteryThresholds }
        : prev.lowBatteryThresholds
    }));

    if (!window.electronAPI?.battery?.updateSettings) return;
    try {
      const res = await window.electronAPI.battery.updateSettings(patch);
      if (res?.success && res.settings) {
        setSettings((prev) => ({
          ...prev,
          ...res.settings,
          lowBatteryThresholds: {
            ...DEFAULT_SETTINGS.lowBatteryThresholds,
            ...(res.settings.lowBatteryThresholds || {})
          }
        }));
      }
    } catch (err) {
      addNotification(err?.message || t('devices_settings_error', 'Не удалось сохранить настройки'), 'error');
    }
  }, [addNotification, t]);

  const handleTestOverlay = useCallback(async () => {
    if (!window.electronAPI?.battery?.testOverlay) {
      addNotification(t('devices_test_electron_only', 'Оверлей доступен в десктоп-приложении Industrial Hub'), 'info');
      return;
    }
    setTestingOverlay(true);
    try {
      const res = await window.electronAPI.battery.testOverlay();
      if (res?.success) {
        addNotification(t('devices_test_sent', 'Тестовое уведомление о заряде отправлено'), 'success');
      } else {
        addNotification(res?.error || t('devices_test_error', 'Не удалось показать уведомление'), 'error');
      }
    } catch (err) {
      addNotification(err?.message || t('devices_test_error', 'Не удалось показать уведомление'), 'error');
    } finally {
      setTestingOverlay(false);
    }
  }, [addNotification, t]);

  const handleCopyDiagnostics = useCallback(async () => {
    if (!window.electronAPI?.battery?.getDiagnostics) {
      addNotification(t('devices_diag_error', 'Не удалось получить диагностику устройств'), 'error');
      return;
    }
    setCopyingDiag(true);
    try {
      const res = await window.electronAPI.battery.getDiagnostics();
      if (!res?.success || !res.diagnostics) {
        addNotification(res?.error || t('devices_diag_error', 'Не удалось получить диагностику устройств'), 'error');
        return;
      }
      const formatted = JSON.stringify(res.diagnostics, null, 2);
      await navigator.clipboard.writeText(formatted);
      addNotification(t('devices_diag_copied', 'Диагностика устройств скопирована в буфер обмена'), 'success');
    } catch (err) {
      addNotification(err?.message || t('devices_diag_error', 'Не удалось получить диагностику устройств'), 'error');
    } finally {
      setCopyingDiag(false);
    }
  }, [addNotification, t]);

  const getTypeLabel = useCallback((type) => {
    switch (type) {
      case 'mouse':
        return t('devices_type_mouse', 'Мышь');
      case 'keyboard':
        return t('devices_type_keyboard', 'Клавиатура');
      case 'headset':
        return t('devices_type_headset', 'Наушники');
      case 'microphone':
        return t('devices_type_microphone', 'Микрофон');
      default:
        return t('devices_type_other', 'Устройство');
    }
  }, [t]);

  const getConnectionInfo = useCallback((device) => {
    const conn = String(device.connectionType || device.connection || '').toLowerCase().trim();
    const provider = String(device.provider || '').toLowerCase().trim();
    if (provider === 'logitech_ghub' || conn === 'companion_ghub') {
      return {
        label: t('devices_conn_ghub', 'Logitech G HUB'),
        Icon: Radio
      };
    }
    if (provider === 'razer_synapse' || conn === 'companion_synapse') {
      return {
        label: t('devices_conn_synapse', 'Razer Synapse'),
        Icon: Radio
      };
    }
    if (
      conn === 'ble' ||
      conn === 'ble_gatt' ||
      conn === 'bluetooth_le' ||
      conn === 'bluetooth le' ||
      provider === 'ble_gatt' ||
      provider.includes('ble')
    ) {
      return {
        label: t('devices_conn_ble', 'Bluetooth LE'),
        Icon: Bluetooth
      };
    }
    if (
      conn.includes('bluetooth') ||
      conn === 'bt' ||
      provider === 'bluetooth_pnp' ||
      provider.includes('bluetooth')
    ) {
      return {
        label: t('devices_conn_bluetooth', 'Bluetooth'),
        Icon: Bluetooth
      };
    }
    const vendorName = device.vendor && device.vendor.toLowerCase() !== 'bluetooth'
      ? device.vendor
      : '';
    return {
      label: vendorName
        ? `${t('devices_conn_wireless', '2.4 GHz Wireless')} • ${vendorName}`
        : t('devices_conn_wireless', '2.4 GHz Wireless'),
      Icon: Radio
    };
  }, [t]);

  const formattedNextPoll = useMemo(() => {
    if (nextPollIntervalSec >= 60) {
      const mins = Math.round(nextPollIntervalSec / 60);
      return `${mins} ${t('devices_unit_min', 'мин')}`;
    }
    return `${nextPollIntervalSec} ${t('devices_unit_sec', 'сек')}`;
  }, [nextPollIntervalSec, t]);

  const formattedUpdatedAt = useMemo(() => {
    if (!lastUpdatedAt) return null;
    try {
      return new Date(lastUpdatedAt).toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return null;
    }
  }, [lastUpdatedAt, locale]);

  return (
    <div className="mb-10 max-w-6xl mx-auto w-full animate-main-fade-in space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-400 hover:text-orange-500 transition-colors cursor-pointer"
            title={t('back', 'Назад')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-11 h-11 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0">
            <RustItemIcon shortname="rf_pager" fallbackIcon={BatteryCharging} className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('devices_title', 'Заряд устройств')}
              </h2>
              <InfoTooltip text={t('devices_game_pause_tooltip', 'Во время игры в Rust прямой USB HID-опрос ставится на паузу ради безопасности EAC. Bluetooth, Logitech G HUB, Razer Synapse и диагностика продолжают работать.')} />
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('devices_subtitle', 'Заряд беспроводных устройств в трее и оверлей-уведомления')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {formattedUpdatedAt && (
            <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('devices_updated_at', 'Обновлено')}: {formattedUpdatedAt}</span>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <span>{formattedNextPoll}</span>
              <InfoTooltip text={t('devices_poll_schedule_tooltip', 'Адаптивный интервал опроса (минимум нагрузки): 10 мин (>20%), 1 мин (≤20%), 30 сек (≤10%). Чаще 30 сек не опрашивается.')} size="xs" />
            </div>
          )}
          <button
            type="button"
            onClick={handleCopyDiagnostics}
            disabled={copyingDiag || !hasElectronBattery}
            title={t('devices_diag_tooltip', 'Собрать безопасный отчёт о Bluetooth и USB HID-интерфейсах (без серийных номеров) и скопировать JSON в буфер обмена')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:text-orange-500 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {copyingDiag ? (
              <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
            ) : (
              <ClipboardCopy className="w-4 h-4" />
            )}
            <span>
              {copyingDiag
                ? t('devices_diag_loading', 'Сбор диагностики...')
                : t('devices_diag_btn', 'Скопировать диагностику устройств')}
            </span>
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isScanning || !hasElectronBattery}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:text-orange-500 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{t('devices_refresh_btn', 'Обновить устройства')}</span>
          </button>
        </div>
      </div>

      {/* Non-Electron Notice */}
      {!hasElectronBattery && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-900 dark:text-amber-200 text-sm">
          <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <span>{t('devices_electron_only', 'Мониторинг заряда устройств доступен в десктоп-приложении Industrial Hub для Windows.')}</span>
        </div>
      )}

      {/* EAC Safe Active-Game Notice */}
      {pausedByGame && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 text-sky-900 dark:text-sky-200 text-sm">
          <Info className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {t('devices_eac_pause_title', 'Запущен {{game}} — прямой USB HID-опрос на паузе (защита EAC)', {
                game: pausedGameName || 'Rust'
              })}
            </div>
            <div className="text-sky-800/90 dark:text-sky-200/80 text-xs">
              {t('devices_eac_pause_desc', 'Bluetooth, Logitech G HUB, Razer Synapse и кнопка диагностики продолжают работать без обращений к USB HID. Остальные 2.4 GHz донглы обновятся после выхода из игры.')}
            </div>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {lastError && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{lastError}</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isScanning}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {t('devices_retry_btn', 'Повторить')}
          </button>
        </div>
      )}

      {/* Detected Devices Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>{t('devices_list_title', 'Обнаруженные устройства')}</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {devices.length}
            </span>
            <InfoTooltip text={t('devices_supported_tooltip', 'Поддерживаются Bluetooth / BLE, Logitech G HUB, Razer Synapse 3/4 и 2.4 GHz USB-ресиверы (Logitech, Razer, SteelSeries, HyperX, Corsair и HID).')} size="xs" />
          </h3>
          {!isInitialLoading && isScanning && (
            <LoadingStatusBadge text={t('loading_scanning_devices', 'Поиск беспроводных устройств...')} />
          )}
        </div>

        {isInitialLoading ? (
          <DevicesSkeleton statusText={t('loading_scanning_devices', 'Поиск беспроводных устройств...')} />
        ) : devices.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                  <BatteryCharging className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {t('devices_empty_title', 'Беспроводные устройства не найдены')}
                  </h4>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {t('devices_empty_desc', 'Разбудите устройство и нажмите «Обновить устройства».')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isScanning || !hasElectronBattery}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
                <span>{t('devices_refresh_btn', 'Обновить устройства')}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {devices.map((device) => {
                const TypeIcon = getDeviceIcon(device.type);
                const rawLevel = device.batteryLevel ?? device.battery;
                const hasBattery = rawLevel !== null && rawLevel !== undefined && rawLevel !== '' && Number.isFinite(Number(rawLevel));
                const level = hasBattery ? Math.max(0, Math.min(100, Math.round(Number(rawLevel)))) : null;
                const style = getBatteryStyle(level, device.isCharging);
                const conn = getConnectionInfo(device);
                const ConnIcon = conn.Icon;
                const isHighlighted = highlightedId === device.deviceId;
                const trayChecked = Object.prototype.hasOwnProperty.call(settings.deviceTrayVisibility || {}, device.deviceId)
                  ? settings.deviceTrayVisibility[device.deviceId] !== false
                  : device.trayEnabledForDevice !== false;
                const notifyChecked = Object.prototype.hasOwnProperty.call(settings.deviceNotifyEnabled || {}, device.deviceId)
                  ? settings.deviceNotifyEnabled[device.deviceId] !== false
                  : device.notifyEnabledForDevice !== false;

                return (
                  <div
                    key={device.deviceId}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-[border-color,box-shadow] ${
                      isHighlighted
                        ? 'border-orange-500 ring-2 ring-orange-500/30 shadow-lg'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {/* Top Row: Icon + Name + Percentage */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${style.iconBg}`}>
                          <TypeIcon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h4
                            className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                            title={device.displayName}
                          >
                            {device.displayName}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {getTypeLabel(device.type)}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              <ConnIcon className="w-3 h-3" />
                              <span>{conn.label}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={`text-2xl font-extrabold tabular-nums leading-none ${style.text}`}>
                          {hasBattery ? `${level}%` : '—'}
                        </div>
                        {device.isCharging ? (
                          <div className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-500/30">
                            <Zap className="w-3 h-3 fill-current" />
                            <span>{t('devices_charging', 'Заряжается')}</span>
                          </div>
                        ) : !hasBattery ? (
                          <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1">
                            {t('devices_battery_unavailable', 'Недоступно')}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Battery Bar */}
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200/60 dark:border-slate-700/60">
                      <div
                        className={`h-full rounded-full transition-[width,background-color] duration-500 ${style.bar}`}
                        style={{ width: hasBattery ? `${Math.max(3, level)}%` : '0%' }}
                      />
                    </div>

                    {/* Per-Device Controls */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <label
                        className={`inline-flex items-center gap-2.5 cursor-pointer select-none ${
                          settings.showTrayIcons ? 'opacity-100' : 'opacity-60'
                        }`}
                        title={!settings.showTrayIcons ? t('devices_global_tray_off_hint', 'Общий показ иконок в трее выключен ниже') : undefined}
                      >
                        <input
                          type="checkbox"
                          checked={trayChecked}
                          onChange={(e) => updateSettingsPatch({
                            deviceTrayVisibility: { [device.deviceId]: e.target.checked }
                          })}
                          className="sr-only peer"
                        />
                        <div className="relative w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:bg-orange-500 transition-colors shrink-0" />
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t('devices_show_in_tray', 'Показывать в трее')}
                        </span>
                      </label>

                      <label
                        className={`inline-flex items-center gap-2.5 cursor-pointer select-none ${
                          settings.lowBatteryNotify ? 'opacity-100' : 'opacity-60'
                        }`}
                        title={!settings.lowBatteryNotify ? t('devices_global_notify_off_hint', 'Общие уведомления о низком заряде выключены ниже') : undefined}
                      >
                        <input
                          type="checkbox"
                          checked={notifyChecked}
                          onChange={(e) => updateSettingsPatch({
                            deviceNotifyEnabled: { [device.deviceId]: e.target.checked }
                          })}
                          className="sr-only peer"
                        />
                        <div className="relative w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:bg-orange-500 transition-colors shrink-0" />
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                          {notifyChecked ? <Bell className="w-3.5 h-3.5 text-orange-500" /> : <BellOff className="w-3.5 h-3.5 text-slate-400" />}
                          <span>{t('devices_device_notify', 'Уведомления')}</span>
                        </span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Settings Block */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        {/* Global Tray Icons Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              settings.showTrayIcons
                ? 'bg-orange-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}>
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('devices_tray_toggle_title', 'Показывать иконки заряда в трее Windows')}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {t('devices_tray_toggle_desc', 'Отдельная иконка с процентом заряда для каждого устройства.')}
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={Boolean(settings.showTrayIcons)}
              onChange={(e) => updateSettingsPatch({ showTrayIcons: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-12 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-6 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors" />
          </label>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800" />

        {/* Global Overlay Notifications Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              settings.lowBatteryNotify
                ? 'bg-orange-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}>
              {settings.lowBatteryNotify ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('devices_notify_toggle_title', 'Уведомления о низком заряде поверх приложений')}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {t('devices_notify_toggle_desc', 'Уведомления поверх окон и игр без перехвата фокуса.')}
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={Boolean(settings.lowBatteryNotify)}
              onChange={(e) => updateSettingsPatch({ lowBatteryNotify: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-12 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-6 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors" />
          </label>
        </div>

        {/* Thresholds Grid */}
        <div className={`space-y-3 transition-opacity ${settings.lowBatteryNotify ? 'opacity-100' : 'opacity-60'}`}>
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>{t('devices_thresholds_label', 'Пороги предупреждений')}</span>
            <InfoTooltip text={t('devices_antispam_tooltip', 'Не показываются во время зарядки; сбрасываются после подзарядки на +5%.')} size="xs" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {THRESHOLD_ITEMS.map(({ value, critical }) => {
              const key = String(value);
              const enabled = settings.lowBatteryThresholds?.[key] !== false;
              return (
                <label
                  key={value}
                  className={`flex items-center justify-between gap-2 p-3.5 rounded-xl border cursor-pointer transition-colors select-none ${
                    enabled
                      ? critical
                        ? 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/35'
                        : 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/35'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200/70 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                      {value}%
                    </div>
                    <div className={`text-[11px] font-semibold ${
                      critical
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}>
                      {critical
                        ? t('devices_threshold_critical', 'Критический')
                        : t('devices_threshold_warning', 'Предупреждение')}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => updateSettingsPatch({
                      lowBatteryThresholds: { [key]: e.target.checked }
                    })}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Sound & Test Notification */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => updateSettingsPatch({ overlaySound: !settings.overlaySound })}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              settings.overlaySound
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                : 'bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-800'
            }`}
          >
            {settings.overlaySound ? <Volume2 className="w-4 h-4 text-orange-500" /> : <VolumeX className="w-4 h-4" />}
            <span>
              {settings.overlaySound
                ? t('devices_sound_on', 'Звук включён')
                : t('devices_sound_off', 'Без звука')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTestOverlay}
            disabled={testingOverlay}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.98] text-white text-sm font-semibold shadow-sm transition-[background-color,transform] disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{t('devices_test_btn', 'Тест уведомления')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
