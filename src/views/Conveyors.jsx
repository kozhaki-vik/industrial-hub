import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotification } from '../contexts/NotificationContext';
import { useAccount } from '../contexts/AccountContext';
import { ArrowLeft, Copy, Trash2, Star, Plus, Minus, Settings, PlusCircle, Check, X, RefreshCw, Share2, DownloadCloud, Cloud, CloudOff, Loader2, AlertCircle, User, Globe, Bookmark, BadgeCheck } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { useNavigate } from 'react-router-dom';
import { getConfigKey, setConfigKey, subscribeConfig } from '../services/store';
import ConveyorEditorModal from '../components/ConveyorEditorModal';
import SupportTicketModal from '../components/SupportTicketModal';
import InfoTooltip from '../components/InfoTooltip';
import { ConveyorsSkeleton } from '../components/SkeletonLoader';
import { itemsDB } from '../data/itemsDB';
import { defaultConveyors, defaultCategories, CONVEYOR_CATALOG_VERSION, CONVEYOR_CATALOG_UPDATED_AT } from '../data/defaultConveyors';
import { CONVEYOR_VIEW_TABS, normalizeCatalogPayload, fetchCloudConveyorCatalog, getLocalizedCategoryLabel } from '../data/conveyorPresets';
import { getRustCategoryLabel, mapSidebarCategoryToRustKey } from '../data/rustCategories';
import { submitConveyorTemplateTelemetry } from '../utils/conveyorTelemetry';
import RustCategoryIcon from '../components/RustCategoryIcon';

const defaultCatKeys = {
  auto_craft: 'convCatAutoCraft',
  auto_locker: 'convCatAutoLocker',
  auto_smelt: 'convCatAutoSmelt',
  resources: 'convCatResources',
  weapons: 'convCatWeapons',
  clothing: 'convCatClothing',
  ammo: 'convCatAmmo',
  components: 'convCatComponents',
  tools: 'convCatTools',
  farming: 'convCatFarming',
  food: 'convCatFood',
  explosives: 'convCatExplosives',
  misc_category: 'convCatMisc'
};

const SYSTEM_CAT_IDS = new Set(['all', 'favorites', 'popular', 'uncategorized']);
const LEGACY_TOOLS_CAT_ID = 'cat_1798062967130';
const defaultCategoryById = new Map(defaultCategories.map((c) => [c.id, c]));
const itemsByShortname = new Map(itemsDB.map((db) => [db.shortname, db]));

const BUILTIN_CATALOG = {
  version: CONVEYOR_CATALOG_VERSION,
  updatedAt: CONVEYOR_CATALOG_UPDATED_AT,
  categories: defaultCategories,
  templates: defaultConveyors
};

function isUpdatedAtAtLeast(candidate, baseline) {
  if (!candidate) return false;
  if (!baseline) return true;
  const cTime = Date.parse(String(candidate));
  const bTime = Date.parse(String(baseline));
  if (!Number.isNaN(cTime) && !Number.isNaN(bTime)) {
    return cTime >= bTime;
  }
  return String(candidate) >= String(baseline);
}

function isUpdatedAtNewer(candidate, baseline) {
  if (!candidate) return false;
  if (!baseline) return true;
  const cTime = Date.parse(String(candidate));
  const bTime = Date.parse(String(baseline));
  if (!Number.isNaN(cTime) && !Number.isNaN(bTime)) {
    return cTime > bTime;
  }
  return String(candidate) > String(baseline);
}

function migratePersonalTemplates(rawList) {
  const list = Array.isArray(rawList) ? rawList : [];
  let changed = false;
  const next = list.map((tpl) => {
    if (!tpl || typeof tpl !== 'object') return tpl;
    let itemChanged = false;
    let nextTpl = tpl;

    if (Object.prototype.hasOwnProperty.call(nextTpl, 'presetGroup')) {
      const { presetGroup: _pg, ...rest } = nextTpl;
      nextTpl = rest;
      itemChanged = true;
    }

    if (nextTpl.categoryId === LEGACY_TOOLS_CAT_ID) {
      nextTpl = { ...nextTpl, categoryId: 'tools' };
      itemChanged = true;
    }

    const def = defaultConveyors.find((d) => d.id === (nextTpl.sourceCatalogId || nextTpl.id));
    if (def && (!nextTpl.titleUa || nextTpl.titleEn === nextTpl.title || !nextTpl.titleEn)) {
      if (nextTpl.titleEn !== def.titleEn || nextTpl.titleUa !== def.titleUa) {
        nextTpl = {
          ...nextTpl,
          titleEn: nextTpl.titleEn && nextTpl.titleEn !== nextTpl.title ? nextTpl.titleEn : def.titleEn,
          titleUa: nextTpl.titleUa || def.titleUa
        };
        itemChanged = true;
      }
    }

    if (itemChanged) changed = true;
    return nextTpl;
  });

  return { templates: next, changed };
}

function migratePersonalCategories(rawList, { toolsMigrated = false } = {}) {
  if (!Array.isArray(rawList)) {
    return {
      categories: defaultCategories.map((c) => ({ ...c })),
      changed: true,
      markToolsMigrated: true
    };
  }
  let changed = false;
  const seen = new Set();
  const next = [];

  for (const cat of rawList) {
    if (!cat || typeof cat !== 'object' || !cat.id) {
      changed = true;
      continue;
    }
    const id = cat.id === LEGACY_TOOLS_CAT_ID ? 'tools' : cat.id;
    if (id !== cat.id) changed = true;
    if (seen.has(id)) {
      changed = true;
      continue;
    }
    seen.add(id);
    if (id === 'tools' && cat.id === LEGACY_TOOLS_CAT_ID) {
      const defTools = defaultCategoryById.get('tools');
      next.push(defTools ? { ...defTools } : { ...cat, id: 'tools' });
    } else {
      next.push(cat);
    }
  }

  if (!toolsMigrated && !seen.has('tools')) {
    const defTools = defaultCategoryById.get('tools');
    if (defTools) {
      next.push({ ...defTools });
      seen.add('tools');
      changed = true;
    }
  }

  return { categories: next, changed, markToolsMigrated: !toolsMigrated };
}

function getSystemCategories(t) {
  return [
    { id: 'all', label: t('convCatAll') || 'All' },
    { id: 'favorites', label: t('convCatFavorites') || 'Favorites' },
    { id: 'popular', label: t('convCatPopular') || 'Popular' },
    { id: 'uncategorized', label: t('convCatUncategorized') || 'Uncategorized' }
  ];
}

function buildRustConveyorJson(items) {
  if (!Array.isArray(items)) return '[]';
  const toInt = (val) => {
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  };
  const rustJson = items.map((i) => ({
    TargetCategory:
      i.targetCategoryId !== undefined && i.targetCategoryId !== null && i.targetCategoryId !== ''
        ? Number(i.targetCategoryId)
        : null,
    MaxAmountInOutput: toInt(i.max ?? i.MaxAmountInOutput ?? i.maxAmountInOutput ?? i.Max),
    BufferAmount: toInt(i.buffer ?? i.BufferAmount ?? i.bufferAmount ?? i.Buffer),
    MinAmountInInput: toInt(i.min ?? i.MinAmountInInput ?? i.minAmountInInput ?? i.Min),
    IsBlueprint: Boolean(i.isBlueprint || i.IsBlueprint),
    BufferTransferRemaining: 0,
    TargetItemName: i.targetCategory ? '' : String(i.itemShortname || i.TargetItemName || '')
  }));
  return JSON.stringify(rustJson);
}

