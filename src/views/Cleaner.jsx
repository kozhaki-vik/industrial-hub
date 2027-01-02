import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  HardDrive,
  RefreshCw,
  Trash2,
  FolderOpen,
  ShieldAlert,
  ShieldCheck,
  Map,
  Package,
  Gamepad2,
  Search,
  ArrowUpDown,
  ExternalLink,
  Info,
  Loader2,
  CheckSquare,
  Square,
  AlertTriangle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useNotification } from '../contexts/NotificationContext';
import { getConfigKey, setConfigKey, subscribeConfig } from '../services/store';
import { formatStorageSize } from '../utils/formatSize';
import InfoTooltip from '../components/InfoTooltip';
import RustItemIcon from '../components/RustItemIcon';
import { CleanerSkeleton, LoadingStatusBadge, SkeletonRow } from '../components/SkeletonLoader';

const DEFAULT_SELECTED_CACHES = ['rust_logs_dumps', 'steam_web_cache', 'windows_temp_old'];
const EMPTY_ARRAY = [];
const CLEANER_TOTAL_FREED_KEY = 'cleanerTotalFreedBytes';
const CLEANER_TOTAL_FREED_LS_KEY = 'industrial-hub-cleaner-total-freed-bytes';

function parseFreedBytes(raw) {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

function readInitialTotalFreedBytes() {
  const fromStore = parseFreedBytes(getConfigKey(CLEANER_TOTAL_FREED_KEY));
  let fromLs = 0;
  try {
    fromLs = parseFreedBytes(localStorage.getItem(CLEANER_TOTAL_FREED_LS_KEY));
  } catch {}
  return Math.max(fromStore, fromLs);
}

export default function Cleaner() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();

  const [scanData, setScanData] = useState(null);
  const [isScanning, setIsScanning] = useState(true);
  const [cleaningTarget, setCleaningTarget] = useState(null); // 'maps' | 'workshop' | 'recycle' | 'cache' | null
  const [selectedCaches, setSelectedCaches] = useState(DEFAULT_SELECTED_CACHES);
  const [totalFreedBytes, setTotalFreedBytes] = useState(readInitialTotalFreedBytes);
  const [gameSearch, setGameSearch] = useState('');
  const [gameSort, setGameSort] = useState('size_desc'); // 'size_desc' | 'size_asc' | 'played_oldest' | 'played_newest'
  const [checkingGame, setCheckingGame] = useState(false);

  const isEn = (i18n.language || 'ru').toLowerCase().startsWith('en');

  const formatSize = useCallback(
    (bytes) =>
      formatStorageSize(bytes, {
        mbLabel: t('cleaner_unit_mb', isEn ? 'MB' : 'МБ'),
        gbLabel: t('cleaner_unit_gb', isEn ? 'GB' : 'ГБ'),
        decimalSeparator: isEn ? '.' : ','
      }),
    [t, isEn]
  );

  const formatLastPlayed = useCallback(
    (unixSeconds) => {
      if (!unixSeconds || unixSeconds <= 0) {
        return t('cleaner_never_played', 'Не запускалась');
      }
      const locale = isEn ? 'en-US' : i18n.language === 'ua' ? 'uk-UA' : 'ru-RU';
      return new Date(unixSeconds * 1000).toLocaleDateString(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    },
    [t, isEn, i18n.language]
  );

  const runScan = useCallback(async (silent = false) => {
    if (!window.electronAPI?.cleaner) {
      setIsScanning(false);
      return;
    }
    if (!silent) setIsScanning(true);
    try {
      const result = await window.electronAPI.cleaner.scan();
      if (result && !result.error) {
        setScanData(result);
      } else {
        addNotification(t('cleaner_scan_error', 'Не удалось просканировать хранилище'), 'error');
      }
    } catch {
      addNotification(t('cleaner_scan_error', 'Не удалось просканировать хранилище'), 'error');
    } finally {
      setIsScanning(false);
    }
  }, [addNotification, t]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  useEffect(() => {
    let cancelled = false;
    if (window.electronAPI?.store?.get) {
      window.electronAPI.store.get(CLEANER_TOTAL_FREED_KEY)
        .then((val) => {
          if (cancelled) return;
          const stored = parseFreedBytes(val);
          if (stored > 0) {
            setTotalFreedBytes((prev) => Math.max(prev, stored));
          }
        })
        .catch(() => {});
    }

    const unsub = subscribeConfig((cfg, changed) => {
      if (changed && Object.prototype.hasOwnProperty.call(changed, CLEANER_TOTAL_FREED_KEY)) {
        const stored = parseFreedBytes(cfg?.[CLEANER_TOTAL_FREED_KEY]);
        if (stored > 0) {
          setTotalFreedBytes((prev) => Math.max(prev, stored));
        }
      }
    });

    return () => {
      cancelled = true;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const gameStatus = scanData?.gameStatus || {
    running: false,
    rustRunning: false,
    runningAppId: 0,
    runningGameName: null
  };

  const checkRunningGameLive = useCallback(async () => {
    if (!window.electronAPI?.system?.isAnyGameRunning) {
      return { running: false, rustRunning: false, runningAppId: 0, runningGameName: null };
    }
    setCheckingGame(true);
    try {
      const status = await window.electronAPI.system.isAnyGameRunning();
      setScanData((prev) => (prev ? { ...prev, gameStatus: status } : prev));
      return status;
    } catch {
      return { running: false, rustRunning: false, runningAppId: 0, runningGameName: null };
    } finally {
      setCheckingGame(false);
    }
  }, []);

  const getRunningGameLabel = (status) => {
    if (!status) return '';
    if (status.runningGameName) return status.runningGameName;
    if (status.rustRunning) return 'Rust';
    if (status.runningAppId > 0) return `Steam AppID ${status.runningAppId}`;
    return 'Steam';
  };

  const handleGuardedCleanup = async ({ targetKey, action }) => {
    if (cleaningTarget || isScanning) return;

    // Live anti-cheat guard check on frontend before deleting files
    const liveStatus = await checkRunningGameLive();
    if (liveStatus?.running) {
      const gameLabel = getRunningGameLabel(liveStatus);
      addNotification(
        t('cleaner_game_running_blocked', 'Очистка заблокирована: закройте запущенную игру ({{game}}) перед удалением файлов.', {
          game: gameLabel
        }),
        'error'
      );
      return;
    }

    setCleaningTarget(targetKey);
    try {
      const result = await action();
      if (result?.blockedByGame) {
        if (result.gameStatus) {
          setScanData((prev) => (prev ? { ...prev, gameStatus: result.gameStatus } : prev));
        }
        const gameLabel = getRunningGameLabel(result.gameStatus || liveStatus);
        addNotification(
          t('cleaner_game_running_blocked', 'Очистка заблокирована: закройте запущенную игру ({{game}}) перед удалением файлов.', {
            game: gameLabel
          }),
          'error'
        );
        return;
      }

      if (result?.success) {
        const freed = Number(result.freedBytes) || 0;
        if (freed > 0) {
          setTotalFreedBytes((prev) => {
            const next = prev + freed;
            setConfigKey(CLEANER_TOTAL_FREED_KEY, next);
            try {
              localStorage.setItem(CLEANER_TOTAL_FREED_LS_KEY, String(next));
            } catch {}
            return next;
          });
        }
        const skippedNote =
          result.skippedCount > 0
            ? ` ${t('cleaner_skipped_locked_note', '(пропущено занятых файлов: {{count}})', { count: result.skippedCount })}`
            : '';
        addNotification(
          `${t('cleaner_clean_success', 'Очистка завершена! Освобождено: {{size}}', { size: formatSize(freed) })}${skippedNote}`,
          'success'
        );
        await runScan(true);
      } else {
        addNotification(result?.error || t('cleaner_clean_error', 'Не удалось выполнить очистку'), 'error');
      }
    } catch {
      addNotification(t('cleaner_clean_error', 'Не удалось выполнить очистку'), 'error');
    } finally {
      setCleaningTarget(null);
    }
  };

  const handleCleanMaps = () => {
    handleGuardedCleanup({
      targetKey: 'maps',
      action: () => window.electronAPI.cleaner.cleanRustMaps()
    });
  };

  const handleCleanWorkshop = () => {
    handleGuardedCleanup({
      targetKey: 'workshop',
      action: () => window.electronAPI.cleaner.cleanRustWorkshop()
    });
  };

  const handleCleanRecycleBin = () => {
    handleGuardedCleanup({
      targetKey: 'recycle',
      action: () => window.electronAPI.cleaner.cleanRecycleBin()
    });
  };

  const safeCaches = scanData?.safeCaches || EMPTY_ARRAY;

  const selectedCacheTotalBytes = useMemo(() => {
    return safeCaches
      .filter((item) => selectedCaches.includes(item.id))
      .reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
  }, [safeCaches, selectedCaches]);

  const handleCleanSelectedCache = () => {
    if (selectedCaches.length === 0) return;
    handleGuardedCleanup({
      targetKey: 'cache',
      action: () => window.electronAPI.cleaner.cleanSafeCache(selectedCaches)
    });
  };

  const toggleCacheSelection = (id) => {
    setSelectedCaches((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const allCacheIds = useMemo(() => safeCaches.map((c) => c.id), [safeCaches]);
  const isAllCachesSelected = allCacheIds.length > 0 && allCacheIds.every((id) => selectedCaches.includes(id));

  const handleToggleAllCaches = () => {
    if (isAllCachesSelected) {
      setSelectedCaches([]);
    } else {
      setSelectedCaches(allCacheIds);
    }
  };

  const handleOpenFolder = async (folderPath) => {
    if (!folderPath || !window.electronAPI?.cleaner?.openGameFolder) return;
    const ok = await window.electronAPI.cleaner.openGameFolder(folderPath);
    if (!ok) {
      addNotification(t('cleaner_open_folder_error', 'Не удалось открыть папку в проводнике'), 'error');
    }
  };

  const handleUninstallSteamApp = async (game) => {
    if (!game?.appid || !window.electronAPI?.cleaner?.uninstallSteamApp) return;
    const ok = await window.electronAPI.cleaner.uninstallSteamApp(game.appid);
    if (ok) {
      addNotification(
        t('cleaner_steam_uninstall_opened', 'Открыто окно удаления «{{name}}» в Steam', { name: game.name }),
        'info',
        5000
      );
    } else {
      addNotification(t('cleaner_steam_uninstall_error', 'Не удалось открыть удаление через Steam'), 'error');
    }
  };

  const potentialFreeBytes = useMemo(() => {
    if (!scanData) return 0;
    return (
      (scanData.rustMaps?.sizeBytes || 0) +
      (scanData.rustWorkshop?.sizeBytes || 0) +
      (scanData.recycleBin?.sizeBytes || 0) +
      selectedCacheTotalBytes
    );
  }, [scanData, selectedCacheTotalBytes]);

  const steamGames = scanData?.steamGames || EMPTY_ARRAY;

  const totalSteamGamesBytes = useMemo(
    () => steamGames.reduce((sum, g) => sum + (g.sizeBytes || 0), 0),
    [steamGames]
  );

  const filteredAndSortedGames = useMemo(() => {
    const q = gameSearch.trim().toLowerCase();
    const list = q
      ? steamGames.filter(
          (g) => g.name.toLowerCase().includes(q) || String(g.appid).includes(q) || (g.drive || '').toLowerCase().includes(q)
        )
      : [...steamGames];

    list.sort((a, b) => {
      if (gameSort === 'size_desc') return b.sizeBytes - a.sizeBytes;
      if (gameSort === 'size_asc') return a.sizeBytes - b.sizeBytes;
      if (gameSort === 'played_oldest') {
        // Never played (0) first, then oldest timestamp
        if (a.lastPlayed === 0 && b.lastPlayed === 0) return b.sizeBytes - a.sizeBytes;
        if (a.lastPlayed === 0) return -1;
        if (b.lastPlayed === 0) return 1;
        return a.lastPlayed - b.lastPlayed;
      }
      if (gameSort === 'played_newest') {
        return b.lastPlayed - a.lastPlayed;
      }
      return 0;
    });

    return list;
  }, [steamGames, gameSearch, gameSort]);

  const cacheMeta = {
    rust_logs_dumps: {
      title: t('cleaner_cache_rust_logs_title', 'Логи и дампы крашей Rust'),
      desc: t('cleaner_cache_rust_logs_desc', 'Файлы output_log, Player.log и дампы аварийных завершений Rust.')
    },
    steam_web_cache: {
      title: t('cleaner_cache_steam_web_title', 'Веб-кэш Steam (httpcache / htmlcache)'),
      desc: t('cleaner_cache_steam_web_desc', 'Кэш встроенного браузера Steam без сброса авторизации.')
    },
    steam_shader_cache: {
      title: t('cleaner_cache_steam_shader_title', 'Кэш шейдеров Steam (steamapps\\shadercache)'),
      desc: t('cleaner_cache_steam_shader_desc', 'Скомпилированные шейдеры игр Steam во всех библиотеках.'),
      note: t('cleaner_cache_shader_note', 'Шейдеры пересоберутся при следующем запуске игр')
    },
    windows_temp_old: {
      title: t('cleaner_cache_temp_title', 'Временные файлы Windows (%TEMP%, старше 24 ч.)'),
      desc: t('cleaner_cache_temp_desc', 'Старые временные файлы; занятые системой файлы безопасно пропускаются.')
    }
  };

  const isBusy = isScanning || cleaningTarget !== null;
  const isBlocked = !!gameStatus.running;

  return (
    <div className="space-y-6 animate-main-fade-in pb-10">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="group p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-orange-400/60 dark:hover:border-orange-500/50 shadow-xs hover:shadow-sm active:scale-95 transition-[background-color,border-color,box-shadow,transform] cursor-pointer"
            title={t('back', 'Назад')}
          >
            <ArrowLeft className="w-6 h-6 text-slate-700 dark:text-slate-300 group-hover:text-orange-500 dark:group-hover:text-orange-400 group-hover:-translate-x-1 transition-[color,transform] duration-200" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-center shrink-0">
                <RustItemIcon shortname="hammer" className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {t('cleaner_title', 'Очистка и Хранилище')}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('cleaner_subtitle', 'Очистка кэша Rust, Корзины Windows и обзор игр Steam')}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              isBlocked
                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
            }`}
          >
            {isBlocked ? <ShieldAlert className="w-4 h-4 shrink-0" /> : <ShieldCheck className="w-4 h-4 shrink-0" />}
            <span>
              {isBlocked
                ? t('cleaner_status_blocked', 'Игра запущена — очистка заблокирована')
                : t('cleaner_status_safe', 'Защита EAC: очистка доступна')}
            </span>
            <InfoTooltip text={t('cleaner_eac_tooltip', 'Операции удаления автоматически блокируются при запущенном Rust или другой игре в Steam.')} size="xs" />
          </div>

          <button
            type="button"
            onClick={() => runScan(false)}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-orange-400 dark:hover:border-orange-500 text-slate-700 dark:text-slate-200 transition-[border-color,transform] active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin text-orange-500' : ''}`} />
            <span>{t('cleaner_refresh_btn', 'Обновить')}</span>
          </button>
        </div>
      </div>

      {/* Anti-Cheat Running Game Warning Banner */}
      {isBlocked && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
                {t('cleaner_anticheat_banner_title', 'Обнаружена запущенная игра: {{game}}', {
                  game: getRunningGameLabel(gameStatus)
                })}
              </h3>
              <p className="text-xs text-red-700/90 dark:text-red-300/80 mt-1 leading-relaxed">
                {t(
                  'cleaner_anticheat_banner_desc',
                  'Закройте игру и нажмите «Проверить снова», чтобы разблокировать очистку.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={checkRunningGameLive}
            disabled={checkingGame}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition-[background-color,transform] active:scale-95 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingGame ? 'animate-spin' : ''}`} />
            <span>{t('cleaner_recheck_game_btn', 'Проверить снова')}</span>
          </button>
        </div>
      )}

      {/* Summary Metrics Strip & Cards (show static structural skeleton during initial scan) */}
      {isScanning && !scanData ? (
        <CleanerSkeleton statusText={t('loading_scanning_rust_steam', 'Сканирование папок Rust и Steam...')} />
      ) : (
      <>
      {isScanning && (
        <div>
          <LoadingStatusBadge text={t('loading_scanning_rust_steam', 'Сканирование папок Rust и Steam...')} />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('cleaner_metric_available', 'Доступно к очистке')}
          </p>
          <p className="text-2xl font-bold text-orange-600 dark:text-orange-400 mt-1">
            {isScanning && !scanData ? '...' : formatSize(potentialFreeBytes)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('cleaner_metric_steam_total', 'Игры в Steam ({{count}})', { count: steamGames.length })}
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            {isScanning && !scanData ? '...' : formatSize(totalSteamGamesBytes)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('cleaner_metric_freed_all_time', 'Освобождено за всё время')}
          </p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {formatSize(totalFreedBytes)}
          </p>
        </div>
      </div>

      {/* Block 1: Dedicated Quick Cleanup Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Rust Maps */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                <Map className="w-5 h-5" />
              </div>
              {scanData?.rustMaps?.exists && scanData?.rustMaps?.path && (
                <button
                  type="button"
                  onClick={() => handleOpenFolder(scanData.rustMaps.path)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title={t('cleaner_open_folder_btn', 'Открыть папку')}
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('cleaner_maps_title', 'Карты Rust (maps)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {t('cleaner_maps_desc', 'Скачанные карты серверов. Сама папка maps останется на месте.')}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {scanData?.rustMaps?.exists
                  ? t('cleaner_files_count', 'Файлов: {{count}}', { count: scanData.rustMaps.fileCount || 0 })
                  : t('cleaner_folder_not_found', 'Папка не найдена')}
              </span>
              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isScanning && !scanData ? '...' : formatSize(scanData?.rustMaps?.sizeBytes || 0)}
              </span>
            </div>

            {(() => {
              const mapsDisabled = isBusy || isBlocked || !scanData?.rustMaps?.exists || !(Number(scanData?.rustMaps?.sizeBytes) > 0);
              return (
                <button
                  type="button"
                  onClick={handleCleanMaps}
                  disabled={mapsDisabled}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-[background-color,transform] ${
                    mapsDisabled
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      : 'bg-red-500 hover:bg-red-600 text-white shadow-xs active:scale-95 cursor-pointer'
                  }`}
                >
                  {cleaningTarget === 'maps' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{t('cleaner_btn_clean_maps', 'Очистить maps Rust')}</span>
                </button>
              );
            })()}
          </div>
        </div>

        {/* Card 2: Rust Workshop (252490) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </div>
              {scanData?.rustWorkshop?.paths?.[0] && (
                <button
                  type="button"
                  onClick={() => handleOpenFolder(scanData.rustWorkshop.paths[0])}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title={t('cleaner_open_folder_btn', 'Открыть папку')}
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('cleaner_workshop_title', 'Workshop Rust (252490)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {t('cleaner_workshop_desc', 'Кэш скинов мастерской Steam во всех найденных библиотеках.')}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {scanData?.rustWorkshop?.exists
                  ? t('cleaner_files_count', 'Файлов: {{count}}', { count: scanData.rustWorkshop.fileCount || 0 })
                  : t('cleaner_folder_not_found', 'Папка не найдена')}
              </span>
              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isScanning && !scanData ? '...' : formatSize(scanData?.rustWorkshop?.sizeBytes || 0)}
              </span>
            </div>

            {(() => {
              const workshopDisabled = isBusy || isBlocked || !scanData?.rustWorkshop?.exists || !(Number(scanData?.rustWorkshop?.sizeBytes) > 0);
              return (
                <button
                  type="button"
                  onClick={handleCleanWorkshop}
                  disabled={workshopDisabled}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-[background-color,transform] ${
                    workshopDisabled
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      : 'bg-red-500 hover:bg-red-600 text-white shadow-xs active:scale-95 cursor-pointer'
                  }`}
                >
                  {cleaningTarget === 'workshop' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{t('cleaner_btn_clean_workshop', 'Очистить workshop Rust (252490)')}</span>
                </button>
              );
            })()}
          </div>
        </div>

        {/* Card 3: Windows Recycle Bin */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('cleaner_recycle_title', 'Корзина Windows')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {t('cleaner_recycle_desc', 'Полная очистка Корзины на всех дисках.')}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t('cleaner_items_count', 'Элементов: {{count}}', { count: scanData?.recycleBin?.itemCount || 0 })}
              </span>
              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isScanning && !scanData ? '...' : formatSize(scanData?.recycleBin?.sizeBytes || 0)}
              </span>
            </div>

            {(() => {
              const recycleDisabled = isBusy || isBlocked || !((Number(scanData?.recycleBin?.sizeBytes) || 0) > 0 || (Number(scanData?.recycleBin?.itemCount) || 0) > 0);
              return (
                <button
                  type="button"
                  onClick={handleCleanRecycleBin}
                  disabled={recycleDisabled}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-[background-color,transform] ${
                    recycleDisabled
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      : 'bg-red-500 hover:bg-red-600 text-white shadow-xs active:scale-95 cursor-pointer'
                  }`}
                >
                  {cleaningTarget === 'recycle' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{t('cleaner_btn_clean_recycle', 'Очистить Корзину Windows')}</span>
                </button>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Block 2: Safe Extra Cache */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('cleaner_safe_cache_title', 'Безопасный лишний кэш')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('cleaner_safe_cache_desc', 'Только безопасные файлы без сброса настроек и авторизации.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleAllCaches}
            disabled={isBusy || safeCaches.length === 0}
            className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isAllCachesSelected
              ? t('cleaner_unselect_all', 'Снять выделение')
              : t('cleaner_select_all', 'Выбрать всё')}
          </button>
        </div>

        <div className="space-y-2.5">
          {safeCaches.map((item) => {
            const meta = cacheMeta[item.id] || { title: item.id, desc: '' };
            const isChecked = selectedCaches.includes(item.id);
            return (
              <div
                key={item.id}
                onClick={() => !isBusy && toggleCacheSelection(item.id)}
                className={`flex items-start sm:items-center justify-between gap-4 p-3.5 rounded-xl border transition-colors cursor-pointer select-none ${
                  isChecked
                    ? 'bg-orange-50/70 dark:bg-orange-950/20 border-orange-300 dark:border-orange-700/60'
                    : 'bg-slate-50/70 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`mt-0.5 shrink-0 ${isChecked ? 'text-orange-500' : 'text-slate-400 dark:text-slate-500'}`}>
                    {isChecked ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{meta.title}</span>
                      {meta.note && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                          <Info className="w-3 h-3 shrink-0" />
                          {meta.note}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{meta.desc}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {formatSize(item.sizeBytes)}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t('cleaner_files_count', 'Файлов: {{count}}', { count: item.fileCount || 0 })}
                  </div>
                </div>
              </div>
            );
          })}

          {isScanning && safeCaches.length === 0 && (
            <div className="space-y-2.5 py-1">
              <LoadingStatusBadge text={t('cleaner_scanning', 'Сканирование папок...')} />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('cleaner_selected_total', 'Выбрано к очистке:')}{' '}
            <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              {formatSize(selectedCacheTotalBytes)}
            </span>
          </div>

          {(() => {
            const cacheDisabled = isBusy || isBlocked || selectedCaches.length === 0 || selectedCacheTotalBytes <= 0;
            return (
              <button
                type="button"
                onClick={handleCleanSelectedCache}
                disabled={cacheDisabled}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-[background-color,transform] ${
                  cacheDisabled
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                    : 'bg-orange-500 hover:bg-orange-600 text-white shadow-xs active:scale-95 cursor-pointer'
                }`}
              >
                {cleaningTarget === 'cache' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>{t('cleaner_btn_clean_selected_cache', 'Очистить выбранный кэш')}</span>
              </button>
            );
          })()}
        </div>
      </div>

      {/* Block 3: Steam Games Overview (steamapps) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {t('cleaner_steam_games_title', 'Обзор игр Steam (steamapps)')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {steamGames.length} • {formatSize(totalSteamGamesBytes)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'cleaner_steam_games_desc',
                  'Просмотр объёма игр и штатное удаление через Steam.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={gameSearch}
                onChange={(e) => setGameSearch(e.target.value)}
                placeholder={t('cleaner_search_games_ph', 'Поиск игры...')}
                className="w-full sm:w-52 pl-9 pr-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-orange-400 dark:focus:border-orange-500 transition-colors"
              />
            </div>

            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                value={gameSort}
                onChange={(e) => setGameSort(e.target.value)}
                className="w-full sm:w-auto pl-8 pr-7 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-orange-400 dark:focus:border-orange-500 cursor-pointer"
              >
                <option value="size_desc">{t('cleaner_sort_size_desc', 'По размеру (сначала большие)')}</option>
                <option value="size_asc">{t('cleaner_sort_size_asc', 'По размеру (сначала маленькие)')}</option>
                <option value="played_oldest">{t('cleaner_sort_played_oldest', 'По давности (давно не запускались)')}</option>
                <option value="played_newest">{t('cleaner_sort_played_newest', 'По давности (недавно запускались)')}</option>
              </select>
            </div>
          </div>
        </div>

        {isScanning && steamGames.length === 0 ? (
          <div className="space-y-2.5 py-1">
            <LoadingStatusBadge text={t('cleaner_scanning_steam', 'Чтение библиотек Steam...')} />
            <SkeletonRow hasIcon={false} />
            <SkeletonRow hasIcon={false} />
            <SkeletonRow hasIcon={false} />
          </div>
        ) : filteredAndSortedGames.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <HardDrive className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {steamGames.length === 0
                ? t('cleaner_no_steam_games', 'Установленные игры Steam не найдены')
                : t('cleaner_no_search_matches', 'По вашему запросу игр не найдено')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredAndSortedGames.map((game) => {
              const isRust = String(game.appid) === '252490';
              return (
                <div
                  key={game.appid}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {game.name}
                      </span>
                      {isRust && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-400">
                          Rust
                        </span>
                      )}
                      {game.drive && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          {game.drive}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                      <span>
                        {t('cleaner_last_played_label', 'Последний запуск:')}{' '}
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                          {formatLastPlayed(game.lastPlayed)}
                        </strong>
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        AppID {game.appid}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 min-w-[78px] sm:text-right">
                      {formatSize(game.sizeBytes)}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenFolder(game.installPath)}
                        disabled={!game.exists}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        title={t('cleaner_open_folder_btn', 'Открыть папку')}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">{t('cleaner_open_folder_btn', 'Открыть папку')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUninstallSteamApp(game)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-800/50 transition-colors cursor-pointer"
                        title={t('cleaner_uninstall_steam_btn', 'Удалить через Steam')}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">{t('cleaner_uninstall_steam_btn', 'Удалить через Steam')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}
