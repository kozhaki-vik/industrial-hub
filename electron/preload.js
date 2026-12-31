const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  store: {
    get: (key) => ipcRenderer.invoke('store:get', key),
    set: (key, val) => ipcRenderer.invoke('store:set', key, val),
    clear: () => ipcRenderer.invoke('store:clear'),
    getAll: () => ipcRenderer.invoke('store:getAll')
  },
  autoDetectRustPath: () => ipcRenderer.invoke('autoDetectRustPath'),
  browseForRustPath: () => ipcRenderer.invoke('browseForRustPath'),
  setValidatedRustPath: (manualPath) => ipcRenderer.invoke('rustPath:setValidated', manualPath),
  app: {
    relaunch: () => ipcRenderer.invoke('app:relaunch'),
    reportError: (err) => ipcRenderer.invoke('app:reportError', err),
    getAutoStart: () => ipcRenderer.invoke('app:getAutoStart'),
    setAutoStart: (enabled) => ipcRenderer.invoke('app:setAutoStart', enabled),
    getStartMinimizedToTray: () => ipcRenderer.invoke('app:getStartMinimizedToTray'),
    setStartMinimizedToTray: (val) => ipcRenderer.invoke('app:setStartMinimizedToTray', val),
    onPerfState: (callback) => {
      const wrapped = (_event, state) => callback(state);
      ipcRenderer.on('window:perf-state', wrapped);
      return () => ipcRenderer.removeListener('window:perf-state', wrapped);
    }
  },
  logs: {
    openFolder: () => ipcRenderer.invoke('logs:openFolder'),
    getRecent: () => ipcRenderer.invoke('logs:getRecent')
  },
  diagnostics: {
    pingUrl: (url) => ipcRenderer.invoke('diagnostics:pingUrl', url),
    getHardwareInfo: () => ipcRenderer.invoke('diagnostics:getHardwareInfo'),
    getAppPath: () => ipcRenderer.invoke('diagnostics:getAppPath'),
    getAppDataPath: () => ipcRenderer.invoke('diagnostics:getAppDataPath'),
    getAppVersionInfo: () => ipcRenderer.invoke('diagnostics:getAppVersionInfo'),
    checkAppIntegrity: () => ipcRenderer.invoke('diagnostics:checkAppIntegrity'),
    checkRustIntegrity: (rustPath) => ipcRenderer.invoke('diagnostics:checkRustIntegrity', rustPath)
  },
  config: {
    readConfig: (rustPath, filename) => ipcRenderer.invoke('config:readConfig', rustPath, filename),
    writeConfig: (rustPath, filename, content) => ipcRenderer.invoke('config:writeConfig', rustPath, filename, content),
    isRustRunning: () => ipcRenderer.invoke('config:isRustRunning'),
    fileExists: (fullPath) => ipcRenderer.invoke('config:fileExists', fullPath),
    copyFile: (src, dest) => ipcRenderer.invoke('config:copyFile', src, dest),
    ensureDir: (dirPath) => ipcRenderer.invoke('config:ensureDir', dirPath)
  },
  framePacing: {
    getStatus: (options) => ipcRenderer.invoke('framePacing:getStatus', options),
    apply: (payload) => ipcRenderer.invoke('framePacing:apply', payload),
    revert: () => ipcRenderer.invoke('framePacing:revert'),
    setDismissed: (payload) => ipcRenderer.invoke('framePacing:setDismissed', payload),
    setDisplay: (displayId) => ipcRenderer.invoke('framePacing:setDisplay', displayId)
  },
  gamma: {
    getDisplays: () => ipcRenderer.invoke('gamma:getDisplays'),
    setDisplayGamma: (brightness, deviceName) => ipcRenderer.invoke('gamma:setDisplayGamma', brightness, deviceName),
    registerShortcut: (shortcut) => ipcRenderer.invoke('gamma:registerShortcut', shortcut),
    unregisterShortcut: () => ipcRenderer.invoke('gamma:unregisterShortcut'),
    onHotkey: (callback) => {
      const wrapped = () => callback();
      ipcRenderer.on('gamma:hotkey_pressed', wrapped);
      return () => ipcRenderer.removeListener('gamma:hotkey_pressed', wrapped);
    },
    onDisplaysChanged: (callback) => {
      const wrapped = () => callback();
      ipcRenderer.on('gamma:displays_changed', wrapped);
      return () => ipcRenderer.removeListener('gamma:displays_changed', wrapped);
    }
  },
  assets: {
    sync: () => ipcRenderer.invoke('assets:sync')
  },
  dev: {
    saveKey: (key) => ipcRenderer.invoke('dev:saveKey', key),
    hasKey: () => ipcRenderer.invoke('dev:hasKey'),
    removeKey: () => ipcRenderer.invoke('dev:removeKey'),
    signChallenge: (payload) => ipcRenderer.invoke('dev:signChallenge', payload),
    adminFetch: (request) => ipcRenderer.invoke('dev:adminFetch', request)
  },
  system: {
    isAnyGameRunning: () => ipcRenderer.invoke('system:isAnyGameRunning')
  },
  cleaner: {
    scan: () => ipcRenderer.invoke('cleaner:scan'),
    cleanRustMaps: () => ipcRenderer.invoke('cleaner:cleanRustMaps'),
    cleanRustWorkshop: () => ipcRenderer.invoke('cleaner:cleanRustWorkshop'),
    cleanRecycleBin: () => ipcRenderer.invoke('cleaner:cleanRecycleBin'),
    cleanSafeCache: (ids) => ipcRenderer.invoke('cleaner:cleanSafeCache', ids),
    openGameFolder: (targetPath) => ipcRenderer.invoke('cleaner:openGameFolder', targetPath),
    uninstallSteamApp: (appid) => ipcRenderer.invoke('cleaner:uninstallSteamApp', appid)
  },
  overlay: {
    showNotification: (payload) => ipcRenderer.invoke('overlay:showNotification', payload),
    test: (options) => ipcRenderer.invoke('overlay:test', options)
  },
  powerOutages: {
    getConfig: () => ipcRenderer.invoke('powerOutages:getConfig'),
    updateConfig: (patch) => ipcRenderer.invoke('powerOutages:updateConfig', patch),
    getStatus: () => ipcRenderer.invoke('powerOutages:getStatus'),
    checkNow: () => ipcRenderer.invoke('powerOutages:checkNow'),
    testOverlay: () => ipcRenderer.invoke('powerOutages:testOverlay'),
    onUpdated: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('powerOutages:updated', wrapped);
      return () => ipcRenderer.removeListener('powerOutages:updated', wrapped);
    }
  },
  battery: {
    getDevices: () => ipcRenderer.invoke('battery:getDevices'),
    refresh: () => ipcRenderer.invoke('battery:refresh'),
    getSettings: () => ipcRenderer.invoke('battery:getSettings'),
    updateSettings: (patch) => ipcRenderer.invoke('battery:updateSettings', patch),
    testOverlay: (options) => ipcRenderer.invoke('battery:testOverlay', options),
    getDiagnostics: () => ipcRenderer.invoke('battery:getDiagnostics'),
    onUpdate: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('battery:update', wrapped);
      return () => ipcRenderer.removeListener('battery:update', wrapped);
    },
    onOpenTab: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('battery:openTab', wrapped);
      return () => ipcRenderer.removeListener('battery:openTab', wrapped);
    }
  },
  seasonal: {
    getSettings: () => ipcRenderer.invoke('seasonal:getSettings'),
    updateSettings: (patch) => ipcRenderer.invoke('seasonal:updateSettings', patch),
    getStatus: () => ipcRenderer.invoke('seasonal:getStatus'),
    clearSnowdrifts: () => ipcRenderer.invoke('seasonal:clearSnowdrifts'),
    testFireworks: () => ipcRenderer.invoke('seasonal:testFireworks'),
    stopFireworks: () => ipcRenderer.invoke('seasonal:stopFireworks'),
    startPreview: (effect) => ipcRenderer.invoke('seasonal:startPreview', effect),
    stopPreview: () => ipcRenderer.invoke('seasonal:stopPreview'),
    onStatus: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('seasonal:status', wrapped);
      return () => ipcRenderer.removeListener('seasonal:status', wrapped);
    }
  },
  account: {
    getSession: () => ipcRenderer.invoke('account:getSession'),
    getProviders: () => ipcRenderer.invoke('account:getProviders'),
    login: (payload) => ipcRenderer.invoke('account:login', payload),
    register: (payload) => ipcRenderer.invoke('account:register', payload),
    startOAuth: (provider) => ipcRenderer.invoke('account:startOAuth', provider),
    cancelOAuth: () => ipcRenderer.invoke('account:cancelOAuth'),
    logout: () => ipcRenderer.invoke('account:logout'),
    getCloudConveyors: () => ipcRenderer.invoke('account:getCloudConveyors'),
    saveCloudConveyors: (payload) => ipcRenderer.invoke('account:saveCloudConveyors', payload),
    openWebCabinet: () => ipcRenderer.invoke('account:openWebCabinet'),
    onOAuthResult: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('account:oauthResult', wrapped);
      return () => ipcRenderer.removeListener('account:oauthResult', wrapped);
    },
    onSessionExpired: (callback) => {
      const wrapped = (_event, data) => callback(data);
      ipcRenderer.on('account:sessionExpired', wrapped);
      return () => ipcRenderer.removeListener('account:sessionExpired', wrapped);
    }
  },
  clanSecret: {
    get: () => ipcRenderer.invoke('network:get-clan-secret'),
    save: (secret) => ipcRenderer.invoke('network:save-clan-secret', secret),
    clear: () => ipcRenderer.invoke('network:clear-clan-secret')
  },
  rustStats: {
    authLogin: (provider, options) => ipcRenderer.invoke('rustStats:authLogin', provider, options),
    cancelAuth: () => ipcRenderer.invoke('rustStats:cancelAuth')
  },
  ipcRenderer: {
    invoke: (channel, ...args) => {
        const ALLOWED_CHANNELS = [
            'network:get-hwid', 'network:get-device-id', 'network:get-device-token', 'network:save-device-token',
            'network:get-clan-secret', 'network:save-clan-secret', 'network:clear-clan-secret',
            'network:get-deferred-update', 'network:apply-exe-update', 'network:apply-deferred-update',
            'rustPath:setValidated',
            'framePacing:getStatus', 'framePacing:apply', 'framePacing:revert',
            'framePacing:setDismissed', 'framePacing:setDisplay',
            'gamma:registerShortcut', 'gamma:unregisterShortcut',
            'diagnostics:getAppVersionInfo', 'diagnostics:getHardwareInfo',
            'diagnostics:getAppPath', 'diagnostics:getAppDataPath',
            'diagnostics:checkAppIntegrity', 'diagnostics:checkRustIntegrity',
            'diagnostics:pingUrl',
            'shell:openExternal', 'shell:openPath', 'shell:openSanitizedTranscript', 'shell:beep',
            'app:relaunch', 'app:reportError',
            'app:getAutoStart', 'app:setAutoStart',
            'app:getStartMinimizedToTray', 'app:setStartMinimizedToTray',
            'assets:sync',
            'logs:openFolder', 'logs:getRecent',
            'dev:saveKey', 'dev:hasKey', 'dev:removeKey', 'dev:signChallenge', 'dev:adminFetch',
            'system:isAnyGameRunning',
            'cleaner:scan', 'cleaner:cleanRustMaps', 'cleaner:cleanRustWorkshop',
            'cleaner:cleanRecycleBin', 'cleaner:cleanSafeCache',
            'cleaner:openGameFolder', 'cleaner:uninstallSteamApp',
            'overlay:showNotification', 'overlay:test',
            'powerOutages:getConfig', 'powerOutages:updateConfig',
            'powerOutages:getStatus', 'powerOutages:checkNow', 'powerOutages:testOverlay',
            'battery:getDevices', 'battery:refresh', 'battery:getSettings', 'battery:updateSettings', 'battery:testOverlay', 'battery:getDiagnostics',
            'seasonal:getSettings', 'seasonal:updateSettings', 'seasonal:getStatus', 'seasonal:clearSnowdrifts',
            'seasonal:testFireworks', 'seasonal:stopFireworks', 'seasonal:startPreview', 'seasonal:stopPreview',
            'account:getSession', 'account:getProviders', 'account:login', 'account:register',
            'account:startOAuth', 'account:cancelOAuth', 'account:logout',
            'account:getCloudConveyors', 'account:saveCloudConveyors', 'account:openWebCabinet',
            'rustStats:authLogin', 'rustStats:cancelAuth'
        ];
        if (!ALLOWED_CHANNELS.includes(channel)) {
            console.error(`Blocked IPC invoke to unauthorized channel: ${channel}`);
            return Promise.reject(new Error('Unauthorized IPC channel'));
        }
        return ipcRenderer.invoke(channel, ...args);
    },
    onUpdateProgress: (callback) => {
      const wrapped = (event, data) => callback(data);
      ipcRenderer.on('update-progress', wrapped);
      return () => ipcRenderer.removeListener('update-progress', wrapped);
    }
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    openPath: (path) => ipcRenderer.invoke('shell:openPath', path),
    openSanitizedTranscript: (html, title) => ipcRenderer.invoke('shell:openSanitizedTranscript', html, title),
    beep: () => ipcRenderer.invoke('shell:beep')
  }
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('Industrial Hub Preload loaded');
});
