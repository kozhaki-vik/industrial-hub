import React from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useNetwork } from '../contexts/NetworkContext';
import { useNotification } from '../contexts/NotificationContext';
import { useAccount } from '../contexts/AccountContext';
import { Globe, Code2, Users, Heart, Gamepad2, CheckCircle2, Power, ChevronDown, ChevronRight, Palette, Bell, Activity, BatteryCharging, UserCircle, Cloud, RefreshCw, ExternalLink, LogOut, LogIn, AlertCircle } from 'lucide-react';
import ThemeSelector from '../components/ThemeSelector';
import UaFlag from '../components/UaFlag';
import InfoTooltip from '../components/InfoTooltip';
import { AccountSettingsSkeleton } from '../components/SkeletonLoader';
import { useNavigate } from 'react-router-dom';
import { validateForm } from '../utils/formValidation';
import { getConfigKey, setConfigKey, subscribeConfig } from '../services/store';

import kozhakiAvatar from '../assets/team/kozhaki.jpg';
import kaktusAvatar from '../assets/team/kaktus.png';
import pc6Avatar from '../assets/team/pc6.jpg';
import gooso4okAvatar from '../assets/team/gooso4ok.jpg';

const EuFlag = ({ className }) => (
  <svg viewBox="0 0 24 16" className={`rounded-sm overflow-hidden ${className}`} xmlns="http://www.w3.org/2000/svg">
    <rect width="24" height="16" fill="#034694" />
    <circle cx="12" cy="8" r="4.5" fill="none" stroke="#FFCC00" strokeWidth="1.5" strokeDasharray="1 1.35" />
  </svg>
);

const UsFlag = ({ className }) => (
  <svg viewBox="0 0 24 16" className={`rounded-sm overflow-hidden ${className}`} xmlns="http://www.w3.org/2000/svg">
    <rect width="24" height="16" fill="#B22234" />
    <rect y="1.23" width="24" height="1.23" fill="#FFFFFF" />
    <rect y="3.69" width="24" height="1.23" fill="#FFFFFF" />
    <rect y="6.15" width="24" height="1.23" fill="#FFFFFF" />
    <rect y="8.61" width="24" height="1.23" fill="#FFFFFF" />
    <rect y="11.07" width="24" height="1.23" fill="#FFFFFF" />
    <rect y="13.53" width="24" height="1.23" fill="#FFFFFF" />
    <rect width="9.6" height="8.61" fill="#3C3B6E" />
  </svg>
);

const RuFlag = ({ className }) => (
  <svg viewBox="0 0 24 16" className={`rounded-sm overflow-hidden ${className}`} xmlns="http://www.w3.org/2000/svg">
    <rect width="24" height="5.33" fill="#FFFFFF" />
    <rect y="5.33" width="24" height="5.33" fill="#0039A6" />
    <rect y="10.66" width="24" height="5.34" fill="#D52B1E" />
  </svg>
);

const DiscordIcon = ({ className }) => (
  <svg role="img" viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189z"/></svg>
);

const TelegramIcon = ({ className }) => (
  <svg role="img" viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
);

const SPONSORS_LIST = [
  {
    id: 'rs6',
    name: 'RS6',
    avatar: pc6Avatar,
    amount: 300,
  },
  {
    id: 'gooso4ok',
    name: 'Gooso4ok',
    avatar: gooso4okAvatar,
    amount: 268,
  },
].sort((a, b) => b.amount - a.amount);

