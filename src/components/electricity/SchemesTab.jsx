import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  X,
  RefreshCw,
  Camera,
  Trash2,
  UploadCloud,
  AlertTriangle,
  Zap,
  BatteryCharging,
  Cpu,
  Globe,
  ShieldCheck,
  Loader2,
  FolderOpen,
  Cable,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import { SCHEME_CATEGORIES, DEFAULT_SCHEMES } from '../../data/defaultSchemes';
import { getComponentById } from '../../data/rustElectricComponents';
import { calculateSchemeMetrics, getLocalizedText } from '../../utils/schemeCalculator';
import { getConfigKey, subscribeConfig } from '../../services/store';
import {
  fetchCatalogSchemes,
  publishSchemeToCatalog,
  deleteSchemeFromCatalog,
  loadSavedSchemes,
  saveCustomScheme,
  deleteCustomScheme,
} from '../../services/schemesService';
import { useNotification } from '../../contexts/NotificationContext';
import { showConfirm } from '../ConfirmModal';
import SchemeCanvas from './SchemeCanvas';
import SchemeCalculatorPanel from './SchemeCalculatorPanel';
import SchemePhotoImportModal from './SchemePhotoImportModal';
import { SeismicLevelsPanel } from './CctvAndGuidesTab';
import InfoTooltip from '../InfoTooltip';
import { SchemesSidebarSkeleton } from '../SkeletonLoader';

