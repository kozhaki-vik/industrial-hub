// Refactored to use electron-store via IPC
let currentConfig = {
  theme: 'dark',
  language: 'ru',
  rustPath: '',
  templates: [],
  telemetry: {},
  setupCompleted: true,
  visitedTabs: [],
  hidePowerOutagesTab: false
};

const emitConfigUpdated = (changedKeys = {}) => {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('hub-config-updated', {
      detail: { config: { ...currentConfig }, changed: changedKeys }
    }));
  }
};

export const subscribeConfig = (listener) => {
  if (typeof window === 'undefined' || typeof listener !== 'function') {
    return () => {};
  }
  const handler = (event) => listener(event.detail?.config || { ...currentConfig }, event.detail?.changed || {});
  window.addEventListener('hub-config-updated', handler);
  return () => window.removeEventListener('hub-config-updated', handler);
};

// Initialize config synchronously from localStorage as fallback, then override later if electron
if (localStorage.getItem('industrial-hub-config')) {
  try {
    currentConfig = { ...currentConfig, ...JSON.parse(localStorage.getItem('industrial-hub-config')) };
  } catch (e) { console.error('[Auto-caught Error]', e); }
}

// Save config synchronously to memory, async to store
export const saveConfig = (newConfig) => {
  currentConfig = { ...currentConfig, ...newConfig };
  
  if (window.electronAPI?.store) {
    for (const [k, v] of Object.entries(newConfig)) {
      // rustPath and encrypted secrets are managed exclusively via dedicated validated IPC handlers in main
      if (k === 'rustPath' || k === 'dev_encrypted_key' || k === 'device_token_encrypted' || k === 'clan_secret_encrypted') {
        continue;
      }
      window.electronAPI.store.set(k, v);
    }
  } else {
    localStorage.setItem('industrial-hub-config', JSON.stringify(currentConfig));
  }
  if (Object.prototype.hasOwnProperty.call(newConfig, 'hidePowerOutagesTab')) {
    try {
      localStorage.setItem('industrial-hub-hide-power-outages', newConfig.hidePowerOutagesTab ? 'true' : 'false');
    } catch {}
  }
  emitConfigUpdated(newConfig);
  return true;
};

// Helper for specific keys
export const setConfigKey = (key, value) => {
  if (key === 'rustPath' && typeof value === 'string') {
    let sanitized = value.trim();
    const lower = sanitized.toLowerCase();
    if (lower.endsWith('\\cfg') || lower.endsWith('/cfg')) {
      sanitized = sanitized.slice(0, -4);
    } else if (lower.endsWith('\\cfg\\client.cfg') || lower.endsWith('/cfg/client.cfg')) {
      sanitized = sanitized.slice(0, -15);
    } else if (lower.endsWith('\\cfg\\keys.cfg') || lower.endsWith('/cfg/keys.cfg')) {
      sanitized = sanitized.slice(0, -13);
    } else if (lower.endsWith('\\client.cfg') || lower.endsWith('/client.cfg')) {
      sanitized = sanitized.slice(0, -11);
    } else if (lower.endsWith('\\keys.cfg') || lower.endsWith('/keys.cfg')) {
      sanitized = sanitized.slice(0, -9);
    }
    return saveConfig({ [key]: sanitized });
  }
  return saveConfig({ [key]: value });
};

export const getConfigKey = (key) => {
  return currentConfig[key];
};

let storeHydrated = !window.electronAPI?.store;
export const isStoreHydrated = () => storeHydrated;

// Start async load
(async () => {
  if (window.electronAPI?.store) {
    try {
      const all = await window.electronAPI.store.getAll();
      if (all && Object.keys(all).length > 0) {
        currentConfig = { ...currentConfig, ...all };
        if (typeof all.hidePowerOutagesTab === 'boolean') {
          try {
            localStorage.setItem('industrial-hub-hide-power-outages', all.hidePowerOutagesTab ? 'true' : 'false');
          } catch {}
        }
        storeHydrated = true;
        emitConfigUpdated(all);
        return;
      }
    } catch (err) {
      console.error('[Store] Failed to hydrate config:', err);
    }
    storeHydrated = true;
    emitConfigUpdated({});
  }
})();

export const factoryReset = () => {
  localStorage.clear();

  // Set default preferences matching clean install requirements:
  // autostart: true, start minimized: true, show update notes: false, telemetry & conveyor sharing: Opt-In (false)
  localStorage.setItem('industrial-hub-show-release-notes', 'false');
  localStorage.setItem('industrial-hub-start-minimized', 'true');
  localStorage.setItem('hub_telemetry_enabled', 'false');
  localStorage.setItem('hub_conveyor_sharing_enabled', 'false');

  currentConfig = {
    theme: 'dark',
    language: 'ru',
    rustPath: '',
    templates: [],
    telemetry: {},
    setupCompleted: true,
    visitedTabs: [],
    hidePowerOutagesTab: false
  };

  if (window.electronAPI?.store) {
    window.electronAPI.store.clear();
  }

  if (window.electronAPI?.app?.setAutoStart) {
    window.electronAPI.app.setAutoStart(true).catch(() => {});
  }
  if (window.electronAPI?.app?.setStartMinimizedToTray) {
    window.electronAPI.app.setStartMinimizedToTray(true).catch(() => {});
  }
  
  setTimeout(() => {
    if (window.electronAPI?.app?.relaunch) {
      window.electronAPI.app.relaunch();
    } else {
      window.location.reload();
    }
  }, 500);
};

export const addVisitedTab = (path) => {
  const visited = getConfigKey('visitedTabs') || [];
  if (!visited.includes(path)) {
    setConfigKey('visitedTabs', [...visited, path]);
  }
};
