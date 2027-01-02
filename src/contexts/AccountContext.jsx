/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotification } from './NotificationContext';
import { getConfigKey, setConfigKey } from '../services/store';
import {
  normalizeConveyorTemplates,
  normalizeConveyorCategories,
  stripDeveloperPreinstalledTemplates,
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
  const reconcileInFlightRef = useRef(null);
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
    const [rawTpls, rawCats, preinstalledCleaned] = await Promise.all([
      readStoreValue('conveyorTemplates'),
      readStoreValue('conveyorCategories'),
      readStoreValue('conveyorPreinstalledCleanedV1')
    ]);
    let templates = Array.isArray(rawTpls) ? rawTpls : [];
    const categories = Array.isArray(rawCats) ? rawCats : [];

    // One-time cleanup of untouched developer-preinstalled templates from older versions
    if (!preinstalledCleaned) {
      const { templates: cleaned, changed } = stripDeveloperPreinstalledTemplates(templates);
      templates = cleaned;
      if (changed) {
        setConfigKey('conveyorTemplates', cleaned);
      }
      setConfigKey('conveyorPreinstalledCleanedV1', true);
    }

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

  // Silent seamless reconciliation on app startup, focus, and background refresh (never opens popups!)
  const reconcileOnStartup = useCallback(async (loggedInUser, { silent = true } = {}) => {
    if (!loggedInUser || !window.electronAPI?.account?.getCloudConveyors) return;
    if (pushTimerRef.current) {
      clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    if (reconcileInFlightRef.current) {
      return await reconcileInFlightRef.current;
    }
    const run = (async () => {
    const syncedUserId = await readStoreValue('accountSyncedUserId');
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
      const cloudTemplates = normalizeConveyorTemplates(cloud.templates);
      const cloudCategories = normalizeConveyorCategories(cloud.categories);
      const cloudHasData = hasMeaningfulConveyorData(cloudTemplates);
      const localHasData = hasMeaningfulConveyorData(local.templates);
      const sameUser = syncedUserId === loggedInUser.id;
      const cloudChanged = Boolean(cloud.updatedAt && cloud.updatedAt !== storedLastSync);

      if (isConveyorDataEqual(local.templates, local.categories, cloudTemplates, cloudCategories)) {
        saveSyncMeta(loggedInUser.id, cloud.updatedAt || storedLastSync, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      if (!cloudHasData && localHasData) {
        if (sameUser && !isDirty && cloudChanged) {
          // User cleared all templates on the website in a synced session
          writeLocalConveyors([], cloudCategories);
          saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
          setPendingMerge(null);
          setSyncStatus('synced');
          return;
        }
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
          setPendingMerge(null);
          setSyncStatus('synced');
        } else {
          const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          if (!silent) addNotification(errMsg, 'error');
        }
        return;
      }

      if (!localHasData && cloudHasData) {
        if (sameUser && isDirty && !cloudChanged) {
          // User deleted all templates locally in a synced session
          const pushRes = await window.electronAPI.account.saveCloudConveyors({
            templates: [],
            categories: local.categories
          });
          if (pushRes?.success) {
            saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
            setPendingMerge(null);
            setSyncStatus('synced');
          } else {
            const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
            setSyncStatus('error');
            setSyncError(errMsg);
            if (!silent) addNotification(errMsg, 'error');
          }
          return;
        }
        writeLocalConveyors(cloudTemplates, cloudCategories);
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      if (sameUser && !isDirty && cloudChanged) {
        writeLocalConveyors(cloudTemplates, cloudCategories);
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      if (sameUser && isDirty && !cloudChanged) {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
          setPendingMerge(null);
          setSyncStatus('synced');
        } else {
          const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          if (!silent) addNotification(errMsg, 'error');
        }
        return;
      }

      // First link or both sides edited while offline -> silently merge without losing data or showing modal
      const merged = mergeConveyorData(
        local.templates,
        local.categories,
        cloudTemplates,
        cloudCategories
      );
      writeLocalConveyors(merged.templates, merged.categories);
      const pushRes = await window.electronAPI.account.saveCloudConveyors({
        templates: merged.templates,
        categories: merged.categories
      });
      if (pushRes?.success) {
        saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
      } else {
        const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
        setSyncStatus('error');
        setSyncError(errMsg);
        if (!silent) addNotification(errMsg, 'error');
      }
    } catch (err) {
      const errMsg = err?.message || t('conv_sync_error', 'Ошибка синхронизации');
      setSyncStatus('error');
      setSyncError(errMsg);
      if (!silent) {
        addNotification(errMsg, 'error');
      }
    }
    })();
    reconcileInFlightRef.current = run;
    try {
      return await run;
    } finally {
      if (reconcileInFlightRef.current === run) {
        reconcileInFlightRef.current = null;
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

  // Silent seamless post-login sync (automatically merges without annoying conflict modal)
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
      const cloudTemplates = normalizeConveyorTemplates(cloud.templates);
      const cloudCategories = normalizeConveyorCategories(cloud.categories);
      const cloudHasData = hasMeaningfulConveyorData(cloudTemplates);
      const localHasData = hasMeaningfulConveyorData(local.templates);

      // Case 1: Both empty
      if (!cloudHasData && !localHasData) {
        saveSyncMeta(loggedInUser.id, cloud.updatedAt || null, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      // Case 2: Cloud is empty -> upload local templates
      if (!cloudHasData && localHasData) {
        const pushRes = await window.electronAPI.account.saveCloudConveyors({
          templates: local.templates,
          categories: local.categories
        });
        if (pushRes?.success) {
          saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
          setPendingMerge(null);
          setSyncStatus('synced');
        } else {
          const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
          setSyncStatus('error');
          setSyncError(errMsg);
          addNotification(errMsg, 'error');
        }
        return;
      }

      // Case 3: Local is empty, cloud has data -> download cleanly
      if (!localHasData && cloudHasData) {
        writeLocalConveyors(cloudTemplates, cloudCategories);
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      // Case 4: Both have identical content
      if (isConveyorDataEqual(local.templates, local.categories, cloudTemplates, cloudCategories)) {
        saveSyncMeta(loggedInUser.id, cloud.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        return;
      }

      // Case 5: Both have differing personal templates -> silently merge without losing data
      const merged = mergeConveyorData(
        local.templates,
        local.categories,
        cloudTemplates,
        cloudCategories
      );
      writeLocalConveyors(merged.templates, merged.categories);
      const pushRes = await window.electronAPI.account.saveCloudConveyors({
        templates: merged.templates,
        categories: merged.categories
      });
      if (pushRes?.success) {
        saveSyncMeta(loggedInUser.id, pushRes.updatedAt, false);
        setPendingMerge(null);
        setSyncStatus('synced');
        if (merged.templates.length > local.templates.length || merged.templates.length > cloudTemplates.length) {
          addNotification(t('conv_sync_merged_ok', 'Шаблоны успешно объединены и синхронизированы'), 'success');
        }
      } else {
        const errMsg = pushRes?.error || t('conv_sync_error', 'Ошибка синхронизации');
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
    await reconcileOnStartup(activeUser, { silent: false });
  }, [reconcileOnStartup]);

  const scheduleCloudPush = useCallback((templates, categories) => {
    const activeUser = userRef.current;
    if (!activeUser || pendingMergeRef.current || !window.electronAPI?.account?.saveCloudConveyors) {
      return;
    }

    const syncedUserId = getConfigKey('accountSyncedUserId');
    setConfigKey('accountConveyorsDirty', true);

    if (syncedUserId !== activeUser.id) {
      // Trigger silent reconciliation instead of getting stuck in dirty state
      lastSilentSyncAtRef.current = 0;
      syncSilently();
      return;
    }

    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setSyncError(null);

    pushTimerRef.current = setTimeout(async () => {
      if (!userRef.current || userRef.current.id !== activeUser.id || pendingMergeRef.current) return;
      try {
        const res = await window.electronAPI.account.saveCloudConveyors({ templates, categories });
        if (userRef.current?.id !== activeUser.id) return;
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
  }, [addNotification, saveSyncMeta, syncSilently, t]);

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
