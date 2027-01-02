const API_BASE = 'https://industrial-hub.duckdns.org/api/power-outages';
const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const CHECK_INTERVAL_MS = 30 * 1000; // 30 seconds local evaluation
const INITIAL_POLL_DELAY_MS = 3000;
const FETCH_TIMEOUT_MS = 8000;
const NOTIFIED_TTL_MS = 36 * 60 * 60 * 1000; // 36 hours
const MAX_NOTIFIED_KEYS = 200;

const VALID_POSITIONS = new Set(['top-center', 'top-right']);

export const DEFAULT_POWER_OUTAGES_CONFIG = {
  region: 'kyiv',
  queue: '1.1',
  remindersEnabled: false,
  remind15Min: true,
  remind5Min: true,
  remindEmergency: true,
  remindPowerOn: false,
  soundEnabled: true,
  overlayPosition: 'top-center'
};

const REGION_NAMES_EN = {
  kyiv: 'Kyiv',
  kyiv_region: 'Kyiv Region',
  dnipro: 'Dnipropetrovsk Region (DTEK)',
  dnipro_cek: 'Dnipropetrovsk Region (CEK)',
  odesa: 'Odesa Region',
  lviv: 'Lviv Region',
  kharkiv: 'Kharkiv Region',
  poltava: 'Poltava Region',
  cherkasy: 'Cherkasy Region',
  zaporizhzhia: 'Zaporizhzhia Region',
  vinnytsia: 'Vinnytsia Region',
  zhytomyr: 'Zhytomyr Region',
  rivne: 'Rivne Region',
  khmelnytskyi: 'Khmelnytskyi Region',
  ivano_frankivsk: 'Ivano-Frankivsk Region',
  zakarpattia: 'Zakarpattia Region',
  ternopil: 'Ternopil Region',
  chernihiv: 'Chernihiv Region',
  kirovohrad: 'Kirovohrad Region',
  volyn: 'Volyn Region',
  sumy: 'Sumy Region',
  mykolaiv: 'Mykolaiv Region',
  chernivtsi: 'Chernivtsi Region'
};

function normalizeLang(raw) {
  const val = String(raw || 'ru').trim().toLowerCase();
  if (val.startsWith('ua') || val.startsWith('uk')) return 'ua';
  if (val.startsWith('en')) return 'en';
  return 'ru';
}

function getRegionName(regionObj, lang, fallbackId = 'kyiv') {
  if (!regionObj || typeof regionObj !== 'object') {
    return REGION_NAMES_EN[fallbackId] || fallbackId;
  }
  if (lang === 'ua') return regionObj.nameUk || regionObj.nameRu || regionObj.id || fallbackId;
  if (lang === 'en') return REGION_NAMES_EN[regionObj.id] || regionObj.nameUk || regionObj.id || fallbackId;
  return regionObj.nameRu || regionObj.nameUk || regionObj.id || fallbackId;
}

