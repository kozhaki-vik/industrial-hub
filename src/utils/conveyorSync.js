import { defaultConveyors, defaultCategories } from '../data/defaultConveyors.js';
import { LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID } from '../data/legacyDefaultConveyors.js';

const defaultConveyorsById = new Map(defaultConveyors.map((d) => [String(d.id), d]));
const defaultCategoryById = new Map(defaultCategories.map((c) => [String(c.id), c]));

function clampItemInt(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1000000, Math.floor(num));
}

/**
 * Canonical order-independent, limit-aware signature for a conveyor template's items.
 * Identical across server, desktop, and web.
 */
export function computeCanonicalItemsSignature(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const entries = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const targetCategory = typeof item.targetCategory === 'string'
      ? item.targetCategory.trim().toLowerCase()
      : '';
    const itemShortname = targetCategory
      ? ''
      : (typeof item.itemShortname === 'string' ? item.itemShortname.trim().toLowerCase() : '');
    if (!targetCategory && !itemShortname) continue;
    const key = targetCategory ? `cat:${targetCategory}` : `item:${itemShortname}`;
    const min = clampItemInt(item.min ?? item.MinAmountInInput ?? item.Min);
    const max = clampItemInt(item.max ?? item.MaxAmountInOutput ?? item.Max);
    const buffer = clampItemInt(item.buffer ?? item.BufferAmount ?? item.Buffer);
    const bp = item.isBlueprint || item.IsBlueprint ? 1 : 0;
    entries.add(`${key}|${min}|${max}|${buffer}|${bp}`);
  }
  return Array.from(entries).sort().join(';');
}

const officialSigById = new Map(
  defaultConveyors.map((d) => [String(d.id), computeCanonicalItemsSignature(d.items)])
);

/**
 * Remove untouched developer-preinstalled templates (legacy 47 + current 90 without sourceCatalogId).
 * Preserves templates explicitly added from Shared (sourceCatalogId), user-created templates,
 * and preinstalled templates whose items were edited by the user.
 */
export function stripDeveloperPreinstalledTemplates(rawTemplates) {
  const list = Array.isArray(rawTemplates) ? rawTemplates : [];
  const kept = [];
  let removedCount = 0;

  for (const tpl of list) {
    if (!tpl || typeof tpl !== 'object') {
      removedCount++;
      continue;
    }
    if (tpl.sourceCatalogId) {
      kept.push(tpl);
      continue;
    }
    const id = String(tpl.id || '');
    const sig = computeCanonicalItemsSignature(tpl.items);

    if (id && officialSigById.has(id) && officialSigById.get(id) === sig) {
      removedCount++;
      continue;
    }
    if (id && Object.prototype.hasOwnProperty.call(LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID, id) && LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID[id] === sig) {
      removedCount++;
      continue;
    }
    kept.push(tpl);
  }

  return {
    templates: kept,
    removedCount,
    changed: removedCount > 0
  };
}

export function normalizeConveyorTemplates(rawTemplates) {
  const list = Array.isArray(rawTemplates) ? rawTemplates : [];
  return list.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const { presetGroup: _pg, ...rest } = c;
    const migratedCatId = rest.categoryId === 'cat_1798062967130' ? 'tools' : rest.categoryId;
    let next = migratedCatId !== rest.categoryId || Object.prototype.hasOwnProperty.call(c, 'presetGroup')
      ? { ...rest, categoryId: migratedCatId }
      : c;

    const def = defaultConveyorsById.get(String(next.sourceCatalogId || next.id));
    if (def && (!next.titleUa || next.titleEn === next.title || !next.titleEn)) {
      if (next.titleEn !== def.titleEn || next.titleUa !== def.titleUa) {
        next = {
          ...next,
          titleEn: next.titleEn && next.titleEn !== next.title ? next.titleEn : def.titleEn,
          titleUa: next.titleUa || def.titleUa
        };
      }
    }
    return next;
  });
}

export function normalizeConveyorCategories(rawCategories) {
  if (!Array.isArray(rawCategories)) {
    return defaultCategories.map((c) => ({ ...c }));
  }
  const seen = new Set();
  const normalized = [];
  for (const cat of rawCategories) {
    if (!cat || typeof cat !== 'object' || !cat.id) continue;
    const id = cat.id === 'cat_1798062967130' ? 'tools' : cat.id;
    if (seen.has(id)) continue;
    seen.add(id);
    if (id === 'tools' && cat.id === 'cat_1798062967130') {
      const defTools = defaultCategoryById.get('tools');
      normalized.push(defTools ? { ...defTools } : { ...cat, id: 'tools' });
    } else {
      normalized.push({ ...cat, id });
    }
  }
  return normalized;
}

