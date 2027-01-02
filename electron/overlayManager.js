import { BrowserWindow, screen, ipcMain, Notification } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OVERLAY_WIDTH = 430;
const OVERLAY_HEIGHT = 120;
const MAX_QUEUE_SIZE = 20;
const DEFAULT_DURATION_MS = 4200;
const MIN_DURATION_MS = 2000;
const MAX_DURATION_MS = 15000;
const BETWEEN_NOTIFICATIONS_GAP_MS = 180;

const VALID_TYPES = new Set(['power_outage', 'battery', 'info', 'warning', 'critical']);
const VALID_POSITIONS = new Set(['top-center', 'top-right']);
const VALID_ICONS = new Set(['mouse', 'keyboard', 'headset', 'microphone', 'battery', 'other']);

export class OverlayNotificationManager {
  constructor({ store = null, logger = null, iconPath = null } = {}) {
    this.store = store;
    this.logger = logger;
    this.iconPath = iconPath;
    this.overlayWindow = null;
    this.readyPromise = null;
    this.queue = [];
    this.isProcessing = false;
    this.currentResolve = null;
    this.currentId = null;
    this.safetyTimer = null;
    this.gapTimer = null;
    this.seq = 0;
    this.destroyed = false;

    this._onAnimationDone = (_event, id) => {
      if (id && id === this.currentId && this.currentResolve) {
        this._finishCurrent();
      }
    };
    ipcMain.on('overlay:animation-done', this._onAnimationDone);
  }

  _log(level, ...args) {
    if (this.logger && typeof this.logger[level] === 'function') {
      this.logger[level]('[OverlayManager]', ...args);
    } else if (level === 'error') {
      console.error('[OverlayManager]', ...args);
    } else if (level === 'warn') {
      console.warn('[OverlayManager]', ...args);
    }
  }

  _normalizePayload(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const type = VALID_TYPES.has(input.type) ? input.type : 'info';
    const title = String(input.title || 'Industrial Hub').trim().slice(0, 120);
    const subtitleRaw = input.subtitle ?? input.body ?? input.message ?? '';
    const subtitle = String(subtitleRaw).trim().slice(0, 240);

    let duration = Number(input.duration);
    if (!Number.isFinite(duration)) duration = DEFAULT_DURATION_MS;
    duration = Math.max(MIN_DURATION_MS, Math.min(MAX_DURATION_MS, Math.round(duration)));

    const storedPos = this.store ? this.store.get('overlayPosition') : null;
    const requestedPos = input.position || storedPos || 'top-center';
    const position = VALID_POSITIONS.has(requestedPos) ? requestedPos : 'top-center';
    const icon = VALID_ICONS.has(input.icon) ? input.icon : null;

    return {
      id: ++this.seq,
      type,
      icon,
      title,
      subtitle,
      duration,
      sound: input.sound !== false,
      position,
      fallbackToSystemNotification: input.fallbackToSystemNotification !== false,
      alsoSystemNotification: Boolean(input.alsoSystemNotification)
    };
  }

  _computeBounds(position) {
    let display;
    try {
      const cursor = screen.getCursorScreenPoint();
      display = screen.getDisplayNearestPoint(cursor);
    } catch {
      display = null;
    }
    if (!display) {
      display = screen.getPrimaryDisplay();
    }
    const bounds = display?.bounds || { x: 0, y: 0, width: 1920, height: 1080 };
    const y = bounds.y + 18;
    const x = position === 'top-right'
      ? bounds.x + Math.max(12, bounds.width - OVERLAY_WIDTH - 20)
      : bounds.x + Math.round((bounds.width - OVERLAY_WIDTH) / 2);

    return { x, y, width: OVERLAY_WIDTH, height: OVERLAY_HEIGHT };
  }

  async _ensureWindow(position) {
    if (this.destroyed) return null;

    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      if (this.readyPromise) {
        await this.readyPromise;
      }
      return this.overlayWindow;
    }

    const bounds = this._computeBounds(position);
    const winOptions = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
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
      show: false,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: {
        preload: path.join(__dirname, 'overlayPreload.js'),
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
    const overlayHtmlPath = path.resolve(__dirname, 'overlay.html');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, navigationUrl) => {
      try {
        const parsed = new URL(navigationUrl);
        if (
          parsed.protocol === 'file:' &&
          path.resolve(fileURLToPath(parsed)).toLowerCase() === overlayHtmlPath.toLowerCase()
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

    win.on('closed', () => {
      if (this.overlayWindow === win) {
        this.overlayWindow = null;
        this.readyPromise = null;
      }
    });

    win.webContents.on('render-process-gone', (_event, details) => {
      this._log('warn', 'Overlay renderer exited unexpectedly:', details?.reason);
      if (this.overlayWindow === win) {
        this.overlayWindow = null;
        this.readyPromise = null;
      }
      this._finishCurrent();
    });

    this.overlayWindow = win;
    this.readyPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Overlay load timeout')), 5000);
      win.webContents.once('did-finish-load', () => {
        clearTimeout(timeout);
        resolve();
      });
      win.webContents.once('did-fail-load', (_e, code, desc) => {
        clearTimeout(timeout);
        reject(new Error(`Overlay load failed (${code}): ${desc}`));
      });
    });

    try {
      await win.loadFile(path.join(__dirname, 'overlay.html'));
      await this.readyPromise;
      return win;
    } catch (err) {
      if (this.overlayWindow === win) {
        this.overlayWindow = null;
        this.readyPromise = null;
      }
      try {
        if (!win.isDestroyed()) win.destroy();
      } catch {}
      throw err;
    }
  }