function formatCountLabel(t, key, fallback, count) {
  const txt = t(key, fallback, { count });
  if (/\{\{/.test(txt)) return `${fallback}: ${count}`;
  if (txt.includes(String(count))) return txt;
  return `${txt}: ${count}`;
}

function getSafeVideoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

export default function SchemesTab() {
  const { t, i18n } = useTranslation();
  const { addNotification } = useNotification();
  const lang = i18n.language || 'ru';

  const [catalogSchemes, setCatalogSchemes] = useState([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [savedSchemes, setSavedSchemes] = useState(() => loadSavedSchemes());
  const [isAdminMode, setIsAdminMode] = useState(() => Boolean(getConfigKey('devAdminModeEnabled')));

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedSchemeKey, setSelectedSchemeKey] = useState(
    DEFAULT_SCHEMES[0]?.id ? `builtin:${DEFAULT_SCHEMES[0].id}` : ''
  );
  const [scaleOverridesByScheme, setScaleOverridesByScheme] = useState({});

  const [isPhotoImportOpen, setIsPhotoImportOpen] = useState(false);
  const [publishingId, setPublishingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadCatalog = useCallback(async (showToastOnError = false) => {
    setIsLoadingCatalog(true);
    setCatalogError('');
    try {
      const res = await fetchCatalogSchemes();
      if (res.success) {
        setCatalogSchemes(res.schemes);
      } else {
        setCatalogError(res.error || 'error');
        if (showToastOnError) {
          addNotification(
            t('elec_schemes_catalog_error', 'Не удалось загрузить каталог схем с сервера'),
            'warning',
            4000
          );
        }
      }
    } finally {
      setIsLoadingCatalog(false);
    }
  }, [addNotification, t]);

  // Lazy Rust item icon sync + initial VPS catalog fetch
  useEffect(() => {
    window.electronAPI?.assets?.sync?.().catch(() => {});
    loadCatalog(false);
  }, [loadCatalog]);

  // Keep admin mode & saved schemes synced with electron-store config changes
  useEffect(() => {
    const unsub = subscribeConfig((cfg, changed) => {
      if (changed && Object.prototype.hasOwnProperty.call(changed, 'devAdminModeEnabled')) {
        setIsAdminMode(Boolean(cfg?.devAdminModeEnabled));
      }
      if (changed && Object.prototype.hasOwnProperty.call(changed, 'customElectricSchemes')) {
        setSavedSchemes(loadSavedSchemes());
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map = {};
    for (let i = 0; i < SCHEME_CATEGORIES.length; i += 1) {
      map[SCHEME_CATEGORIES[i].id] = SCHEME_CATEGORIES[i];
    }
    return map;
  }, []);

  // Merge all 3 sources into normalized list
  const allSchemes = useMemo(() => {
    const builtin = DEFAULT_SCHEMES.map((s) => ({ ...s, source: 'builtin' }));
    const builtinIds = new Set(builtin.map((s) => s.id));
    const catalog = catalogSchemes
      .filter((s) => s && s.id && !builtinIds.has(s.id))
      .map((s) => ({ ...s, source: 'catalog' }));
    const mine = savedSchemes
      .filter((s) => s && s.id)
      .map((s) => ({ ...s, source: 'custom' }));
    return [...builtin, ...catalog, ...mine];
  }, [catalogSchemes, savedSchemes]);

  // Category counts for filter pills
  const categoryCounts = useMemo(() => {
    const counts = { all: allSchemes.length };
    for (let i = 0; i < allSchemes.length; i += 1) {
      const cat = allSchemes[i].category || 'custom';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [allSchemes]);

  // Filter schemes by category + search query
  const filteredSchemes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSchemes.filter((scheme) => {
      if (selectedCategory !== 'all' && (scheme.category || 'custom') !== selectedCategory) {
        return false;
      }
      if (!q) return true;

      const titleText = [
        getLocalizedText(scheme.title, 'ru'),
        getLocalizedText(scheme.title, 'ua'),
        getLocalizedText(scheme.title, 'en'),
      ]
        .join(' ')
        .toLowerCase();
      if (titleText.includes(q)) return true;

      const descText = getLocalizedText(scheme.description, lang).toLowerCase();
      if (descText.includes(q)) return true;

      const catObj = categoryMap[scheme.category];
      if (catObj && getLocalizedText(catObj.label, lang).toLowerCase().includes(q)) {
        return true;
      }

      if (typeof scheme.sourceVideo?.author === 'string' && scheme.sourceVideo.author.toLowerCase().includes(q)) {
        return true;
      }

      if (Array.isArray(scheme.nodes)) {
        for (let i = 0; i < scheme.nodes.length; i += 1) {
          const n = scheme.nodes[i];
          if (getLocalizedText(n?.label, lang).toLowerCase().includes(q)) return true;
          const comp = getComponentById(n?.componentId);
          if (comp && getLocalizedText(comp.name, lang).toLowerCase().includes(q)) return true;
        }
      }

      return false;
    });
  }, [allSchemes, selectedCategory, searchQuery, lang, categoryMap]);

  // Quick base metrics cache for sidebar cards
  const baseMetricsById = useMemo(() => {
    const map = {};
    for (let i = 0; i < allSchemes.length; i += 1) {
      const s = allSchemes[i];
      map[`${s.source}:${s.id}`] = calculateSchemeMetrics(s, {});
    }
    return map;
  }, [allSchemes]);

  // Grouped filtered lists
  const groupedSchemes = useMemo(() => {
    const builtin = [];
    const catalog = [];
    const mine = [];
    for (let i = 0; i < filteredSchemes.length; i += 1) {
      const s = filteredSchemes[i];
      if (s.source === 'builtin') builtin.push(s);
      else if (s.source === 'catalog') catalog.push(s);
      else mine.push(s);
    }
    return [
      {
        id: 'builtin',
        title: t('elec_schemes_group_builtin', 'Встроенные схемы'),
        items: builtin,
      },
      {
        id: 'catalog',
        title: t('elec_schemes_group_catalog', 'Каталог VPS'),
        items: catalog,
      },
      {
        id: 'custom',
        title: t('elec_schemes_group_mine', 'Мои схемы'),
        items: mine,
      },
    ].filter((g) => g.items.length > 0);
  }, [filteredSchemes, t]);

  // Resolve active selected scheme safely
  const selectedScheme = useMemo(() => {
    const exact = allSchemes.find((s) => `${s.source}:${s.id}` === selectedSchemeKey);
    if (exact) return exact;
    return filteredSchemes[0] || allSchemes[0] || null;
  }, [allSchemes, filteredSchemes, selectedSchemeKey]);

  const activeScaleKey = selectedScheme ? `${selectedScheme.source}:${selectedScheme.id}` : '';

  const activeScaleOverrides = useMemo(
    () => (activeScaleKey ? scaleOverridesByScheme[activeScaleKey] || {} : {}),
    [activeScaleKey, scaleOverridesByScheme]
  );

  const activeMetrics = useMemo(
    () => (selectedScheme ? calculateSchemeMetrics(selectedScheme, activeScaleOverrides) : null),
    [selectedScheme, activeScaleOverrides]
  );

  const handleScaleChange = useCallback(
    (controlKey, value) => {
      if (!activeScaleKey) return;
      setScaleOverridesByScheme((prev) => ({
        ...prev,
        [activeScaleKey]: {
          ...(prev[activeScaleKey] || {}),
          [controlKey]: value,
        },
      }));
    },
    [activeScaleKey]
  );

  const handleResetScale = useCallback(() => {
    if (!activeScaleKey) return;
    setScaleOverridesByScheme((prev) => {
      const next = { ...prev };
      delete next[activeScaleKey];
      return next;
    });
  }, [activeScaleKey]);

  const handleSaveImportedScheme = useCallback(
    (scheme) => {
      const { savedScheme, schemes } = saveCustomScheme(scheme);
      setSavedSchemes(schemes);
      setSelectedCategory('all');
      setSearchQuery('');
      setSelectedSchemeKey(`custom:${savedScheme.id}`);
      addNotification(
        t('elec_schemes_photo_saved_ok', 'Схема сохранена в «Мои схемы»'),
        'success',
        4000
      );
    },
    [addNotification, t]
  );

  const handleDeleteMine = useCallback(
    async (id) => {
      const confirmed = await showConfirm({
        title: t('elec_schemes_delete_mine', 'Удалить из Моих схем'),
        message: t('elec_schemes_delete_confirm', 'Удалить выбранную схему? Это действие необратимо.'),
        confirmText: t('delete', 'Удалить'),
        danger: true,
      });
      if (!confirmed) return;
      const updated = deleteCustomScheme(id);
      setSavedSchemes(updated);
      if (selectedSchemeKey === `custom:${id}`) {
        setSelectedSchemeKey(DEFAULT_SCHEMES[0]?.id ? `builtin:${DEFAULT_SCHEMES[0].id}` : '');
      }
      addNotification(t('elec_schemes_deleted_ok', 'Схема удалена'), 'info', 3500);
    },
    [selectedSchemeKey, addNotification, t]
  );

  const handlePublishCatalog = useCallback(
    async (scheme) => {
      if (!scheme) return false;
      setPublishingId(scheme.id);
      try {
        const res = await publishSchemeToCatalog(scheme, 'admin');
        if (!res.success || !res.scheme) {
          addNotification(
            res.error || t('elec_schemes_publish_error', 'Не удалось опубликовать схему в каталог'),
            'error',
            5000
          );
          return false;
        }
        addNotification(
          t('elec_schemes_published_ok', 'Схема опубликована в общий каталог VPS'),
          'success',
          4500
        );
        await loadCatalog(false);
        setSelectedCategory('all');
        setSelectedSchemeKey(`catalog:${res.scheme.id}`);
        return true;
      } finally {
        setPublishingId(null);
      }
    },
    [addNotification, loadCatalog, t]
  );

  const handleDeleteCatalog = useCallback(
    async (id) => {
      const confirmed = await showConfirm({
        title: t('elec_schemes_delete_catalog', 'Удалить из каталога VPS'),
        message: t('elec_schemes_delete_catalog_confirm', 'Удалить схему из общего каталога VPS для всех пользователей?'),
        confirmText: t('delete', 'Удалить'),
        danger: true,
      });
      if (!confirmed) return;
      setDeletingId(id);
      try {
        const res = await deleteSchemeFromCatalog(id);
        if (!res.success) {
          addNotification(
            res.error || t('elec_schemes_publish_error', 'Не удалось удалить схему из каталога'),
            'error',
            5000
          );
          return;
        }
        setCatalogSchemes((prev) => prev.filter((item) => item.id !== id));
        if (selectedSchemeKey === `catalog:${id}`) {
          setSelectedSchemeKey(DEFAULT_SCHEMES[0]?.id ? `builtin:${DEFAULT_SCHEMES[0].id}` : '');
        }
        addNotification(t('elec_schemes_deleted_ok', 'Схема удалена'), 'info', 3500);
      } finally {
        setDeletingId(null);
      }
    },
    [selectedSchemeKey, addNotification, t]
  );

  const getDifficultyMeta = (difficulty) => {
    if (difficulty === 'hard') {
      return {
        label: t('elec_schemes_diff_hard', 'Сложная'),
        cls: 'bg-red-500/12 text-red-700 dark:text-red-400 border-red-500/25',
      };
    }
    if (difficulty === 'medium') {
      return {
        label: t('elec_schemes_diff_medium', 'Средняя'),
        cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
      };
    }
    return {
      label: t('elec_schemes_diff_easy', 'Простая'),
      cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
    };
  };

  const getSourceMeta = (source) => {
    if (source === 'catalog') {
      return {
        label: t('elec_schemes_source_catalog', 'Каталог'),
        icon: Globe,
        cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
      };
    }
    if (source === 'custom') {
      return {
        label: t('elec_schemes_source_custom', 'Моя схема'),
        icon: Camera,
        cls: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/25',
      };
    }
    return {
      label: t('elec_schemes_source_builtin', 'Встроенная'),
      icon: ShieldCheck,
      cls: 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300/70 dark:border-slate-700',
    };
  };

  const handleOpenExternalVideo = useCallback((rawUrl) => {
    const safeUrl = getSafeVideoUrl(rawUrl);
    if (!safeUrl) return;
    if (window.electronAPI?.shell?.openExternal) {
      window.electronAPI.shell.openExternal(safeUrl);
    } else {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const unitH = t('elec_schemes_unit_h', 'ч');
  const unitM = t('elec_schemes_unit_m', 'мин');

  const selectedCategoryObj = selectedScheme ? categoryMap[selectedScheme.category] : null;
  const selectedDiff = selectedScheme ? getDifficultyMeta(selectedScheme.difficulty) : null;
  const selectedSource = selectedScheme ? getSourceMeta(selectedScheme.source) : null;
  const SelectedSourceIcon = selectedSource?.icon || ShieldCheck;
  const selectedVideoUrl = getSafeVideoUrl(selectedScheme?.sourceVideo?.url);
  const selectedVideoAuthor =
    typeof selectedScheme?.sourceVideo?.author === 'string'
      ? selectedScheme.sourceVideo.author.trim()
      : '';
  const videoGuideLabel = selectedVideoAuthor
    ? t('elec_schemes_video_guide_author', {
        author: selectedVideoAuthor,
        defaultValue: `Видео-гайд (${selectedVideoAuthor})`,
      })
    : t('elec_schemes_video_guide', { defaultValue: 'Видео-гайд' });

  const selectedAutonomy = activeMetrics?.power?.autonomyFormatted
    ? activeMetrics.power.autonomyFormatted.hours > 0
      ? `${activeMetrics.power.autonomyFormatted.hours}${unitH} ${activeMetrics.power.autonomyFormatted.minutes}${unitM}`
      : `${activeMetrics.power.autonomyFormatted.minutes}${unitM}`
    : activeMetrics?.power?.totalBatteryCapacityRwm > 0 && activeMetrics?.power?.totalConsumption === 0
      ? '∞'
      : t('elec_schemes_battery_none', 'Нет батарей');

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Search + Actions + Category Filter Pills */}
      <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'elec_schemes_search_placeholder',
                'Поиск схемы по названию, категории или компоненту...'
              )}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/35 focus:border-orange-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadCatalog(true)}
              disabled={isLoadingCatalog}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCatalog ? 'animate-spin' : ''}`} />
              <span>{t('elec_schemes_refresh_catalog', 'Обновить каталог')}</span>
            </button>

            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPhotoImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{t('elec_schemes_photo_btn', 'Импорт схемы по фото')}</span>
              </button>
              <InfoTooltip text={t('elec_schemes_photo_tooltip', 'Загрузите скриншот из Rust или Rustrician.io — приложение построит интерактивную схему и расчёт.')} />
            </div>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-400'
            }`}
          >
            <span>{t('elec_schemes_filter_all', 'Все')}</span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md ${
                selectedCategory === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {categoryCounts.all || 0}
            </span>
          </button>

          {SCHEME_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.id] || 0;
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                    : count === 0
                      ? 'bg-white/60 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800/70 text-slate-400 dark:text-slate-500 hover:border-slate-300 dark:hover:border-slate-700'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-orange-400'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: isActive ? '#ffffff' : cat.color }}
                />
                <span>{getLocalizedText(cat.label, lang)}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] font-mono px-1 rounded-md ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Non-blocking Catalog Warning */}
        {catalogError && (
          <div className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 rounded-xl">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
            <span>{t('elec_schemes_catalog_error', 'Каталог VPS временно недоступен — показаны встроенные и локальные схемы.')}</span>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar: Grouped Selectable Scheme List */}
        <div className="xl:col-span-4 2xl:col-span-3 space-y-4">
          {isLoadingCatalog && catalogSchemes.length === 0 && (
            <SchemesSidebarSkeleton statusText={t('loading_server_catalog', 'Подключение к серверу...')} count={2} />
          )}
          {groupedSchemes.length === 0 && !isLoadingCatalog ? (
            <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-200/70 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <FolderOpen className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {t('elec_schemes_empty', 'Схемы не найдены')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'elec_schemes_empty_hint',
                  'Попробуйте изменить поисковый запрос, сбросить фильтр или импортировать схему по фото.'
                )}
              </p>
            </div>
          ) : (
            groupedSchemes.map((group) => (
              <div key={group.id} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.title}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">{group.items.length}</span>
                </div>

                <div className="space-y-2">
                  {group.items.map((scheme) => {
                    const itemKey = `${scheme.source}:${scheme.id}`;
                    const isSelected = activeScaleKey === itemKey;
                    const catObj = categoryMap[scheme.category];
                    const diff = getDifficultyMeta(scheme.difficulty);
                    const src = getSourceMeta(scheme.source);
                    const quickMetrics = baseMetricsById[itemKey];
                    const canDeleteMine = scheme.source === 'custom';
                    const canDeleteCatalog = isAdminMode && scheme.source === 'catalog';

                    return (
                      <div
                        key={itemKey}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedSchemeKey(itemKey)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedSchemeKey(itemKey);
                          }
                        }}
                        className={`group rounded-2xl border p-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-orange-500/8 dark:bg-orange-500/12 border-orange-500 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-orange-400/70 dark:hover:border-orange-500/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                              style={{ backgroundColor: catObj?.color || '#94a3b8' }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                                {getLocalizedText(scheme.title, lang)}
                              </div>
                            </div>
                          </div>

                          {(canDeleteMine || canDeleteCatalog) && (
                            <button
                              type="button"
                              disabled={deletingId === scheme.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (canDeleteMine) {
                                  handleDeleteMine(scheme.id);
                                } else {
                                  handleDeleteCatalog(scheme.id);
                                }
                              }}
                              title={
                                canDeleteMine
                                  ? t('elec_schemes_delete_mine', 'Удалить из Моих схем')
                                  : t('elec_schemes_delete_catalog', 'Удалить из каталога VPS')
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                            >
                              {deletingId === scheme.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${src.cls}`}
                          >
                            {src.label}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${diff.cls}`}
                          >
                            {diff.label}
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400">
                            <Zap className="w-3 h-3" />
                            {quickMetrics?.power?.totalConsumption ?? 0} rW
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            • {formatCountLabel(t, 'elec_schemes_nodes_count', 'Узлов', scheme.nodes?.length || 0)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right Main Workspace: Header + Note + Canvas + Calculator */}
        <div className="xl:col-span-8 2xl:col-span-9 space-y-4">
          {selectedScheme && activeMetrics && (
            <>
              {/* Scheme Overview Header Card */}
              <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedCategoryObj && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: selectedCategoryObj.color }}
                          />
                          {getLocalizedText(selectedCategoryObj.label, lang)}
                        </span>
                      )}
                      {selectedSource && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${selectedSource.cls}`}
                        >
                          <SelectedSourceIcon className="w-3 h-3" />
                          {selectedSource.label}
                        </span>
                      )}
                      {selectedDiff && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${selectedDiff.cls}`}
                        >
                          {selectedDiff.label}
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
                      {getLocalizedText(selectedScheme.title, lang)}
                    </h3>
                  </div>

                  {/* Admin / Owner Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {selectedVideoUrl && (
                      <button
                        type="button"
                        onClick={() => handleOpenExternalVideo(selectedVideoUrl)}
                        title={selectedVideoUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 hover:border-red-500/45 text-red-700 dark:text-red-300 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                        <span>{videoGuideLabel}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
                      </button>
                    )}

                    {isAdminMode && selectedScheme.source !== 'catalog' && (
                      <button
                        type="button"
                        disabled={publishingId === selectedScheme.id}
                        onClick={() => handlePublishCatalog(selectedScheme)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {publishingId === selectedScheme.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UploadCloud className="w-3.5 h-3.5" />
                        )}
                        <span>{t('elec_schemes_publish_catalog', 'Опубликовать в каталог VPS')}</span>
                      </button>
                    )}

                    {selectedScheme.source === 'custom' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMine(selectedScheme.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('elec_schemes_delete_mine', 'Удалить')}</span>
                      </button>
                    )}

                    {isAdminMode && selectedScheme.source === 'catalog' && (
                      <button
                        type="button"
                        disabled={deletingId === selectedScheme.id}
                        onClick={() => handleDeleteCatalog(selectedScheme.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === selectedScheme.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>{t('elec_schemes_delete_catalog', 'Удалить из каталога VPS')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Description */}
                {selectedScheme.description && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {t('elec_desc_title', 'Описание схемы')}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {getLocalizedText(selectedScheme.description, lang)}
                    </p>
                  </div>
                )}

                {/* Quick Metric Strip */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-slate-400">{t('elec_consumption', 'Потребление')}:</span>
                    <span className="font-mono font-bold">
                      {activeMetrics.power.totalConsumption} rW
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <BatteryCharging className="w-3.5 h-3.5 text-sky-500" />
                    <span className="text-slate-400">{t('elec_battery_reserve', 'Резерв батареи')}:</span>
                    <span className="font-mono font-bold">{selectedAutonomy}</span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Cpu className="w-3.5 h-3.5 text-orange-500" />
                    <span className="text-slate-400">{t('elec_components', 'Компоненты')}:</span>
                    <span className="font-mono font-bold">{activeMetrics.totalComponentCount}</span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                    <Cable className="w-3.5 h-3.5 text-slate-400" />
                    {formatCountLabel(
                      t,
                      'elec_schemes_wires_count',
                      'Связей',
                      selectedScheme.edges?.length || 0
                    )}
                  </span>
                </div>

                {/* Important Note Callout */}
                {selectedScheme.importantNote && getLocalizedText(selectedScheme.importantNote, lang) && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs leading-relaxed">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">{t('elec_note_important', 'Важный нюанс:')}</span>{' '}
                      <span>{getLocalizedText(selectedScheme.importantNote, lang)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Interactive Schematic Canvas */}
              <SchemeCanvas
                scheme={selectedScheme}
                nodeCounts={activeMetrics.nodeCounts}
                lang={lang}
              />

              {/* Live Scaling, Power, Production & Craft Cost Calculator */}
              <SchemeCalculatorPanel
                scheme={selectedScheme}
                scaleOverrides={activeScaleOverrides}
                onScaleChange={handleScaleChange}
                onResetScale={handleResetScale}
                metrics={activeMetrics}
                lang={lang}
              />

              {/* Compact Seismic Sensor Vibration Tiers on Raid Alarm scheme */}
              {selectedScheme.id === 'builtin_raid_alarm' && (
                <SeismicLevelsPanel compact />
              )}
            </>
          )}
        </div>
      </div>

      {/* Photo Scheme Import Modal */}
      <SchemePhotoImportModal
        isOpen={isPhotoImportOpen}
        onClose={() => setIsPhotoImportOpen(false)}
        onSaveScheme={handleSaveImportedScheme}
        onPublishScheme={handlePublishCatalog}
        isAdminMode={isAdminMode}
      />
    </div>
  );
}