function buildMessages(lang, kind, params = {}) {
  const { mins, queue, start, end, regionName, isPossible } = params;

  if (lang === 'ua') {
    const possibleTag = isPossible ? ' (можливе)' : '';
    switch (kind) {
      case 'off15':
        return {
          title: `Відключення світла через ~${mins} хв`,
          subtitle: `Черга ${queue}: ${start}–${end}${possibleTag} • ${regionName}`
        };
      case 'off5':
        return {
          title: `Увага! Світло вимкнуть через ${mins} хв`,
          subtitle: `Черга ${queue}: ${start}–${end}${possibleTag} — збережіть прогрес!`
        };
      case 'on5':
        return {
          title: `Світло увімкнуть через ~${mins} хв`,
          subtitle: `Черга ${queue}: за графіком о ${end} • ${regionName}`
        };
      case 'emergency':
        return {
          title: 'Екстрені відключення світла!',
          subtitle: `${regionName}: діють аварійні відключення поза графіком`
        };
      case 'changed':
        return {
          title: 'Графік відключень оновився',
          subtitle: `Черга ${queue} (${regionName}): перевірте актуальні години`
        };
      case 'test':
      default:
        return {
          title: 'Відключення світла — тест оверлея',
          subtitle: `Черга ${queue} (${regionName}): планове відключення через 15 хв`
        };
    }
  }

  if (lang === 'en') {
    const possibleTag = isPossible ? ' (possible)' : '';
    switch (kind) {
      case 'off15':
        return {
          title: `Power outage in ~${mins} min`,
          subtitle: `Queue ${queue}: ${start}–${end}${possibleTag} • ${regionName}`
        };
      case 'off5':
        return {
          title: `Warning! Power outage in ${mins} min`,
          subtitle: `Queue ${queue}: ${start}–${end}${possibleTag} — save your progress!`
        };
      case 'on5':
        return {
          title: `Power expected back in ~${mins} min`,
          subtitle: `Queue ${queue}: scheduled at ${end} • ${regionName}`
        };
      case 'emergency':
        return {
          title: 'Emergency power outages!',
          subtitle: `${regionName}: unscheduled emergency shutdowns active`
        };
      case 'changed':
        return {
          title: 'Outage schedule updated',
          subtitle: `Queue ${queue} (${regionName}): check updated outage slots`
        };
      case 'test':
      default:
        return {
          title: 'Power Outages — Overlay Test',
          subtitle: `Queue ${queue} (${regionName}): scheduled outage in 15 min`
        };
    }
  }

  // Russian (default)
  const possibleTag = isPossible ? ' (возможное)' : '';
  switch (kind) {
    case 'off15':
      return {
        title: `Отключение света через ~${mins} мин`,
        subtitle: `Очередь ${queue}: ${start}–${end}${possibleTag} • ${regionName}`
      };
    case 'off5':
      return {
        title: `Внимание! Свет отключат через ${mins} мин`,
        subtitle: `Очередь ${queue}: ${start}–${end}${possibleTag} — сохраните прогресс!`
      };
    case 'on5':
      return {
        title: `Свет включат через ~${mins} мин`,
        subtitle: `Очередь ${queue}: по графику в ${end} • ${regionName}`
      };
    case 'emergency':
      return {
        title: 'Экстренные отключения света!',
        subtitle: `${regionName}: действуют аварийные отключения вне графика`
      };
    case 'changed':
      return {
        title: 'График отключений обновился',
        subtitle: `Очередь ${queue} (${regionName}): проверьте актуальные часы`
      };
    case 'test':
    default:
      return {
        title: 'Отключения света — тест оверлея',
        subtitle: `Очередь ${queue} (${regionName}): плановое отключение через 15 мин`
      };
  }
}

export function stitchSlots(todaySchedule, tomorrowSchedule) {
  const raw = [
    ...(todaySchedule?.slots || []),
    ...(tomorrowSchedule?.slots || [])
  ]
    .map((s) => ({
      ...s,
      startMs: Date.parse(s.startsAt),
      endMs: Date.parse(s.endsAt)
    }))
    .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const stitched = [];
  for (const slot of raw) {
    const prev = stitched[stitched.length - 1];
    if (prev && prev.type === slot.type && Math.abs(slot.startMs - prev.endMs) <= 60 * 1000) {
      prev.endMs = Math.max(prev.endMs, slot.endMs);
      prev.endsAt = slot.endsAt;
      prev.end = slot.end;
    } else {
      stitched.push({ ...slot });
    }
  }

  return stitched;
}

export class PowerOutageMonitor {
  constructor({ store = null, overlayManager = null, logger = null, getMainWindow = null } = {}) {
    this.store = store;
    this.overlayManager = overlayManager;
    this.logger = logger;
    this.getMainWindow = getMainWindow;

    this.pollTimer = null;
    this.checkTimer = null;
    this.initialTimer = null;
    this.destroyed = false;
    this.isPolling = false;

    this.lastSchedule = null;
    this.lastPollAt = null;
    this.lastError = null;
    this.lastObservedContextKey = null;
    this.lastObservedSlotsSig = null;

    this.notifiedMap = this._loadNotifiedMap();
  }

  _log(level, ...args) {
    if (this.logger && typeof this.logger[level] === 'function') {
      this.logger[level]('[PowerOutageMonitor]', ...args);
    } else if (level === 'error') {
      console.error('[PowerOutageMonitor]', ...args);
    } else if (level === 'warn') {
      console.warn('[PowerOutageMonitor]', ...args);
    }
  }

