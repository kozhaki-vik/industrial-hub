import fs from 'fs';
import path from 'path';

const DEFAULT_API_BASE_URL = 'https://industrial-hub.duckdns.org';
const OAUTH_POLL_INTERVAL_MS = 1500;
const OAUTH_POLL_MAX_DURATION_MS = 180 * 1000; // 3 minutes

export class AccountManager {
  constructor({ app, safeStorage, shell, logger, getMainWindow, restoreAndShowMainWindow }) {
    this.app = app;
    this.safeStorage = safeStorage;
    this.shell = shell;
    this.logger = logger;
    this.getMainWindow = getMainWindow;
    this.restoreAndShowMainWindow = restoreAndShowMainWindow;

    const rawEnvBase = (!this.app?.isPackaged && typeof process.env.IH_API_BASE_URL === 'string')
      ? process.env.IH_API_BASE_URL.trim()
      : '';
    let resolvedBase = DEFAULT_API_BASE_URL;
    if (rawEnvBase) {
      try {
        const parsed = new URL(rawEnvBase);
        const isLocalHttp = parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
        if (parsed.protocol === 'https:' || isLocalHttp) {
          resolvedBase = parsed.origin;
        }
      } catch {}
    }
    this.baseUrl = resolvedBase.replace(/\/+$/, '');
    this.sessionFilePath = path.join(this.app.getPath('userData'), 'account-session.dat');

    this._oauthTimer = null;
    this._oauthRunId = 0;
    this._memorySession = null;
  }

  _logInfo(msg, ...args) {
    if (this.logger?.info) this.logger.info(`[Account] ${msg}`, ...args);
    else console.log(`[Account] ${msg}`, ...args);
  }

  _logWarn(msg, ...args) {
    if (this.logger?.warn) this.logger.warn(`[Account] ${msg}`, ...args);
    else console.warn(`[Account] ${msg}`, ...args);
  }

  _logError(msg, ...args) {
    if (this.logger?.error) this.logger.error(`[Account] ${msg}`, ...args);
    else console.error(`[Account] ${msg}`, ...args);
  }

  _sendToRenderer(channel, payload) {
    try {
      const win = this.getMainWindow?.();
      if (win && !win.isDestroyed() && win.webContents) {
        win.webContents.send(channel, payload);
      }
    } catch (err) {
      this._logWarn(`Failed to emit ${channel}:`, err?.message || err);
    }
  }

  _readStoredRecord() {
    if (this._memorySession && this._memorySession.token) {
      return { ...this._memorySession };
    }
    try {
      if (!fs.existsSync(this.sessionFilePath)) return null;
      const raw = fs.readFileSync(this.sessionFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.token) return null;

      if (parsed.enc !== 'dpapi') {
        this._logWarn('Rejected legacy non-DPAPI session file; clearing insecure session');
        try { fs.unlinkSync(this.sessionFilePath); } catch {}
        return null;
      }

      if (!this.safeStorage || !this.safeStorage.isEncryptionAvailable()) {
        this._logWarn('safeStorage unavailable while decrypting DPAPI session token');
        return null;
      }

      const token = this.safeStorage.decryptString(Buffer.from(parsed.token, 'base64'));
      if (!token || typeof token !== 'string') return null;
      return {
        token,
        user: parsed.user || null,
        savedAt: parsed.savedAt || null
      };
    } catch (err) {
      this._logWarn('Failed to read stored session:', err?.message || err);
      return null;
    }
  }

