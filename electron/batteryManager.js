import { Tray, Menu, nativeImage } from 'electron';
import child_process from 'child_process';
import fs from 'fs';
import { createBatteryTrayImage } from './batteryTrayIcon.js';

const INITIAL_POLL_DELAY_MS = 2500;
const HELPER_TIMEOUT_MS = 12000;
const MAX_TOOLTIP_LEN = 120;

export const DEFAULT_BATTERY_SETTINGS = {
  enabled: true,
  showTrayIcons: true,
  pollIntervalSec: 60,
  deviceTrayVisibility: {},
  customNames: {},
  lowBatteryThreshold: 20,
  lowBatteryNotify: true
};

function normalizeLang(raw) {
  const val = String(raw || 'ru').trim().toLowerCase();
  if (val.startsWith('ua') || val.startsWith('uk')) return 'ua';
  if (val.startsWith('en')) return 'en';
  return 'ru';
}

function getTypeLabel(type, lang) {
  const map = {
    ru: {
      mouse: 'Мышь',
      keyboard: 'Клавиатура',
      headset: 'Наушники',
      microphone: 'Микрофон',
      other: 'Устройство'
    },
    ua: {
      mouse: 'Миша',
      keyboard: 'Клавіатура',
      headset: 'Навушники',
      microphone: 'Мікрофон',
      other: 'Пристрій'
    },
    en: {
      mouse: 'Mouse',
      keyboard: 'Keyboard',
      headset: 'Headset',
      microphone: 'Microphone',
      other: 'Device'
    }
  };
  const table = map[lang] || map.ru;
  return table[type] || table.other;
}

function getMenuLabels(lang) {
  if (lang === 'ua') {
    return {
      charging: 'Заряджається',
      openMonitor: 'Відкрити моніторинг батареї',
      refreshNow: 'Оновити зараз',
      hideDevice: 'Приховати іконку цього пристрою',
      settings: 'Налаштування батареї'
    };
  }
  if (lang === 'en') {
    return {
      charging: 'Charging',
      openMonitor: 'Open Battery Monitor',
      refreshNow: 'Refresh Now',
      hideDevice: 'Hide This Device Icon',
      settings: 'Battery Settings'
    };
  }
  return {
    charging: 'Заряжается',
    openMonitor: 'Открыть мониторинг батареи',
    refreshNow: 'Обновить сейчас',
    hideDevice: 'Скрыть иконку этого устройства',
    settings: 'Настройки батареи'
  };
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let pollIntervalSec = Number(src.pollIntervalSec);
  if (!Number.isFinite(pollIntervalSec)) pollIntervalSec = DEFAULT_BATTERY_SETTINGS.pollIntervalSec;
  pollIntervalSec = Math.max(15, Math.min(600, Math.round(pollIntervalSec)));

  let lowBatteryThreshold = Number(src.lowBatteryThreshold);
  if (!Number.isFinite(lowBatteryThreshold)) lowBatteryThreshold = DEFAULT_BATTERY_SETTINGS.lowBatteryThreshold;
  lowBatteryThreshold = Math.max(5, Math.min(50, Math.round(lowBatteryThreshold)));

  const deviceTrayVisibility = {};
  if (src.deviceTrayVisibility && typeof src.deviceTrayVisibility === 'object') {
    for (const [k, v] of Object.entries(src.deviceTrayVisibility)) {
      if (k && typeof v === 'boolean') {
        deviceTrayVisibility[k] = v;
      }
    }
  }

  const customNames = {};
  if (src.customNames && typeof src.customNames === 'object') {
    for (const [k, v] of Object.entries(src.customNames)) {
      if (k && typeof v === 'string') {
        const trimmed = v.trim().slice(0, 64);
        if (trimmed) customNames[k] = trimmed;
      }
    }
  }

  return {
    enabled: src.enabled !== false,
    showTrayIcons: src.showTrayIcons !== false,
    pollIntervalSec,
    deviceTrayVisibility,
    customNames,
    lowBatteryThreshold,
    lowBatteryNotify: src.lowBatteryNotify !== false
  };
}

