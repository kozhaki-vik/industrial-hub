import { BrowserWindow, screen, powerMonitor } from 'electron';
import child_process from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STORE_KEY = 'seasonalEffects';
const GAME_POLL_INTERVAL_MS = 10000;
const CLOCK_TICK_INTERVAL_MS = 1000;
const FIREWORKS_DURATION_MS = 120000; // 2 minutes (00:00:00 - 00:02:00)
const DISPLAY_REBUILD_DEBOUNCE_MS = 300;
const INTERACTION_RESUME_DEBOUNCE_MS = 180;
const VALID_MODES = new Set(['auto', 'snow', 'leaves', 'off']);
const VALID_FPS_OPTIONS = new Set([30, 60, 120]);

export const DEFAULT_SEASONAL_SETTINGS = {
  enabled: false,
  mode: 'auto',
  intensity: 60,
  maxSnowHeightPx: 34,
  targetFps: 60,
  fireworksEnabled: true,
  fireworksVolume: 70,
  lastFireworksYear: null
};

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = VALID_MODES.has(src.mode) ? src.mode : DEFAULT_SEASONAL_SETTINGS.mode;

  let intensity = Number(src.intensity);
  if (!Number.isFinite(intensity)) intensity = DEFAULT_SEASONAL_SETTINGS.intensity;
  intensity = Math.max(10, Math.min(100, Math.round(intensity)));

  let maxSnowHeightPx = Number(src.maxSnowHeightPx);
  if (!Number.isFinite(maxSnowHeightPx)) maxSnowHeightPx = DEFAULT_SEASONAL_SETTINGS.maxSnowHeightPx;
  // Strictly cap at 38 CSS px (~1.0 cm at 96 DPI, scales automatically with devicePixelRatio)
  maxSnowHeightPx = Math.max(8, Math.min(38, Math.round(maxSnowHeightPx)));

  let targetFps = Number(src.targetFps);
  if (!VALID_FPS_OPTIONS.has(targetFps)) targetFps = DEFAULT_SEASONAL_SETTINGS.targetFps;

  let fireworksVolume = Number(src.fireworksVolume);
  if (!Number.isFinite(fireworksVolume)) fireworksVolume = DEFAULT_SEASONAL_SETTINGS.fireworksVolume;
  fireworksVolume = Math.max(0, Math.min(100, Math.round(fireworksVolume)));

  const lastFireworksYear = Number.isInteger(src.lastFireworksYear) ? src.lastFireworksYear : null;

  return {
    enabled: Boolean(src.enabled),
    mode,
    intensity,
    maxSnowHeightPx,
    targetFps,
    fireworksEnabled: src.fireworksEnabled !== false,
    fireworksVolume,
    lastFireworksYear
  };
}

export function resolveSeasonForDate(date = new Date()) {
  const month = date.getMonth(); // 0 = Jan, 11 = Dec
  if (month === 11 || month === 0 || month === 1) return 'snow';
  if (month === 8 || month === 9 || month === 10) return 'leaves';
  return 'none';
}

export function resolveEffectiveEffect(settings, previewMode = null, date = new Date()) {
  if (previewMode === 'snow' || previewMode === 'leaves') {
    return previewMode;
  }
  if (!settings || !settings.enabled) {
    return 'none';
  }
  if (settings.mode === 'snow' || settings.mode === 'leaves') {
    return settings.mode;
  }
  if (settings.mode === 'off') {
    return 'none';
  }
  return resolveSeasonForDate(date);
}

function getWindowHwndString(win) {
  if (!win || win.isDestroyed()) return null;
  try {
    const buf = win.getNativeWindowHandle();
    if (!buf || buf.length < 4) return null;
    const hwndBigInt = buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
    return hwndBigInt > 0n ? hwndBigInt.toString() : null;
  } catch {
    return null;
  }
}

