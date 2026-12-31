import { useState, useRef, useEffect } from 'react';
import { getConfigKey, setConfigKey } from '../../services/store';

export function useDevMode() {
  const [hasDevKey, setHasDevKey] = useState(false);
  const [devAdminMode, setDevAdminMode] = useState(false);
  const isDevAdminActive = hasDevKey && devAdminMode;
  const activeDevGuildIdRef = useRef(getConfigKey('devActiveGuildId') || null);
  const [isDevAuthenticated, setIsDevAuthenticated] = useState(false);
  const [devGuilds, setDevGuilds] = useState([]);
  const [devShowServerGrid, setDevShowServerGrid] = useState(false);
  const [isGuildDropdownOpen, setIsGuildDropdownOpen] = useState(false);
  const [guildSearchQuery, setGuildSearchQuery] = useState('');
  const [loadingDevGuilds, setLoadingDevGuilds] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const checkDevMode = async () => {
      let keyExists = false;
      if (window.electronAPI?.dev?.hasKey) {
        try {
          const has = await window.electronAPI.dev.hasKey();
          keyExists = Boolean(has === true || has?.hasKey);
        } catch {
          keyExists = false;
        }
      }
      if (cancelled) return;
      setHasDevKey(keyExists);

      if (!keyExists) {
        setDevAdminMode(false);
        setConfigKey('devAdminModeEnabled', false);
        return;
      }

      let enabled = getConfigKey('devAdminModeEnabled') === true;
      if (!enabled && window.electronAPI?.store) {
        try {
          const val = await window.electronAPI.store.get('devAdminModeEnabled');
          enabled = val === true;
        } catch (e) { console.error('[Auto-caught Error]', e); }
      }
      if (!cancelled && enabled) {
        setDevAdminMode(true);
      }
    };
    checkDevMode();
    return () => { cancelled = true; };
  }, []);

  return {
    devAdminMode,
    setDevAdminMode,
    isDevAdminActive,
    activeDevGuildIdRef,
    isDevAuthenticated,
    setIsDevAuthenticated,
    devGuilds,
    setDevGuilds,
    devShowServerGrid,
    setDevShowServerGrid,
    isGuildDropdownOpen,
    setIsGuildDropdownOpen,
    guildSearchQuery,
    setGuildSearchQuery,
    loadingDevGuilds,
    setLoadingDevGuilds
  };
}
