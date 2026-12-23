/**
 * Industrial Hub — Electric & Industrial Schemes Service
 * Handles VPS catalog API, Vision AI scheme recognition, admin publishing,
 * local custom scheme persistence (electron-store / localStorage), and Rust item icons.
 */

import { getConfigKey, setConfigKey } from './store';

const PUBLIC_API_BASE = 'https://industrial-hub.duckdns.org';
const LOCAL_API_BASE = 'http://127.0.0.1:8080';
const CDN_ITEMS_BASE = 'https://raw.githubusercontent.com/kozhaki-vik/industrial-hub-assets/main/items';
const SAVED_SCHEMES_KEY = 'customElectricSchemes';

function getApiBases() {
  return [PUBLIC_API_BASE, LOCAL_API_BASE];
}

function normalizeLang(lang) {
  const raw = String(lang || 'ru').toLowerCase();
  if (raw === 'uk' || raw.startsWith('uk-') || raw === 'ua' || raw.startsWith('ua-')) return 'ua';
  if (raw === 'en' || raw.startsWith('en-')) return 'en';
  return 'ru';
}

/**
 * Returns primary and fallback icon URLs for a Rust item shortname.
 * In Electron, primary uses the local cached `hub-asset://` protocol with GitHub CDN fallback.
 *
 * @param {string} shortname
 * @returns {{ primary: string, fallback: string }}
 */
export function getRustItemIconUrls(shortname) {
  const clean = typeof shortname === 'string' ? shortname.trim() : '';
  if (!clean) {
    return { primary: '', fallback: '' };
  }
  const encoded = encodeURIComponent(clean);
  const cdnUrl = `${CDN_ITEMS_BASE}/${encoded}.png`;
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);

  if (isElectron) {
    return {
      primary: `hub-asset://items/${encoded}.png`,
      fallback: cdnUrl,
    };
  }

  return {
    primary: cdnUrl,
    fallback: cdnUrl,
  };
}

/**
 * Retrieves the developer master key for admin catalog actions.
 */
async function getDevMasterKey() {
  try {
    if (typeof window !== 'undefined' && window.electronAPI?.dev?.getKey) {
      const electronKey = await window.electronAPI.dev.getKey();
      if (typeof electronKey === 'string' && electronKey.trim()) {
        return electronKey.trim();
      }
    }
  } catch {
    // Fall through to localStorage fallback
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const stored =
        localStorage.getItem('hub_dev_key') ||
        localStorage.getItem('hub_dev_master_key') ||
        '';
      return stored.trim();
    }
  } catch {
    // Ignore storage access errors
  }

  return '';
}

/**
 * Fetch helper that tries the production VPS first and falls back to local server on network error.
 */