export class SeasonalOverlayManager {
  constructor({
    store = null,
    logger = null,
    getNativeHelperPath = null,
    checkGameRunning = null,
    getMainWindow = null
  } = {}) {
    this.store = store;
    this.logger = logger;
    this.getNativeHelperPath = getNativeHelperPath;
    this.checkGameRunning = checkGameRunning;
    this.getMainWindow = getMainWindow;

    this.settings = sanitizeSettings(this.store ? this.store.get(STORE_KEY) : null);
    this.previewMode = null; // null | 'snow' | 'leaves'
    this.fireworksActive = false;
    this.fireworksIsTest = false;
    this.fireworksEndsAt = 0;
    this.fireworksStopTimer = null;

    this.pausedByGame = false;
    this.pausedGameName = null;
    this.pausedBySystem = false;
    this.hostWindowInteracting = false;
    this.interactionResumeTimer = null;
    this.isCheckingGame = false;
    this.gamePollTimer = null;
    this.clockTimer = null;
    this.displayRebuildTimer = null;
    this.trackerRestartTimer = null;

    this.overlays = new Map(); // displayId -> { win, display, physRect, scaleFactor, isPrimary, ready, lastSentWindowsSig }
    this.trackerProcess = null;
    this.trackerBuffer = '';
    this.lastPhysicalWindows = [];
    this.reconcileInProgress = false;
    this.reconcilePending = false;
    this.destroyed = false;

    this._onSystemPause = () => {
      if (this.destroyed || this.pausedBySystem) return;
      this.pausedBySystem = true;
      this._stopWindowTracker();
      this._sendActionToOverlays({ type: 'pause-system' });
    };

    this._onSystemResume = () => {
      if (this.destroyed || !this.pausedBySystem) return;
      this.pausedBySystem = false;
      for (const entry of this.overlays.values()) {
        entry.lastSentWindowsSig = null;
      }
      this._reconcile();
      this._sendActionToOverlays({ type: 'resume-system' });
    };

    this._onDisplayChange = () => {
      if (this.destroyed) return;
      if (this.displayRebuildTimer) {
        clearTimeout(this.displayRebuildTimer);
      }
      this.displayRebuildTimer = setTimeout(() => {
        this.displayRebuildTimer = null;
        if (this.destroyed) return;
        if (this.overlays.size > 0) {
          this._destroyOverlayWindows();
          this._reconcile();
        }
      }, DISPLAY_REBUILD_DEBOUNCE_MS);
    };
  }

  _log(level, ...args) {
    if (this.logger && typeof this.logger[level] === 'function') {
      this.logger[level]('[SeasonalOverlay]', ...args);
    } else if (level === 'error') {
      console.error('[SeasonalOverlay]', ...args);
    } else if (level === 'warn') {
      console.warn('[SeasonalOverlay]', ...args);
    }
  }

  start() {
    if (this.destroyed || this.started) return;
    this.started = true;
    screen.on('display-added', this._onDisplayChange);
    screen.on('display-removed', this._onDisplayChange);
    screen.on('display-metrics-changed', this._onDisplayChange);
    try {
      powerMonitor.on('suspend', this._onSystemPause);
      powerMonitor.on('lock-screen', this._onSystemPause);
      powerMonitor.on('resume', this._onSystemResume);
      powerMonitor.on('unlock-screen', this._onSystemResume);
    } catch {}

    this._syncBackgroundTimers({ skipImmediatePoll: true });
    if (this._needsBackgroundMonitoring()) {
      this._pollGameStatus()
        .then(() => {
          if (!this.destroyed) {
            this._reconcile();
          }
        })
        .catch(() => {
          if (!this.destroyed) {
            this._reconcile();
          }
        });
    } else {
      this._reconcile();
    }
  }

  notifyHostWindowInteraction(debounceMs = INTERACTION_RESUME_DEBOUNCE_MS) {
    if (this.destroyed || this.overlays.size === 0) return;

    if (!this.hostWindowInteracting) {
      this.hostWindowInteracting = true;
      this._sendActionToOverlays({ type: 'pause-interaction' });
    }

    if (this.interactionResumeTimer) {
      clearTimeout(this.interactionResumeTimer);
    }
    this.interactionResumeTimer = setTimeout(() => {
      this.interactionResumeTimer = null;
      if (this.destroyed) return;
      this.hostWindowInteracting = false;
      if (this.lastPhysicalWindows.length > 0) {
        for (const entry of this.overlays.values()) {
          entry.lastSentWindowsSig = null;
        }
        this._broadcastWindowsToOverlays(this.lastPhysicalWindows);
      }
      this._sendActionToOverlays({ type: 'resume-interaction' });
    }, debounceMs);
  }