  _loadNotifiedMap() {
    try {
      const saved = this.store?.get('powerOutagesNotifiedMap');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        return { ...saved };
      }
    } catch {}
    return {};
  }

  _pruneAndPersistNotifiedMap(nowMs = Date.now()) {
    const entries = Object.entries(this.notifiedMap)
      .filter(([, ts]) => Number.isFinite(ts) && (nowMs - ts) < NOTIFIED_TTL_MS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_NOTIFIED_KEYS);

    this.notifiedMap = Object.fromEntries(entries);
    try {
      this.store?.set('powerOutagesNotifiedMap', this.notifiedMap);
    } catch {}
  }

  _hasNotified(key, nowMs = Date.now()) {
    const ts = this.notifiedMap[key];
    return Number.isFinite(ts) && (nowMs - ts) < NOTIFIED_TTL_MS;
  }

  _markNotified(key, nowMs = Date.now()) {
    this.notifiedMap[key] = nowMs;
    this._pruneAndPersistNotifiedMap(nowMs);
  }

  _sanitizeConfig(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const region = typeof input.region === 'string' && input.region.trim()
      ? input.region.trim().toLowerCase()
      : DEFAULT_POWER_OUTAGES_CONFIG.region;
    const queue = typeof input.queue === 'string' && input.queue.trim()
      ? input.queue.trim()
      : DEFAULT_POWER_OUTAGES_CONFIG.queue;
    const overlayPosition = VALID_POSITIONS.has(input.overlayPosition)
      ? input.overlayPosition
      : (VALID_POSITIONS.has(this.store?.get('overlayPosition'))
          ? this.store.get('overlayPosition')
          : DEFAULT_POWER_OUTAGES_CONFIG.overlayPosition);

    return {
      region,
      queue,
      remindersEnabled: typeof input.remindersEnabled === 'boolean' ? input.remindersEnabled : DEFAULT_POWER_OUTAGES_CONFIG.remindersEnabled,
      remind15Min: typeof input.remind15Min === 'boolean' ? input.remind15Min : DEFAULT_POWER_OUTAGES_CONFIG.remind15Min,
      remind5Min: typeof input.remind5Min === 'boolean' ? input.remind5Min : DEFAULT_POWER_OUTAGES_CONFIG.remind5Min,
      remindEmergency: typeof input.remindEmergency === 'boolean' ? input.remindEmergency : DEFAULT_POWER_OUTAGES_CONFIG.remindEmergency,
      remindPowerOn: typeof input.remindPowerOn === 'boolean' ? input.remindPowerOn : DEFAULT_POWER_OUTAGES_CONFIG.remindPowerOn,
      soundEnabled: typeof input.soundEnabled === 'boolean' ? input.soundEnabled : DEFAULT_POWER_OUTAGES_CONFIG.soundEnabled,
      overlayPosition
    };
  }

  getConfig() {
    const stored = this.store?.get('powerOutagesConfig');
    return this._sanitizeConfig(stored);
  }

  updateConfig(patch = {}) {
    const prev = this.getConfig();
    const next = this._sanitizeConfig({ ...prev, ...(patch && typeof patch === 'object' ? patch : {}) });

    try {
      this.store?.set('powerOutagesConfig', next);
      if (next.overlayPosition !== prev.overlayPosition) {
        this.store?.set('overlayPosition', next.overlayPosition);
      }
    } catch (err) {
      this._log('warn', 'Failed to persist config:', err?.message || err);
    }

    const locationChanged = prev.region !== next.region || prev.queue !== next.queue;
    const enabledJustTurnedOn = !prev.remindersEnabled && next.remindersEnabled;

    if (locationChanged) {
      this._configVersion = (this._configVersion || 0) + 1;
      this.lastObservedContextKey = null;
      this.lastObservedSlotsSig = null;
      this.lastSchedule = null;
      if (this.isPolling) {
        this._pendingRepoll = true;
      }
    }

    this._syncTimers(next.remindersEnabled, { immediatePoll: enabledJustTurnedOn || (next.remindersEnabled && locationChanged) });
    return next;
  }

  getStatus() {
    const config = this.getConfig();
    return {
      running: Boolean(config.remindersEnabled && (this.pollTimer || this.initialTimer) && !this.destroyed),
      remindersEnabled: config.remindersEnabled,
      pollIntervalMs: POLL_INTERVAL_MS,
      lastPollAt: this.lastPollAt,
      lastError: this.lastError,
      lastSchedule: this.lastSchedule
    };
  }

  _notify(payload) {
    if (!this.overlayManager) return { success: false, error: 'Overlay manager unavailable' };
    if (typeof this.overlayManager.show === 'function') {
      return this.overlayManager.show(payload);
    }
    if (typeof this.overlayManager.showNotification === 'function') {
      return this.overlayManager.showNotification(payload);
    }
    return { success: false, error: 'Overlay manager has no show method' };
  }

  testOverlay() {
    const config = this.getConfig();
    const lang = normalizeLang(this.store?.get('language'));
    const regionName = getRegionName(this.lastSchedule?.region, lang, config.region);
    const queue = this.lastSchedule?.queue || config.queue;
    const msg = buildMessages(lang, 'test', { queue, regionName });

    return this._notify({
      type: 'power_outage',
      title: msg.title,
      subtitle: msg.subtitle,
      duration: 4200,
      sound: config.soundEnabled,
      position: config.overlayPosition
    });
  }

  async fetchSchedule(region, queue) {
    const url = `${API_BASE}/schedule?region=${encodeURIComponent(region)}&queue=${encodeURIComponent(queue)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Industrial-Hub-Client/2.24'
        },
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (!data || data.success !== true) {
        throw new Error(data?.error || 'Invalid schedule payload');
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  evaluateSchedule(schedule, nowMs = Date.now(), { allowChangeAlert = false } = {}) {
    const config = this.getConfig();
    if (!config.remindersEnabled || !schedule) return [];

    const lang = normalizeLang(this.store?.get('language'));
    const regionId = schedule.region?.id || config.region;
    const regionName = getRegionName(schedule.region, lang, regionId);
    const queue = schedule.queue || config.queue;
    const triggered = [];

    // 1. Emergency shutdowns & unexpected schedule changes (only on fresh network polls)
    if (allowChangeAlert) {
      const todayDate = schedule.todaySchedule?.date || '';
      const contextKey = `${regionId}|${queue}|${todayDate}`;
      const slotsSig = (schedule.todaySchedule?.slots || [])
        .map((s) => `${s.start}-${s.end}:${s.type}`)
        .join(',');

      if (config.remindEmergency) {
        const isEmergency =
          schedule.currentStatus === 'emergency' ||
          schedule.todaySchedule?.status === 'emergency_shutdowns';

        if (isEmergency) {
          const key = `${regionId}|${queue}|emergency|${todayDate}`;
          if (!this._hasNotified(key, nowMs)) {
            this._markNotified(key, nowMs);
            const msg = buildMessages(lang, 'emergency', { queue, regionName });
            const payload = {
              type: 'critical',
              title: msg.title,
              subtitle: msg.subtitle,
              duration: 5000,
              sound: config.soundEnabled,
              position: config.overlayPosition
            };
            this._notify(payload);
            triggered.push({ kind: 'emergency', key, payload });
          }
        } else if (
          this.lastObservedContextKey === contextKey &&
          this.lastObservedSlotsSig !== null &&
          this.lastObservedSlotsSig !== slotsSig &&
          schedule.todaySchedule?.status === 'schedule_applies'
        ) {
          const key = `${regionId}|${queue}|changed|${todayDate}|${slotsSig}`;
          if (!this._hasNotified(key, nowMs)) {
            this._markNotified(key, nowMs);
            const msg = buildMessages(lang, 'changed', { queue, regionName });
            const payload = {
              type: 'warning',
              title: msg.title,
              subtitle: msg.subtitle,
              duration: 4500,
              sound: config.soundEnabled,
              position: config.overlayPosition
            };
            this._notify(payload);
            triggered.push({ kind: 'changed', key, payload });
          }
        }
      }

      this.lastObservedContextKey = contextKey;
      this.lastObservedSlotsSig = slotsSig;
    }

    // 2. Time-based reminders over stitched today + tomorrow outage slots
    const stitched = stitchSlots(schedule.todaySchedule, schedule.tomorrowSchedule);

    for (const slot of stitched) {
      const remainingStartMin = (slot.startMs - nowMs) / 60000;
      const remainingEndMin = (slot.endMs - nowMs) / 60000;
      const isPossible = slot.type === 'possible';

      // 15-minute outage warning (exclusive of the 5-minute window to avoid dual alert on late start)
      if (config.remind15Min && remainingStartMin <= 15.5 && remainingStartMin > 5.5) {
        const key = `${regionId}|${queue}|off15|${slot.startsAt}`;
        if (!this._hasNotified(key, nowMs)) {
          this._markNotified(key, nowMs);
          const mins = Math.max(1, Math.round(remainingStartMin));
          const msg = buildMessages(lang, 'off15', {
            mins,
            queue,
            start: slot.start,
            end: slot.end,
            regionName,
            isPossible
          });
          const payload = {
            type: 'power_outage',
            title: msg.title,
            subtitle: msg.subtitle,
            duration: 4500,
            sound: config.soundEnabled,
            position: config.overlayPosition
          };
          this._notify(payload);
          triggered.push({ kind: 'off15', key, payload });
        }
      }

      // 5-minute urgent outage warning
      if (config.remind5Min && remainingStartMin <= 5.5 && remainingStartMin > 0.2) {
        const key = `${regionId}|${queue}|off5|${slot.startsAt}`;
        if (!this._hasNotified(key, nowMs)) {
          this._markNotified(key, nowMs);
          const mins = Math.max(1, Math.round(remainingStartMin));
          const msg = buildMessages(lang, 'off5', {
            mins,
            queue,
            start: slot.start,
            end: slot.end,
            regionName,
            isPossible
          });
          const payload = {
            type: 'critical',
            title: msg.title,
            subtitle: msg.subtitle,
            duration: 5000,
            sound: config.soundEnabled,
            position: config.overlayPosition
          };
          this._notify(payload);
          triggered.push({ kind: 'off5', key, payload });
        }
      }

      // Power back on soon (5 minutes before current outage ends)
      if (config.remindPowerOn && nowMs >= slot.startMs && nowMs < slot.endMs && remainingEndMin <= 5.5 && remainingEndMin > 0.2) {
        const key = `${regionId}|${queue}|on5|${slot.endsAt}`;
        if (!this._hasNotified(key, nowMs)) {
          this._markNotified(key, nowMs);
          const mins = Math.max(1, Math.round(remainingEndMin));
          const msg = buildMessages(lang, 'on5', {
            mins,
            queue,
            start: slot.start,
            end: slot.end,
            regionName,
            isPossible
          });
          const payload = {
            type: 'battery',
            title: msg.title,
            subtitle: msg.subtitle,
            duration: 4200,
            sound: config.soundEnabled,
            position: config.overlayPosition
          };
          this._notify(payload);
          triggered.push({ kind: 'on5', key, payload });
        }
      }
    }

    return triggered;
  }

  async pollNow({ force = false } = {}) {
    if (this.destroyed) return { success: false, error: 'Monitor destroyed' };
    const config = this.getConfig();
    if (!force && !config.remindersEnabled) {
      return { success: false, skipped: true };
    }
    if (this.isPolling) {
      return { success: true, schedule: this.lastSchedule, lastPollAt: this.lastPollAt, inFlight: true };
    }

    this.isPolling = true;
    const reqVer = this._configVersion || 0;
    try {
      const schedule = await this.fetchSchedule(config.region, config.queue);
      if (this.destroyed) {
        return { success: false, destroyed: true };
      }
      if (reqVer !== (this._configVersion || 0)) {
        return { success: false, stale: true };
      }
      this.lastSchedule = schedule;
      this.lastPollAt = new Date().toISOString();
      this.lastError = null;

      if (config.remindersEnabled) {
        this.evaluateSchedule(schedule, Date.now(), { allowChangeAlert: true });
      }

      const win = typeof this.getMainWindow === 'function' ? this.getMainWindow() : null;
      if (win && !win.isDestroyed() && win.webContents) {
        try {
          win.webContents.send('powerOutages:updated', {
            schedule,
            lastPollAt: this.lastPollAt
          });
        } catch {}
      }

      return { success: true, schedule, lastPollAt: this.lastPollAt };
    } catch (err) {
      if (reqVer !== (this._configVersion || 0)) {
        return { success: false, stale: true };
      }
      this.lastError = err?.message || 'Failed to fetch power outage schedule';
      this._log('warn', `Poll failed for region=${config.region} queue=${config.queue}:`, this.lastError);
      return { success: false, error: this.lastError, schedule: this.lastSchedule };
    } finally {
      this.isPolling = false;
      if (this._pendingRepoll && !this.destroyed) {
        this._pendingRepoll = false;
        setImmediate(() => {
          this.pollNow({ force: true }).catch(() => {});
        });
      }
    }
  }

  _clearTimers() {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
  }

  _syncTimers(enabled, { immediatePoll = false, startupDelay = false } = {}) {
    this._clearTimers();
    if (!enabled || this.destroyed) return;

    if (immediatePoll) {
      this.pollNow().catch(() => {});
    } else if (startupDelay) {
      this.initialTimer = setTimeout(() => {
        this.initialTimer = null;
        this.pollNow().catch(() => {});
      }, INITIAL_POLL_DELAY_MS);
    }

    this.pollTimer = setInterval(() => {
      this.pollNow().catch(() => {});
    }, POLL_INTERVAL_MS);

    this.checkTimer = setInterval(() => {
      if (this.lastSchedule && !this.destroyed) {
        this.evaluateSchedule(this.lastSchedule, Date.now(), { allowChangeAlert: false });
      }
    }, CHECK_INTERVAL_MS);
  }

  start() {
    if (this.destroyed) return;
    const config = this.getConfig();
    if (config.remindersEnabled) {
      this._log('info', `Starting background monitor (region=${config.region}, queue=${config.queue}, interval=5m)`);
      this._syncTimers(true, { startupDelay: true });
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._clearTimers();
  }
}