function canonicalContentForCompare(tpl) {
  if (!tpl || typeof tpl !== 'object') return null;
  return {
    id: String(tpl.id || ''),
    sourceCatalogId: tpl.sourceCatalogId ? String(tpl.sourceCatalogId) : '',
    title: String(tpl.title || '').trim(),
    titleEn: String(tpl.titleEn || '').trim(),
    titleUa: String(tpl.titleUa || '').trim(),
    categoryId: String(tpl.categoryId || 'uncategorized'),
    itemsSig: computeCanonicalItemsSignature(tpl.items)
  };
}

function templateContentSignature(tpl) {
  if (!tpl || typeof tpl !== 'object') return '';
  return JSON.stringify({
    title: String(tpl.title || '').trim(),
    titleEn: String(tpl.titleEn || '').trim(),
    titleUa: String(tpl.titleUa || '').trim(),
    categoryId: String(tpl.categoryId || 'uncategorized'),
    itemsSig: computeCanonicalItemsSignature(tpl.items)
  });
}

function templateDedupeKey(tpl) {
  if (!tpl || typeof tpl !== 'object') return '';
  return `${String(tpl.title || '').trim().toLowerCase()}|${computeCanonicalItemsSignature(tpl.items)}`;
}

function extractCustomCategoriesForCompare(categories) {
  if (!Array.isArray(categories)) return [];
  const list = [];
  for (const cat of categories) {
    if (!cat || typeof cat !== 'object' || !cat.id) continue;
    const id = cat.id === 'cat_1798062967130' ? 'tools' : String(cat.id);
    const def = defaultCategoryById.get(id);
    const isRenamedDefault = def && (cat.isCustomLabel || (typeof cat.label === 'string' && cat.label !== def.label));
    if (!def || isRenamedDefault) {
      list.push({
        id,
        label: String(cat.label || '').trim(),
        isCustomLabel: Boolean(cat.isCustomLabel)
      });
    }
  }
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Semantic equality check that ignores transient fields (copyCount, isFavorite, sortOrder,
 * auto-migrated translations) and category ordering / untouched default categories.
 */
export function isConveyorDataEqual(localTemplates, localCategories, cloudTemplates, cloudCategories) {
  const normLocalT = normalizeConveyorTemplates(localTemplates)
    .map(canonicalContentForCompare)
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  const normCloudT = normalizeConveyorTemplates(cloudTemplates)
    .map(canonicalContentForCompare)
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));

  if (JSON.stringify(normLocalT) !== JSON.stringify(normCloudT)) {
    return false;
  }

  const localCustomCats = extractCustomCategoriesForCompare(localCategories);
  const cloudCustomCats = extractCustomCategoriesForCompare(cloudCategories);
  return JSON.stringify(localCustomCats) === JSON.stringify(cloudCustomCats);
}

export function hasMeaningfulConveyorData(templates) {
  return Array.isArray(templates) && templates.length > 0;
}

export function countCustomTemplates(templates) {
  if (!Array.isArray(templates)) return 0;
  return templates.filter((t) => t && !defaultConveyorsById.has(String(t.sourceCatalogId || t.id))).length;
}