  getSettings() {
    return { ...this.settings };
  }

  updateSettings(patch = {}) {
    if (this.destroyed) return this.getSettings();
    const prev = this.settings;
    const merged = sanitizeSettings({
      ...this.settings,
      ...(patch && typeof patch === 'object' ? patch : {})
    });
    this.settings = merged;
    if (this.store) {
      this.store.set(STORE_KEY, this.settings);
    }
    const structuralChange =
      prev.enabled !== merged.enabled ||
      prev.mode !== merged.mode ||
      prev.fireworksEnabled !== merged.fireworksEnabled;

    this._syncBackgroundTimers();
    if (structuralChange || (this._needsOverlayVisible() && this.overlays.size === 0)) {
      this._reconcile();
    }
    this._broadcastStateToOverlays();
    this._emitStatus();
    return this.getSettings();
  }

  getStatus() {
    const now = Date.now();
    const effectiveEffect = resolveEffectiveEffect(this.settings, this.previewMode);
    const fireworksRemainingSec = this.fireworksActive && this.fireworksEndsAt > now
      ? Math.max(0, Math.ceil((this.fireworksEndsAt - now) / 1000))
      : 0;

    return {
      settings: this.getSettings(),
      effectiveEffect,
      detectedSeason: resolveSeasonForDate(),
      ambientActive: !this.pausedByGame && effectiveEffect !== 'none',
      fireworksActive: this.fireworksActive,
      fireworksIsTest: this.fireworksIsTest,
      fireworksRemainingSec,
      previewMode: this.previewMode,
      pausedByGame: this.pausedByGame,
      pausedGameName: this.pausedGameName,
      overlayCount: this.overlays.size,
      trackedWindowCount: this.lastPhysicalWindows.length,
      trackerRunning: Boolean(this.trackerProcess && !this.trackerProcess.killed)
    };
  }