export class BatteryManager {
  constructor({ store = null, logger = null, getMainWindow = null, getHelperPath = null, openBatteryTab = null } = {}) {
    this.store = store;
    this.logger = logger;
    this.getMainWindow = getMainWindow;
    this.getHelperPath = getHelperPath;
    this.openBatteryTab = openBatteryTab;

    this.settings = sanitizeSettings(this.store ? this.store.get('batterySettings') : null);
    this.devices = [];
    this.lastUpdatedAt = null;
    this.lastError = null;
    this.isScanning = false;
    this.pollPromise = null;
    this.initialTimer = null;
    this.pollTimer = null;
    this.trays = new Map(); // deviceId -> { tray, iconKey, tooltip }
    this.iconCache = new Map(); // `${level}:${charging}` -> nativeImage
    this.warnedMissingHelper = false;
    this.destroyed = false;
  }

  _log(level, ...args) {
    if (this.logger && typeof this.logger[level] === 'function') {
      this.logger[level]('[BatteryManager]', ...args);
    } else if (level === 'error') {
      console.error('[BatteryManager]', ...args);
    } else if (level === 'warn') {
      console.warn('[BatteryManager]', ...args);
    }
  }

  _getLang() {
    const raw = this.store ? this.store.get('language', 'ru') : 'ru';
    return normalizeLang(raw);
  }

  _enrichDevice(raw) {
    const customName = this.settings.customNames[raw.deviceId];
    const displayName = customName || raw.name || 'Wireless Device';
    const deviceAllowed = this.settings.deviceTrayVisibility[raw.deviceId] !== false;
    const trayVisible = Boolean(this.settings.showTrayIcons && deviceAllowed);

    return {
      deviceId: String(raw.deviceId),
      name: String(raw.name || 'Wireless Device'),
      displayName,
      type: String(raw.type || 'other'),
      batteryLevel: Math.max(0, Math.min(100, Math.round(Number(raw.batteryLevel) || 0))),
      isCharging: Boolean(raw.isCharging),
      connectionType: String(raw.connectionType || 'wireless_hid'),
      provider: String(raw.provider || 'unknown'),
      vendor: String(raw.vendor || ''),
      vid: raw.vid || undefined,
      pid: raw.pid || undefined,
      trayEnabledForDevice: deviceAllowed,
      trayVisible
    };
  }

  _getEnrichedDevices() {
    return this.devices.map((d) => this._enrichDevice(d));
  }

  _buildStatePayload() {
    return {
      devices: this._getEnrichedDevices(),
      lastUpdatedAt: this.lastUpdatedAt,
      isScanning: this.isScanning,
      lastError: this.lastError,
      settings: this.getSettings()
    };
  }

