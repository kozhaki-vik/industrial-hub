import { Tray, Menu, nativeImage } from 'electron';
import child_process from 'child_process';
import fs from 'fs';
import { createBatteryTrayImage } from './batteryTrayIcon.js';
import { isAnySteamGameRunning } from './cleaner.js';

const INITIAL_POLL_DELAY_MS = 2500;
const HELPER_TIMEOUT_MS = 12000;
const DIAG_TIMEOUT_MS = 5000;
const GAME_RESUME_CHECK_INTERVAL_MS = 5000;
const MAX_TOOLTIP_LEN = 120;
const RESET_HYSTERESIS_PCT = 5;

export const BATTERY_THRESHOLDS = [15, 10, 5, 3];

export const DEFAULT_BATTERY_SETTINGS = {
  enabled: true,
  showTrayIcons: true,
  pollIntervalSec: 60,
  deviceTrayVisibility: {},
  deviceNotifyEnabled: {},
  customNames: {},
  lowBatteryThreshold: 15,
  lowBatteryNotify: true,
  lowBatteryThresholds: {
    '15': true,
    '10': true,
    '5': true,
    '3': true
  },
  overlaySound: true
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

  const deviceNotifyEnabled = {};
  if (src.deviceNotifyEnabled && typeof src.deviceNotifyEnabled === 'object') {
    for (const [k, v] of Object.entries(src.deviceNotifyEnabled)) {
      if (k && typeof v === 'boolean') {
        deviceNotifyEnabled[k] = v;
      }
    }
  }

  const rawThresholds = src.lowBatteryThresholds && typeof src.lowBatteryThresholds === 'object'
    ? src.lowBatteryThresholds
    : {};
  const lowBatteryThresholds = {};
  for (const th of BATTERY_THRESHOLDS) {
    const key = String(th);
    const val = Object.prototype.hasOwnProperty.call(rawThresholds, key)
      ? rawThresholds[key]
      : rawThresholds[th];
    lowBatteryThresholds[key] = val !== false;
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
    deviceNotifyEnabled,
    customNames,
    lowBatteryThreshold,
    lowBatteryNotify: src.lowBatteryNotify !== false,
    lowBatteryThresholds,
    overlaySound: src.overlaySound !== false
  };
}

