// In-memory cache backed by Electron DPAPI safeStorage (never persisted in plaintext localStorage).
let cachedSecret = null;
let hydratePromise = null;

function removeLegacyLocalSecret() {
  try {
    localStorage.removeItem('hub_clan_secret');
  } catch {}
}

export function getCachedClanSecret() {
  return typeof cachedSecret === 'string' ? cachedSecret : '';
}

export async function hydrateClanSecret() {
  if (typeof cachedSecret === 'string' && cachedSecret.length > 0) {
    removeLegacyLocalSecret();
    return cachedSecret;
  }
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    let legacy = '';
    try {
      legacy = localStorage.getItem('hub_clan_secret') || '';
    } catch {}

    const api = typeof window !== 'undefined' ? window.electronAPI?.clanSecret : null;
    if (api?.get) {
      try {
        const stored = await api.get();
        if (typeof stored === 'string' && stored.trim()) {
          cachedSecret = stored.trim();
          removeLegacyLocalSecret();
          return cachedSecret;
        }
      } catch {}

      if (legacy && legacy.trim()) {
        const trimmed = legacy.trim();
        cachedSecret = trimmed;
        try {
          await api.save(trimmed);
        } catch {}
        removeLegacyLocalSecret();
        return cachedSecret;
      }

      removeLegacyLocalSecret();
      cachedSecret = '';
      return '';
    }

    // Browser / preview fallback: keep in memory only and drop legacy plaintext localStorage
    if (legacy && legacy.trim()) {
      cachedSecret = legacy.trim();
    } else {
      cachedSecret = '';
    }
    removeLegacyLocalSecret();
    return cachedSecret;
  })();

  try {
    return await hydratePromise;
  } finally {
    hydratePromise = null;
  }
}

export function setClanSecret(secret) {
  const trimmed = typeof secret === 'string' ? secret.trim() : '';
  cachedSecret = trimmed || '';
  removeLegacyLocalSecret();
  if (trimmed && typeof window !== 'undefined' && window.electronAPI?.clanSecret?.save) {
    window.electronAPI.clanSecret.save(trimmed).catch(() => {});
  } else if (!trimmed && typeof window !== 'undefined' && window.electronAPI?.clanSecret?.clear) {
    window.electronAPI.clanSecret.clear().catch(() => {});
  }
}

export function clearClanSecret() {
  cachedSecret = '';
  removeLegacyLocalSecret();
  if (typeof window !== 'undefined' && window.electronAPI?.clanSecret?.clear) {
    window.electronAPI.clanSecret.clear().catch(() => {});
  }
}