  _broadcastUpdate() {
    if (this.destroyed) return;
    try {
      const win = typeof this.getMainWindow === 'function' ? this.getMainWindow() : null;
      if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('battery:update', this._buildStatePayload());
      }
    } catch (err) {
      this._log('warn', 'Failed to broadcast battery:update:', err?.message || err);
    }
  }

  start() {
    if (this.destroyed) return;
    this._schedulePolling();
    if (this.settings.enabled) {
      this.initialTimer = setTimeout(() => {
        this.initialTimer = null;
        if (!this.destroyed && this.settings.enabled) {
          this.pollNow().catch(() => {});
        }
      }, INITIAL_POLL_DELAY_MS);
    }
  }

  _schedulePolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.destroyed || !this.settings.enabled) return;

    const intervalMs = this.settings.pollIntervalSec * 1000;
    this.pollTimer = setInterval(() => {
      if (!this.destroyed && this.settings.enabled) {
        this.pollNow().catch(() => {});
      }
    }, intervalMs);
  }

  getDevices() {
    return {
      devices: this._getEnrichedDevices(),
      lastUpdatedAt: this.lastUpdatedAt,
      isScanning: this.isScanning,
      lastError: this.lastError
    };
  }

  getSettings() {
    return {
      ...this.settings,
      deviceTrayVisibility: { ...this.settings.deviceTrayVisibility },
      customNames: { ...this.settings.customNames }
    };
  }

  updateSettings(patch) {
    if (this.destroyed) return this.getSettings();
    const input = patch && typeof patch === 'object' ? patch : {};

    const merged = {
      ...this.settings,
      ...input,
      deviceTrayVisibility: {
        ...this.settings.deviceTrayVisibility,
        ...(input.deviceTrayVisibility && typeof input.deviceTrayVisibility === 'object' ? input.deviceTrayVisibility : {})
      },
      customNames: {
        ...this.settings.customNames,
        ...(input.customNames && typeof input.customNames === 'object' ? input.customNames : {})
      }
    };

    const prevEnabled = this.settings.enabled;
    const prevInterval = this.settings.pollIntervalSec;

    this.settings = sanitizeSettings(merged);
    if (this.store) {
      try {
        this.store.set('batterySettings', this.settings);
      } catch (err) {
        this._log('warn', 'Failed to persist batterySettings:', err?.message || err);
      }
    }

    if (prevEnabled !== this.settings.enabled || prevInterval !== this.settings.pollIntervalSec) {
      this._schedulePolling();
      if (!prevEnabled && this.settings.enabled) {
        this.pollNow().catch(() => {});
      }
    }

    this.syncTrays();
    this._broadcastUpdate();
    return this.getSettings();
  }

  hideDeviceTray(deviceId) {
    if (!deviceId) return;
    this.updateSettings({
      deviceTrayVisibility: {
        [deviceId]: false
      }
    });
  }

  async refresh() {
    return await this.pollNow();
  }

  async pollNow() {
    if (this.destroyed) return this.getDevices();
    if (this.pollPromise) {
      return await this.pollPromise;
    }

    this.isScanning = true;
    this.pollPromise = this._executePoll()
      .finally(() => {
        this.isScanning = false;
        this.pollPromise = null;
      });

    return await this.pollPromise;
  }

  async _executePoll() {
    if (process.platform !== 'win32') {
      this.devices = [];
      this.lastUpdatedAt = new Date().toISOString();
      this.lastError = null;
      this.syncTrays();
      this._broadcastUpdate();
      return this.getDevices();
    }

    const helperPath = typeof this.getHelperPath === 'function' ? this.getHelperPath() : null;
    if (!helperPath || !fs.existsSync(helperPath)) {
      if (!this.warnedMissingHelper) {
        this.warnedMissingHelper = true;
        this._log('warn', `Battery helper binary not found at: ${helperPath}`);
      }
      this.lastError = 'Battery helper executable not found';
      this.syncTrays();
      this._broadcastUpdate();
      return this.getDevices();
    }

    const result = await new Promise((resolve) => {
      child_process.execFile(
        helperPath,
        [],
        {
          windowsHide: true,
          timeout: HELPER_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
          encoding: 'utf8'
        },
        (error, stdout, stderr) => {
          resolve({ error, stdout: stdout || '', stderr: stderr || '' });
        }
      );
    });

    if (this.destroyed) return this.getDevices();

    const trimmed = String(result.stdout || '').trim();
    if (!trimmed) {
      this.lastError = result.error ? result.error.message : 'Empty output from battery helper';
      this._log('warn', 'Battery helper returned empty output:', this.lastError);
      this._broadcastUpdate();
      return this.getDevices();
    }

    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed?.devices) ? parsed.devices : [];
      this.devices = list.filter((d) => d && d.deviceId && Number.isFinite(Number(d.batteryLevel)));
      this.lastUpdatedAt = parsed?.scannedAt || new Date().toISOString();
      this.lastError = null;
    } catch (parseErr) {
      this.lastError = `Invalid JSON from battery helper: ${parseErr.message}`;
      this._log('warn', this.lastError);
    }

    this.syncTrays();
    this._broadcastUpdate();
    return this.getDevices();
  }

  _getCachedIcon(level, isCharging) {
    const key = `${level}:${isCharging ? 1 : 0}`;
    let img = this.iconCache.get(key);
    if (!img) {
      img = createBatteryTrayImage(nativeImage, level, isCharging);
      if (this.iconCache.size > 220) {
        this.iconCache.clear();
      }
      this.iconCache.set(key, img);
    }
    return img;
  }

  _buildTooltip(device, lang) {
    const labels = getMenuLabels(lang);
    const typeLabel = getTypeLabel(device.type, lang);
    const chargingPart = device.isCharging ? ` ⚡ ${labels.charging}` : '';
    const full = `${device.displayName} (${typeLabel}) — ${device.batteryLevel}%${chargingPart}`;
    if (full.length <= MAX_TOOLTIP_LEN) return full;
    return full.slice(0, MAX_TOOLTIP_LEN - 1) + '…';
  }

  _buildContextMenu(device, lang) {
    const labels = getMenuLabels(lang);
    const chargingPart = device.isCharging ? ` ⚡ ${labels.charging}` : '';
    const headerLabel = `${device.displayName} — ${device.batteryLevel}%${chargingPart}`;

    return Menu.buildFromTemplate([
      { label: headerLabel, enabled: false },
      { type: 'separator' },
      {
        label: labels.openMonitor,
        click: () => {
          if (typeof this.openBatteryTab === 'function') {
            this.openBatteryTab(device.deviceId);
          }
        }
      },
      {
        label: labels.refreshNow,
        click: () => {
          this.refresh().catch(() => {});
        }
      },
      {
        label: labels.hideDevice,
        click: () => {
          this.hideDeviceTray(device.deviceId);
        }
      },
      { type: 'separator' },
      {
        label: labels.settings,
        click: () => {
          if (typeof this.openBatteryTab === 'function') {
            this.openBatteryTab(device.deviceId);
          }
        }
      }
    ]);
  }

  syncTrays() {
    if (this.destroyed || process.platform !== 'win32') {
      this._destroyAllTrays();
      return;
    }

    const lang = this._getLang();
    const enriched = this._getEnrichedDevices();
    const activeVisibleIds = new Set();

    if (this.settings.enabled && this.settings.showTrayIcons) {
      for (const device of enriched) {
        if (!device.trayVisible) continue;
        activeVisibleIds.add(device.deviceId);

        const iconKey = `${device.batteryLevel}:${device.isCharging ? 1 : 0}`;
        const tooltip = this._buildTooltip(device, lang);
        const existing = this.trays.get(device.deviceId);

        if (!existing) {
          try {
            const icon = this._getCachedIcon(device.batteryLevel, device.isCharging);
            const deviceTray = new Tray(icon);
            deviceTray.setToolTip(tooltip);
            deviceTray.setContextMenu(this._buildContextMenu(device, lang));
            deviceTray.on('click', () => {
              if (typeof this.openBatteryTab === 'function') {
                this.openBatteryTab(device.deviceId);
              }
            });
            this.trays.set(device.deviceId, {
              tray: deviceTray,
              iconKey,
              tooltip,
              lang
            });
          } catch (err) {
            this._log('error', `Failed to create tray for ${device.deviceId}:`, err?.message || err);
          }
        } else {
          try {
            if (existing.iconKey !== iconKey) {
              existing.tray.setImage(this._getCachedIcon(device.batteryLevel, device.isCharging));
              existing.iconKey = iconKey;
            }
            if (existing.tooltip !== tooltip || existing.lang !== lang) {
              existing.tray.setToolTip(tooltip);
              existing.tray.setContextMenu(this._buildContextMenu(device, lang));
              existing.tooltip = tooltip;
              existing.lang = lang;
            }
          } catch (err) {
            this._log('warn', `Failed to update tray for ${device.deviceId}:`, err?.message || err);
          }
        }
      }
    }

    // Destroy trays for disconnected, disabled, or hidden devices
    for (const [deviceId, entry] of this.trays.entries()) {
      if (!activeVisibleIds.has(deviceId)) {
        try {
          if (entry.tray && !entry.tray.isDestroyed()) {
            entry.tray.destroy();
          }
        } catch {}
        this.trays.delete(deviceId);
      }
    }
  }

  _destroyAllTrays() {
    for (const [, entry] of this.trays.entries()) {
      try {
        if (entry.tray && !entry.tray.isDestroyed()) {
          entry.tray.destroy();
        }
      } catch {}
    }
    this.trays.clear();
  }

  destroy() {
    this.destroyed = true;
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this._destroyAllTrays();
    this.iconCache.clear();
  }
}