export class BatteryManager {
  constructor({ store = null, logger = null, overlayManager = null, getMainWindow = null, getHelperPath = null, openBatteryTab = null, getRustPath = null } = {}) {
    this.store = store;
    this.logger = logger;
    this.overlayManager = overlayManager;
    this.getMainWindow = getMainWindow;
    this.getHelperPath = getHelperPath;
    this.openBatteryTab = openBatteryTab;
    this.getRustPath = getRustPath;

    this.settings = sanitizeSettings(this.store ? this.store.get('batterySettings') : null);
    this.devices = [];
    this.lastUpdatedAt = null;
    this.lastError = null;
    this.isScanning = false;
    this.pausedByGame = false;
    this.pausedGameName = null;
    this.gameResumeTimer = null;
    this.isCheckingGameResume = false;
    this.pollPromise = null;
    this.initialTimer = null;
    this.pollTimer = null;
    this.trays = new Map(); // deviceId -> { tray, iconKey, tooltip }
    this.iconCache = new Map(); // `${level}:${charging}` -> nativeImage
    this.notifiedThresholdsByDevice = new Map(); // deviceId -> Set<number>
    this.warnedMissingHelper = false;
    this.activeChildren = new Set();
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
    const notifyEnabledForDevice = this.settings.deviceNotifyEnabled[raw.deviceId] !== false;
    const notifyEffective = Boolean(this.settings.enabled && this.settings.lowBatteryNotify && notifyEnabledForDevice);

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
      trayVisible,
      notifyEnabledForDevice,
      notifyEffective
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
      pausedByGame: this.pausedByGame,
      pausedGameName: this.pausedGameName,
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
      pausedByGame: this.pausedByGame,
      pausedGameName: this.pausedGameName,
      lastError: this.lastError
    };
  }

  _startGameResumeWatcher() {
    if (this.destroyed || this.gameResumeTimer) return;
    this.gameResumeTimer = setInterval(async () => {
      if (this.destroyed || this.isCheckingGameResume) return;
      this.isCheckingGameResume = true;
      try {
        const rustPath = typeof this.getRustPath === 'function' ? this.getRustPath() : null;
        const status = await isAnySteamGameRunning(rustPath);
        if (this.destroyed) return;
        if (!status || !status.running) {
          this._stopGameResumeWatcher();
          if (this.pausedByGame) {
            this.pausedByGame = false;
            this.pausedGameName = null;
            this._log('info', 'Game closed, resuming active HID battery polling.');
          }
          if (this.settings.enabled) {
            this.pollNow().catch(() => {});
          } else {
            this._broadcastUpdate();
          }
        } else {
          const gameName = status.runningGameName || (status.rustRunning ? 'Rust' : 'Steam Game');
          if (gameName !== this.pausedGameName) {
            this.pausedGameName = gameName;
            this._broadcastUpdate();
          }
        }
      } catch (err) {
        this._log('warn', 'Game resume watcher check failed:', err?.message || err);
      } finally {
        this.isCheckingGameResume = false;
      }
    }, GAME_RESUME_CHECK_INTERVAL_MS);
  }

  _stopGameResumeWatcher() {
    if (this.gameResumeTimer) {
      clearInterval(this.gameResumeTimer);
      this.gameResumeTimer = null;
    }
  }

  getSettings() {
    return {
      ...this.settings,
      deviceTrayVisibility: { ...this.settings.deviceTrayVisibility },
      deviceNotifyEnabled: { ...this.settings.deviceNotifyEnabled },
      customNames: { ...this.settings.customNames },
      lowBatteryThresholds: { ...this.settings.lowBatteryThresholds }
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
      deviceNotifyEnabled: {
        ...this.settings.deviceNotifyEnabled,
        ...(input.deviceNotifyEnabled && typeof input.deviceNotifyEnabled === 'object' ? input.deviceNotifyEnabled : {})
      },
      customNames: {
        ...this.settings.customNames,
        ...(input.customNames && typeof input.customNames === 'object' ? input.customNames : {})
      },
      lowBatteryThresholds: {
        ...this.settings.lowBatteryThresholds,
        ...(input.lowBatteryThresholds && typeof input.lowBatteryThresholds === 'object' ? input.lowBatteryThresholds : {})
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

  async getDiagnostics() {
    if (this.destroyed) {
      return { success: false, error: 'BatteryManager is destroyed' };
    }
    if (process.platform !== 'win32') {
      return { success: false, error: 'Battery diagnostics are only available on Windows' };
    }

    try {
      const rustPath = typeof this.getRustPath === 'function' ? this.getRustPath() : null;
      const gameStatus = await isAnySteamGameRunning(rustPath);
      if (gameStatus && gameStatus.running) {
        const gameName = gameStatus.runningGameName || (gameStatus.rustRunning ? 'Rust' : 'Steam Game');
        if (!this.pausedByGame || this.pausedGameName !== gameName) {
          this.pausedByGame = true;
          this.pausedGameName = gameName;
          this._log('info', `Game detected (${gameName}), pausing battery diagnostics & HID polling (EAC guard).`);
        }
        this._startGameResumeWatcher();
        this._broadcastUpdate();
        return {
          success: false,
          pausedByGame: true,
          gameName,
          error: `Diagnostics paused while game is running (${gameName})`
        };
      }
    } catch (err) {
      this._log('warn', 'Failed to check game status before diagnostics:', err?.message || err);
    }

    const helperPath = typeof this.getHelperPath === 'function' ? this.getHelperPath() : null;
    if (!helperPath || !fs.existsSync(helperPath)) {
      return { success: false, error: 'Battery helper executable not found' };
    }

    const result = await new Promise((resolve) => {
      const child = child_process.execFile(
        helperPath,
        ['--diag'],
        {
          windowsHide: true,
          timeout: DIAG_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
          encoding: 'utf8'
        },
        (error, stdout, stderr) => {
          this.activeChildren.delete(child);
          resolve({ error, stdout: stdout || '', stderr: stderr || '' });
        }
      );
      this.activeChildren.add(child);
    });

    const trimmed = String(result.stdout || '').trim();
    if (!trimmed) {
      const errMsg = result.error ? result.error.message : 'Empty output from battery diagnostics';
      this._log('warn', 'Battery diagnostics returned empty output:', errMsg);
      return { success: false, error: errMsg };
    }

    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        return { success: false, error: 'Invalid diagnostics payload' };
      }
      return { success: true, diagnostics: parsed };
    } catch (parseErr) {
      const errMsg = `Invalid JSON from battery diagnostics: ${parseErr.message}`;
      this._log('warn', errMsg);
      return { success: false, error: errMsg };
    }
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

    // EAC safety guard: pause active HID battery polling while Rust or any Steam game is running
    try {
      const rustPath = typeof this.getRustPath === 'function' ? this.getRustPath() : null;
      const gameStatus = await isAnySteamGameRunning(rustPath);
      if (this.destroyed) return this.getDevices();

      if (gameStatus && gameStatus.running) {
        const gameName = gameStatus.runningGameName || (gameStatus.rustRunning ? 'Rust' : 'Steam Game');
        if (!this.pausedByGame || this.pausedGameName !== gameName) {
          this.pausedByGame = true;
          this.pausedGameName = gameName;
          this._log('info', `Game detected (${gameName}), pausing active HID battery polling (EAC guard).`);
        }
        this._startGameResumeWatcher();
        // Preserve last known battery data and trays without spawning HID helper
        this._broadcastUpdate();
        return this.getDevices();
      }

      if (this.pausedByGame) {
        this._stopGameResumeWatcher();
        this.pausedByGame = false;
        this.pausedGameName = null;
        this._log('info', 'Game closed, resuming active HID battery polling.');
      }
    } catch (err) {
      this._log('warn', 'Failed to check running game status before battery poll:', err?.message || err);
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
      const child = child_process.execFile(
        helperPath,
        [],
        {
          windowsHide: true,
          timeout: HELPER_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
          encoding: 'utf8'
        },
        (error, stdout, stderr) => {
          this.activeChildren.delete(child);
          resolve({ error, stdout: stdout || '', stderr: stderr || '' });
        }
      );
      this.activeChildren.add(child);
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
      this._evaluateLowBatteryAlerts(this._getEnrichedDevices());
    } catch (parseErr) {
      this.lastError = `Invalid JSON from battery helper: ${parseErr.message}`;
      this._log('warn', this.lastError);
    }

    this.syncTrays();
    this._broadcastUpdate();
    return this.getDevices();
  }

  _buildOverlayMessage(device, threshold, lang, isTest = false) {
    const typeLabel = getTypeLabel(device.type, lang);
    const level = Math.max(0, Math.min(100, Math.round(Number(device.batteryLevel) || 0)));
    const isCritical = threshold <= 5 || level <= 5;
    const title = `${device.displayName} — ${level}%`;

    let subtitle;
    if (lang === 'ua') {
      subtitle = isCritical
        ? `Критичний заряд (${typeLabel})! Підключіть зарядку зараз.`
        : `Низький заряд (${typeLabel}) — залишилось ${level}%. Рекомендуємо підзарядити.`;
      if (isTest) subtitle += ' (Тест)';
    } else if (lang === 'en') {
      subtitle = isCritical
        ? `Critical battery (${typeLabel})! Plug in charger now.`
        : `Low battery (${typeLabel}) — ${level}% remaining. Consider charging soon.`;
      if (isTest) subtitle += ' (Test)';
    } else {
      subtitle = isCritical
        ? `Критический заряд (${typeLabel})! Подключите зарядку сейчас.`
        : `Низкий заряд (${typeLabel}) — осталось ${level}%. Рекомендуем подзарядить.`;
      if (isTest) subtitle += ' (Тест)';
    }

    return { title, subtitle, isCritical };
  }

  _showBatteryOverlay(device, threshold, { isTest = false } = {}) {
    if (!this.overlayManager) {
      return { success: false, error: 'OverlayManager is not initialized' };
    }
    const lang = this._getLang();
    const { title, subtitle, isCritical } = this._buildOverlayMessage(device, threshold, lang, isTest);
    const showFn = typeof this.overlayManager.showNotification === 'function'
      ? this.overlayManager.showNotification.bind(this.overlayManager)
      : this.overlayManager.show.bind(this.overlayManager);

    return showFn({
      type: isCritical ? 'critical' : 'warning',
      icon: device.type || 'battery',
      title,
      subtitle,
      duration: isCritical ? 5000 : 4000,
      sound: this.settings.overlaySound !== false
    });
  }

  _evaluateLowBatteryAlerts(enrichedDevices) {
    if (!Array.isArray(enrichedDevices) || enrichedDevices.length === 0) return;

    const enabledThresholds = BATTERY_THRESHOLDS.filter(
      (th) => this.settings.lowBatteryThresholds[String(th)] !== false
    );

    for (const device of enrichedDevices) {
      const deviceId = device.deviceId;
      let notifiedSet = this.notifiedThresholdsByDevice.get(deviceId);

      // Anti-spam hysteresis reset: clear a threshold once battery rises by +5% or more above it
      if (notifiedSet && notifiedSet.size > 0) {
        for (const th of Array.from(notifiedSet)) {
          if (device.batteryLevel >= th + RESET_HYSTERESIS_PCT) {
            notifiedSet.delete(th);
          }
        }
        if (notifiedSet.size === 0) {
          this.notifiedThresholdsByDevice.delete(deviceId);
          notifiedSet = undefined;
        }
      }

      // Never alert while device is actively charging
      if (device.isCharging) continue;

      // Respect global and per-device notification settings
      if (!this.settings.enabled || !this.settings.lowBatteryNotify || !device.notifyEnabledForDevice) {
        continue;
      }

      if (enabledThresholds.length === 0) continue;

      const crossed = enabledThresholds.filter(
        (th) => device.batteryLevel <= th && !(notifiedSet && notifiedSet.has(th))
      );
      if (crossed.length === 0) continue;

      // Pick the most urgent (lowest) crossed threshold to avoid multi-toast bursts
      const targetThreshold = Math.min(...crossed);
      if (!notifiedSet) {
        notifiedSet = new Set();
        this.notifiedThresholdsByDevice.set(deviceId, notifiedSet);
      }
      for (const th of BATTERY_THRESHOLDS) {
        if (th >= targetThreshold) {
          notifiedSet.add(th);
        }
      }

      this._showBatteryOverlay(device, targetThreshold, { isTest: false });
    }
  }

  testOverlay(options = {}) {
    const lang = this._getLang();
    const enriched = this._getEnrichedDevices();
    const firstDevice = enriched[0] || null;

    const fallbackName = lang === 'ua'
      ? 'Бездротова миша'
      : lang === 'en'
        ? 'Wireless Mouse'
        : 'Беспроводная мышь';

    const enabledThresholds = BATTERY_THRESHOLDS.filter(
      (th) => this.settings.lowBatteryThresholds[String(th)] !== false
    );
    const defaultLevel = enabledThresholds.length > 0 ? Math.min(...enabledThresholds) : 5;
    const requestedLevel = Number(options?.level);
    const level = Number.isFinite(requestedLevel)
      ? Math.max(1, Math.min(100, Math.round(requestedLevel)))
      : defaultLevel;

    const sampleDevice = {
      displayName: options?.name || firstDevice?.displayName || fallbackName,
      type: options?.type || firstDevice?.type || 'mouse',
      batteryLevel: level
    };

    return this._showBatteryOverlay(sampleDevice, level, { isTest: true });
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
    this._stopGameResumeWatcher();
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const child of this.activeChildren) {
      try {
        if (child && !child.killed) child.kill();
      } catch {}
    }
    this.activeChildren.clear();
    this._destroyAllTrays();
    this.iconCache.clear();
    this.notifiedThresholdsByDevice.clear();
  }
}