export default function Conveyors() {
  const { t, i18n } = useTranslation();
  const { addNotification } = useNotification();
  const {
    user: accountUser,
    isAuthenticated: isAccountLoggedIn,
    syncStatus,
    lastSyncedAt,
    openAuthModal,
    syncNow,
    scheduleCloudPush
  } = useAccount();
  const navigate = useNavigate();
  const lang = i18n.language || 'ru';

  useEffect(() => {
    // Trigger lazy sync of assets when Conveyors tab is opened
    if (window.electronAPI?.assets?.sync) {
      window.electronAPI.assets.sync().catch(console.error);
    }
  }, []);

  const [activeViewTab, setActiveViewTab] = useState(() => {
    const saved = getConfigKey('activeConveyorTab');
    return saved === 'personal' ? 'personal' : 'shared';
  });
  const [sharedCatalog, setSharedCatalog] = useState(BUILTIN_CATALOG);
  const [sharedCopyCounts, setSharedCopyCounts] = useState({});
  const [isRefreshingCatalog, setIsRefreshingCatalog] = useState(false);

  const [conveyors, setConveyors] = useState([]);
  const [customCategories, setCustomCategories] = useState([]);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isCatManagerOpen, setIsCatManagerOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [highlightedCatId, setHighlightedCatId] = useState(null);
  const catListRef = React.useRef(null);

  const [isEditing, setIsEditing] = useState(false);
  const [selectedConveyor, setSelectedConveyor] = useState(null);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);

  const [copiedId, setCopiedId] = useState(null);

  const getCategoryLabel = useCallback((cat) => {
    if (!cat) return '';
    const defCat = defaultCategoryById.get(cat.id);
    if (cat.isCustomLabel || (defCat && typeof cat.label === 'string' && cat.label !== defCat.label)) {
      return cat.label ?? '';
    }
    if (defaultCatKeys[cat.id]) {
      return t(defaultCatKeys[cat.id], cat.label);
    }
    return getLocalizedCategoryLabel(cat, lang);
  }, [t, lang]);

  const getConveyorTitle = useCallback((tpl) => {
    if (!tpl) return '';
    const refId = tpl.sourceCatalogId || tpl.id;
    const def = sharedCatalog.templates.find((d) => d.id === refId) || defaultConveyors.find((d) => d.id === refId);
    const l = String(lang || 'ru').toLowerCase();
    if (l.startsWith('en')) {
      if (def && def.titleEn && (!tpl.titleEn || tpl.titleEn === tpl.title)) {
        return def.titleEn;
      }
      return tpl.titleEn || (def && def.titleEn) || tpl.title || '';
    }
    if (l.startsWith('ua') || l.startsWith('uk')) {
      if (def && def.titleUa && (!tpl.titleUa || tpl.titleUa === tpl.title)) {
        return def.titleUa;
      }
      return tpl.titleUa || (def && def.titleUa) || tpl.title || '';
    }
    return tpl.title || (def && def.title) || '';
  }, [lang, sharedCatalog.templates]);

  const applyNormalizedCatalog = useCallback((rawPayload) => {
    const normalized = normalizeCatalogPayload(rawPayload);
    if (!normalized || !Array.isArray(normalized.templates) || normalized.templates.length === 0) {
      return null;
    }
    setSharedCatalog(normalized);
    setConfigKey('sharedConveyorCatalogCache', normalized);
    return normalized;
  }, []);

  const loadData = useCallback(async () => {
    let storeSnapshot = null;
    if (window.electronAPI?.store?.getAll) {
      try {
        const all = await window.electronAPI.store.getAll();
        if (all && typeof all === 'object') {
          storeSnapshot = all;
        }
      } catch (err) {
        console.error('[Conveyors] Failed to load electron store:', err);
      }
    }

    const readKey = (key) => {
      if (storeSnapshot && Object.prototype.hasOwnProperty.call(storeSnapshot, key)) {
        return storeSnapshot[key];
      }
      return getConfigKey(key);
    };

    const savedTab = readKey('activeConveyorTab');
    setActiveViewTab(savedTab === 'personal' ? 'personal' : 'shared');

    // Load cached Shared catalog ONLY if valid and at least as new as built-in catalog
    const cachedCatalogRaw = readKey('sharedConveyorCatalogCache');
    let activeSharedCatalog = BUILTIN_CATALOG;
    if (cachedCatalogRaw) {
      const normalizedCache = normalizeCatalogPayload(cachedCatalogRaw);
      if (
        normalizedCache &&
        Array.isArray(normalizedCache.templates) &&
        normalizedCache.templates.length > 0 &&
        isUpdatedAtAtLeast(normalizedCache.updatedAt, CONVEYOR_CATALOG_UPDATED_AT)
      ) {
        activeSharedCatalog = normalizedCache;
      }
    }
    setSharedCatalog(activeSharedCatalog);

    // Load Personal templates (DO NOT auto-inject defaultConveyors into Personal!)
    const rawTemplates = readKey('conveyorTemplates');
    const { templates: migratedTemplates, changed: templatesChanged } = migratePersonalTemplates(rawTemplates);
    if (templatesChanged) {
      setConfigKey('conveyorTemplates', migratedTemplates);
    }
    setConveyors(migratedTemplates);

    // Load Personal categories (do not resurrect deleted defaults after initial tools migration)
    const toolsMigrated = Boolean(readKey('conveyorToolsCatMigrated'));
    const rawCategories = readKey('conveyorCategories');
    const { categories: migratedCategories, changed: categoriesChanged, markToolsMigrated } =
      migratePersonalCategories(rawCategories, { toolsMigrated });
    if (categoriesChanged) {
      setConfigKey('conveyorCategories', migratedCategories);
    }
    if (markToolsMigrated) {
      setConfigKey('conveyorToolsCatMigrated', true);
    }
    setCustomCategories(migratedCategories);

    // Load Shared-local copy counts (strictly independent from Personal)
    const savedSharedCopies = readKey('sharedConveyorCopyCounts');
    setSharedCopyCounts(
      savedSharedCopies && typeof savedSharedCopies === 'object' && !Array.isArray(savedSharedCopies)
        ? savedSharedCopies
        : {}
    );

    setIsLoadingInitial(false);

    // Non-blocking cloud catalog refresh
    fetchCloudConveyorCatalog()
      .then((cloudPayload) => {
        if (!cloudPayload) return;
        const normalized = normalizeCatalogPayload(cloudPayload);
        if (
          normalized &&
          Array.isArray(normalized.templates) &&
          normalized.templates.length > 0 &&
          isUpdatedAtAtLeast(normalized.updatedAt, CONVEYOR_CATALOG_UPDATED_AT)
        ) {
          setSharedCatalog(normalized);
          setConfigKey('sharedConveyorCatalogCache', normalized);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep UI in sync when AccountContext pulls or merges templates or config changes
  useEffect(() => {
    const unsub = subscribeConfig((cfg, changed) => {
      if (!changed) return;
      if (Object.prototype.hasOwnProperty.call(changed, 'conveyorTemplates') && Array.isArray(cfg?.conveyorTemplates)) {
        setConveyors(cfg.conveyorTemplates);
      }
      if (Object.prototype.hasOwnProperty.call(changed, 'conveyorCategories') && Array.isArray(cfg?.conveyorCategories)) {
        setCustomCategories(cfg.conveyorCategories);
      }
      if (Object.prototype.hasOwnProperty.call(changed, 'activeConveyorTab')) {
        setActiveViewTab(cfg?.activeConveyorTab === 'personal' ? 'personal' : 'shared');
      }
      if (
        Object.prototype.hasOwnProperty.call(changed, 'sharedConveyorCopyCounts') &&
        cfg?.sharedConveyorCopyCounts &&
        typeof cfg.sharedConveyorCopyCounts === 'object' &&
        !Array.isArray(cfg.sharedConveyorCopyCounts)
      ) {
        setSharedCopyCounts(cfg.sharedConveyorCopyCounts);
      }
      if (Object.prototype.hasOwnProperty.call(changed, 'sharedConveyorCatalogCache') && cfg?.sharedConveyorCatalogCache) {
        const normalized = normalizeCatalogPayload(cfg.sharedConveyorCatalogCache);
        if (
          normalized &&
          Array.isArray(normalized.templates) &&
          normalized.templates.length > 0 &&
          isUpdatedAtAtLeast(normalized.updatedAt, CONVEYOR_CATALOG_UPDATED_AT)
        ) {
          setSharedCatalog(normalized);
        }
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const sharedCategories = useMemo(() => {
    const base = Array.isArray(sharedCatalog.categories) ? sharedCatalog.categories : [];
    const seen = new Set(base.map((c) => c?.id).filter(Boolean));
    const merged = [...base];
    for (const defCat of defaultCategories) {
      if (!seen.has(defCat.id)) {
        const usedInShared = sharedCatalog.templates.some((tpl) => tpl?.categoryId === defCat.id);
        if (usedInShared) {
          merged.push(defCat);
          seen.add(defCat.id);
        }
      }
    }
    return merged;
  }, [sharedCatalog.categories, sharedCatalog.templates]);

  const sidebarCategories = activeViewTab === 'shared' ? sharedCategories : customCategories;

  useEffect(() => {
    if (activeViewTab === 'shared' && activeCategory === 'favorites') {
      setActiveCategory('all');
      return;
    }
    if (!SYSTEM_CAT_IDS.has(activeCategory) && !sidebarCategories.some((c) => c.id === activeCategory)) {
      setActiveCategory('all');
    }
  }, [activeViewTab, activeCategory, sidebarCategories]);

  const personalCatalogIdSet = useMemo(() => {
    const set = new Set();
    for (const p of conveyors) {
      if (!p) continue;
      if (p.sourceCatalogId) set.add(String(p.sourceCatalogId));
      else if (p.id) set.add(String(p.id));
    }
    return set;
  }, [conveyors]);

  const saveCategories = (newCats, templatesOverride = null) => {
    setCustomCategories(newCats);
    setConfigKey('conveyorCategories', newCats);
    scheduleCloudPush(templatesOverride || conveyors, newCats);
  };

  const handleSwitchViewTab = (tabId) => {
    const nextTab = tabId === 'personal' ? 'personal' : 'shared';
    setActiveViewTab(nextTab);
    setConfigKey('activeConveyorTab', nextTab);
  };

  const handleRefreshSharedCatalog = async () => {
    if (isRefreshingCatalog) return;
    setIsRefreshingCatalog(true);
    try {
      const cloudPayload = await fetchCloudConveyorCatalog();
      const normalized = cloudPayload ? normalizeCatalogPayload(cloudPayload) : null;
      if (
        normalized &&
        Array.isArray(normalized.templates) &&
        normalized.templates.length > 0 &&
        isUpdatedAtAtLeast(normalized.updatedAt, CONVEYOR_CATALOG_UPDATED_AT) &&
        isUpdatedAtAtLeast(normalized.updatedAt, sharedCatalog.updatedAt)
      ) {
        const hasNewer =
          isUpdatedAtNewer(normalized.updatedAt, sharedCatalog.updatedAt) ||
          normalized.version !== sharedCatalog.version ||
          normalized.templates.length !== sharedCatalog.templates.length;
        applyNormalizedCatalog(normalized);
        addNotification(
          hasNewer
            ? t('conv_catalog_refreshed', 'Общий каталог обновлён')
            : t('conv_catalog_up_to_date', 'Используется актуальный встроенный каталог'),
          hasNewer ? 'success' : 'info'
        );
      } else {
        addNotification(
          t('conv_catalog_up_to_date', 'Используется актуальный встроенный каталог'),
          'info'
        );
      }
    } catch {
      addNotification(
        t('conv_catalog_up_to_date', 'Используется актуальный встроенный каталог'),
        'info'
      );
    } finally {
      setIsRefreshingCatalog(false);
    }
  };

  const handleSaveConveyor = (conveyorData) => {
    const { presetGroup: _pg, ...cleanConveyor } = conveyorData;
    const updatedConveyors = [...conveyors];
    const idx = updatedConveyors.findIndex((c) => c.id === cleanConveyor.id);

    if (idx >= 0) {
      updatedConveyors[idx] = cleanConveyor;
    } else {
      updatedConveyors.push(cleanConveyor);
    }

    let nextCategories = customCategories;
    let categoriesUpdated = false;
    if (
      cleanConveyor.categoryId &&
      cleanConveyor.categoryId !== 'uncategorized' &&
      !SYSTEM_CAT_IDS.has(cleanConveyor.categoryId) &&
      !customCategories.some((c) => c.id === cleanConveyor.categoryId)
    ) {
      const catMeta =
        sharedCatalog.categories.find((c) => c.id === cleanConveyor.categoryId) ||
        defaultCategoryById.get(cleanConveyor.categoryId);
      if (catMeta) {
        const { isCustomLabel: _cl, ...cleanCatMeta } = catMeta;
        nextCategories = [...customCategories, { ...cleanCatMeta }];
        categoriesUpdated = true;
      }
    }

    setConveyors(updatedConveyors);
    setConfigKey('conveyorTemplates', updatedConveyors);
    if (categoriesUpdated) {
      setCustomCategories(nextCategories);
      setConfigKey('conveyorCategories', nextCategories);
    }
    scheduleCloudPush(updatedConveyors, nextCategories);

    const catObj = nextCategories.find((c) => c.id === cleanConveyor.categoryId);
    submitConveyorTemplateTelemetry(cleanConveyor, catObj ? getCategoryLabel(catObj) : '');

    setIsEditing(false);
    setActiveViewTab('personal');
    setConfigKey('activeConveyorTab', 'personal');
  };

  const handleDeleteConveyor = (id) => {
    const updated = conveyors.filter((c) => c.id !== id);
    setConveyors(updated);
    setConfigKey('conveyorTemplates', updated);
    scheduleCloudPush(updated, customCategories);
  };

  const handleToggleFavorite = (conveyor) => {
    const updatedConveyors = conveyors.map((c) =>
      c.id === conveyor.id ? { ...c, isFavorite: !c.isFavorite } : c
    );
    setConveyors(updatedConveyors);
    setConfigKey('conveyorTemplates', updatedConveyors);
    scheduleCloudPush(updatedConveyors, customCategories);
  };

  const buildPersonalDraft = (tpl) => {
    const catalogId = String(tpl.id);
    const existing = conveyors.find(
      (c) => c && (String(c.sourceCatalogId || '') === catalogId || String(c.id || '') === catalogId)
    );
    if (existing) {
      return existing;
    }

    const hasIdCollision = conveyors.some((c) => c && String(c.id) === catalogId);
    const clonedId = hasIdCollision
      ? `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      : tpl.id;

    return {
      id: clonedId,
      sourceCatalogId: tpl.id,
      title: tpl.title,
      titleUa: tpl.titleUa,
      titleEn: tpl.titleEn,
      categoryId: tpl.categoryId || 'uncategorized',
      items: Array.isArray(tpl.items) ? tpl.items.map((i) => ({ ...i })) : [],
      isFavorite: false,
      sortOrder: conveyors.length,
      copyCount: 0
    };
  };

  const ensurePersonalCopy = (tpl) => {
    const catalogId = String(tpl.id);
    const existing = conveyors.find(
      (c) => c && (String(c.sourceCatalogId || '') === catalogId || String(c.id || '') === catalogId)
    );
    if (existing) {
      return existing;
    }

    const cloned = buildPersonalDraft(tpl);

    let nextCategories = customCategories;
    let categoriesUpdated = false;
    if (
      cloned.categoryId &&
      cloned.categoryId !== 'uncategorized' &&
      !SYSTEM_CAT_IDS.has(cloned.categoryId) &&
      !customCategories.some((c) => c.id === cloned.categoryId)
    ) {
      const catMeta =
        sharedCatalog.categories.find((c) => c.id === cloned.categoryId) ||
        defaultCategoryById.get(cloned.categoryId);
      if (catMeta) {
        const { isCustomLabel: _cl, ...cleanCatMeta } = catMeta;
        nextCategories = [...customCategories, { ...cleanCatMeta }];
        categoriesUpdated = true;
      }
    }

    const updated = [...conveyors, cloned];
    setConveyors(updated);
    setConfigKey('conveyorTemplates', updated);
    if (categoriesUpdated) {
      setCustomCategories(nextCategories);
      setConfigKey('conveyorCategories', nextCategories);
    }
    scheduleCloudPush(updated, nextCategories);
    return cloned;
  };

  const handleTogglePersonal = (tpl) => {
    const catalogId = String(tpl.id);
    const existsInPersonal = personalCatalogIdSet.has(catalogId);

    if (existsInPersonal) {
      const updated = conveyors.filter(
        (c) => String(c.sourceCatalogId || '') !== catalogId && String(c.id || '') !== catalogId
      );
      setConveyors(updated);
      setConfigKey('conveyorTemplates', updated);
      scheduleCloudPush(updated, customCategories);
      return;
    }

    ensurePersonalCopy(tpl);
  };

  const handleEditSharedTemplate = (tpl) => {
    setSelectedConveyor(buildPersonalDraft(tpl));
    setIsEditing(true);
  };

  const handleReorderTemplates = (dragIdx, dropIdx) => {
    if (activeCategory === 'popular' || searchQuery.trim() || dragIdx === dropIdx) return;

    const sortedAll = [...conveyors].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
    const normalizedOrderById = new Map();
    sortedAll.forEach((c, i) => {
      normalizedOrderById.set(c.id, i);
    });

    const slots = filteredPersonalConveyors
      .map((tpl) => normalizedOrderById.get(tpl.id))
      .sort((a, b) => a - b);

    const reordered = [...filteredPersonalConveyors];
    const [removed] = reordered.splice(dragIdx, 1);
    reordered.splice(dropIdx, 0, removed);

    const nextOrderById = new Map(normalizedOrderById);
    reordered.forEach((tpl, i) => {
      nextOrderById.set(tpl.id, slots[i]);
    });

    const updatedConveyors = conveyors.map((c) => ({
      ...c,
      sortOrder: nextOrderById.get(c.id)
    }));

    setConveyors(updatedConveyors);
    setConfigKey('conveyorTemplates', updatedConveyors);
    scheduleCloudPush(updatedConveyors, customCategories);
  };

  const handleCopyPersonal = async (conveyor) => {
    if (!Array.isArray(conveyor.items)) return;
    try {
      await navigator.clipboard.writeText(buildRustConveyorJson(conveyor.items));
      setCopiedId(conveyor.id);
      setTimeout(() => setCopiedId(null), 2000);

      const updatedConveyors = conveyors.map((c) =>
        c.id === conveyor.id ? { ...c, copyCount: (c.copyCount || 0) + 1 } : c
      );
      setConveyors(updatedConveyors);
      setConfigKey('conveyorTemplates', updatedConveyors);
      scheduleCloudPush(updatedConveyors, customCategories);
    } catch (err) {
      console.error('Copy failed', err);
    }
  };

  const handleCopyShared = async (tpl) => {
    if (!Array.isArray(tpl.items)) return;
    try {
      await navigator.clipboard.writeText(buildRustConveyorJson(tpl.items));
      setCopiedId(tpl.id);
      setTimeout(() => setCopiedId(null), 2000);

      const nextCounts = {
        ...sharedCopyCounts,
        [tpl.id]: (Number(sharedCopyCounts[tpl.id]) || 0) + 1
      };
      setSharedCopyCounts(nextCounts);
      setConfigKey('sharedConveyorCopyCounts', nextCounts);
    } catch (err) {
      console.error('Copy failed', err);
    }
  };

  const handleSuggestCorrection = () => {
    setIsTicketModalOpen(true);
  };

  const [shareCode, setShareCode] = useState(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [importError, setImportError] = useState('');

  const handleShareTemplates = async () => {
    if (conveyors.length === 0) {
      addNotification(t('conv_share_empty', 'В «Личных» нет шаблонов для экспорта'), 'warning');
      return;
    }
    try {
      const res = await fetch('https://industrial-hub.duckdns.org/api/conveyors/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templates: conveyors, categories: customCategories })
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (res.ok && data.code) {
        setShareCode(data.code);
        setIsShareModalOpen(true);
      } else {
        addNotification(t('error', 'Ошибка') + ': ' + (data.error || res.statusText || 'Unknown error'), 'error');
      }
    } catch (e) {
      addNotification(t('error', 'Ошибка') + ': ' + e.message, 'error');
    }
  };

  const handleImportTemplates = async (mode = 'merge') => {
    if (!importCode.trim()) return;
    try {
      setImportError('');
      const res = await fetch(`https://industrial-hub.duckdns.org/api/conveyors/share/${encodeURIComponent(importCode.trim())}`);
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (res.ok && data.success) {
        const { templates: importedTemplates } = migratePersonalTemplates(data.templates);
        const rawImportedCats = Array.isArray(data.categories) ? data.categories : [];
        const seenCatIds = new Set();
        const importedCategories = [];
        for (const cat of rawImportedCats) {
          if (!cat || typeof cat !== 'object' || !cat.id) continue;
          const id = cat.id === LEGACY_TOOLS_CAT_ID ? 'tools' : cat.id;
          if (seenCatIds.has(id)) continue;
          seenCatIds.add(id);
          if (id === 'tools' && cat.id === LEGACY_TOOLS_CAT_ID) {
            const defTools = defaultCategoryById.get('tools');
            importedCategories.push(defTools ? { ...defTools } : { ...cat, id: 'tools' });
          } else {
            importedCategories.push({ ...cat, id });
          }
        }

        if (mode === 'merge') {
          const existingCatIds = new Set(customCategories.map((c) => c.id));
          const newCats = importedCategories.filter((c) => !existingCatIds.has(c.id));
          const mergedCats = [...customCategories, ...newCats];

          const existingTplIds = new Set(conveyors.map((c) => c.id));
          const preparedImported = importedTemplates.map((tpl) => {
            if (existingTplIds.has(tpl.id)) {
              return { ...tpl, id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}` };
            }
            return tpl;
          });
          const mergedTpls = [...conveyors, ...preparedImported];

          setConveyors(mergedTpls);
          setCustomCategories(mergedCats);
          setConfigKey('conveyorTemplates', mergedTpls);
          setConfigKey('conveyorCategories', mergedCats);
          scheduleCloudPush(mergedTpls, mergedCats);
        } else {
          setConveyors(importedTemplates);
          setCustomCategories(importedCategories);
          setConfigKey('conveyorTemplates', importedTemplates);
          setConfigKey('conveyorCategories', importedCategories);
          scheduleCloudPush(importedTemplates, importedCategories);
        }

        setIsImportModalOpen(false);
        setImportCode('');
        setActiveViewTab('personal');
        setConfigKey('activeConveyorTab', 'personal');
        addNotification(t('convImportSuccess', 'Успешно применено!'), 'success');
      } else {
        setImportError(data.error || res.statusText || 'Code not found');
      }
    } catch (e) {
      setImportError(e.message);
    }
  };

  const SYSTEM_CATEGORIES = getSystemCategories(t);

  const matchesSearchQuery = useCallback((tpl) => {
    if (!searchQuery) return true;
    const currentTitle = getConveyorTitle(tpl);
    const q = searchQuery.toLowerCase();
    return (
      currentTitle.toLowerCase().includes(q) ||
      (tpl.title && tpl.title.toLowerCase().includes(q)) ||
      (tpl.titleEn && tpl.titleEn.toLowerCase().includes(q)) ||
      (tpl.titleUa && tpl.titleUa.toLowerCase().includes(q)) ||
      (Array.isArray(tpl.items) && tpl.items.some((item) =>
        item?.targetCategory && (
          item.targetCategory.toLowerCase().includes(q) ||
          getRustCategoryLabel(item.targetCategory, lang).toLowerCase().includes(q)
        )
      ))
    );
  }, [searchQuery, getConveyorTitle, lang]);

  const filteredSharedConveyors = useMemo(() => {
    const filtered = sharedCatalog.templates.filter((c) => {
      if (!matchesSearchQuery(c)) return false;

      if (activeCategory === 'popular') {
        return (Number(sharedCopyCounts[c.id]) || 0) > 0;
      }

      const categoryExists = sharedCategories.some((cat) => cat.id === c.categoryId);
      const isUncategorizedOrphan = !categoryExists && !SYSTEM_CAT_IDS.has(c.categoryId);

      return (
        activeCategory === 'all' ||
        (activeCategory === 'uncategorized' && (!c.categoryId || c.categoryId === 'uncategorized' || c.categoryId === 'all' || isUncategorizedOrphan)) ||
        c.categoryId === activeCategory
      );
    });

    return [...filtered].sort((a, b) => {
      const aOfficial = a.isOfficial ? 1 : 0;
      const bOfficial = b.isOfficial ? 1 : 0;
      if (aOfficial !== bOfficial) return bOfficial - aOfficial;
      if (activeCategory === 'popular') {
        const diff = (Number(sharedCopyCounts[b.id]) || 0) - (Number(sharedCopyCounts[a.id]) || 0);
        if (diff !== 0) return diff;
      }
      return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    });
  }, [sharedCatalog.templates, sharedCategories, sharedCopyCounts, activeCategory, matchesSearchQuery]);

  const filteredPersonalConveyors = useMemo(() => {
    const filtered = conveyors.filter((c) => {
      if (!matchesSearchQuery(c)) return false;

      if (activeCategory === 'popular') {
        return (Number(c.copyCount) || 0) > 0;
      }

      const categoryExists = customCategories.some((cat) => cat.id === c.categoryId);
      const isUncategorizedOrphan = !categoryExists && !SYSTEM_CAT_IDS.has(c.categoryId);

      return (
        activeCategory === 'all' ||
        (activeCategory === 'favorites' && c.isFavorite) ||
        (activeCategory === 'uncategorized' && (!c.categoryId || c.categoryId === 'uncategorized' || c.categoryId === 'all' || isUncategorizedOrphan)) ||
        c.categoryId === activeCategory
      );
    });

    if (activeCategory === 'popular') {
      return [...filtered].sort((a, b) => (Number(b.copyCount) || 0) - (Number(a.copyCount) || 0));
    }
    return [...filtered].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  }, [conveyors, customCategories, activeCategory, matchesSearchQuery]);

  const openCreateModal = () => {
    const isValidCustomCategory = customCategories.some((c) => c.id === activeCategory);
    setSelectedConveyor({
      categoryId: isValidCustomCategory ? activeCategory : 'uncategorized'
    });
    setIsEditing(true);
  };

  const editorCategories = useMemo(() => {
    const list = [
      { id: 'uncategorized', label: t('convCatUncategorized') },
      ...customCategories.map((cat) => ({ ...cat, label: getCategoryLabel(cat) }))
    ];
    const selCatId = selectedConveyor?.categoryId;
    if (
      selCatId &&
      selCatId !== 'uncategorized' &&
      !SYSTEM_CAT_IDS.has(selCatId) &&
      !customCategories.some((c) => c.id === selCatId)
    ) {
      const catMeta =
        sharedCatalog.categories.find((c) => c.id === selCatId) ||
        defaultCategoryById.get(selCatId);
      if (catMeta) {
        list.push({ ...catMeta, label: getCategoryLabel(catMeta) });
      }
    }
    return list;
  }, [t, customCategories, selectedConveyor?.categoryId, sharedCatalog.categories, getCategoryLabel]);

  const renderTemplateItemsGrid = (tpl) => (
    <div className="grid grid-cols-10 gap-1 sm:gap-1.5 w-full max-w-[560px]">
      {Array.isArray(tpl.items) && tpl.items.length > 0 ? (
        tpl.items.map((item, i) => {
          const limitParts = [];
          const bufVal = Number(item?.buffer ?? item?.BufferAmount ?? item?.Buffer) || 0;
          const minVal = Number(item?.min ?? item?.MinAmountInInput ?? item?.Min) || 0;
          const maxVal = Number(item?.max ?? item?.MaxAmountInOutput ?? item?.Max) || 0;
          if (bufVal > 0) limitParts.push(`Buf: ${bufVal}`);
          if (minVal > 0) limitParts.push(`Min: ${minVal}`);
          if (maxVal > 0) limitParts.push(`Max: ${maxVal}`);
          const limitSuffix = limitParts.length > 0 ? ` (${limitParts.join(', ')})` : '';
          const hasLimits = bufVal > 0 || minVal > 0 || maxVal > 0;

          if (item && item.targetCategory) {
            const catLabel = getRustCategoryLabel(item.targetCategory, lang);
            return (
              <div
                key={`cat-${item.targetCategory}-${i}`}
                className="relative w-full aspect-square rounded-md border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 flex items-center justify-center p-1 hover:border-orange-400 dark:hover:border-orange-500 transition-colors"
                title={`${t('conv_category_badge', 'Категория')}: ${catLabel}${limitSuffix}`}
              >
                <RustCategoryIcon categoryKey={item.targetCategory} size="w-6 h-6" alt={catLabel} />
                {hasLimits && (
                  <span
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-orange-500 ring-2 ring-white dark:ring-slate-900 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          }
          const dbItem = item ? itemsByShortname.get(item.itemShortname) : null;
          if (!dbItem) return null;
          return (
            <div
              key={i}
              className="relative w-full aspect-square rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-center p-0.5 hover:border-orange-400 dark:hover:border-orange-500 transition-colors"
              title={`${(lang === 'en' ? dbItem.nameEn : dbItem.nameRu) || dbItem.shortname}${limitSuffix}`}
            >
              <img
                loading="lazy"
                src={dbItem.imageUrl || ''}
                alt=""
                className="max-w-full max-h-full object-contain drop-shadow-sm"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
              {hasLimits && (
                <span
                  className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-orange-500 ring-2 ring-white dark:ring-slate-900 pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })
      ) : (
        <div className="text-sm text-slate-400 italic py-2">{t('convEmpty')}</div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 animate-main-fade-in h-full flex flex-col relative">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="group p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-orange-400/60 dark:hover:border-orange-500/50 shadow-xs hover:shadow-sm active:scale-95 transition-[background-color,border-color,box-shadow,transform] cursor-pointer"
          title={t('back', 'Назад')}
        >
          <ArrowLeft className="w-6 h-6 text-slate-700 dark:text-slate-300 group-hover:text-orange-500 dark:group-hover:text-orange-400 group-hover:-translate-x-1 transition-[color,transform] duration-200" />
        </button>
        <div className="flex items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('convTemplates')}
          </h1>
          <InfoTooltip text={t('convJsonHint')} position="bottom" />
        </div>
        <div className="ml-auto flex items-center gap-6">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                if (activeViewTab === 'shared') {
                  handleRefreshSharedCatalog();
                } else {
                  setIsRestoreModalOpen(true);
                }
              }}
              disabled={activeViewTab === 'shared' && isRefreshingCatalog}
              title={
                activeViewTab === 'shared'
                  ? t('conv_refresh_catalog', 'Обновить общий каталог')
                  : t('conveyors_restore_title', 'Восстановить стандартные шаблоны')
              }
              className="flex items-center justify-center p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-orange-500 dark:hover:text-orange-500 rounded-lg transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-5 h-5 ${activeViewTab === 'shared' && isRefreshingCatalog ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setIsCatManagerOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-sm cursor-pointer"
            >
              <Settings className="w-4 h-4" /> {t('convCatSettings')}
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-md shadow-orange-500/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t('convCreateTemplate')}
            </button>
          </div>

          <div className="w-px h-8 bg-slate-200 dark:bg-slate-800"></div>

          <div className="flex gap-2.5 items-center">
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              title={t('convImport', 'Импорт по коду')}
              className="flex items-center justify-center p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-green-500 dark:hover:text-green-500 rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <DownloadCloud className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleShareTemplates}
              title={t('convShare', 'Поделиться шаблонами')}
              className="flex items-center justify-center p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-blue-500 dark:hover:text-blue-500 rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>

            {/* Cloud Sync Status */}
            {!isAccountLoggedIn ? (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                title={t('conv_sync_login_tooltip', 'Войти в аккаунт для синхронизации шаблонов с сайтом (необязательно)')}
                className="flex items-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-orange-500 dark:hover:text-orange-400 hover:border-orange-400/50 rounded-lg transition-colors shadow-sm text-xs font-medium cursor-pointer"
              >
                <CloudOff className="w-4 h-4" />
                <span className="hidden xl:inline">{t('conv_sync_cloud_btn', 'Облако')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={syncNow}
                title={
                  `${accountUser?.displayName || accountUser?.username || ''}` +
                  (lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '') +
                  ` — ${t('conv_sync_now', 'Синхронизировать сейчас')}`
                }
                className={`flex items-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-900 border rounded-lg transition-colors shadow-sm text-xs font-medium disabled:opacity-60 cursor-pointer ${
                  syncStatus === 'error' || syncStatus === 'conflict'
                    ? 'border-amber-400/70 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                    : syncStatus === 'synced'
                      ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-400/60 hover:text-orange-500'
                }`}
              >
                {syncStatus === 'syncing' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                ) : syncStatus === 'error' || syncStatus === 'conflict' ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                <span className="hidden xl:inline">
                  {syncStatus === 'syncing'
                    ? t('conv_sync_status_syncing', 'Синхронизация...')
                    : syncStatus === 'conflict'
                      ? t('conv_sync_status_conflict', 'Выбрать')
                      : syncStatus === 'error'
                        ? t('conv_sync_retry', 'Повторить')
                        : t('conv_sync_btn_short', 'Синхр.')}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex gap-6 flex-1 min-h-[70vh] items-start">
        {/* Categories Sidebar */}
        <div className="w-60 sticky top-20 max-h-[calc(100vh-6rem)] bg-white dark:bg-slate-900 rounded-2xl p-3 shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col gap-3 flex-shrink-0">
          {/* Compact View Tabs (Общие / Личные) */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
            {CONVEYOR_VIEW_TABS.map((tab) => {
              const Icon = tab.id === 'shared' ? Globe : User;
              const isActive = activeViewTab === tab.id;
              const label = t(tab.labelKey, tab.fallbackRu || (tab.id === 'shared' ? 'Общие' : 'Личные'));
              const count = tab.id === 'shared' ? sharedCatalog.templates.length : conveyors.length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchViewTab(tab.id)}
                  title={
                    tab.id === 'shared'
                      ? t(
                          'conv_view_tabs_tooltip',
                          'Общие — стандартный облачный каталог. Нажмите «Добавить» на нужных шаблонах, чтобы перенести их в Личные, или создайте свои.'
                        )
                      : label
                  }
                  className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer min-w-0 ${
                    isActive
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                  <span
                    className={`px-1 py-0.5 rounded text-[10px] font-bold leading-none shrink-0 ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <input
            type="text"
            className="w-full px-4 py-2 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 transition-colors"
            placeholder={t('convSearch')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          <div className="flex flex-col flex-1 min-h-0">
            <h2 className="font-semibold text-slate-700 dark:text-slate-300 mb-2 px-2 flex items-center justify-between">
              {t('convCategories')}
            </h2>
            <div className="flex-1 overflow-y-auto pr-2 space-y-0.5 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
              {SYSTEM_CATEGORIES.filter((cat) => activeViewTab !== 'shared' || cat.id !== 'favorites').map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center justify-between cursor-pointer ${
                    activeCategory === cat.id
                      ? 'bg-orange-500/10 text-orange-600 dark:text-orange-500'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}

              <div className="h-px bg-slate-200 dark:bg-slate-800 my-2 mx-2 flex-shrink-0" />

              {sidebarCategories.map((cat) => {
                const rustCatKey = mapSidebarCategoryToRustKey(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`w-full text-left px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                      activeCategory === cat.id
                        ? 'bg-orange-500/10 text-orange-600 dark:text-orange-500'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {rustCatKey && <RustCategoryIcon categoryKey={rustCatKey} size="w-4 h-4" />}
                    <span className="truncate">{getCategoryLabel(cat)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Templates Grid */}
        <div className="flex-1 bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto pr-2">
            {isLoadingInitial ? (
              <ConveyorsSkeleton statusText={t('loading_data', 'Загрузка данных...')} />
            ) : activeViewTab === 'shared' ? (
              filteredSharedConveyors.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 dark:text-slate-500">
                  <p className="text-lg font-medium text-slate-600 dark:text-slate-400">{t('convNoTemplates')}</p>
                </div>
              ) : (
                <div className="flex flex-col gap-4 pb-6">
                  {filteredSharedConveyors.map((tpl) => {
                    const isLiked = personalCatalogIdSet.has(String(tpl.id));
                    const copyCount = Number(sharedCopyCounts[tpl.id]) || 0;
                    return (
                      <div
                        key={tpl.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-[border-color,box-shadow] group flex flex-col sm:flex-row gap-3 bg-white dark:bg-slate-900/50"
                      >
                        {/* Left section: Title & Official Blue Checkmark */}
                        <div className="flex-1 flex flex-col min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-3">
                            <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 truncate">
                              {getConveyorTitle(tpl)}
                            </h3>
                            {tpl.isOfficial && (
                              <span
                                title={t('conv_official_dev_tooltip', 'Стандартный шаблон от разработчика (закреплён в рекомендациях)')}
                                className="inline-flex items-center flex-shrink-0 cursor-default"
                              >
                                <BadgeCheck className="w-5 h-5 text-white dark:text-slate-950 fill-sky-500" />
                              </span>
                            )}
                          </div>

                          {renderTemplateItemsGrid(tpl)}
                        </div>

                        {/* Right section: Count & Shared Actions */}
                        <div className="flex flex-col sm:w-36 flex-shrink-0 gap-2 border-t sm:border-t-0 sm:border-l border-slate-100 dark:border-slate-800 pt-3 sm:pt-0 sm:pl-3">
                          <div className="flex items-center justify-between gap-3 sm:mb-auto">
                            {copyCount > 0 && (
                              <div className="px-2 py-0.5 rounded-full text-xs font-bold text-orange-600 bg-orange-100 dark:text-orange-500 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 flex-shrink-0">
                                🔥 {copyCount}
                              </div>
                            )}
                            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                              {(tpl.items || []).length}/30
                            </span>
                          </div>

                          <div className="flex flex-col gap-2 mt-auto">
                            <button
                              type="button"
                              className={`w-full flex justify-center items-center gap-2 py-2 px-3 rounded-lg font-medium transition-colors text-sm cursor-pointer ${
                                copiedId === tpl.id
                                  ? 'bg-green-500 text-white shadow-md shadow-green-500/20'
                                  : 'bg-orange-500 text-white hover:bg-orange-600 shadow-md shadow-orange-500/20'
                              }`}
                              onClick={() => handleCopyShared(tpl)}
                            >
                              {copiedId === tpl.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                              {copiedId === tpl.id ? t('convCopied') : t('convCopy')}
                            </button>
                            <button
                              type="button"
                              className="w-full py-2 px-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
                              onClick={() => handleEditSharedTemplate(tpl)}
                            >
                              {t('convEdit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePersonal(tpl)}
                              title={
                                isLiked
                                  ? t('conv_remove_from_personal', 'Убрать из личных')
                                  : t('conv_add_to_personal', 'Добавить в личные')
                              }
                              className={`w-full flex justify-center items-center gap-1.5 py-2 px-3 rounded-lg font-medium transition-colors text-sm border cursor-pointer ${
                                isLiked
                                  ? 'bg-red-500/10 hover:bg-red-500 text-red-600 dark:text-red-400 hover:text-white border-red-500/30 hover:border-red-500'
                                  : 'bg-emerald-500/10 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-white border-emerald-500/30 hover:border-emerald-500'
                              }`}
                            >
                              {isLiked ? <Minus className="w-4 h-4 shrink-0" /> : <Plus className="w-4 h-4 shrink-0" />}
                              <span>{isLiked ? t('conv_remove_short', 'Убрать') : t('conv_add_short', 'Добавить')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : conveyors.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12 gap-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-emerald-500">
                  <Bookmark className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                    {t('conv_personal_empty_title', 'В «Личных» пока пусто')}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t(
                      'conv_personal_empty_desc',
                      'Нажмите «Добавить» на нужных шаблонах во вкладке «Общие» или создайте собственный шаблон.'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchViewTab('shared')}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-medium hover:border-orange-400 hover:text-orange-500 transition-colors cursor-pointer"
                  >
                    <Globe className="w-4 h-4" />
                    <span>{t('conv_go_to_shared', 'Перейти в «Общие»')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-md shadow-orange-500/20 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('convCreateTemplate')}</span>
                  </button>
                </div>
              </div>
            ) : filteredPersonalConveyors.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 dark:text-slate-500">
                <p className="text-lg font-medium text-slate-600 dark:text-slate-400">{t('convNoTemplates')}</p>
              </div>
            ) : (
              <DragDropContext
                onDragEnd={(result) => {
                  if (!result.destination) return;
                  handleReorderTemplates(result.source.index, result.destination.index);
                }}
              >
                <Droppable droppableId="templates">
                  {(provided) => (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className="flex flex-col gap-4 pb-6"
                    >
                      {filteredPersonalConveyors.map((tpl, idx) => (
                        <Draggable
                          key={tpl.id}
                          draggableId={tpl.id}
                          index={idx}
                          isDragDisabled={activeCategory === 'popular' || Boolean(searchQuery.trim())}
                        >
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              className={`p-3 rounded-xl border transition-[border-color,box-shadow,transform] group flex flex-col sm:flex-row gap-3 bg-white dark:bg-slate-900/50 ${
                                snapshot.isDragging ? 'border-orange-500 shadow-xl scale-[1.02] z-50 relative' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                              style={provided.draggableProps.style}
                            >
                              {/* Left section: Title & Icons */}
                              <div className="flex-1 flex flex-col min-w-0">
                                <div className="flex items-center gap-2 mb-3">
                                  <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 truncate">
                                    {getConveyorTitle(tpl)}
                                  </h3>
                                  {tpl.isFavorite && <Star className="w-5 h-5 text-orange-500 fill-orange-500 flex-shrink-0" />}
                                </div>

                                {renderTemplateItemsGrid(tpl)}
                              </div>

                              {/* Right section: Count & Actions */}
                              <div className="flex flex-col sm:w-36 flex-shrink-0 gap-2 border-t sm:border-t-0 sm:border-l border-slate-100 dark:border-slate-800 pt-3 sm:pt-0 sm:pl-3">
                                <div className="flex items-center justify-between gap-3 sm:mb-auto">
                                  {tpl.copyCount > 0 && (
                                    <div className="px-2 py-0.5 rounded-full text-xs font-bold text-orange-600 bg-orange-100 dark:text-orange-500 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 flex-shrink-0">
                                      🔥 {tpl.copyCount}
                                    </div>
                                  )}
                                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                                    {(tpl.items || []).length}/30
                                  </span>
                                </div>

                                <div className="flex flex-col gap-2 mt-auto">
                                  <button
                                    type="button"
                                    className={`w-full flex justify-center items-center gap-2 py-2 px-3 rounded-lg font-medium transition-colors text-sm cursor-pointer ${
                                      copiedId === tpl.id
                                        ? 'bg-green-500 text-white shadow-md shadow-green-500/20'
                                        : 'bg-orange-500 text-white hover:bg-orange-600 shadow-md shadow-orange-500/20'
                                    }`}
                                    onClick={() => handleCopyPersonal(tpl)}
                                  >
                                    {copiedId === tpl.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                    {copiedId === tpl.id ? t('convCopied') : t('convCopy')}
                                  </button>
                                  <button
                                    type="button"
                                    className="w-full py-2 px-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
                                    onClick={() => { setSelectedConveyor(tpl); setIsEditing(true); }}
                                  >
                                    {t('convEdit')}
                                  </button>
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      className="flex-1 py-2 flex justify-center items-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors text-slate-400 hover:text-orange-500 cursor-pointer"
                                      onClick={() => handleToggleFavorite(tpl)}
                                      title={tpl.isFavorite ? t('convRemoveFav') : t('convAddFav')}
                                    >
                                      <Star className={`w-4 h-4 ${tpl.isFavorite ? 'fill-orange-500 text-orange-500' : ''}`} />
                                    </button>
                                    <button
                                      type="button"
                                      className="flex-1 py-2 flex justify-center items-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg hover:bg-red-50 dark:hover:bg-slate-700 transition-colors text-slate-400 hover:text-red-500 cursor-pointer"
                                      onClick={() => handleDeleteConveyor(tpl.id)}
                                      title={t('convDeleteBtn')}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </DragDropContext>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl shrink-0">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-sm text-slate-500">{t('convSuggestText')}</p>
              <button
                type="button"
                onClick={handleSuggestCorrection}
                className="px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-600 dark:text-slate-400 font-medium hover:bg-white dark:hover:bg-slate-800 transition-colors shadow-sm cursor-pointer"
              >
                {t('suggest_correction')}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed border-t border-slate-200/70 dark:border-slate-800/70 pt-2.5">
              {t('conv_telemetry_notice')}
            </p>
          </div>
        </div>
      </div>

      {/* Category Manager Modal */}
      {isCatManagerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 animate-in fade-in duration-200" onClick={() => setIsCatManagerOpen(false)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white text-lg">{t('convCatSettingsTitle')}</h3>
                <InfoTooltip text={t('convCatSafeDelete')} position="bottom" size="xs" maxWidthClass="max-w-[220px]" />
              </div>
              <button
                type="button"
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                onClick={() => setIsCatManagerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <DragDropContext
              onDragEnd={(result) => {
                if (!result.destination) return;
                const newCats = Array.from(customCategories);
                const [removed] = newCats.splice(result.source.index, 1);
                newCats.splice(result.destination.index, 0, removed);
                saveCategories(newCats);
              }}
            >
              <Droppable droppableId="categories">
                {(provided) => (
                  <div
                    {...provided.droppableProps}
                    ref={(el) => {
                      provided.innerRef(el);
                      catListRef.current = el;
                    }}
                    className="p-6 overflow-y-auto max-h-[50vh] space-y-2 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700"
                  >
                    {customCategories.length === 0 && (
                      <p className="text-center text-slate-500 py-4">{t('convNoCustCats')}</p>
                    )}
                    {customCategories.map((cat, idx) => (
                      <Draggable key={cat.id} draggableId={cat.id} index={idx}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            className={`flex items-center gap-3 p-2 rounded-lg border transition-[border-color,background-color,box-shadow,transform] duration-300 ${highlightedCatId === cat.id ? 'border-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.5)] bg-orange-50 dark:bg-orange-900/20' : (snapshot.isDragging ? 'border-orange-500 scale-[1.02] shadow-xl z-50 bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800')}`}
                            style={provided.draggableProps.style}
                          >
                            <div
                              className="p-1 cursor-grab opacity-50 hover:opacity-100"
                              {...provided.dragHandleProps}
                            >
                              <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor"><path d="M1 3h10v2H1V3zm0 4h10v2H1V7zm0 4h10v2H1v-2z" /></svg>
                            </div>
                            <input
                              type="text"
                              className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500"
                              value={getCategoryLabel(cat)}
                              onChange={(e) => {
                                const newCats = [...customCategories];
                                const { labelUa: _u, labelEn: _e, ...rest } = newCats[idx];
                                newCats[idx] = { ...rest, label: e.target.value, isCustomLabel: true };
                                saveCategories(newCats);
                              }}
                            />
                            <button
                              type="button"
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer"
                              title={t('convDeleteCat')}
                              onClick={() => {
                                const newCats = customCategories.filter((c) => c.id !== cat.id);
                                if (activeCategory === cat.id) setActiveCategory('all');

                                const updatedConveyors = [...conveyors];
                                let modified = false;
                                updatedConveyors.forEach((c) => {
                                  if (c.categoryId === cat.id) {
                                    c.categoryId = 'uncategorized';
                                    modified = true;
                                  }
                                });
                                if (modified) {
                                  setConveyors(updatedConveyors);
                                  setConfigKey('conveyorTemplates', updatedConveyors);
                                }
                                saveCategories(newCats, modified ? updatedConveyors : conveyors);
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>

            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
              <button
                type="button"
                className="flex items-center gap-2 px-3 py-1.5 border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-sm font-medium hover:border-orange-500 hover:text-orange-500 transition-colors cursor-pointer"
                onClick={() => {
                  const newId = 'cat_' + Date.now();
                  saveCategories([...customCategories, { id: newId, label: t('convNewCategory') }]);
                  setHighlightedCatId(newId);
                  setTimeout(() => {
                    if (catListRef.current) {
                      catListRef.current.scrollTo({ top: catListRef.current.scrollHeight, behavior: 'smooth' });
                    }
                  }, 50);
                  setTimeout(() => setHighlightedCatId(null), 3000);
                }}
              >
                <PlusCircle size={16} /> {t('convAddCategory')}
              </button>
              <button
                type="button"
                className="px-5 py-2 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-md shadow-orange-500/20 cursor-pointer"
                onClick={() => setIsCatManagerOpen(false)}
              >
                {t('convDone')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isEditing && (
        <ConveyorEditorModal
          t={t}
          lang={lang}
          initialData={selectedConveyor}
          categories={editorCategories}
          onClose={() => setIsEditing(false)}
          onSave={handleSaveConveyor}
        />
      )}

      {/* Restore Defaults Modal */}
      {isRestoreModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 animate-in fade-in duration-200" onClick={() => setIsRestoreModalOpen(false)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800 p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg mb-2">{t('convRestoreTitle')}</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
              {t('convRestoreDesc')}
            </p>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                className="w-full py-2 px-4 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-sm cursor-pointer"
                onClick={() => {
                  const catalogTpls = sharedCatalog.templates || defaultConveyors;
                  const catalogCats = sharedCatalog.categories || defaultCategories;

                  const current = [...conveyors];
                  const missing = catalogTpls
                    .filter((def) => !current.some((c) => (c.sourceCatalogId || c.id) === def.id))
                    .map((def, i) => ({
                      ...def,
                      sourceCatalogId: def.id,
                      items: Array.isArray(def.items) ? def.items.map((it) => ({ ...it })) : [],
                      isFavorite: false,
                      sortOrder: current.length + i,
                      copyCount: 0
                    }));
                  const updated = [...current, ...missing];
                  setConveyors(updated);
                  setConfigKey('conveyorTemplates', updated);

                  const currentCats = [...customCategories];
                  const missingCats = catalogCats
                    .filter((def) => !currentCats.some((c) => c.id === def.id))
                    .map(({ isCustomLabel: _cl, ...rest }) => ({ ...rest }));
                  const updatedCats = [...currentCats, ...missingCats];
                  setCustomCategories(updatedCats);
                  setConfigKey('conveyorCategories', updatedCats);
                  scheduleCloudPush(updated, updatedCats);

                  setIsRestoreModalOpen(false);
                }}
              >
                {t('convRestoreMerge')}
              </button>
              <button
                type="button"
                className="w-full py-2 px-4 bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-500 rounded-lg font-medium hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors cursor-pointer"
                onClick={() => {
                  const catalogTpls = (sharedCatalog.templates || defaultConveyors).map((def, i) => ({
                    ...def,
                    sourceCatalogId: def.id,
                    items: Array.isArray(def.items) ? def.items.map((it) => ({ ...it })) : [],
                    isFavorite: false,
                    sortOrder: i,
                    copyCount: 0
                  }));
                  const catalogCats = (sharedCatalog.categories || defaultCategories).map(({ isCustomLabel: _cl, ...rest }) => ({ ...rest }));
                  setConveyors(catalogTpls);
                  setConfigKey('conveyorTemplates', catalogTpls);
                  setCustomCategories(catalogCats);
                  setConfigKey('conveyorCategories', catalogCats);
                  scheduleCloudPush(catalogTpls, catalogCats);
                  setIsRestoreModalOpen(false);
                }}
              >
                {t('convRestoreReplace')}
              </button>
              <button
                type="button"
                className="w-full py-2 px-4 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors mt-2 cursor-pointer"
                onClick={() => setIsRestoreModalOpen(false)}
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {isShareModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 animate-in fade-in duration-200" onClick={() => setIsShareModalOpen(false)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800 p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg mb-2">{t('convShareTitle', 'Ваш код для обмена')}</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-4">
              {t('convShareDesc', 'Передайте этот код другому пользователю, чтобы он мог загрузить ваши шаблоны и категории.')}
            </p>
            <div className="flex items-center justify-center py-4 bg-slate-100 dark:bg-slate-950 rounded-lg mb-4 text-3xl font-mono tracking-widest text-orange-500 font-bold border border-slate-200 dark:border-slate-800">
              {shareCode}
            </div>
            <button
              type="button"
              className="w-full py-2 px-4 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-sm cursor-pointer"
              onClick={() => {
                navigator.clipboard.writeText(shareCode);
                addNotification(t('convCopied', 'Скопировано!'), 'success');
              }}
            >
              {t('convCopy', 'Скопировать')}
            </button>
            <button
              type="button"
              className="w-full py-2 px-4 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors mt-2 cursor-pointer"
              onClick={() => setIsShareModalOpen(false)}
            >
              {t('cancel', 'Закрыть')}
            </button>
          </div>
        </div>
      )}

      {/* Import Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 animate-in fade-in duration-200" onClick={() => setIsImportModalOpen(false)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800 p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg mb-2">{t('convImportTitle', 'Импорт шаблонов')}</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-4">
              {t('convImportDesc', 'Введите 6-значный код, чтобы загрузить чужие шаблоны. Вы можете объединить их со своими или полностью заменить.')}
            </p>
            <input
              type="text"
              maxLength={16}
              className="w-full text-center text-2xl font-mono tracking-widest py-3 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 transition-colors mb-2"
              placeholder="12QWqw"
              value={importCode}
              onChange={(e) => setImportCode(e.target.value.trim())}
            />
            {importError && (
              <p className="text-red-500 text-xs mb-4 text-center">{importError}</p>
            )}
            <div className="flex flex-col gap-2 mt-2">
              <button
                type="button"
                className="w-full py-2 px-4 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                onClick={() => handleImportTemplates('merge')}
                disabled={importCode.trim().length < 4}
              >
                {t('convRestoreMerge', 'Объединить (добавить к моим)')}
              </button>
              <button
                type="button"
                className="w-full py-2 px-4 bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-500 rounded-lg font-medium hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors disabled:opacity-50 cursor-pointer"
                onClick={() => handleImportTemplates('replace')}
                disabled={importCode.trim().length < 4}
              >
                {t('convRestoreReplace', 'Полностью заменить')}
              </button>
              <button
                type="button"
                className="w-full py-2 px-4 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors mt-1 cursor-pointer"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportError('');
                }}
              >
                {t('cancel', 'Отмена')}
              </button>
            </div>
          </div>
        </div>
      )}
      <SupportTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
      />
    </div>
  );
}