export function mergeConveyorData(localTemplates, localCategories, cloudTemplates, cloudCategories) {
  const safeLocalCats = Array.isArray(localCategories) ? localCategories.map((c) => ({ ...c })) : [];
  const safeCloudCats = Array.isArray(cloudCategories) ? cloudCategories : [];

  const mergedCategories = [...safeLocalCats];
  const existingCatIds = new Set(mergedCategories.map((c) => c.id));
  for (const cCat of safeCloudCats) {
    if (!cCat || !cCat.id) continue;
    if (!existingCatIds.has(cCat.id)) {
      mergedCategories.push({ ...cCat });
      existingCatIds.add(cCat.id);
    } else {
      const idx = mergedCategories.findIndex((x) => x.id === cCat.id);
      if (idx >= 0 && !mergedCategories[idx].label && cCat.label) {
        mergedCategories[idx] = { ...mergedCategories[idx], label: cCat.label };
      }
    }
  }

  const safeLocalTpls = normalizeConveyorTemplates(localTemplates).map((t) => ({
    ...t,
    items: Array.isArray(t.items) ? t.items.map((i) => ({ ...i })) : []
  }));
  const safeCloudTpls = normalizeConveyorTemplates(cloudTemplates);

  const mergedTemplates = [...safeLocalTpls];
  const localIndexById = new Map(mergedTemplates.map((t, i) => [String(t.id), i]));
  const localDedupeKeys = new Set(mergedTemplates.map(templateDedupeKey).filter(Boolean));

  for (const cloudTpl of safeCloudTpls) {
    if (!cloudTpl || !cloudTpl.id) continue;
    const cloudId = String(cloudTpl.id);
    const existingIdx = localIndexById.get(cloudId);
    const cloudDedupeKey = templateDedupeKey(cloudTpl);

    if (existingIdx === undefined) {
      // Avoid duplicating identical template (same title + same items/limits) under different IDs
      if (cloudDedupeKey && localDedupeKeys.has(cloudDedupeKey)) {
        continue;
      }
      mergedTemplates.push({
        ...cloudTpl,
        items: Array.isArray(cloudTpl.items) ? cloudTpl.items.map((i) => ({ ...i })) : []
      });
      localIndexById.set(cloudId, mergedTemplates.length - 1);
      if (cloudDedupeKey) localDedupeKeys.add(cloudDedupeKey);
      continue;
    }

    const localTpl = mergedTemplates[existingIdx];
    const localSig = templateContentSignature(localTpl);
    const cloudSig = templateContentSignature(cloudTpl);

    if (localSig === cloudSig) {
      mergedTemplates[existingIdx] = {
        ...localTpl,
        isFavorite: Boolean(localTpl.isFavorite || cloudTpl.isFavorite),
        copyCount: Math.max(Number(localTpl.copyCount) || 0, Number(cloudTpl.copyCount) || 0)
      };
      continue;
    }

    // If it is a default template and one side is unmodified from defaultConveyors, keep the modified side
    const def = defaultConveyorsById.get(cloudId);
    if (def) {
      const defSig = templateContentSignature(def);
      if (localSig === defSig && cloudSig !== defSig) {
        mergedTemplates[existingIdx] = {
          ...cloudTpl,
          items: Array.isArray(cloudTpl.items) ? cloudTpl.items.map((i) => ({ ...i })) : [],
          isFavorite: Boolean(localTpl.isFavorite || cloudTpl.isFavorite),
          copyCount: Math.max(Number(localTpl.copyCount) || 0, Number(cloudTpl.copyCount) || 0)
        };
        continue;
      }
      if (cloudSig === defSig && localSig !== defSig) {
        mergedTemplates[existingIdx] = {
          ...localTpl,
          isFavorite: Boolean(localTpl.isFavorite || cloudTpl.isFavorite),
          copyCount: Math.max(Number(localTpl.copyCount) || 0, Number(cloudTpl.copyCount) || 0)
        };
        continue;
      }
    }

    // Avoid duplicating identical items+title
    if (cloudDedupeKey && localDedupeKeys.has(cloudDedupeKey)) {
      continue;
    }

    // Both sides were modified differently — preserve both without losing data
    const uniqueId = `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const baseTitle = cloudTpl.title || 'Template';
    const webCopy = {
      ...cloudTpl,
      id: uniqueId,
      title: baseTitle.endsWith(' (Web)') ? baseTitle : `${baseTitle} (Web)`,
      titleEn: cloudTpl.titleEn ? (cloudTpl.titleEn.endsWith(' (Web)') ? cloudTpl.titleEn : `${cloudTpl.titleEn} (Web)`) : undefined,
      titleUa: cloudTpl.titleUa ? (cloudTpl.titleUa.endsWith(' (Web)') ? cloudTpl.titleUa : `${cloudTpl.titleUa} (Web)`) : undefined,
      isFavorite: false,
      items: Array.isArray(cloudTpl.items) ? cloudTpl.items.map((i) => ({ ...i })) : []
    };
    mergedTemplates.push(webCopy);
    localIndexById.set(uniqueId, mergedTemplates.length - 1);
    if (cloudDedupeKey) localDedupeKeys.add(cloudDedupeKey);
  }

  return {
    templates: mergedTemplates,
    categories: normalizeConveyorCategories(mergedCategories)
  };
}
