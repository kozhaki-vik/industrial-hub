/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotification } from './NotificationContext';
import { getConfigKey, setConfigKey } from '../services/store';
import {
  normalizeConveyorTemplates,
  normalizeConveyorCategories,
  isConveyorDataEqual,
  hasMeaningfulConveyorData,
  mergeConveyorData
} from '../utils/conveyorSync';

const AccountContext = createContext(null);

const DEFAULT_PROVIDERS = {
  local: true,
  google: { enabled: false },
  discord: { enabled: false }
};

const PROVIDERS_RETRY_COOLDOWN_MS = 5000;

async function readStoreValue(key) {
  if (window.electronAPI?.store?.get) {
    try {
      const val = await window.electronAPI.store.get(key);
      if (val !== undefined) return val;
    } catch {}
  }
  return getConfigKey(key);
}

export function AccountProvider({ children }) {
  const { t } = useTranslation();
  const { addNotification } = useNotification();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [providers, setProviders] = useState(DEFAULT_PROVIDERS);
  const [providersLoaded, setProvidersLoaded] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState('login');
  const [oauthPending, setOauthPending] = useState(null); // null | { provider: 'google' | 'discord' }

  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error' | 'conflict'
  const [lastSyncedAt, setLastSyncedAt] = useState(() => getConfigKey('accountLastSyncedAt') || null);
  const [syncError, setSyncError] = useState(null);
  const [pendingMerge, setPendingMerge] = useState(null);

  const pushTimerRef = useRef(null);
  const lastSilentSyncAtRef = useRef(0);
  const userRef = useRef(null);
  const pendingMergeRef = useRef(null);
  const providersRef = useRef(DEFAULT_PROVIDERS);
  const providersLoadedRef = useRef(false);
  const providersLastFetchRef = useRef(0);
  const providersInFlightRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    pendingMergeRef.current = pendingMerge;
  }, [pendingMerge]);

  const readLocalConveyors = useCallback(async () => {
    const [rawTpls, rawCats] = await Promise.all([
      readStoreValue('conveyorTemplates'),
      readStoreValue('conveyorCategories')
    ]);
    const templates = Array.isArray(rawTpls) ? rawTpls : [];
    const categories = Array.isArray(rawCats) ? rawCats : [];
    return { templates, categories };
  }, []);

  const writeLocalConveyors = useCallback((templates, categories) => {
    setConfigKey('conveyorTemplates', templates);
    setConfigKey('conveyorCategories', categories);
  }, []);

  const saveSyncMeta = useCallback((userId, updatedAt, dirty = false) => {
    setConfigKey('accountSyncedUserId', userId || null);
    setConfigKey('accountLastSyncedAt', updatedAt || null);
    setConfigKey('accountConveyorsDirty', Boolean(dirty));
    setLastSyncedAt(updatedAt || null);
  }, []);

  const clearSyncMeta = useCallback(() => {
    setConfigKey('accountSyncedUserId', null);
    setConfigKey('accountLastSyncedAt', null);
    setConfigKey('accountConveyorsDirty', false);
    setLastSyncedAt(null);
  }, []);

  const loadProviders = useCallback(async (force = false) => {
    if (!window.electronAPI?.account?.getProviders) return;

    const current = providersRef.current || DEFAULT_PROVIDERS;
    const allOAuthEnabled = Boolean(current.google?.enabled && current.discord?.enabled);
    if (!force && providersLoadedRef.current && allOAuthEnabled) return;

    if (providersInFlightRef.current) return;
    const now = Date.now();
    if (!force && providersLastFetchRef.current > 0 && now - providersLastFetchRef.current < PROVIDERS_RETRY_COOLDOWN_MS) {
      return;
    }

    providersInFlightRef.current = true;
    providersLastFetchRef.current = now;
    try {
      const res = await window.electronAPI.account.getProviders();
      if (res && res.success !== false && res.providers && typeof res.providers === 'object') {
        providersRef.current = res.providers;
        providersLoadedRef.current = true;
        setProviders(res.providers);
        setProvidersLoaded(true);
      } else {
        providersLoadedRef.current = false;
        setProvidersLoaded(false);
      }
    } catch {
      providersLoadedRef.current = false;
      setProvidersLoaded(false);
    } finally {
      providersLastFetchRef.current = Date.now();
      providersInFlightRef.current = false;
    }
  }, []);

  // Silent reconciliation on app startup and background refresh (never opens popups!)
  const reconcileOnStartup = useCallback(async (loggedInUser, { silent = true } = {}) => {
    if (!loggedInUser || !window.electronAPI?.account?.getCloudConveyors) return;
    const syncedUserId = await readStoreValue('accountSyncedUserId');
    if (syncedUserId !== loggedInUser.id) {
      setSyncStatus('idle');
      return;
    }

    const storedLastSync = await readStoreValue('accountLastSyncedAt');
    const isDirty = Boolean(await readStoreValue('accountConveyorsDirty'));
    if (storedLastSync) setLastSyncedAt(storedLastSync);

    setSyncError(null);

    try {
      const cloud = await window.electronAPI.account.getCloudConveyors();
      if (!cloud || !cloud.success) {
        if (cloud?.unauthorized) return;
        const errMsg = cloud?.error || t('conv_sync_error', 'Ошибка синхронизации');
        setSyncStatus('error');
        setSyncError(errMsg);
        if (!silent) {
          addNotification(errMsg, 'error');
        }
        return;
      }

      const local = await readLocalConveyors();
      const cloudHasData = Boolean(cloud.updatedAt) || hasMeaningfulConveyorData(cloud.templates);
      const localHasData = hasMeaningfulConveyorData(local.templates);
      const cloudChanged = Boolean(cloud.updatedAt && cloud.updatedAt !== storedLastSync);

      if (!cloudHasData && localHasData) {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
          setSyncStatus('synced');
        } else {
          const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          addNotification(errMsg, 'error');
        }
        return;
      }

      if (cloudHasData && isConveyorDataEqual(local.templates, local.categories, cloud.templates, cloud.categories)) {
        saveSyncMeta(loggedInUser.id, cloud.updatedAt || storedLastSync, false);
        setSyncStatus('synced');
        return;
      }

      if (!isDirty && cloudChanged && cloudHasData) {
        const normTpls = normalizeConveyorTemplates(cloud.templates);
        const normCats = normalizeConveyorCategories(cloud.categories);
        writeLocalConveyors(normTpls, normCats);
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setSyncStatus('synced');
        return;
      }

      if (isDirty && !cloudChanged) {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
          setSyncStatus('synced');
        } else {
          const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          addNotification(errMsg, 'error');
        }
        return;
      }

      if (isDirty && cloudChanged) {
        // Both sides changed while offline — mark conflict silently without interrupting startup
        setSyncStatus('conflict');
        return;
      }

      setSyncStatus('synced');
    } catch (err) {
      const errMsg = err?.message || t('conv_sync_error', 'Ошибка синхронизации');
      setSyncStatus('error');
      setSyncError(errMsg);
      if (!silent) {
        addNotification(errMsg, 'error');
      }
    }
  }, [addNotification, readLocalConveyors, saveSyncMeta, t, writeLocalConveyors]);

  const syncSilently = useCallback(() => {
    if (!userRef.current || pendingMergeRef.current || !window.electronAPI?.account?.getCloudConveyors) return;
    const now = Date.now();
    if (now - lastSilentSyncAtRef.current < 30000) return;
    lastSilentSyncAtRef.current = now;
    reconcileOnStartup(userRef.current, { silent: true });
  }, [reconcileOnStartup]);

  useEffect(() => {
    const handleFocus = () => {
      if (userRef.current) {
        syncSilently();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [syncSilently]);

  // Explicit first-login / post-login sync (may open ConveyorSyncModal if local & cloud both have differing data)
  const handlePostLoginSync = useCallback(async (loggedInUser) => {
    if (!loggedInUser || !window.electronAPI?.account?.getCloudConveyors) return;
    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const cloud = await window.electronAPI.account.getCloudConveyors();
      if (!cloud || !cloud.success) {
        if (cloud?.unauthorized) return;
        const errMsg = cloud?.error || t('conv_sync_error', 'Ошибка синхронизации');
        setSyncStatus('error');
        setSyncError(errMsg);
        addNotification(errMsg, 'error');
        return;
      }

      const local = await readLocalConveyors();
      const cloudHasData = Boolean(cloud.updatedAt) || hasMeaningfulConveyorData(cloud.templates);
      const localHasData = hasMeaningfulConveyorData(local.templates);

      // Case 1: Cloud is empty -> upload local templates if present
      if (!cloudHasData) {
        if (localHasData) {
          const pushRes = await window.electronAPI.account.saveCloudConveyors({
            templates: local.templates,
            categories: local.categories
          });
          if (pushRes?.success) {
            saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
            setSyncStatus('synced');
          } else {
            const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
            setSyncStatus('error');
            setSyncError(errMsg);
            addNotification(errMsg, 'error');
          }
        } else {
          saveSyncMeta(loggedInUser.id, null, false);
          setSyncStatus('synced');
        }
        return;
      }

      // Case 2: Local is empty, cloud has data -> download cleanly
      if (!localHasData && cloudHasData) {
        const normTpls = normalizeConveyorTemplates(cloud.templates);
        const normCats = normalizeConveyorCategories(cloud.categories);
        writeLocalConveyors(normTpls, normCats);
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setSyncStatus('synced');
        return;
      }

      // Case 3: Both have data
      if (isConveyorDataEqual(local.templates, local.categories, cloud.templates, cloud.categories)) {
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setSyncStatus('synced');
        return;
      }

      // Both differ -> let user choose safely
      setPendingMerge({
        localTemplates: local.templates,
        localCategories: local.categories,
        cloudTemplates: cloud.templates,
        cloudCategories: cloud.categories,
        cloudUpdatedAt: cloud.updatedAt || null
      });
      setSyncStatus('conflict');
    } catch (err) {
      const errMsg = err?.message || t('conv_sync_error', 'Ошибка синхронизации');
      setSyncStatus('error');
      setSyncError(errMsg);
      addNotification(errMsg, 'error');
    }
  }, [addNotification, readLocalConveyors, saveSyncMeta, t, writeLocalConveyors]);

  // Initial silent session check on app launch
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      if (!window.electronAPI?.account?.getSession) {
        setLoading(false);
        return;
      }
      try {
        const res = await window.electronAPI.account.getSession();
        if (cancelled) return;
        if (res && res.authenticated && res.user) {
          setUser(res.user);
          setIsOfflineSession(Boolean(res.offline));
          if (!res.offline) {
            reconcileOnStartup(res.user);
          }
        } else {
          setUser(null);
          setIsOfflineSession(false);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setIsOfflineSession(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    init();
    return () => {
      cancelled = true;
    };
  }, [reconcileOnStartup]);

  // Subscribe to OAuth completion and session-expired events from main process
  useEffect(() => {
    const cleanups = [];
    if (window.electronAPI?.account?.onOAuthResult) {
      cleanups.push(
        window.electronAPI.account.onOAuthResult((payload) => {
          setOauthPending(null);
          if (payload && payload.success && payload.user) {
            setUser(payload.user);
            setIsOfflineSession(false);
            setAuthModalOpen(false);
            addNotification(
              t('account_welcome_back', 'Вы вошли в аккаунт: {{name}}', { name: payload.user.displayName || payload.user.username || '' }),
              'success'
            );
            handlePostLoginSync(payload.user);
          } else {
            const errMsg = payload?.error || t('account_oauth_failed', 'Не удалось завершить вход через браузер.');
            addNotification(errMsg, 'error');
          }
        })
      );
    }

    if (window.electronAPI?.account?.onSessionExpired) {
      cleanups.push(
        window.electronAPI.account.onSessionExpired(() => {
          setUser(null);
          setIsOfflineSession(false);
          setPendingMerge(null);
          setSyncStatus('idle');
          clearSyncMeta();
          addNotification(t('account_session_expired', 'Сессия аккаунта истекла. Войдите снова для синхронизации.'), 'warning');
        })
      );
    }

    return () => {
      cleanups.forEach((fn) => {
        if (typeof fn === 'function') fn();
      });
    };
  }, [addNotification, clearSyncMeta, handlePostLoginSync, t]);

  useEffect(() => {
    return () => {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    };
  }, []);

  const openAuthModal = useCallback((tab = 'login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
    loadProviders();
  }, [loadProviders]);

  const closeAuthModal = useCallback(() => {
    if (oauthPending && window.electronAPI?.account?.cancelOAuth) {
      window.electronAPI.account.cancelOAuth().catch(() => {});
      setOauthPending(null);
    }
    setAuthModalOpen(false);
  }, [oauthPending]);

  const login = useCallback(async ({ login: loginId, password }) => {
    if (!window.electronAPI?.account?.login) {
      return { success: false, error: 'Desktop API unavailable' };
    }
    const res = await window.electronAPI.account.login({ login: loginId, password });
    if (res && res.success && res.user) {
      setUser(res.user);
      setIsOfflineSession(false);
      setAuthModalOpen(false);
      addNotification(
        t('account_welcome_back', 'Вы вошли в аккаунт: {{name}}', { name: res.user.displayName || res.user.username || '' }),
        'success'
      );
      handlePostLoginSync(res.user);
      return { success: true, user: res.user };
    }
    return { success: false, error: res?.error || t('account_login_failed', 'Ошибка входа') };
  }, [addNotification, handlePostLoginSync, t]);

  const register = useCallback(async ({ username, password, email, displayName }) => {
    if (!window.electronAPI?.account?.register) {
      return { success: false, error: 'Desktop API unavailable' };
    }
    const res = await window.electronAPI.account.register({ username, password, email, displayName });
    if (res && res.success && res.user) {
      setUser(res.user);
      setIsOfflineSession(false);
      setAuthModalOpen(false);
      addNotification(
        t('account_registered_ok', 'Аккаунт создан! Добро пожаловать, {{name}}', { name: res.user.displayName || res.user.username || '' }),
        'success'
      );
      handlePostLoginSync(res.user);
      return { success: true, user: res.user };
    }
    return { success: false, error: res?.error || t('account_register_failed', 'Ошибка регистрации') };
  }, [addNotification, handlePostLoginSync, t]);

  const startOAuth = useCallback(async (provider) => {
    if (!window.electronAPI?.account?.startOAuth) {
      return { success: false, error: 'Desktop API unavailable' };
    }
    const res = await window.electronAPI.account.startOAuth(provider);
    if (res && res.success) {
      setOauthPending({ provider });
      return { success: true };
    }
    return { success: false, error: res?.error || t('account_oauth_failed', 'Не удалось открыть вход в браузере') };
  }, [t]);

  const cancelOAuth = useCallback(async () => {
    setOauthPending(null);
    if (window.electronAPI?.account?.cancelOAuth) {
      await window.electronAPI.account.cancelOAuth().catch(() => {});
    }
  }, []);

  const logout = useCallback(async () => {
    if (pushTimerRef.current) {
      clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    if (window.electronAPI?.account?.logout) {
      await window.electronAPI.account.logout().catch(() => {});
    }
    setUser(null);
    setIsOfflineSession(false);
    setPendingMerge(null);
    setSyncStatus('idle');
    setSyncError(null);
    clearSyncMeta();
    // Local conveyorTemplates & conveyorCategories are intentionally untouched
    addNotification(t('account_logged_out', 'Вы вышли из аккаунта. Локальные шаблоны сохранены на ПК.'), 'info');
  }, [addNotification, clearSyncMeta, t]);

  const resolveMerge = useCallback(async (mode) => {
    const activeUser = userRef.current;
    const mergeCtx = pendingMergeRef.current;
    if (!activeUser || !mergeCtx || !window.electronAPI?.account) return;

    setSyncStatus('syncing');
    setSyncError(null);

    try {
      if (mode === 'merge') {
        const merged = mergeConveyorData(
          mergeCtx.localTemplates,
          mergeCtx.localCategories,
          mergeCtx.cloudTemplates,
          mergeCtx.cloudCategories
        );
        writeLocalConveyors(merged.templates, merged.categories);
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: merged.templates,
          categories: merged.categories
        });
        if (!pushRes?.success) {
          setSyncStatus('error');
          setSyncError(pushRes?.error || 'Failed to save merged templates');
          addNotification(pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
          return;
        }
        saveSyncMeta(activeUser.id, pushRes.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        addNotification(t('conv_sync_merged_ok', 'Шаблоны успешно объединены и синхронизированы'), 'success');
      } else if (mode === 'download') {
        const normTpls = normalizeConveyorTemplates(mergeCtx.cloudTemplates);
        const normCats = normalizeConveyorCategories(mergeCtx.cloudCategories);
        writeLocalConveyors(normTpls, normCats);
        saveSyncMeta(activeUser.id, mergeCtx.cloudUpdatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        addNotification(t('conv_sync_downloaded', 'Шаблоны загружены из аккаунта'), 'success');
      } else if (mode === 'upload') {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: mergeCtx.localTemplates,
          categories: mergeCtx.localCategories
        });
        if (!pushRes?.success) {
          setSyncStatus('error');
          setSyncError(pushRes?.error || 'Failed to upload templates');
          addNotification(pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
          return;
        }
        saveSyncMeta(activeUser.id, pushRes.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        addNotification(t('conv_sync_uploaded', 'Локальные шаблоны отправлены в облако'), 'success');
      }
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Sync error');
      addNotification(err?.message || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
    }
  }, [addNotification, saveSyncMeta, t, writeLocalConveyors]);

  const cancelMerge = useCallback(() => {
    setPendingMerge(null);
    setSyncStatus('idle');
  }, []);

  const syncNow = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser || !window.electronAPI?.account?.getCloudConveyors) return;

    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const cloud = await window.electronAPI.account.getCloudConveyors();
      if (!cloud || !cloud.success) {
        if (cloud?.unauthorized) return;
        setSyncStatus('error');
        setSyncError(cloud?.error || 'Sync failed');
        addNotification(cloud?.error || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
        return;
      }

      setIsOfflineSession(false);
      const local = await readLocalConveyors();
      const syncedUserId = await readStoreValue('accountSyncedUserId');
      const storedLastSync = await readStoreValue('accountLastSyncedAt');
      const isDirty = Boolean(await readStoreValue('accountConveyorsDirty'));

      const cloudHasData = Boolean(cloud.updatedAt) || hasMeaningfulConveyorData(cloud.templates);
      const localHasData = hasMeaningfulConveyorData(local.templates);

      if (!cloudHasData && localHasData) {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(activeUser.id, pushRes.updatedAt, false);
          setSyncStatus('synced');
        } else {
          setSyncStatus('error');
          setSyncError(pushRes?.error || 'Upload failed');
          addNotification(pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
        }
        return;
      }

      if (!localHasData && cloudHasData && !(syncedUserId === activeUser.id && isDirty)) {
        const normTpls = normalizeConveyorTemplates(cloud.templates);
        const normCats = normalizeConveyorCategories(cloud.categories);
        writeLocalConveyors(normTpls, normCats);
        saveSyncMeta(activeUser.id, cloud.updatedAt, false);
        setSyncStatus('synced');
        return;
      }

      if (!cloudHasData && !localHasData) {
        saveSyncMeta(activeUser.id, null, false);
        setSyncStatus('synced');
        return;
      }

      if (isConveyorDataEqual(local.templates, local.categories, cloud.templates, cloud.categories)) {
        saveSyncMeta(activeUser.id, cloud.updatedAt || storedLastSync, false);
        setSyncStatus('synced');
        return;
      }

      const cloudChanged = Boolean(cloud.updatedAt && cloud.updatedAt !== storedLastSync);

      if (syncedUserId !== activeUser.id || (isDirty && cloudChanged)) {
        setPendingMerge({
          localTemplates: local.templates,
          localCategories: local.categories,
          cloudTemplates: cloud.templates,
          cloudCategories: cloud.categories,
          cloudUpdatedAt: cloud.updatedAt || null
        });
        setSyncStatus('conflict');
        return;
      }

      if (!isDirty && cloudChanged) {
        const normTpls = normalizeConveyorTemplates(cloud.templates);
        const normCats = normalizeConveyorCategories(cloud.categories);
        writeLocalConveyors(normTpls, normCats);
        saveSyncMeta(activeUser.id, cloud.updatedAt, false);
        setSyncStatus('synced');
        return;
      }

      // Local has newer changes -> push to cloud
      const pushRes = await window.electronAPI.account.saveCloudConveyors({
        templates: local.templates,
        categories: local.categories
      });
      if (pushRes?.success) {
        saveSyncMeta(activeUser.id, pushRes.updatedAt, false);
        setSyncStatus('synced');
      } else {
        setSyncStatus('error');
        setSyncError(pushRes?.error || 'Upload failed');
        addNotification(pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
      }
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Sync error');
      addNotification(err?.message || t('conv_sync_error', 'Ошибка синхронизации'), 'error');
    }
  }, [addNotification, readLocalConveyors, saveSyncMeta, t, writeLocalConveyors]);

  const scheduleCloudPush = useCallback((templates, categories) => {
    const activeUser = userRef.current;
    if (!activeUser || pendingMergeRef.current || !window.electronAPI?.account?.saveCloudConveyors) {
      return;
    }

    const syncedUserId = getConfigKey('accountSyncedUserId');
    setConfigKey('accountConveyorsDirty', true);

    if (syncedUserId !== activeUser.id) {
      // Do not blindly overwrite cloud before initial sync/merge
      return;
    }

    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setSyncError(null);

    pushTimerRef.current = setTimeout(async () => {
      if (!userRef.current || pendingMergeRef.current) return;
      try {
        const res = await window.electronAPI.account.saveCloudConveyors({ templates, categories });
        if (res && res.success) {
          saveSyncMeta(activeUser.id, res.updatedAt, false);
          setIsOfflineSession(false);
          setSyncStatus('synced');
        } else if (!res?.unauthorized) {
          const errMsg = res?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          addNotification(errMsg, 'error');
        }
      } catch (err) {
        const errMsg = err?.message || t('conv_sync_error', 'Ошибка синхронизации');
        setSyncStatus('error');
        setSyncError(errMsg);
        addNotification(errMsg, 'error');
      }
    }, 800);
  }, [addNotification, saveSyncMeta, t]);

  const openWebCabinet = useCallback(() => {
    if (window.electronAPI?.account?.openWebCabinet) {
      window.electronAPI.account.openWebCabinet().catch(() => {});
    } else {
      window.open('https://industrial-hub.duckdns.org/account', '_blank');
    }
  }, []);

  return (
    <AccountContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        loading,
        isOfflineSession,
        providers,
        providersLoaded,
        loadProviders,
        authModalOpen,
        authModalTab,
        setAuthModalTab,
        openAuthModal,
        closeAuthModal,
        oauthPending,
        login,
        register,
        startOAuth,
        cancelOAuth,
        logout,
        syncStatus,
        lastSyncedAt,
        syncError,
        pendingMerge,
        resolveMerge,
        cancelMerge,
        syncNow,
        syncSilently,
        scheduleCloudPush,
        openWebCabinet
      }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be used within AccountProvider');
  return ctx;
}