  _showSystemNotification(item) {
    try {
      if (!Notification.isSupported()) return false;
      const notif = new Notification({
        title: item.title,
        body: item.subtitle || '',
        icon: this.iconPath || undefined,
        silent: !item.sound
      });
      notif.show();
      return true;
    } catch (err) {
      this._log('warn', 'System notification fallback failed:', err?.message || err);
      return false;
    }
  }

  _finishCurrent() {
    if (this.safetyTimer) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    const resolve = this.currentResolve;
    this.currentResolve = null;
    this.currentId = null;
    if (resolve) resolve();
  }

  async _displayItem(item) {
    if (item.alsoSystemNotification) {
      this._showSystemNotification(item);
    }

    try {
      const win = await this._ensureWindow(item.position);
      if (!win || win.isDestroyed() || this.destroyed) {
        if (item.fallbackToSystemNotification && !item.alsoSystemNotification) {
          this._showSystemNotification(item);
        }
        return;
      }

      const bounds = this._computeBounds(item.position);
      win.setBounds(bounds, false);
      win.setAlwaysOnTop(true, 'screen-saver');
      // Pure OS-level click-through without mouse-move wakeups
    win.setIgnoreMouseEvents(true);
      win.setFocusable(false);
      // NEVER call show() or focus() — showInactive() keeps Rust/game focus untouched
      win.showInactive();

      await new Promise((resolve) => {
        this.currentId = item.id;
        this.currentResolve = resolve;
        this.safetyTimer = setTimeout(() => {
          this._finishCurrent();
        }, item.duration + 750);

        if (!win.isDestroyed()) {
          win.webContents.send('overlay:render', item);
        } else {
          this._finishCurrent();
        }
      });
    } catch (err) {
      this._log('warn', 'Failed to display overlay notification:', err?.message || err);
      if (item.fallbackToSystemNotification && !item.alsoSystemNotification) {
        this._showSystemNotification(item);
      }
    }
  }

  async _processQueue() {
    if (this.isProcessing || this.destroyed) return;
    this.isProcessing = true;

    try {
      while (this.queue.length > 0 && !this.destroyed) {
        const nextItem = this.queue.shift();
        await this._displayItem(nextItem);

        if (this.queue.length > 0 && !this.destroyed) {
          await new Promise((resolve) => {
            this.gapTimer = setTimeout(resolve, BETWEEN_NOTIFICATIONS_GAP_MS);
          });
          this.gapTimer = null;
        }
      }
    } finally {
      this.isProcessing = false;
      if (this.queue.length === 0 && this.overlayWindow && !this.overlayWindow.isDestroyed()) {
        try {
          this.overlayWindow.hide();
        } catch {}
      }
    }
  }

  show(payload) {
    if (this.destroyed) {
      return { success: false, error: 'OverlayManager destroyed' };
    }
    const item = this._normalizePayload(payload);
    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.queue.shift();
    }
    this.queue.push(item);
    this._processQueue();
    return { success: true, id: item.id, queued: this.queue.length };
  }

  showNotification(payload) {
    return this.show(payload);
  }

  test(options = {}) {
    const type = VALID_TYPES.has(options?.type) ? options.type : 'power_outage';
    const presets = {
      power_outage: {
        title: 'Відключення світла — тест оверлея',
        subtitle: 'Черга 1.1: планове відключення через 15 хв (14:30–18:00)'
      },
      battery: {
        title: 'Низький заряд батареї — тест',
        subtitle: 'Залишилось 20% заряду. Рекомендуємо зберегти прогрес.'
      },
      warning: {
        title: 'Попередження Industrial Hub',
        subtitle: 'Оверлей працює поверх вікон без перехоплення фокусу.'
      },
      critical: {
        title: 'Критичне сповіщення — тест',
        subtitle: 'Термінове попередження поверх активного вікна.'
      },
      info: {
        title: 'Industrial Hub — тест оверлея',
        subtitle: 'Компактні сповіщення готові до роботи.'
      }
    };

    const preset = presets[type] || presets.power_outage;
    return this.show({
      type,
      title: options?.title || preset.title,
      subtitle: options?.subtitle || preset.subtitle,
      duration: options?.duration || 4000,
      sound: options?.sound !== false,
      position: options?.position
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.queue = [];
    if (this.gapTimer) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
    this._finishCurrent();
    ipcMain.removeListener('overlay:animation-done', this._onAnimationDone);
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      try {
        this.overlayWindow.destroy();
      } catch {}
    }
    this.overlayWindow = null;
    this.readyPromise = null;
  }
}