export default function Settings() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { createTicket, status } = useNetwork();
  const { addNotification } = useNotification();
  const {
    user: accountUser,
    isAuthenticated: isAccountLoggedIn,
    loading: isAccountLoading,
    isOfflineSession,
    syncStatus,
    lastSyncedAt,
    openAuthModal,
    logout: logoutAccount,
    syncNow,
    openWebCabinet
  } = useAccount();
  const navigate = useNavigate();
  
  // Sponsor Modal State
  const [sponsorStep, setSponsorStep] = React.useState(null);
  const [sponsorTime, setSponsorTime] = React.useState('');
  const [sponsorContact, setSponsorContact] = React.useState('');
  const [isSubmittingSponsor, setIsSubmittingSponsor] = React.useState(false);
  const [sponsorSuccess, setSponsorSuccess] = React.useState(false);
  const [sponsorError, setSponsorError] = React.useState(null);

  // Auto-Start State
  const [autoStart, setAutoStart] = React.useState(true);
  const [startMinimized, setStartMinimized] = React.useState(true);
  const [showReleaseNotes, setShowReleaseNotes] = React.useState(() => {
    const val = localStorage.getItem('industrial-hub-show-release-notes');
    return val === null ? false : val === 'true';
  });
  const [telemetryEnabled, setTelemetryEnabled] = React.useState(() => {
    return localStorage.getItem('hub_telemetry_enabled') === 'true';
  });
  const [conveyorSharingEnabled, setConveyorSharingEnabled] = React.useState(() => {
    return localStorage.getItem('hub_conveyor_sharing_enabled') === 'true';
  });
  const [showPowerOutagesTab, setShowPowerOutagesTab] = React.useState(() => {
    const hidden = getConfigKey('hidePowerOutagesTab');
    if (typeof hidden === 'boolean') return !hidden;
    return localStorage.getItem('industrial-hub-hide-power-outages') !== 'true';
  });
  const [batterySettings, setBatterySettings] = React.useState({
    showTrayIcons: true,
    lowBatteryNotify: true
  });

  const handleToggleBatterySetting = async (key, checked) => {
    setBatterySettings((prev) => ({ ...prev, [key]: checked }));
    if (window.electronAPI?.battery?.updateSettings) {
      try {
        const res = await window.electronAPI.battery.updateSettings({ [key]: checked });
        if (res?.success && res.settings) {
          setBatterySettings((prev) => ({
            ...prev,
            showTrayIcons: res.settings.showTrayIcons !== false,
            lowBatteryNotify: res.settings.lowBatteryNotify !== false
          }));
        }
      } catch {}
    }
  };

  const handleTogglePowerOutagesTab = (checked) => {
    setShowPowerOutagesTab(checked);
    setConfigKey('hidePowerOutagesTab', !checked);
  };

  const handleToggleTelemetry = (checked) => {
    setTelemetryEnabled(checked);
    localStorage.setItem('hub_telemetry_enabled', checked ? 'true' : 'false');
  };

  const handleToggleConveyorSharing = (checked) => {
    setConveyorSharingEnabled(checked);
    localStorage.setItem('hub_conveyor_sharing_enabled', checked ? 'true' : 'false');
  };

  React.useEffect(() => {
    if (window.electronAPI?.app?.getAutoStart) {
      window.electronAPI.app.getAutoStart().then(enabled => {
        setAutoStart(!!enabled);
      }).catch(() => {});
    }
    if (window.electronAPI?.app?.getStartMinimizedToTray) {
      window.electronAPI.app.getStartMinimizedToTray().then(enabled => {
        setStartMinimized(!!enabled);
      }).catch(() => {});
    }
    if (window.electronAPI?.store?.get) {
      window.electronAPI.store.get('hidePowerOutagesTab').then(hidden => {
        if (typeof hidden === 'boolean') {
          setShowPowerOutagesTab(!hidden);
        }
      }).catch(() => {});
    }
    if (window.electronAPI?.battery?.getSettings) {
      window.electronAPI.battery.getSettings().then((cfg) => {
        if (cfg && typeof cfg === 'object') {
          setBatterySettings({
            showTrayIcons: cfg.showTrayIcons !== false,
            lowBatteryNotify: cfg.lowBatteryNotify !== false
          });
        }
      }).catch(() => {});
    }
    const unsubBattery = window.electronAPI?.battery?.onUpdate?.((payload) => {
      if (payload?.settings && typeof payload.settings === 'object') {
        setBatterySettings({
          showTrayIcons: payload.settings.showTrayIcons !== false,
          lowBatteryNotify: payload.settings.lowBatteryNotify !== false
        });
      }
    });
    const unsubConfig = subscribeConfig((cfg) => {
      if (typeof cfg?.hidePowerOutagesTab === 'boolean') {
        setShowPowerOutagesTab(!cfg.hidePowerOutagesTab);
      }
    });
    return () => {
      if (typeof unsubConfig === 'function') unsubConfig();
      if (typeof unsubBattery === 'function') unsubBattery();
    };
  }, []);

  const handleToggleAutoStart = async (val) => {
    setAutoStart(val);
    if (window.electronAPI?.app?.setAutoStart) {
      await window.electronAPI.app.setAutoStart(val).catch(() => {});
    }
  };

  const handleToggleStartMinimized = async (val) => {
    setStartMinimized(val);
    if (window.electronAPI?.app?.setStartMinimizedToTray) {
      await window.electronAPI.app.setStartMinimizedToTray(val).catch(() => {});
    }
  };

  const handleOpenDeveloper = () => {
    navigate('/developer');
  };

  const resetSponsorState = () => {
    setSponsorTime('');
    setSponsorContact('');
    setSponsorSuccess(false);
    setSponsorError(null);
  };

  const handleLanguageChange = (e) => {
    const newLang = e.target.value;
    i18n.changeLanguage(newLang);
    localStorage.setItem('industrial-hub-lang', newLang);
    setConfigKey('language', newLang);
  };

  return (
    <div className="mb-8 max-w-6xl mx-auto w-full animate-main-fade-in">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-5">{t('settings_title')}</h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Settings Column */}
        <div className="md:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 h-fit">

          {/* Language Selection */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-orange-500" />
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{t('language')}</h3>
            </div>
            <div className="relative w-48">
              <select 
                value={i18n.language} 
                onChange={handleLanguageChange}
                className="w-full appearance-none bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2 pr-10 text-sm font-medium text-slate-800 dark:text-slate-200 outline-none focus:border-orange-500 cursor-pointer shadow-sm transition-colors"
              >
                <option value="ru">Русский</option>
                <option value="en">English</option>
                <option value="ua">Українська</option>
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Theme Selection */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Palette className="w-5 h-5 text-orange-500" />
                <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{t('theme', 'Тема')}</h3>
              </div>
              <p className="text-xs text-slate-500">
                {t('theme_select_desc', 'Выберите визуальный стиль оформления интерфейса')}
              </p>
            </div>

            <ThemeSelector value={theme} onChange={setTheme} gridClassName="grid-cols-1 sm:grid-cols-2" />
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Auto-Start with Windows */}
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Power className="w-5 h-5 text-orange-500" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_autostart_title', 'Автозапуск программы')}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_autostart_desc', 'Автоматически запускать Industrial Hub при включении компьютера')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={autoStart} 
                  onChange={(e) => handleToggleAutoStart(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Start Minimized to Tray */}
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Power className="w-5 h-5 text-orange-500 opacity-70" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_start_minimized_title', 'Запускать свернутой в трей')}
                  </h3>
                  <InfoTooltip text={t('settings_start_minimized_tooltip', 'Срабатывает только при автозапуске Windows; вручную окно открывается как обычно.')} size="xs" />
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_start_minimized_desc', 'Запуск сразу в системном трее без показа окна')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={startMinimized} 
                  onChange={(e) => handleToggleStartMinimized(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Show Release Notes */}
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Bell className="w-5 h-5 text-orange-500 opacity-70" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_show_release_notes_title', 'Показывать информацию об обновлениях')}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_show_release_notes_desc', 'Окно со списком изменений при первом запуске после обновления')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={showReleaseNotes} 
                  onChange={(e) => {
                    setShowReleaseNotes(e.target.checked);
                    localStorage.setItem('industrial-hub-show-release-notes', e.target.checked ? 'true' : 'false');
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Show Power Outages Tab (UA) */}
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <UaFlag className="w-5 h-3.5" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_show_power_outages_title', 'Показывать вкладку «Отключения света»')}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_show_power_outages_desc', 'Отображать карточку графиков отключений света в Украине на главном экране')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={showPowerOutagesTab}
                  onChange={(e) => handleTogglePowerOutagesTab(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Wireless Devices Quick Toggles */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <BatteryCharging className="w-5 h-5 text-orange-500" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_devices_title', 'Заряд устройств')}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_devices_desc', 'Быстрые переключатели иконок в трее и оверлей-уведомлений о низком заряде')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/devices')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-orange-500 dark:hover:text-orange-400 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                <span>{t('settings_devices_open', 'Подробнее')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {t('settings_devices_tray_toggle', 'Иконки заряда в трее Windows')}
                </span>
                <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(batterySettings.showTrayIcons)}
                    onChange={(e) => handleToggleBatterySetting('showTrayIcons', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
                </label>
              </div>

              <div className="border-t border-slate-200/60 dark:border-slate-800/80"></div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {t('settings_devices_notify_toggle', 'Оверлей-уведомления о низком заряде')}
                </span>
                <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(batterySettings.lowBatteryNotify)}
                    onChange={(e) => handleToggleBatterySetting('lowBatteryNotify', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
                </label>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Anonymous Telemetry Toggle (Strictly Opt-In) */}
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Activity className="w-5 h-5 text-orange-500 opacity-70" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_telemetry_title', 'Анонимная диагностическая телеметрия')}
                  </h3>
                  <InfoTooltip text={t('settings_telemetry_tooltip', 'Только по вашему согласию: ОС, CPU, RAM, GPU и имя ПК (hostname) для диагностики стабильности.')} size="xs" />
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_telemetry_desc', 'Выключено по умолчанию. Помогает улучшать стабильность и совместимость.')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input 
                  type="checkbox" 
                  checked={telemetryEnabled} 
                  onChange={(e) => handleToggleTelemetry(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Anonymized Conveyor Template Sharing Toggle (Strictly Opt-In) */}
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Globe className="w-5 h-5 text-orange-500 opacity-70" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {t('settings_conveyor_sharing_title', 'Делиться обезличенными шаблонами конвейеров')}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">
                  {t('settings_conveyor_sharing_desc', 'Выключено по умолчанию. Отправляет только название, фильтры предметов и лимиты (без deviceId и личных данных).')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input 
                  type="checkbox" 
                  checked={conveyorSharingEnabled} 
                  onChange={(e) => handleToggleConveyorSharing(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors"></div>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Website Account & Cloud Sync (Optional) */}
          <div>
            {isAccountLoading ? (
              <AccountSettingsSkeleton statusText={t('loading_connecting_server', 'Подключение к серверу...')} />
            ) : !isAccountLoggedIn ? (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <UserCircle className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                    <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {t('account_settings_title', 'Аккаунт сайта')}
                    </h3>
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      {t('account_optional_badge', 'Необязательно')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-500">
                    {t('account_settings_desc', 'Синхронизация шаблонов конвейеров с личным кабинетом industrial-hub.duckdns.org')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-orange-50 dark:hover:bg-orange-950/30 border border-slate-200 dark:border-slate-700 hover:border-orange-400/60 text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 text-sm font-medium transition-colors shrink-0 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t('account_sign_in_btn', 'Войти в аккаунт')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-orange-500" />
                    <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {t('account_settings_title', 'Аккаунт сайта')}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    {(syncStatus === 'error' || syncStatus === 'conflict') && (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {syncStatus === 'conflict'
                          ? t('conv_sync_status_conflict', 'Требуется выбор')
                          : t('conv_sync_status_error', 'Ошибка синхронизации')}
                      </span>
                    )}
                    {isOfflineSession && syncStatus !== 'error' && syncStatus !== 'conflict' && (
                      <span className="text-slate-400 font-medium">
                        {t('account_offline_session', 'Офлайн-сессия')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/70 dark:border-slate-800 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    {accountUser?.avatarUrl ? (
                      <img
                        src={accountUser.avatarUrl}
                        alt={accountUser.displayName || 'Avatar'}
                        className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-600 dark:text-orange-400 font-bold text-base flex items-center justify-center shrink-0">
                        {(accountUser?.displayName || accountUser?.username || 'U').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {accountUser?.displayName || accountUser?.username}
                        </span>
                        {Array.isArray(accountUser?.providers) && accountUser.providers.map((p) => (
                          <span
                            key={p}
                            className="px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {accountUser?.email || (accountUser?.username ? `@${accountUser.username}` : '')}
                        {lastSyncedAt ? ` · ${t('conv_sync_last', 'Синхр.')}: ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {(syncStatus === 'error' || syncStatus === 'conflict') && (
                      <button
                        type="button"
                        onClick={syncNow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-400/70 hover:border-orange-500 text-amber-600 dark:text-amber-400 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t('conv_sync_now', 'Синхронизировать сейчас')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openWebCabinet}
                      title={t('account_open_cabinet', 'Личный кабинет на сайте')}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={logoutAccount}
                      title={t('account_logout_btn', 'Выйти из аккаунта')}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-red-400 text-slate-500 hover:text-red-500 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Developer Mode */}
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Code2 className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{t('developer_title', 'Режим разработчика')}</h3>
                </div>
                <p className="text-sm text-slate-500">{t('developer_desc', 'Доступ к инструментам диагностики и отладки')}</p>
              </div>
              <button 
                onClick={handleOpenDeveloper}
                className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 font-medium rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors cursor-pointer"
              >
                {t('developer_open', 'Открыть')}
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800"></div>

          {/* Terms of Use / Anonymized Conveyor Templates Notice */}
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {t('settings_terms_title', 'Условия использования')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t('conv_telemetry_notice')}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          
          {/* Developers Group */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 h-fit">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-5 h-5 text-orange-500" />
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{t('settings_team_title')}</h3>
            </div>

            <div className="space-y-4">
              {/* Kozak */}
              <div className="flex gap-4 items-center bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 shadow-sm border border-slate-200 dark:border-slate-700">
                  <img src={kozhakiAvatar} alt="Kozak" className="w-full h-full object-cover" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">Kozak (Kozhaki)</h4>
                  <p className="text-sm text-orange-500 font-medium mb-2">{t('settings_team_dev')}</p>
                  <div className="flex gap-3">
                    <a href="#" onClick={(e) => { e.preventDefault(); const url = 'https://steamcommunity.com/id/Kochz/'; if (window.electronAPI?.shell?.openExternal) { window.electronAPI.shell.openExternal(url); } else { window.open(url, '_blank'); } }} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors" title="Steam">
                      <Gamepad2 className="w-5 h-5" />
                    </a>
                    <a href="#" onClick={(e) => { e.preventDefault(); navigator.clipboard.writeText('@kozhaki.vn'); addNotification(t('settings_discord_copied', { tag: '@kozhaki.vn' }), 'success'); }} className="text-slate-400 hover:text-[#5865F2] transition-colors" title="Discord: @kozhaki.vn">
                      <DiscordIcon className="w-5 h-5" />
                    </a>
                    <a href="#" onClick={(e) => { e.preventDefault(); const url = 'https://t.me/DimitryVik'; if (window.electronAPI?.shell?.openExternal) { window.electronAPI.shell.openExternal(url); } else { window.open(url, '_blank'); } }} className="text-slate-400 hover:text-[#229ED9] transition-colors" title="Telegram">
                      <TelegramIcon className="w-5 h-5" />
                    </a>
                  </div>
                </div>
              </div>

              {/* KakTyc */}
              <div className="flex gap-4 items-center bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 shadow-sm border border-slate-200 dark:border-slate-700">
                  <img src={kaktusAvatar} alt="KakTyc" className="w-full h-full object-cover" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">KakTyc</h4>
                  <p className="text-sm text-orange-500 font-medium">{t('settings_team_qa')}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Sponsors Group */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 h-fit">
            <div className="flex items-center gap-2 mb-4">
              <Heart className="w-5 h-5 text-orange-500" />
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{t('settings_sponsors_title')}</h3>
            </div>

            <div className="space-y-3">
              {/* Become a sponsor (pinned at top) */}
              <button 
                onClick={(e) => { 
                  e.preventDefault(); 
                  resetSponsorState();
                  setSponsorStep('select'); 
                }}
                className="w-full flex gap-4 items-center text-left bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-orange-500/40 hover:border-orange-500 hover:bg-orange-50/70 dark:hover:bg-slate-900 transition-colors group cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl bg-orange-500/10 flex items-center justify-center shrink-0 border border-orange-500/30 group-hover:border-orange-500 transition-colors">
                  <Heart className="w-6 h-6 text-orange-500" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-800 dark:text-slate-200 group-hover:text-orange-500 transition-colors">{t('settings_sponsor_btn')}</h4>
                </div>
              </button>

              {/* Scrollable Sponsors List */}
              <div className="max-h-[280px] overflow-y-auto pr-1 space-y-3 custom-scrollbar">
                {SPONSORS_LIST.map((sponsor) => (
                  <div 
                    key={sponsor.id} 
                    className="flex gap-4 items-center bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800"
                  >
                    <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 shadow-sm border border-slate-200 dark:border-slate-700">
                      <img src={sponsor.avatar} alt={sponsor.name} className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{sponsor.name}</h4>
                      <p className="text-sm text-orange-500 font-medium">{t('settings_team_sponsor')}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sponsor Modal */}
      {sponsorStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 animate-main-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t('settings_support_project')}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-[90%]">{t('settings_sponsor_desc')}</p>
              </div>
              <button onClick={() => setSponsorStep(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors mt-1">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {sponsorStep === 'select' && (
              <div className="space-y-3 animate-main-fade-in">
                <button onClick={() => setSponsorStep('monobank')} className="w-full flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-orange-500 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  <UaFlag className="w-8 h-6 shrink-0" />
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t('settings_support_mono')}</span>
                  <div className="ml-auto flex items-center gap-2" title={t('settings_support_tooltip_mono')}>
                    <EuFlag className="w-6 h-4 opacity-80" />
                    <UsFlag className="w-6 h-4 opacity-80" />
                  </div>
                </button>
                <button onClick={() => setSponsorStep('stars')} className="w-full flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-orange-500 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  <Globe className="w-6 h-6 text-blue-500 ml-1 mr-1 shrink-0" />
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t('settings_support_stars')}</span>
                  <div className="ml-auto flex items-center gap-2" title={t('settings_support_tooltip')}>
                    <RuFlag className="w-6 h-4 opacity-80" />
                    <EuFlag className="w-6 h-4 opacity-80" />
                    <UsFlag className="w-6 h-4 opacity-80" />
                  </div>
                </button>
                <button onClick={() => setSponsorStep('crypto')} className="w-full flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-orange-500 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  <Globe className="w-6 h-6 text-purple-500 ml-1 mr-1 shrink-0" />
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t('settings_support_crypto')}</span>
                  <div className="ml-auto flex items-center gap-2" title={t('settings_support_tooltip')}>
                    <RuFlag className="w-6 h-4 opacity-80" />
                    <EuFlag className="w-6 h-4 opacity-80" />
                    <UsFlag className="w-6 h-4 opacity-80" />
                  </div>
                </button>
                <div className="w-full flex justify-between items-center p-4 rounded-xl border border-yellow-500/30 bg-yellow-50/50 dark:bg-yellow-500/5 opacity-80 cursor-not-allowed">
                  <div className="flex items-center gap-4">
                    <RuFlag className="w-8 h-6 shrink-0" />
                    <span className="font-medium text-slate-600 dark:text-slate-400">{t('settings_support_rf')}</span>
                  </div>
                  <span className="px-2 py-1 bg-yellow-100 dark:bg-yellow-900/40 text-yellow-600 dark:text-yellow-400 text-xs font-bold rounded-md whitespace-nowrap">{t('settings_support_wip')}</span>
                </div>
              </div>
            )}

            {sponsorSuccess ? (
              <div className="bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 p-6 rounded-xl flex flex-col items-center justify-center gap-3 text-center h-48 animate-main-fade-in">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500" />
                </div>
                <div>
                  <p className="font-bold text-lg">{t('settings_support_success')}</p>
                  <p className="text-sm mt-1 opacity-80">{t('settings_support_success_desc')}</p>
                </div>
              </div>
            ) : (sponsorStep !== 'select' && sponsorStep !== null) && (
              <form 
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!validateForm(e.currentTarget)) {
                    return;
                  }
                  setIsSubmittingSponsor(true);
                  setSponsorError(null);
                  try {
                    const type = sponsorStep === 'monobank' ? 'Monobank' : sponsorStep === 'stars' ? 'Telegram Stars' : 'Telegram Crypto';
                    const message = t('settings_sponsor_ticket_body', { type, time: sponsorTime, contact: sponsorContact });
                    await createTicket(message, "Sponsorship");
                    setSponsorSuccess(true);
                    setTimeout(() => setSponsorStep(null), 3000);
                  } catch (err) {
                    setSponsorError(err.message || t('settings_support_err_send'));
                  } finally {
                    setIsSubmittingSponsor(false);
                  }
                }} 
                className="flex flex-col gap-4 animate-main-fade-in"
              >
                <button type="button" onClick={() => setSponsorStep('select')} className="text-sm text-orange-500 hover:underline mb-2 flex items-center gap-1 -ml-1">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                  {t('settings_support_back')}
                </button>
                
                <div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-1">
                    {sponsorStep === 'monobank' ? t('settings_support_pay_mono') : sponsorStep === 'stars' ? t('settings_support_pay_stars') : t('settings_support_pay_crypto')}
                  </h4>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                    {sponsorStep === 'monobank' && t('settings_support_mono_desc')}
                    {sponsorStep === 'stars' && t('settings_support_stars_desc')}
                    {sponsorStep === 'crypto' && t('settings_support_crypto_desc')}
                  </p>
                  <div className="font-mono text-sm bg-white dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-700 select-all break-all">
                    {sponsorStep === 'monobank' && '4441111058883608 (DMYTRO KONDRATENKO)'}
                    {sponsorStep === 'stars' && '@DimitryVik'}
                    {sponsorStep === 'crypto' && 'UQB9fUOuZNUEo0qkkEXaeehiZT-W3IgPfAwmwtRhG7BrdJ7t'}
                  </div>
                </div>

                {sponsorError && (
                  <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm font-medium">
                    {sponsorError}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                    {t('settings_support_time')}
                  </label>
                  <input 
                    type="text"
                    value={sponsorTime}
                    onChange={(e) => setSponsorTime(e.target.value)}
                    placeholder={t('settings_support_example')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                    {t('settings_support_contact')}
                  </label>
                  <input 
                    type="text"
                    value={sponsorContact}
                    onChange={(e) => setSponsorContact(e.target.value)}
                    placeholder={t('settings_support_tag')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                    required
                  />
                </div>

                <button 
                  type="submit"
                  disabled={isSubmittingSponsor || status !== 'online'}
                  className="mt-2 flex items-center justify-center gap-2 w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingSponsor ? (
                    <span className="animate-spin text-xl">↻</span>
                  ) : (
                    t('settings_support_send')
                  )}
                </button>
                {status !== 'online' && (
                  <p className={`text-xs text-center mt-1 ${status === 'restarting' ? 'text-sky-600 dark:text-sky-400' : 'text-red-500'}`}>
                    {status === 'restarting'
                      ? t('server_restarting_notice', 'Сервер перезапускается, попробуйте через пару минут')
                      : t('settings_no_connection', 'Нет подключения к серверу')}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      )}


    </div>
  );
}