async function requestWithFallback(path, options = {}, timeoutMs = 10000, { allowLocalFallback = true } = {}) {
  const bases = allowLocalFallback ? getApiBases() : [PUBLIC_API_BASE];
  let lastError = null;
  let last404Result = null;

  for (let i = 0; i < bases.length; i += 1) {
    const base = bases[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(`${base}${path}`, {
        ...options,
        signal: controller.signal,
      });

      let json = null;
      try {
        json = await resp.json();
      } catch {
        json = null;
      }

      if (resp.status === 404 && i < bases.length - 1) {
        last404Result = { resp, json };
        continue;
      }

      return { resp, json };
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  if (last404Result) {
    return last404Result;
  }

  throw lastError || new Error('Network request failed');
}

/**
 * Fetches curated electric & industrial schemes from the VPS catalog (`GET /api/schemes`).
 *
 * @returns {Promise<{ success: boolean, schemes: Array<object>, error?: string }>}
 */
export async function fetchCatalogSchemes() {
  try {
    const { resp, json } = await requestWithFallback('/api/schemes', { method: 'GET' }, 10000);

    if (!resp.ok || !json?.success) {
      return {
        success: false,
        schemes: [],
        error: json?.error || `HTTP ${resp.status}`,
      };
    }

    const schemes = Array.isArray(json.schemes)
      ? json.schemes.map((item) => ({
          ...item,
          source: 'catalog',
        }))
      : [];

    return {
      success: true,
      schemes,
    };
  } catch (err) {
    return {
      success: false,
      schemes: [],
      error: err?.message || 'Failed to load catalog schemes',
    };
  }
}

/**
 * Sends a compressed schematic screenshot to the VPS Vision AI endpoint (`POST /api/schemes/analyze-image`).
 *
 * @param {{ imageBase64: string, mimeType: string, hint?: string, lang?: string, customKeys?: object }} params
 * @returns {Promise<{ success: boolean, provider?: string, providerName?: string, scheme?: object, error?: string, code?: string }>}
 */
export async function analyzeSchemeImage({ imageBase64, mimeType, hint = '', lang = 'ru', customKeys } = {}) {
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return {
      success: false,
      code: 'INVALID_IMAGE',
      error: 'Изображение не выбрано.',
    };
  }

  const payload = {
    imageBase64,
    mimeType: mimeType || 'image/webp',
    hint: typeof hint === 'string' ? hint.trim().slice(0, 500) : '',
    lang: normalizeLang(lang),
  };

  if (customKeys && typeof customKeys === 'object') {
    payload.customKeys = customKeys;
  }

  try {
    const { resp, json } = await requestWithFallback(
      '/api/schemes/analyze-image',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
      75000
    );

    if (resp.status === 429) {
      return {
        success: false,
        code: 'RATE_LIMIT',
        error: json?.error || 'Слишком много запросов. Подождите 1 минуту.',
      };
    }

    if (resp.status === 503 || json?.code === 'NO_AI_KEYS') {
      return {
        success: false,
        code: 'NO_AI_KEYS',
        error: json?.error || 'ИИ-провайдеры не настроены на сервере.',
      };
    }

    if (resp.status === 413) {
      return {
        success: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: json?.error || 'Размер изображения превышает лимит 6 МБ.',
      };
    }

    if (!resp.ok || !json?.success || !json?.scheme) {
      return {
        success: false,
        code: json?.code || 'ANALYZE_ERROR',
        error: json?.error || `Ошибка сервера (${resp.status})`,
      };
    }

    return {
      success: true,
      provider: json.provider || '',
      providerName: json.providerName || json.provider || 'Vision AI',
      scheme: {
        ...json.scheme,
        source: 'ai',
      },
    };
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    return {
      success: false,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: isAbort
        ? 'Превышено время ожидания ответа от ИИ (75 сек).'
        : err?.message || 'Не удалось связаться с сервером анализа.',
    };
  }
}

/**
 * Admin-only: publishes a scheme to the shared VPS catalog (`POST /api/schemes`).
 *
 * @param {object} scheme
 * @param {string} [author='admin']
 * @returns {Promise<{ success: boolean, scheme?: object, error?: string }>}
 */
export async function publishSchemeToCatalog(scheme, author = 'admin') {
  const devKey = await getDevMasterKey();
  if (!devKey) {
    return {
      success: false,
      error: 'Ключ разработчика (X-Dev-Master-Key) не найден.',
    };
  }

  try {
    const { resp, json } = await requestWithFallback(
      '/api/schemes',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Dev-Master-Key': devKey,
        },
        body: JSON.stringify({ scheme, author }),
      },
      15000,
      { allowLocalFallback: false }
    );

    if (!resp.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || `HTTP ${resp.status}`,
      };
    }

    return {
      success: true,
      scheme: {
        ...json.scheme,
        source: 'catalog',
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || 'Не удалось опубликовать схему в каталог.',
    };
  }
}

/**
 * Admin-only: deletes a scheme from the shared VPS catalog (`DELETE /api/schemes/:id`).
 *
 * @param {string} id
 * @returns {Promise<{ success: boolean, deleted?: boolean, id?: string, error?: string }>}
 */
export async function deleteSchemeFromCatalog(id) {
  if (!id || typeof id !== 'string') {
    return { success: false, error: 'Некорректный ID схемы.' };
  }

  const devKey = await getDevMasterKey();
  if (!devKey) {
    return {
      success: false,
      error: 'Ключ разработчика (X-Dev-Master-Key) не найден.',
    };
  }

  try {
    const { resp, json } = await requestWithFallback(
      `/api/schemes/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: {
          'X-Dev-Master-Key': devKey,
        },
      },
      15000,
      { allowLocalFallback: false }
    );

    if (!resp.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || `HTTP ${resp.status}`,
      };
    }

    return {
      success: true,
      deleted: true,
      id: json.id || id,
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || 'Не удалось удалить схему из каталога.',
    };
  }
}

/**
 * Loads user-saved / AI-recognized schemes from persistent store (`customElectricSchemes`).
 *
 * @returns {Array<object>}
 */
export function loadSavedSchemes() {
  const raw = getConfigKey(SAVED_SCHEMES_KEY);
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && Array.isArray(item.nodes))
    .map((item) => ({
      ...item,
      source: 'ai',
    }));
}

/**
 * Saves or updates a custom/AI scheme in persistent store.
 *
 * @param {object} scheme
 * @returns {{ savedScheme: object, schemes: Array<object> }}
 */
export function saveCustomScheme(scheme) {
  const existing = loadSavedSchemes();
  const safeId =
    typeof scheme?.id === 'string' && scheme.id.trim().length >= 3
      ? scheme.id.trim()
      : `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const savedScheme = {
    ...scheme,
    id: safeId,
    source: 'ai',
    savedAt: scheme?.savedAt || new Date().toISOString(),
  };

  const filtered = existing.filter((item) => item.id !== safeId);
  const updated = [savedScheme, ...filtered];
  setConfigKey(SAVED_SCHEMES_KEY, updated);

  return {
    savedScheme,
    schemes: updated,
  };
}

/**
 * Deletes a user-saved custom/AI scheme from persistent store.
 *
 * @param {string} id
 * @returns {Array<object>}
 */
export function deleteCustomScheme(id) {
  const existing = loadSavedSchemes();
  const updated = existing.filter((item) => item.id !== id);
  setConfigKey(SAVED_SCHEMES_KEY, updated);
  return updated;
}
