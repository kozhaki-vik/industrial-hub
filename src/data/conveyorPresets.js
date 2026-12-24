import {
  CONVEYOR_CATALOG_UPDATED_AT,
  CONVEYOR_CATALOG_VERSION,
  defaultCategories,
  defaultConveyors,
} from './defaultConveyors.js';

export const CONVEYOR_CATALOG_URL =
  'https://industrial-hub.duckdns.org/api/conveyors/catalog';

export const CONVEYOR_VIEW_TABS = [
  {
    id: 'shared',
    labelKey: 'conv_tab_shared',
    fallbackRu: 'Общие',
    fallbackUa: 'Загальні',
    fallbackEn: 'Shared',
  },
  {
    id: 'personal',
    labelKey: 'conv_tab_personal',
    fallbackRu: 'Личные',
    fallbackUa: 'Особисті',
    fallbackEn: 'Personal',
  },
];

const LEGACY_CATEGORY_ID_MAP = {
  cat_1798062967130: 'tools',
};

const OFFICIAL_TEMPLATE_IDS = new Set(defaultConveyors.map((tpl) => String(tpl.id)));

function mapCategoryId(id) {
  if (typeof id !== 'string') return 'misc_category';
  const trimmed = id.trim();
  if (!trimmed) return 'misc_category';
  return LEGACY_CATEGORY_ID_MAP[trimmed] || trimmed;
}

function sanitizeCategory(cat) {
  if (!cat || typeof cat !== 'object' || Array.isArray(cat)) return null;
  const id = mapCategoryId(cat.id);
  const label = typeof cat.label === 'string' ? cat.label.trim() : '';
  if (!id || !label) return null;
  const out = { id, label };
  if (typeof cat.labelUa === 'string' && cat.labelUa.trim()) {
    out.labelUa = cat.labelUa.trim();
  }
  if (typeof cat.labelEn === 'string' && cat.labelEn.trim()) {
    out.labelEn = cat.labelEn.trim();
  }
  return out;
}

function sanitizeItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const itemShortname =
    typeof item.itemShortname === 'string' && item.itemShortname.trim()
      ? item.itemShortname.trim()
      : null;
  const targetCategory =
    typeof item.targetCategory === 'string' && item.targetCategory.trim()
      ? item.targetCategory.trim()
      : null;
  if (!itemShortname && !targetCategory) return null;

  const out = {};
  if (itemShortname) out.itemShortname = itemShortname;
  if (targetCategory) out.targetCategory = targetCategory;
  if (item.targetCategoryId !== undefined && item.targetCategoryId !== null && Number.isFinite(Number(item.targetCategoryId))) {
    out.targetCategoryId = Number(item.targetCategoryId);
  }
  out.min = Number.isFinite(Number(item.min)) ? Number(item.min) : 0;
  out.max = Number.isFinite(Number(item.max)) ? Number(item.max) : 0;
  out.buffer = Number.isFinite(Number(item.buffer)) ? Number(item.buffer) : 0;
  return out;
}

function sanitizeTemplate(tpl, idx) {
  if (!tpl || typeof tpl !== 'object' || Array.isArray(tpl)) return null;
  const id = typeof tpl.id === 'string' && tpl.id.trim() ? tpl.id.trim() : '';
  const title = typeof tpl.title === 'string' && tpl.title.trim() ? tpl.title.trim() : '';
  const items = Array.isArray(tpl.items)
    ? tpl.items.map(sanitizeItem).filter(Boolean)
    : [];
  if (!id || !title || items.length === 0) return null;

  // Strip obsolete presetGroup and reset per-user stats for shared catalog items
  const { presetGroup: _ignored, ...rest } = tpl;
  const isOfficial = Boolean(tpl.isOfficial || OFFICIAL_TEMPLATE_IDS.has(id));
  const authorType =
    typeof tpl.authorType === 'string' && tpl.authorType.trim()
      ? tpl.authorType.trim()
      : (isOfficial ? 'developer' : 'community');
  const out = {
    ...rest,
    id,
    title,
    categoryId: mapCategoryId(tpl.categoryId),
    items,
    isOfficial,
    authorType,
    isFavorite: false,
    copyCount: 0,
    sortOrder: Number.isFinite(Number(tpl.sortOrder)) ? Number(tpl.sortOrder) : idx,
  };
  if (typeof tpl.titleUa === 'string' && tpl.titleUa.trim()) {
    out.titleUa = tpl.titleUa.trim();
  }
  if (typeof tpl.titleEn === 'string' && tpl.titleEn.trim()) {
    out.titleEn = tpl.titleEn.trim();
  }
  return out;
}

export function normalizeCatalogPayload(payload) {
  const fallback = {
    version: CONVEYOR_CATALOG_VERSION,
    updatedAt: CONVEYOR_CATALOG_UPDATED_AT,
    categories: defaultCategories.map((c) => ({ ...c })),
    templates: defaultConveyors.map((t, i) => ({
      ...t,
      categoryId: mapCategoryId(t.categoryId),
      isOfficial: true,
      authorType: t.authorType || 'developer',
      isFavorite: false,
      copyCount: 0,
      sortOrder: Number.isFinite(Number(t.sortOrder)) ? Number(t.sortOrder) : i,
      items: Array.isArray(t.items) ? t.items.map((item) => ({ ...item })) : [],
    })),
  };

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return fallback;
  }

  const rawCategories = Array.isArray(payload.categories) ? payload.categories : [];
  const rawTemplates = Array.isArray(payload.templates) ? payload.templates : [];

  const dedupedCats = [];
  const seenCatIds = new Set();
  for (const rawCat of rawCategories) {
    const clean = sanitizeCategory(rawCat);
    if (clean && !seenCatIds.has(clean.id)) {
      seenCatIds.add(clean.id);
      dedupedCats.push(clean);
    }
  }

  const cleanTemplates = rawTemplates
    .map((tpl, idx) => sanitizeTemplate(tpl, idx))
    .filter(Boolean);

  if (cleanTemplates.length === 0) {
    return fallback;
  }

  const finalCategories = dedupedCats.length > 0 ? dedupedCats : fallback.categories;

  return {
    version:
      typeof payload.version === 'string' && payload.version.trim()
        ? payload.version.trim()
        : CONVEYOR_CATALOG_VERSION,
    updatedAt:
      typeof payload.updatedAt === 'string' && payload.updatedAt.trim()
        ? payload.updatedAt.trim()
        : CONVEYOR_CATALOG_UPDATED_AT,
    categories: finalCategories,
    templates: cleanTemplates,
  };
}

export async function fetchCloudConveyorCatalog({ timeoutMs = 8000, bypassCache = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = bypassCache ? `${CONVEYOR_CATALOG_URL}?t=${Date.now()}` : CONVEYOR_CATALOG_URL;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(bypassCache ? { cache: 'no-store' } : {}),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.success || !Array.isArray(data.templates) || data.templates.length === 0) {
      return null;
    }
    return normalizeCatalogPayload(data);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getLocalizedCategoryLabel(cat, lang = 'ru') {
  if (!cat) return '';
  const l = String(lang || 'ru').toLowerCase();
  if (l.startsWith('en') && cat.labelEn) return cat.labelEn;
  if ((l.startsWith('ua') || l.startsWith('uk')) && cat.labelUa) return cat.labelUa;
  return cat.label || '';
}