  _emitStatus() {
    const mainWin = typeof this.getMainWindow === 'function' ? this.getMainWindow() : null;
    if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
      try {
        mainWin.webContents.send('seasonal:status', this.getStatus());
      } catch {}
    }
  }

  _needsBackgroundMonitoring() {
    return Boolean(this.settings.enabled || this.previewMode || this.fireworksActive);
  }

  _needsOverlayVisible() {
    if (this.pausedByGame || this.destroyed) return false;
    const effective = resolveEffectiveEffect(this.settings, this.previewMode);
    return effective !== 'none' || this.fireworksActive;
  }

  _needsWindowTracker() {
    if (this.pausedByGame || this.pausedBySystem || this.destroyed) return false;
    const effective = resolveEffectiveEffect(this.settings, this.previewMode);
    return effective === 'snow' || effective === 'leaves';
  }

  _syncBackgroundTimers({ skipImmediatePoll = false } = {}) {
    if (this.destroyed) return;

    const shouldMonitor = this._needsBackgroundMonitoring();
    if (shouldMonitor && !this.gamePollTimer) {
      if (!skipImmediatePoll) {
        this._pollGameStatus();
      }
      this.gamePollTimer = setInterval(() => {
        this._pollGameStatus();
      }, GAME_POLL_INTERVAL_MS);
    } else if (!shouldMonitor && this.gamePollTimer) {
      clearInterval(this.gamePollTimer);
      this.gamePollTimer = null;
      if (this.pausedByGame) {
        this.pausedByGame = false;
        this.pausedGameName = null;
      }
    }

    const shouldTickClock = Boolean((this.settings.enabled && this.settings.fireworksEnabled) || this.fireworksActive);
    if (shouldTickClock && !this.clockTimer) {
      this.clockTimer = setInterval(() => {
        this._onClockTick();
      }, CLOCK_TICK_INTERVAL_MS);
    } else if (!shouldTickClock && this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
  }

  async _pollGameStatus() {
    if (this.destroyed || this.isCheckingGame || typeof this.checkGameRunning !== 'function') return;
    this.isCheckingGame = true;
    try {
      const res = await this.checkGameRunning();
      if (this.destroyed) return;

      const isRunning = Boolean(res && res.running);
      const gameName = isRunning ? (res.runningGameName || (res.rustRunning ? 'Rust' : 'Steam Game')) : null;

      if (isRunning && !this.pausedByGame) {
        this.pausedByGame = true;
        this.pausedGameName = gameName;
        this._log('info', `Game detected (${gameName}), pausing seasonal overlay (0% CPU/GPU).`);

        if (this.fireworksActive) {
          this._stopFireworksInternal({ silent: true });
        }
        this._stopWindowTracker();
        this._destroyOverlayWindows();
        this._emitStatus();
      } else if (isRunning && this.pausedByGame && gameName !== this.pausedGameName) {
        this.pausedGameName = gameName;
        this._emitStatus();
      } else if (!isRunning && this.pausedByGame) {
        this.pausedByGame = false;
        this.pausedGameName = null;
        this._log('info', 'Game closed, resuming seasonal overlay.');
        await this._reconcile();
        this._emitStatus();
      }
    } catch (err) {
      this._log('warn', 'Game status check failed:', err?.message || err);
    } finally {
      this.isCheckingGame = false;
    }
  }

  _onClockTick() {
    if (this.destroyed) return;

    if (this.fireworksActive) {
      if (Date.now() >= this.fireworksEndsAt) {
        this._stopFireworksInternal();
        return;
      }
      this._emitStatus();
    }

    // Strict local PC time check for New Year's midnight: Jan 1, 00:00:00 - 00:01:59
    if (!this.settings.enabled || !this.settings.fireworksEnabled || this.pausedByGame || this.fireworksActive) {
      return;
    }

    const now = new Date();
    const isNewYearWindow =
      now.getMonth() === 0 &&
      now.getDate() === 1 &&
      now.getHours() === 0 &&
      now.getMinutes() < 2;

    if (!isNewYearWindow) return;

    const year = now.getFullYear();
    if (this.settings.lastFireworksYear === year) return;

    const elapsedMs = (now.getMinutes() * 60 + now.getSeconds()) * 1000 + now.getMilliseconds();
    const remainingMs = Math.max(5000, FIREWORKS_DURATION_MS - elapsedMs);

    this.settings = {
      ...this.settings,
      lastFireworksYear: year
    };
    if (this.store) {
      this.store.set(STORE_KEY, this.settings);
    }

    this._log('info', `Triggering New Year ${year} fireworks show for ${Math.round(remainingMs / 1000)}s!`);
    this._startFireworksInternal({ durationMs: remainingMs, isTest: false });
  }

  async testFireworks() {
    if (this.destroyed) return { success: false, error: 'Manager destroyed' };
    if (typeof this.checkGameRunning === 'function') {
      try {
        const res = await this.checkGameRunning();
        if (res && res.running) {
          this.pausedByGame = true;
          this.pausedGameName = res.runningGameName || (res.rustRunning ? 'Rust' : 'Steam Game');
          this._emitStatus();
          return {
            success: false,
            pausedByGame: true,
            gameName: this.pausedGameName,
            error: `Game running: ${this.pausedGameName}`
          };
        }
      } catch {}
    }

    await this._startFireworksInternal({ durationMs: FIREWORKS_DURATION_MS, isTest: true });
    return { success: true, status: this.getStatus() };
  }

  stopFireworks() {
    this._stopFireworksInternal();
    return { success: true, status: this.getStatus() };
  }

  async startPreview(effect) {
    if (this.destroyed) return { success: false, error: 'Manager destroyed' };
    if (effect !== 'snow' && effect !== 'leaves') {
      return { success: false, error: 'Invalid preview effect' };
    }
    this.previewMode = effect;
    this._syncBackgroundTimers({ skipImmediatePoll: true });
    await this._pollGameStatus();
    await this._reconcile();
    this._broadcastStateToOverlays();
    this._emitStatus();
    return { success: true, status: this.getStatus() };
  }

  stopPreview() {
    this.previewMode = null;
    this._syncBackgroundTimers();
    this._reconcile();
    this._broadcastStateToOverlays();
    this._emitStatus();
    return { success: true, status: this.getStatus() };
  }

  clearSnowdrifts() {
    this._sendActionToOverlays({ type: 'clear-drifts' });
    return { success: true };
  }

  async _startFireworksInternal({ durationMs = FIREWORKS_DURATION_MS, isTest = false } = {}) {
    if (this.destroyed || this.pausedByGame) return;

    if (this.fireworksStopTimer) {
      clearTimeout(this.fireworksStopTimer);
      this.fireworksStopTimer = null;
    }

    this.fireworksActive = true;
    this.fireworksIsTest = Boolean(isTest);
    this.fireworksEndsAt = Date.now() + durationMs;

    this._syncBackgroundTimers();
    await this._reconcile();
    this._broadcastStateToOverlays();
    this._sendActionToOverlays({
      type: 'start-fireworks',
      durationMs,
      volume: this.settings.fireworksVolume
    });

    this.fireworksStopTimer = setTimeout(() => {
      this._stopFireworksInternal();
    }, durationMs + 500);

    this._emitStatus();
  }

  _stopFireworksInternal({ silent = false } = {}) {
    if (this.fireworksStopTimer) {
      clearTimeout(this.fireworksStopTimer);
      this.fireworksStopTimer = null;
    }
    const wasActive = this.fireworksActive;
    this.fireworksActive = false;
    this.fireworksIsTest = false;
    this.fireworksEndsAt = 0;

    if (wasActive && !silent) {
      this._sendActionToOverlays({ type: 'stop-fireworks' });
    }
    this._syncBackgroundTimers();
    this._reconcile();
    this._broadcastStateToOverlays();
    if (!silent) {
      this._emitStatus();
    }
  }

  async _reconcile() {
    if (this.destroyed) return;
    if (this.reconcileInProgress) {
      this.reconcilePending = true;
      return;
    }
    this.reconcileInProgress = true;

    try {
      const shouldShow = this._needsOverlayVisible();
      const shouldTrack = this._needsWindowTracker();

      if (!shouldShow) {
        this._stopWindowTracker();
        this._destroyOverlayWindows();
        return;
      }

      await this._ensureOverlayWindows();

      if (this.destroyed || !this._needsOverlayVisible()) {
        this._stopWindowTracker();
        this._destroyOverlayWindows();
        return;
      }

      if (shouldTrack) {
        this._ensureWindowTracker();
        this._sendExcludeHwndsToTracker();
      } else {
        this._stopWindowTracker();
        this.lastPhysicalWindows = [];
        this._broadcastWindowsToOverlays([]);
      }

      this._broadcastStateToOverlays();
    } catch (err) {
      this._log('error', 'Reconcile error:', err?.message || err);
    } finally {
      this.reconcileInProgress = false;
      if (this.reconcilePending && !this.destroyed) {
        this.reconcilePending = false;
        this._reconcile();
      }
    }
  }

  async _ensureOverlayWindows() {
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    const activeIds = new Set(displays.map((d) => d.id));

    // Remove stale display overlays
    for (const [id, entry] of this.overlays.entries()) {
      if (!activeIds.has(id) || !entry.win || entry.win.isDestroyed()) {
        try {
          if (entry.win && !entry.win.isDestroyed()) entry.win.destroy();
        } catch {}
        this.overlays.delete(id);
      }
    }

    const loadPromises = [];
    for (const display of displays) {
      if (this.overlays.has(display.id)) {
        const existing = this.overlays.get(display.id);
        existing.display = display;
        existing.scaleFactor = display.scaleFactor || 1;
        existing.isPrimary = display.id === primaryDisplay.id;
        try {
          existing.physRect = screen.dipToScreenRect(null, display.bounds);
        } catch {
          existing.physRect = {
            x: Math.round(display.bounds.x * existing.scaleFactor),
            y: Math.round(display.bounds.y * existing.scaleFactor),
            width: Math.round(display.bounds.width * existing.scaleFactor),
            height: Math.round(display.bounds.height * existing.scaleFactor)
          };
        }
        continue;
      }

      const bounds = display.bounds;
      const scaleFactor = display.scaleFactor || 1;
      let physRect;
      try {
        physRect = screen.dipToScreenRect(null, bounds);
      } catch {
        physRect = {
          x: Math.round(bounds.x * scaleFactor),
          y: Math.round(bounds.y * scaleFactor),
          width: Math.round(bounds.width * scaleFactor),
          height: Math.round(bounds.height * scaleFactor)
        };
      }

      const winOptions = {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        focusable: false,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'seasonalOverlayPreload.js'),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webviewTag: false,
          backgroundThrottling: false
        }
      };

      if (process.platform === 'win32') {
        winOptions.type = 'toolbar';
      }

      const win = new BrowserWindow(winOptions);
      const seasonalHtmlPath = path.resolve(__dirname, 'seasonalOverlay.html');
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (event, navigationUrl) => {
        try {
          const parsed = new URL(navigationUrl);
          if (
            parsed.protocol === 'file:' &&
            path.resolve(fileURLToPath(parsed)).toLowerCase() === seasonalHtmlPath.toLowerCase()
          ) {
            return;
          }
        } catch {}
        event.preventDefault();
      });
      win.webContents.on('will-attach-webview', (event) => {
        event.preventDefault();
      });

      win.setAlwaysOnTop(true, 'screen-saver');
      try {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      } catch {}
      // Pure OS-level click-through without mouse-move wakeups
      win.setIgnoreMouseEvents(true);
      win.setFocusable(false);

      const entry = {
        win,
        display,
        physRect,
        scaleFactor,
        isPrimary: display.id === primaryDisplay.id,
        ready: false,
        lastSentWindowsSig: null
      };

      this.overlays.set(display.id, entry);

      win.on('closed', () => {
        if (this.overlays.get(display.id)?.win === win) {
          this.overlays.delete(display.id);
        }
      });

      win.webContents.on('render-process-gone', (_e, details) => {
        this._log('warn', `Seasonal overlay renderer exited (${details?.reason})`);
        if (this.overlays.get(display.id)?.win === win) {
          this.overlays.delete(display.id);
        }
      });

      const loadPromise = new Promise((resolve) => {
        const timeout = setTimeout(() => resolve(), 5000);
        win.webContents.once('did-finish-load', () => {
          clearTimeout(timeout);
          entry.ready = true;
          if (!this.destroyed && !win.isDestroyed() && this._needsOverlayVisible()) {
            try {
              win.setBounds(bounds, false);
              win.setAlwaysOnTop(true, 'screen-saver');
              win.setIgnoreMouseEvents(true);
              win.setFocusable(false);
              win.showInactive();
            } catch {}
            this._sendStateToEntry(entry);
            if (this.lastPhysicalWindows.length > 0) {
              this._sendWindowsToEntry(entry, this.lastPhysicalWindows);
            }
          }
          resolve();
        });
        win.webContents.once('did-fail-load', () => {
          clearTimeout(timeout);
          resolve();
        });
      });

      win.loadFile(path.join(__dirname, 'seasonalOverlay.html')).catch((err) => {
        this._log('error', 'Failed to load seasonalOverlay.html:', err?.message || err);
      });

      loadPromises.push(loadPromise);
    }

    if (loadPromises.length > 0) {
      await Promise.all(loadPromises);
    }
  }

  _destroyOverlayWindows() {
    for (const entry of this.overlays.values()) {
      try {
        if (entry.win && !entry.win.isDestroyed()) {
          try {
            entry.win.webContents.send('seasonal:action', { type: 'pause' });
          } catch {}
          entry.win.destroy();
        }
      } catch {}
    }
    this.overlays.clear();
  }

  _buildStatePayload(entry) {
    const now = Date.now();
    const effectiveEffect = resolveEffectiveEffect(this.settings, this.previewMode);
    const remainingMs = this.fireworksActive && this.fireworksEndsAt > now
      ? Math.max(0, this.fireworksEndsAt - now)
      : 0;

    return {
      effectiveEffect,
      intensity: this.settings.intensity,
      maxSnowHeightPx: this.settings.maxSnowHeightPx,
      targetFps: this.settings.targetFps,
      fireworksActive: this.fireworksActive,
      fireworksRemainingMs: remainingMs,
      fireworksVolume: this.settings.fireworksVolume,
      isPrimary: Boolean(entry.isPrimary),
      scaleFactor: entry.scaleFactor || 1
    };
  }

  _sendStateToEntry(entry) {
    if (!entry || !entry.ready || !entry.win || entry.win.isDestroyed()) return;
    try {
      entry.win.webContents.send('seasonal:state', this._buildStatePayload(entry));
    } catch {}
  }

  _broadcastStateToOverlays() {
    for (const entry of this.overlays.values()) {
      this._sendStateToEntry(entry);
    }
  }

  _sendActionToOverlays(action) {
    for (const entry of this.overlays.values()) {
      if (!entry.ready || !entry.win || entry.win.isDestroyed()) continue;
      try {
        entry.win.webContents.send('seasonal:action', action);
      } catch {}
    }
  }

  _getExcludedHwndCsv() {
    const hwnds = [];
    for (const entry of this.overlays.values()) {
      const h = getWindowHwndString(entry.win);
      if (h) hwnds.push(h);
    }
    return hwnds.join(',');
  }

  _sendExcludeHwndsToTracker() {
    if (!this.trackerProcess || this.trackerProcess.killed || !this.trackerProcess.stdin) return;
    try {
      const csv = this._getExcludedHwndCsv();
      this.trackerProcess.stdin.write(`exclude ${csv}\n`);
    } catch {}
  }

  _ensureWindowTracker() {
    if (this.destroyed || process.platform !== 'win32') return;
    if (this.trackerProcess && !this.trackerProcess.killed) return;

    const helperPath = typeof this.getNativeHelperPath === 'function' ? this.getNativeHelperPath() : null;
    if (!helperPath || !fs.existsSync(helperPath)) {
      this._log('warn', 'Native display helper not found for window tracking:', helperPath);
      return;
    }

    const excludeCsv = this._getExcludedHwndCsv();
    const args = ['watch-windows', '--parent-pid', String(process.pid)];
    if (excludeCsv) {
      args.push('--exclude', excludeCsv);
    }

    try {
      const proc = child_process.spawn(helperPath, args, {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.trackerProcess = proc;
      this.trackerBuffer = '';

      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        if (this.trackerProcess !== proc || this.destroyed) return;
        this.trackerBuffer += chunk;
        let nlIndex = this.trackerBuffer.indexOf('\n');
        let latestLine = null;
        while (nlIndex !== -1) {
          const line = this.trackerBuffer.slice(0, nlIndex).trim();
          this.trackerBuffer = this.trackerBuffer.slice(nlIndex + 1);
          if (line.length > 0) latestLine = line;
          nlIndex = this.trackerBuffer.indexOf('\n');
        }
        if (latestLine) {
          this._handleTrackerLine(latestLine);
        }
      });

      proc.stderr.on('data', (chunk) => {
        const text = String(chunk || '').trim();
        if (text) this._log('warn', 'WindowTracker stderr:', text);
      });

      proc.on('exit', (code) => {
        if (this.trackerProcess === proc) {
          this.trackerProcess = null;
          this.trackerBuffer = '';
        }
        if (!this.destroyed && this._needsWindowTracker()) {
          this._log('warn', `WindowTracker exited unexpectedly (code ${code}), restarting in 2s...`);
          if (this.trackerRestartTimer) clearTimeout(this.trackerRestartTimer);
          this.trackerRestartTimer = setTimeout(() => {
            this.trackerRestartTimer = null;
            if (!this.destroyed && this._needsWindowTracker()) {
              this._ensureWindowTracker();
            }
          }, 2000);
        }
      });

      proc.on('error', (err) => {
        this._log('error', 'WindowTracker spawn error:', err?.message || err);
        if (this.trackerProcess === proc) {
          this.trackerProcess = null;
        }
      });
    } catch (err) {
      this._log('error', 'Failed to start WindowTracker:', err?.message || err);
    }
  }

  _stopWindowTracker() {
    if (this.trackerRestartTimer) {
      clearTimeout(this.trackerRestartTimer);
      this.trackerRestartTimer = null;
    }
    const proc = this.trackerProcess;
    this.trackerProcess = null;
    this.trackerBuffer = '';
    if (proc && !proc.killed) {
      try {
        if (proc.stdin && !proc.stdin.destroyed) {
          proc.stdin.write('quit\n');
          proc.stdin.end();
        }
      } catch {}
      try {
        proc.kill();
      } catch {}
    }
  }

  _handleTrackerLine(line) {
    if (line[0] !== '[') return;
    try {
      const parsed = JSON.parse(line);
      if (!Array.isArray(parsed)) return;
      this.lastPhysicalWindows = parsed;
      if (!this.hostWindowInteracting && !this.pausedBySystem) {
        this._broadcastWindowsToOverlays(parsed);
      }
    } catch {
      // Ignore malformed partial line
    }
  }

  _sendWindowsToEntry(entry, physicalWindows) {
    if (!entry || !entry.ready || !entry.win || entry.win.isDestroyed()) return;
    const phys = entry.physRect;
    const sf = entry.scaleFactor || 1;
    const physRight = phys.x + phys.width;
    const physBottom = phys.y + phys.height;

    const localWindows = [];
    let sig = '';
    for (let i = 0; i < physicalWindows.length; i++) {
      const w = physicalWindows[i];
      if (w.right <= phys.x || w.left >= physRight || w.bottom <= phys.y || w.top >= physBottom) {
        continue;
      }
      const left = Math.round((w.left - phys.x) / sf);
      const top = Math.round((w.top - phys.y) / sf);
      const right = Math.round((w.right - phys.x) / sf);
      const bottom = Math.round((w.bottom - phys.y) / sf);
      const hwnd = String(w.hwnd);
      sig += `${hwnd}:${left},${top},${right},${bottom}|`;
      localWindows.push({
        hwnd,
        left,
        top,
        right,
        bottom,
        zIndex: w.zIndex
      });
    }

    if (entry.lastSentWindowsSig === sig) {
      return;
    }
    entry.lastSentWindowsSig = sig;

    try {
      entry.win.webContents.send('seasonal:windows', localWindows);
    } catch {}
  }

  _broadcastWindowsToOverlays(physicalWindows) {
    for (const entry of this.overlays.values()) {
      this._sendWindowsToEntry(entry, physicalWindows);
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;

    try {
      screen.removeListener('display-added', this._onDisplayChange);
      screen.removeListener('display-removed', this._onDisplayChange);
      screen.removeListener('display-metrics-changed', this._onDisplayChange);
      powerMonitor.removeListener('suspend', this._onSystemPause);
      powerMonitor.removeListener('lock-screen', this._onSystemPause);
      powerMonitor.removeListener('resume', this._onSystemResume);
      powerMonitor.removeListener('unlock-screen', this._onSystemResume);
    } catch {}

    if (this.interactionResumeTimer) {
      clearTimeout(this.interactionResumeTimer);
      this.interactionResumeTimer = null;
    }

    if (this.gamePollTimer) {
      clearInterval(this.gamePollTimer);
      this.gamePollTimer = null;
    }
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.fireworksStopTimer) {
      clearTimeout(this.fireworksStopTimer);
      this.fireworksStopTimer = null;
    }
    if (this.displayRebuildTimer) {
      clearTimeout(this.displayRebuildTimer);
      this.displayRebuildTimer = null;
    }

    this._stopWindowTracker();
    this._destroyOverlayWindows();
  }
}