  _writeStoredRecord(rawToken, user) {
    try {
      if (!rawToken || typeof rawToken !== 'string') return false;

      if (!this.safeStorage || !this.safeStorage.isEncryptionAvailable()) {
        this._logWarn('safeStorage encryption is unavailable; keeping session token in memory only (not persisted to disk)');
        this._memorySession = {
          token: rawToken,
          user: user || null,
          savedAt: Date.now()
        };
        try {
          if (fs.existsSync(this.sessionFilePath)) {
            fs.unlinkSync(this.sessionFilePath);
          }
        } catch {}
        return true;
      }

      const dir = path.dirname(this.sessionFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const encodedToken = this.safeStorage.encryptString(rawToken).toString('base64');
      const payload = {
        v: 1,
        enc: 'dpapi',
        token: encodedToken,
        user: user || null,
        savedAt: Date.now()
      };

      fs.writeFileSync(this.sessionFilePath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
      this._memorySession = null;
      return true;
    } catch (err) {
      this._logError('Failed to persist encrypted session:', err?.message || err);
      return false;
    }
  }

  clearStoredSession() {
    this.cancelOAuth();
    this._memorySession = null;
    try {
      if (fs.existsSync(this.sessionFilePath)) {
        fs.unlinkSync(this.sessionFilePath);
      }
    } catch (err) {
      this._logWarn('Failed to remove session file:', err?.message || err);
    }
    return { success: true };
  }

  async apiRequest(endpoint, { method = 'GET', body = null, auth = false, timeoutMs = 12000 } = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Client-Type': 'desktop',
      'User-Agent': `Industrial-Hub-Desktop/${this.app?.getVersion?.() || '0.0.0'}`
    };

    if (auth) {
      const rec = this._readStoredRecord();
      if (!rec || !rec.token) {
        return { ok: false, status: 401, unauthorized: true, networkError: false, data: null, error: 'Not authenticated' };
      }
      headers.Authorization = `Bearer ${rec.token}`;
    }

    let payloadBody;
    if (body !== null && body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payloadBody = JSON.stringify(body);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(`${this.baseUrl}${endpoint}`, {
        method,
        headers,
        body: payloadBody,
        redirect: auth ? 'error' : 'follow',
        signal: controller.signal
      });

      const text = await resp.text().catch(() => '');
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }

      return {
        ok: resp.ok,
        status: resp.status,
        unauthorized: resp.status === 401,
        networkError: false,
        data,
        error: (data && data.error) || (!resp.ok ? `HTTP ${resp.status}` : null)
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        unauthorized: false,
        networkError: true,
        data: null,
        error: err?.name === 'AbortError' ? 'Request timed out' : (err?.message || 'Network error')
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async getSession() {
    const stored = this._readStoredRecord();
    if (!stored || !stored.token) {
      return { success: true, authenticated: false, user: null, offline: false };
    }

    const res = await this.apiRequest('/api/auth/me', { method: 'GET', auth: true, timeoutMs: 8000 });
    if (res.ok && res.data && res.data.authenticated && res.data.user) {
      this._writeStoredRecord(stored.token, res.data.user);
      return { success: true, authenticated: true, user: res.data.user, offline: false };
    }

    if (res.unauthorized || (res.ok && res.data && res.data.authenticated === false)) {
      this.clearStoredSession();
      return { success: true, authenticated: false, user: null, offline: false, expired: true };
    }

    // Network error or 5xx: preserve stored token and return cached profile in offline mode
    return {
      success: true,
      authenticated: Boolean(stored.user),
      user: stored.user || null,
      offline: true
    };
  }

  async getProviders() {
    const res = await this.apiRequest('/api/auth/providers', { method: 'GET', timeoutMs: 8000 });
    if (res.ok && res.data && res.data.providers) {
      return { success: true, providers: res.data.providers };
    }
    return {
      success: false,
      error: res.error || 'Failed to load auth providers',
      providers: {
        local: true,
        google: { enabled: false },
        discord: { enabled: false }
      }
    };
  }

  async login({ login, password }) {
    const res = await this.apiRequest('/api/auth/login', {
      method: 'POST',
      body: { login, password, client: 'desktop' }
    });

    if (res.ok && res.data && res.data.success && res.data.sessionToken && res.data.user) {
      this._writeStoredRecord(res.data.sessionToken, res.data.user);
      this._logInfo(`Signed in via password as user #${res.data.user.id}`);
      return { success: true, user: res.data.user };
    }

    return {
      success: false,
      error: (res.data && res.data.error) || res.error || 'Login failed'
    };
  }

  async register({ username, password, email, displayName }) {
    const res = await this.apiRequest('/api/auth/register', {
      method: 'POST',
      body: { username, password, email, displayName, client: 'desktop' }
    });

    if (res.ok && res.data && res.data.success && res.data.sessionToken && res.data.user) {
      this._writeStoredRecord(res.data.sessionToken, res.data.user);
      this._logInfo(`Registered and signed in as user #${res.data.user.id}`);
      return { success: true, user: res.data.user };
    }

    return {
      success: false,
      error: (res.data && res.data.error) || res.error || 'Registration failed'
    };
  }

  cancelOAuth() {
    this._oauthRunId += 1;
    if (this._oauthTimer) {
      clearTimeout(this._oauthTimer);
      this._oauthTimer = null;
    }
    return { success: true };
  }

  async startOAuth(provider) {
    const normalized = typeof provider === 'string' ? provider.trim().toLowerCase() : '';
    if (normalized !== 'google' && normalized !== 'discord') {
      return { success: false, error: 'Unsupported OAuth provider' };
    }

    this.cancelOAuth();
    const runId = this._oauthRunId;

    const startRes = await this.apiRequest('/api/auth/desktop/start', {
      method: 'POST',
      body: { provider: normalized }
    });

    if (!startRes.ok || !startRes.data?.success || !startRes.data.authUrl || !startRes.data.desktopState || !startRes.data.pollSecret) {
      return {
        success: false,
        error: (startRes.data && startRes.data.error) || startRes.error || 'Failed to start OAuth login'
      };
    }

    const { desktopState, pollSecret, authUrl, expiresInSec } = startRes.data;
    const expectedPrefix = `${this.baseUrl}/api/auth/`;
    if (typeof authUrl !== 'string' || !authUrl.startsWith(expectedPrefix)) {
      this._logError(`Blocked unexpected OAuth URL: ${authUrl}`);
      return { success: false, error: 'Invalid OAuth URL received from server' };
    }

    try {
      await this.shell.openExternal(authUrl);
    } catch (err) {
      this._logError('Failed to open external browser for OAuth:', err?.message || err);
      return { success: false, error: 'Failed to open browser' };
    }

    const deadline = Date.now() + Math.min(OAUTH_POLL_MAX_DURATION_MS, (expiresInSec || 180) * 1000);

    const pollOnce = async () => {
      if (this._oauthRunId !== runId) return;

      if (Date.now() >= deadline) {
        this.cancelOAuth();
        this._sendToRenderer('account:oauthResult', {
          success: false,
          status: 'timeout',
          provider: normalized,
          error: 'Время ожидания входа истекло.'
        });
        return;
      }

      const pollRes = await this.apiRequest('/api/auth/desktop/poll', {
        method: 'POST',
        body: { desktopState, pollSecret },
        timeoutMs: 8000
      });

      if (this._oauthRunId !== runId) return;

      if (pollRes.ok && pollRes.data) {
        const st = pollRes.data.status;
        if (st === 'completed' && pollRes.data.sessionToken && pollRes.data.user) {
          this._writeStoredRecord(pollRes.data.sessionToken, pollRes.data.user);
          this.cancelOAuth();
          this._logInfo(`Signed in via ${normalized} OAuth as user #${pollRes.data.user.id}`);
          try {
            this.restoreAndShowMainWindow?.();
          } catch {}
          this._sendToRenderer('account:oauthResult', {
            success: true,
            status: 'completed',
            provider: normalized,
            user: pollRes.data.user
          });
          return;
        }
        if (st === 'error') {
          this.cancelOAuth();
          this._sendToRenderer('account:oauthResult', {
            success: false,
            status: 'error',
            provider: normalized,
            error: pollRes.data.error || 'oauth_error'
          });
          return;
        }
      } else if (pollRes.status === 404 || pollRes.status === 410 || pollRes.status === 403) {
        this.cancelOAuth();
        this._sendToRenderer('account:oauthResult', {
          success: false,
          status: 'expired',
          provider: normalized,
          error: (pollRes.data && pollRes.data.error) || 'Сессия входа истекла.'
        });
        return;
      }

      this._oauthTimer = setTimeout(pollOnce, OAUTH_POLL_INTERVAL_MS);
    };

    this._oauthTimer = setTimeout(pollOnce, OAUTH_POLL_INTERVAL_MS);

    return {
      success: true,
      provider: normalized,
      expiresInSec: expiresInSec || 180
    };
  }

  async logout() {
    const stored = this._readStoredRecord();
    if (stored && stored.token) {
      await this.apiRequest('/api/auth/logout', { method: 'POST', auth: true, timeoutMs: 3000 }).catch(() => {});
    }
    this.clearStoredSession();
    return { success: true };
  }

  async getCloudConveyors() {
    const res = await this.apiRequest('/api/user/conveyors', { method: 'GET', auth: true, timeoutMs: 12000 });
    if (res.unauthorized) {
      this.clearStoredSession();
      this._sendToRenderer('account:sessionExpired', {});
      return { success: false, unauthorized: true, error: res.error || 'Session expired' };
    }
    if (res.ok && res.data && res.data.success) {
      return {
        success: true,
        templates: Array.isArray(res.data.templates) ? res.data.templates : [],
        categories: Array.isArray(res.data.categories) ? res.data.categories : [],
        updatedAt: res.data.updatedAt || null
      };
    }
    return {
      success: false,
      networkError: res.networkError,
      error: (res.data && res.data.error) || res.error || 'Failed to fetch cloud conveyors'
    };
  }

  async saveCloudConveyors({ templates, categories }) {
    const res = await this.apiRequest('/api/user/conveyors', {
      method: 'PUT',
      auth: true,
      body: { templates, categories },
      timeoutMs: 15000
    });
    if (res.unauthorized) {
      this.clearStoredSession();
      this._sendToRenderer('account:sessionExpired', {});
      return { success: false, unauthorized: true, error: res.error || 'Session expired' };
    }
    if (res.ok && res.data && res.data.success) {
      return {
        success: true,
        updatedAt: res.data.updatedAt || new Date().toISOString(),
        counts: res.data.counts || null
      };
    }
    return {
      success: false,
      networkError: res.networkError,
      error: (res.data && res.data.error) || res.error || 'Failed to save cloud conveyors'
    };
  }

  async openWebCabinet() {
    try {
      await this.shell.openExternal(`${this.baseUrl}/account`);
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || 'Failed to open browser' };
    }
  }

  destroy() {
    this.cancelOAuth();
  }
}
