import { defaultConveyors, defaultCategories } from '../data/defaultConveyors.js';

const defaultConveyorsById = new Map(defaultConveyors.map((d) => [d.id, d]));

export function normalizeConveyorTemplates(rawTemplates) {
  const list = Array.isArray(rawTemplates) ? rawTemplates : [];
  return list.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const { presetGroup: _pg, ...rest } = c;
    const migratedCatId = rest.categoryId === 'cat_1798062967130' ? 'tools' : rest.categoryId;
    let next = migratedCatId !== rest.categoryId || Object.prototype.hasOwnProperty.call(c, 'presetGroup')
      ? { ...rest, categoryId: migratedCatId }
      : c;

    const def = defaultConveyorsById.get(next.sourceCatalogId || next.id);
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
      const defTools = defaultCategories.find((d) => d.id === 'tools');
      normalized.push(defTools ? { ...defTools } : { ...cat, id: 'tools' });
    } else {
      normalized.push({ ...cat, id });
    }
  }
  return normalized;
}

function canonicalItem(item) {
  if (!item || typeof item !== 'object') return null;
  return {
    itemShortname: item.itemShortname ? String(item.itemShortname) : '',
    targetCategory: item.targetCategory ? String(item.targetCategory) : '',
    targetCategoryId:
      item.targetCategoryId !== undefined && item.targetCategoryId !== null
        ? Number(item.targetCategoryId)
        : null,
    min: Number(item.min) || 0,
    max: Number(item.max) || 0,
    buffer: Number(item.buffer) || 0
  };
}

function templateContentSignature(tpl) {
  if (!tpl || typeof tpl !== 'object') return '';
  return JSON.stringify({
    title: String(tpl.title || ''),
    categoryId: String(tpl.categoryId || 'uncategorized'),
    items: Array.isArray(tpl.items) ? tpl.items.map(canonicalItem).filter(Boolean) : []
  });
}

function canonicalTemplate(tpl) {
  if (!tpl || typeof tpl !== 'object') return null;
  return {
    id: String(tpl.id || ''),
    sourceCatalogId: tpl.sourceCatalogId ? String(tpl.sourceCatalogId) : '',
    title: String(tpl.title || ''),
    titleEn: String(tpl.titleEn || ''),
    titleUa: String(tpl.titleUa || ''),
    categoryId: String(tpl.categoryId || 'uncategorized'),
    isFavorite: Boolean(tpl.isFavorite),
    sortOrder: Number(tpl.sortOrder) || 0,
    items: Array.isArray(tpl.items) ? tpl.items.map(canonicalItem).filter(Boolean) : []
  };
}

function canonicalCategory(cat) {
  if (!cat || typeof cat !== 'object') return null;
  return {
    id: String(cat.id || ''),
    label: String(cat.label || ''),
    isCustomLabel: Boolean(cat.isCustomLabel)
  };
}

export function isConveyorDataEqual(localTemplates, localCategories, cloudTemplates, cloudCategories) {
  const normLocalT = normalizeConveyorTemplates(localTemplates)
    .map(canonicalTemplate)
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  const normCloudT = normalizeConveyorTemplates(cloudTemplates)
    .map(canonicalTemplate)
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));

  if (JSON.stringify(normLocalT) !== JSON.stringify(normCloudT)) {
    return false;
  }

  const normLocalC = (Array.isArray(localCategories) ? localCategories : [])
    .map(canonicalCategory)
    .filter(Boolean);
  const normCloudC = (Array.isArray(cloudCategories) ? cloudCategories : [])
    .map(canonicalCategory)
    .filter(Boolean);

  return JSON.stringify(normLocalC) === JSON.stringify(normCloudC);
}

export function hasMeaningfulConveyorData(templates) {
  return Array.isArray(templates) && templates.length > 0;
}

export function countCustomTemplates(templates) {
  if (!Array.isArray(templates)) return 0;
  return templates.filter((t) => t && !defaultConveyorsById.has(t.id)).length;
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
  const localIndexById = new Map(mergedTemplates.map((t, i) => [t.id, i]));

  for (const cloudTpl of safeCloudTpls) {
    if (!cloudTpl || !cloudTpl.id) continue;
    const existingIdx = localIndexById.get(cloudTpl.id);

    if (existingIdx === undefined) {
      mergedTemplates.push({
        ...cloudTpl,
        items: Array.isArray(cloudTpl.items) ? cloudTpl.items.map((i) => ({ ...i })) : []
      });
      localIndexById.set(cloudTpl.id, mergedTemplates.length - 1);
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
    const def = defaultConveyorsById.get(cloudTpl.id);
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

    // Both sides were modified differently — preserve both without losing data
    const uniqueId = `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const baseTitle = cloudTpl.title || 'Template';
    const webCopy = {
      ...cloudTpl,
      id: uniqueId,
      title: baseTitle.endsWith(' (Web)') ? baseTitle : `${baseTitle} (Web)`,
      titleEn: cloudTpl.titleEn ? (cloudTpl.titleEn.endsWith(' (Web)') ? cloudTpl.titleEn : `${cloudTpl.titleEn} (Web)`) : undefined,
      titleUa: cloudTpl.titleUa ? (cloudTpl.titleUa.endsWith(' (Web)') ? cloudTpl.titleUa : `${cloudTpl.titleUa} (Web)`) : undefined,
      items: Array.isArray(cloudTpl.items) ? cloudTpl.items.map((i) => ({ ...i })) : []
    };
    mergedTemplates.push(webCopy);
    localIndexById.set(uniqueId, mergedTemplates.length - 1);
  }

  return {
    templates: mergedTemplates,
    categories: normalizeConveyorCategories(mergedCategories)
  };
}
