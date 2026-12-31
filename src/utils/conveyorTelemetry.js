import { computeCanonicalItemsSignature } from './conveyorSync.js';
import { getConfigKey, setConfigKey } from '../services/store';

/**
 * Opt-In anonymized conveyor template submission.
 * Sends ONLY game filter settings (name, optional categoryName/categoryId, items, source).
 * Never sends user_id, email, deviceId, or any personal data.
 */

const TELEMETRY_URL = 'https://industrial-hub.duckdns.org/api/conveyors/telemetry';
const BATCH_URL = 'https://industrial-hub.duckdns.org/api/conveyors/community/submit-batch';
const SUBMITTED_SIGS_STORE_KEY = 'submittedCommunitySignatures';

export function isConveyorSharingOptIn() {
  try {
    return localStorage.getItem('hub_conveyor_sharing_enabled') === 'true';
  } catch {
    return false;
  }
}

function sanitizeItemsForCommunity(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .slice(0, 30)
    .map((i) => ({
      itemShortname: i.itemShortname ? String(i.itemShortname).slice(0, 80) : null,
      targetCategory: i.targetCategory ? String(i.targetCategory).slice(0, 40) : null,
      targetCategoryId:
        i.targetCategoryId !== undefined && i.targetCategoryId !== null && Number.isFinite(Number(i.targetCategoryId))
          ? Number(i.targetCategoryId)
          : null,
      min: Math.max(0, Math.floor(Number(i.min) || 0)),
      max: Math.max(0, Math.floor(Number(i.max) || 0)),
      buffer: Math.max(0, Math.floor(Number(i.buffer) || 0)),
    }))
    .filter((i) => i.itemShortname || i.targetCategory);
}

export async function submitConveyorTemplateTelemetry(conveyorData, categoryName = '', categoryId = '') {
  try {
    if (!isConveyorSharingOptIn()) return null;
    if (!conveyorData || typeof conveyorData !== 'object') return null;
    const name = String(conveyorData.title || conveyorData.titleEn || conveyorData.titleUa || '').trim();
    const items = sanitizeItemsForCommunity(conveyorData.items);
    if (!name || items.length === 0) return null;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;

    try {
      const resp = await fetch(TELEMETRY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.slice(0, 120),
          categoryName: categoryName ? String(categoryName).trim().slice(0, 80) : undefined,
          categoryId: categoryId || conveyorData.categoryId || undefined,
          templateId: conveyorData.id ? String(conveyorData.id).slice(0, 80) : undefined,
          items,
          source: 'desktop',
        }),
        signal: controller ? controller.signal : undefined,
      });
      if (!resp.ok) return null;
      return await resp.json().catch(() => null);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * Automatically submit all personal user-created templates that have not been submitted yet.
 * Deduplicates locally via electron-store key `submittedCommunitySignatures`.
 */
export async function submitPersonalConveyorsBatch(templates, categories = [], getCategoryLabel = null) {
  try {
    if (!isConveyorSharingOptIn()) return null;
    const list = Array.isArray(templates) ? templates : [];
    if (list.length === 0) return null;

    const stored = getConfigKey(SUBMITTED_SIGS_STORE_KEY);
    const knownSigs = new Set(Array.isArray(stored) ? stored.map(String) : []);
    const catById = new Map((Array.isArray(categories) ? categories : []).map((c) => [c?.id, c]));

    const toSend = [];
    const batchSigs = [];
    const seenInBatch = new Set();

    for (const tpl of list) {
      if (!tpl || typeof tpl !== 'object') continue;
      if (tpl.sourceCatalogId) continue;
      const items = sanitizeItemsForCommunity(tpl.items);
      if (items.length === 0) continue;
      const name = String(tpl.title || tpl.titleEn || tpl.titleUa || '').trim();
      if (!name) continue;
      const sig = computeCanonicalItemsSignature(items);
      if (!sig || knownSigs.has(sig) || seenInBatch.has(sig)) continue;
      seenInBatch.add(sig);

      const catObj = catById.get(tpl.categoryId);
      const categoryName = catObj && typeof getCategoryLabel === 'function' ? getCategoryLabel(catObj) : '';
      toSend.push({
        name: name.slice(0, 120),
        categoryId: tpl.categoryId || undefined,
        categoryName: categoryName ? String(categoryName).trim().slice(0, 80) : undefined,
        templateId: tpl.id ? String(tpl.id).slice(0, 80) : undefined,
        items,
      });
      batchSigs.push(sig);
    }

    if (toSend.length === 0) return null;

    let anyQueued = false;
    for (let i = 0; i < toSend.length; i += 25) {
      const chunk = toSend.slice(i, i + 25);
      const sigChunk = batchSigs.slice(i, i + 25);
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
      try {
        const resp = await fetch(BATCH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'desktop', templates: chunk }),
          signal: controller ? controller.signal : undefined,
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => null);
          if (data && data.queued > 0) anyQueued = true;
          for (const s of sigChunk) knownSigs.add(s);
          // Cap stored signatures list to avoid unbounded growth
          const nextArr = Array.from(knownSigs).slice(-500);
          setConfigKey(SUBMITTED_SIGS_STORE_KEY, nextArr);
        }
      } catch {
        // Silent failure; will retry on next open
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    return { anyQueued };
  } catch {
    return null;
  }
}
