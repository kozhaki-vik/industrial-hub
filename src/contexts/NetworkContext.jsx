/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { checkUpdates } from '../utils/SmartPatcher';
import { compareSemver, isStableVersion } from '../utils/semver';
import { useNotification } from './NotificationContext';

const NetworkContext = createContext(null);
const electron = window.electronAPI ? window.electronAPI : null;
const SERVER_ENDPOINTS = import.meta.env.DEV
  ? ['wss://industrial-hub.duckdns.org', 'ws://127.0.0.1:8080']
  : ['wss://industrial-hub.duckdns.org'];
const DEFAULT_RESTART_TIMEOUT_MS = 10 * 60 * 1000;
const MIN_RESTART_TIMEOUT_MS = 30 * 1000;
const MAX_RESTART_TIMEOUT_MS = 30 * 60 * 1000;

export const NetworkProvider = ({ children }) => {
  const { addAdminNotification } = useNotification();
  const [status, setStatus] = useState('offline'); // connecting, online, offline, restarting
  const [deviceId, setDeviceId] = useState(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [serverVersion, setServerVersion] = useState(null);
  const [updateProgress, setUpdateProgress] = useState(null);
  const [updateLogs, setUpdateLogs] = useState([]);
  const [deferredUpdatePayload, setDeferredUpdatePayload] = useState(null);

  const addLog = (msg) => {
    if (import.meta.env.DEV) {
      console.log("[UpdateLog]", msg);
    }
    setUpdateLogs(prev => [...prev, `${new Date().toLocaleTimeString('ru-RU')}: ${msg}`]);
  };
  
  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const reconnectAttempts = useRef(0);
  const currentEndpointIdxRef = useRef(0);
  const restartingUntilRef = useRef(0);
  const restartingTimerRef = useRef(null);

  const isInRestartWindow = useCallback(() => restartingUntilRef.current > Date.now(), []);

  const clearRestartingMode = useCallback(() => {
    restartingUntilRef.current = 0;
    if (restartingTimerRef.current) {
      clearTimeout(restartingTimerRef.current);
      restartingTimerRef.current = null;
    }
  }, []);

  const enterRestartingMode = useCallback((rawTimeoutMs) => {
    const parsed = Number(rawTimeoutMs);
    const duration = Number.isFinite(parsed) && parsed > 0
      ? Math.min(MAX_RESTART_TIMEOUT_MS, Math.max(MIN_RESTART_TIMEOUT_MS, Math.round(parsed)))
      : DEFAULT_RESTART_TIMEOUT_MS;
    restartingUntilRef.current = Date.now() + duration;
    reconnectAttempts.current = 0;
    if (restartingTimerRef.current) {
      clearTimeout(restartingTimerRef.current);
    }
    setStatus('restarting');
    restartingTimerRef.current = setTimeout(() => {
      restartingUntilRef.current = 0;
      restartingTimerRef.current = null;
      setStatus((prev) => (prev === 'restarting' ? 'offline' : prev));
    }, duration);
  }, []);

  useEffect(() => {
    let cleanupIpc = null;
    if (window.electronAPI && window.electronAPI.ipcRenderer && window.electronAPI.ipcRenderer.onUpdateProgress) {
      cleanupIpc = window.electronAPI.ipcRenderer.onUpdateProgress((data) => {
        setUpdateProgress(data);
      });
    }
    return () => {
      if (cleanupIpc) cleanupIpc();
    };
  }, []);

  const getDeviceId = async () => {
    if (deviceId) return deviceId;
    if (electron) {
      try {
        const id = await (electron.ipcRenderer.invoke('network:get-device-id').catch(() => electron.ipcRenderer.invoke('network:get-hwid')));
        if (id) {
          try { localStorage.setItem('hub_device_id', id); } catch {}
          setDeviceId(id);
          return id;
        }
      } catch (err) {
        console.error('Failed to get installation ID via IPC', err);
      }
    }
    // Fallback for browser
    let stored = localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid');
    if (!stored) {
      stored = crypto.randomUUID ? crypto.randomUUID() : 'browser_' + Date.now();
      localStorage.setItem('hub_device_id', stored);
    }
    setDeviceId(stored);
    return stored;
  };

  const triggerUpdateCheck = useCallback(async () => {
    if (!electron) return;
    try {
      addLog("Starting manual triggerUpdateCheck...");
      // Fetch version from GitHub Releases API
      try {
        const { getConfigKey } = await import('../services/store');
        const channel = getConfigKey('updateChannel') || 'main';
        const repos = ['kozhaki-vik/industrial-hub', 'kozhaki-vik/industrial-hub-releases'];
        let foundVersion = null;

        for (const repo of repos) {
          if (channel === 'main') {
            try {
              const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest?t=${Date.now()}`, { cache: 'no-store' });
              if (latestRes.ok) {
                const rel = await latestRes.json();
                if (rel && !rel.draft && !rel.prerelease && isStableVersion(rel.tag_name)) {
                  foundVersion = rel.tag_name.replace(/^v/, '');
                  break;
                }
              }
            } catch (latestErr) {
              addLog(`Failed fetch GitHub /releases/latest for ${repo}: ${latestErr.message}`);
            }
          }

          const perPage = channel === 'main' ? 100 : 30;
          const ghApiUrl = `https://api.github.com/repos/${repo}/releases?per_page=${perPage}&t=${Date.now()}`;
          const res = await fetch(ghApiUrl, { cache: 'no-store' });
          if (res.ok) {
            let data = await res.json();
            if (Array.isArray(data)) {
              let candidateList = data.filter(r => r && !r.draft);
              if (channel === 'main') {
                // Stable branch: ONLY non-prerelease X.Y.0 releases
                candidateList = candidateList.filter(r => !r.prerelease && isStableVersion(r.tag_name));
              }
              candidateList.sort((a, b) => {
                const va = (a.tag_name || '').replace(/^v/, '');
                const vb = (b.tag_name || '').replace(/^v/, '');
                return compareSemver(vb, va);
              });
              if (candidateList.length > 0 && candidateList[0].tag_name) {
                foundVersion = candidateList[0].tag_name.replace(/^v/, '');
                break;
              }
            }
          }
        }
        if (foundVersion) {
          setServerVersion(foundVersion);
        }
      } catch (e) {
        addLog(`Failed fetch GitHub API: ${e.message}`);
      }
      
      addLog("Calling checkUpdates()...");
      const res = await checkUpdates(addLog);
      addLog(`checkUpdates() finished. res = ${JSON.stringify(res)}`);
      
      if (res && res.success) {
        if (res.deferredRestart) {
          setDeferredUpdatePayload(res.restartPayload);
          if (window.electronAPI && window.electronAPI.shell && window.electronAPI.shell.beep) {
            window.electronAPI.shell.beep();
          }
          setUpdateProgress({ status: 'deferred' });
        } else {
          setUpdateProgress(prev => ({ ...prev, status: 'success' }));
        }
      }
    } catch (e) {
      addLog(`triggerUpdateCheck catch: ${e.message}`);
      console.error('Update check failed:', e);
      setUpdateProgress({ status: 'error', currentFile: e.message });
    }
  }, []);

  const triggerForceUpdate = useCallback(async () => {
    if (!electron) return { success: false, error: 'Not running in Electron' };
    try {
      addLog("Starting manual triggerForceUpdate (force download & reinstall)...");
      setUpdateProgress({
        status: 'downloading',
        downloadedBytes: 0,
        totalBytes: 100,
        currentFile: 'Поиск последнего релиза...'
      });

      const res = await checkUpdates(addLog, true);
      addLog(`triggerForceUpdate() finished. res = ${JSON.stringify(res)}`);

      if (res && res.success) {
        if (res.deferredRestart) {
          setDeferredUpdatePayload(res.restartPayload);
          if (window.electronAPI && window.electronAPI.shell && window.electronAPI.shell.beep) {
            window.electronAPI.shell.beep();
          }
          setUpdateProgress({ status: 'deferred' });
        } else {
          setUpdateProgress(prev => ({ ...prev, status: 'success' }));
        }
      } else {
        setUpdateProgress({
          status: 'error',
          error: (res && res.error) || 'Не удалось получить информацию о релизе с GitHub',
          currentFile: (res && res.error) || 'Ошибка принудительного обновления'
        });
      }
      return res;
    } catch (e) {
      addLog(`triggerForceUpdate catch: ${e.message}`);
      console.error('Force update failed:', e);
      setUpdateProgress({ status: 'error', currentFile: e.message });
      return { success: false, error: e.message };
    }
  }, []);

  const connect = useCallback(async () => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (!isInRestartWindow()) {
      setStatus('connecting');
    }
    const endpoint = SERVER_ENDPOINTS[currentEndpointIdxRef.current % SERVER_ENDPOINTS.length];
    const ws = new WebSocket(endpoint);
    wsRef.current = ws;

    ws.onopen = async () => {
      // Don't set status to online yet, wait for auth_success
      reconnectAttempts.current = 0;
      const currentDeviceId = await getDeviceId();
      
      let clientVersion = "unknown";
      let deviceToken;
      if (electron) {
        try {
          const info = await electron.ipcRenderer.invoke('diagnostics:getAppVersionInfo');
          if (info && info.version) clientVersion = info.version;
        } catch (e) {
          console.error("Failed to get client version", e);
        }
        try {
          const storedToken = await electron.ipcRenderer.invoke('network:get-device-token');
          if (typeof storedToken === 'string' && storedToken.trim()) {
            deviceToken = storedToken.trim();
          }
        } catch (e) {
          console.error("Failed to get deviceToken via DPAPI IPC", e);
        }
      }
      
      const authPayload = {
        type: 'auth',
        deviceId: currentDeviceId,
        version: clientVersion,
        supportsDeviceToken: true
      };
      if (deviceToken) {
        authPayload.deviceToken = deviceToken;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(authPayload));
      }

      // Send hardware telemetry strictly on explicit Opt-In (default OFF)
      const telemetryOptIn = localStorage.getItem('hub_telemetry_enabled') === 'true';
      if (electron && telemetryOptIn) {
        try {
          const hardware = await electron.ipcRenderer.invoke('diagnostics:getHardwareInfo');
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'telemetry_hardware', hardware, deviceId: currentDeviceId }));
          }
        } catch (e) {
          console.error('Failed to get hardware info for telemetry', e);
        }
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'auth_success' || data.type === 'auth_ok') {
          if (import.meta.env.DEV) {
            console.log('Connected to Industrial Hub Server');
          }
          if (typeof data.deviceToken === 'string' && data.deviceToken.trim() && electron?.ipcRenderer) {
            electron.ipcRenderer.invoke('network:save-device-token', data.deviceToken.trim()).catch((e) => {
              console.error('Failed to persist deviceToken via DPAPI IPC', e);
            });
          }
          if (data.serverStatus === 'restarting') {
            enterRestartingMode(data.restartingTimeoutMs);
          } else {
            clearRestartingMode();
            setStatus('online'); // Set online only after auth is complete
          }
          if (data.unreadCount !== undefined) setUnreadAdminCount(data.unreadCount);
          addLog("WS auth_success received, triggering check...");
          triggerUpdateCheck();
          
          // Fetch chat history
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'get_ticket_history' }));
          }
        } else if (data.type === 'server_status') {
          if (data.status === 'restarting') {
            addLog('Server announced restart, holding restarting status for up to 10m');
            enterRestartingMode(data.timeoutMs);
          } else if (data.status === 'online') {
            clearRestartingMode();
            setStatus('online');
          }
        } else if (data.type === 'online_count') {
          setOnlineCount(data.count);
        } else if (data.type === 'update_available' || data.type === 'new_version' || data.type === 'force_update') {
          if (import.meta.env.DEV) {
            console.log('Real-time update notification from server WebSocket:', data);
          }
          addLog("WS update_available received, triggering check...");
          triggerUpdateCheck();
        } else if (data.type === 'assets_update') {
          if (import.meta.env.DEV) {
            console.log('Real-time assets update notification from server WebSocket');
          }
          addLog("WS assets_update received, syncing items assets...");
          if (window.electronAPI?.assets?.sync) {
            window.electronAPI.assets.sync().catch(e => console.warn('Asset sync error:', e));
          }
        } else if (data.type === 'conveyor_catalog_updated') {
          if (import.meta.env.DEV) {
            console.log('Real-time conveyor catalog update notification from server WebSocket');
          }
          window.dispatchEvent(new CustomEvent('conveyor-catalog-updated', { detail: data }));
        } else if (data.type === 'notification') {
          if (import.meta.env.DEV) {
            console.log('Received notification from server:', data);
          }
          addAdminNotification(data.message, data.notifType || 'info', 10000);
          setUnreadAdminCount(prev => prev + 1);
          setTicketHistory(prev => [...prev, { sender: 'admin', message: data.message, created_at: new Date().toISOString() }]);
        } else if (data.type === 'ticket_history') {
          setTicketHistory(data.history || []);
        } else {
          if (import.meta.env.DEV) {
            console.log('Message from server:', data);
          }
        }
      } catch (err) {
        console.error('Failed to parse WebSocket message', err);
      }
    };

    ws.onclose = () => {
      setStatus(isInRestartWindow() ? 'restarting' : 'offline');
      currentEndpointIdxRef.current++;
      scheduleReconnect();
    };

    ws.onerror = () => {
      if (!isInRestartWindow()) setStatus('offline');
      // onClose will handle reconnect
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerUpdateCheck, isInRestartWindow, enterRestartingMode, clearRestartingMode]);

  const scheduleReconnect = () => {
    if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    
    let delay;
    if (isInRestartWindow()) {
      // Poll every 4-7s with jitter while server is restarting; do not increment backoff
      delay = 4000 + Math.floor(Math.random() * 3000);
    } else {
      // Exponential backoff: 1s, 3s, 7s, 15s (max 15s)
      delay = 1000;
      const attempts = reconnectAttempts.current;
      if (attempts === 1) delay = 3000;
      else if (attempts === 2) delay = 7000;
      else if (attempts >= 3) delay = 15000;
      
      reconnectAttempts.current++;
    }
    
    reconnectTimeoutRef.current = setTimeout(() => {
      connect();
    }, delay);
  };

  useEffect(() => {
    connect();
    
    // Heartbeat every 20 seconds
    const interval = setInterval(async () => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const currentDeviceId = await getDeviceId();
        wsRef.current.send(JSON.stringify({ type: 'heartbeat', deviceId: currentDeviceId }));
      }
    }, 20000);

    // Safety net: periodic background update check every 5 minutes
    const updateInterval = setInterval(() => {
      triggerUpdateCheck();
    }, 300000);

    return () => {
      clearInterval(interval);
      clearInterval(updateInterval);
      clearRestartingMode();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically apply deferred update once Rust closes
  useEffect(() => {
    if (!deferredUpdatePayload || !electron?.config?.isRustRunning) return;

    const rustWatcher = setInterval(async () => {
      try {
        const isRustOpen = await electron.config.isRustRunning();
        if (!isRustOpen) {
          clearInterval(rustWatcher);
          addLog("Rust was closed. Automatically applying deferred update...");
          electron.ipcRenderer.invoke('network:apply-deferred-update', deferredUpdatePayload);
        }
      } catch (e) {
        console.error("Error checking Rust status for deferred update:", e);
      }
    }, 10000);

    return () => clearInterval(rustWatcher);
  }, [deferredUpdatePayload]);

  const sendTelemetry = useCallback((data) => {
    if (localStorage.getItem('hub_telemetry_enabled') !== 'true') {
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'telemetry', ...data }));
    }
  }, []);

  const [ticketHistory, setTicketHistory] = useState([]);
  const [unreadAdminCount, setUnreadAdminCount] = useState(0);

  const createTicket = useCallback(async (message, logs = "", image_data = null) => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error(
        isInRestartWindow()
          ? "Сервер перезапускается, попробуйте через пару минут."
          : "Сервер оффлайн. Проверьте подключение к интернету."
      );
    }

    let currentDeviceId = null;
    try {
      currentDeviceId = await getDeviceId();
    } catch {}

    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error("Соединение с сервером потеряно.");
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      const cleanup = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        socket.removeEventListener('message', ticketHandler);
      };

      const ticketHandler = (event) => {
        if (settled) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ticket_success') {
            settled = true;
            cleanup();
            resolve(data.ticket_id);
          } else if (data.type === 'ticket_error' || data.type === 'error') {
            settled = true;
            cleanup();
            reject(new Error(data.message || 'Ошибка отправки'));
          }
        } catch {}
      };

      socket.addEventListener('message', ticketHandler);
      socket.send(JSON.stringify({ type: 'ticket', deviceId: currentDeviceId, message, logs, image_data }));

      // Optimization: eagerly add to local history for instant feedback
      setTicketHistory(prev => [...prev, { sender: 'user', message, image_data, created_at: new Date().toISOString() }]);

      timeoutId = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("Превышено время ожидания ответа сервера"));
      }, 10000);
    });
  }, [getDeviceId, isInRestartWindow]);

  const getTicketHistory = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'get_ticket_history' }));
    }
  }, []);

  const markTicketsRead = useCallback(() => {
    setUnreadAdminCount(0);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'mark_tickets_read' }));
    }
  }, []);

  const reconnect = useCallback(() => {
    reconnectAttempts.current = 0;
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (wsRef.current && wsRef.current.readyState !== WebSocket.OPEN) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    connect();
  }, [connect]);

  return (
    <NetworkContext.Provider value={{ ws: wsRef.current, deviceId, hwid: deviceId, status, onlineCount, serverVersion, updateProgress, updateLogs, addLog, triggerUpdateCheck, triggerForceUpdate, sendTelemetry, createTicket, ticketHistory, setTicketHistory, getTicketHistory, unreadAdminCount, setUnreadAdminCount, markTicketsRead, deferredUpdatePayload, reconnect }}>
      {children}
    </NetworkContext.Provider>
  );
};

export const useNetwork = () => useContext(NetworkContext);
