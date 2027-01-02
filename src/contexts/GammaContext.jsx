/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { getConfigKey, setConfigKey, subscribeConfig, isStoreHydrated } from '../services/store';
import { setDisplayGamma, resetDisplayGamma, getDisplays, onDisplaysChanged } from '../services/gamma';
import { registerGlobalShortcut, unregisterGlobalShortcut } from '../services/hotkeyService';

const GammaContext = createContext();

export function useGamma() {
  return useContext(GammaContext);
}

function normalizeDisplayList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const cleaned = item.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        deviceName: cleaned,
        primary: false,
        friendlyName: '',
        width: 0,
        height: 0,
        refreshRate: 0
      });
    } else if (item && typeof item === 'object' && typeof item.deviceName === 'string') {
      const cleaned = item.deviceName.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        deviceName: cleaned,
        primary: Boolean(item.primary),
        friendlyName: typeof item.friendlyName === 'string' ? item.friendlyName.trim() : '',
        width: Number.isFinite(Number(item.width)) ? Math.round(Number(item.width)) : 0,
        height: Number.isFinite(Number(item.height)) ? Math.round(Number(item.height)) : 0,
        refreshRate: Number.isFinite(Number(item.refreshRate)) ? Math.round(Number(item.refreshRate)) : 0
      });
    }
  }
  out.sort((a, b) => a.deviceName.localeCompare(b.deviceName, undefined, { numeric: true }));
  return out;
}

export function GammaProvider({ children }) {
  const [gammaBind, setGammaBind] = useState(getConfigKey('gammaBind') || '');
  const [isNightVision, setIsNightVision] = useState(false);
  const [displays, setDisplays] = useState([]);
  const [displayDetails, setDisplayDetails] = useState([]);
  const [isRefreshingDisplays, setIsRefreshingDisplays] = useState(false);
  const [selectedDisplay, setSelectedDisplay] = useState(getConfigKey('selectedGammaDisplay') || '');
  const [gammaError, setGammaError] = useState(null);
  const nightVisionLevel = 100;

  const isNightVisionRef = useRef(false);
  const selectedDisplayRef = useRef(selectedDisplay);
  const lastToggleTimeRef = useRef(0);
  const userModifiedBindRef = useRef(false);
  const userModifiedDisplayRef = useRef(false);
  const displaysReqIdRef = useRef(0);

  // Keep refs strictly synchronized
  useEffect(() => {
    isNightVisionRef.current = isNightVision;
  }, [isNightVision]);

  useEffect(() => {
    selectedDisplayRef.current = selectedDisplay;
  }, [selectedDisplay]);

  // Hydrate bind and selected display after async electron-store load without overwriting stored values
  useEffect(() => {
    const unsubscribe = subscribeConfig((cfg, changed) => {
      if (!userModifiedBindRef.current && changed && Object.prototype.hasOwnProperty.call(changed, 'gammaBind')) {
        setGammaBind(typeof cfg.gammaBind === 'string' ? cfg.gammaBind : '');
      }
      if (!userModifiedDisplayRef.current && changed && Object.prototype.hasOwnProperty.call(changed, 'selectedGammaDisplay')) {
        const storedDisp = typeof cfg.selectedGammaDisplay === 'string' ? cfg.selectedGammaDisplay : '';
        if (storedDisp) {
          selectedDisplayRef.current = storedDisp;
          setSelectedDisplay(storedDisp);
        }
      }
    });
    return unsubscribe;
  }, []);

  const refreshDisplays = useCallback(async () => {
    const reqId = ++displaysReqIdRef.current;
    setIsRefreshingDisplays(true);
    try {
      const raw = await getDisplays();
      if (reqId !== displaysReqIdRef.current) return [];
      const normalized = normalizeDisplayList(raw);
      const names = normalized.map((d) => d.deviceName);
      setDisplayDetails(normalized);
      setDisplays(names);

      const currentTarget = selectedDisplayRef.current;
      const storedTarget = getConfigKey('selectedGammaDisplay') || '';
      const isValidSelection = (val) => {
        if (!val) return false;
        if (val === 'all') return names.length >= 2;
        return names.includes(val);
      };

      let nextTarget = currentTarget;
      if (!isValidSelection(nextTarget)) {
        if (isValidSelection(storedTarget)) {
          nextTarget = storedTarget;
        } else if (names.length > 0) {
          nextTarget = normalized.find((d) => d.primary)?.deviceName || names[0];
        } else {
          nextTarget = '';
        }
        if (nextTarget && nextTarget !== currentTarget) {
          selectedDisplayRef.current = nextTarget;
          setSelectedDisplay(nextTarget);
          if (isStoreHydrated()) {
            setConfigKey('selectedGammaDisplay', nextTarget);
          }
        }
      }
      return normalized;
    } catch {
      return [];
    } finally {
      if (reqId === displaysReqIdRef.current) {
        setIsRefreshingDisplays(false);
      }
    }
  }, []);

  // Initialization & live hot-plug updates
  useEffect(() => {
    refreshDisplays();
    const unsubscribeDisplays = onDisplaysChanged(() => {
      refreshDisplays();
    });
    return () => {
      if (typeof unsubscribeDisplays === 'function') unsubscribeDisplays();
    };
  }, [refreshDisplays]);

  const applyGammaLevel = useCallback(async (level, target) => {
    const res = await setDisplayGamma(level, target);
    if (level > 0) {
      if (res && res.ok === false) {
        setGammaError(res.error || 'gamma_failed');
      } else {
        setGammaError(null);
      }
    } else {
      setGammaError(null);
    }
    return res;
  }, []);

  // Pure toggle function with debounce and outside-updater side effects
  const toggleGamma = useCallback(async () => {
    const now = Date.now();
    if (now - lastToggleTimeRef.current < 300) {
      return; // Debounce double-invocations or OS repeat
    }
    lastToggleTimeRef.current = now;

    const nextState = !isNightVisionRef.current;
    const targetDisplay = selectedDisplayRef.current;

    const res = await applyGammaLevel(nextState ? 100 : 0, targetDisplay);
    if (nextState && res && res.ok === false) {
      setIsNightVision(false);
      return;
    }
    setIsNightVision(nextState);
  }, [applyGammaLevel]);

  // Handle hotkey registration globally - depends ONLY on gammaBind, NOT on selectedDisplay
  useEffect(() => {
    let isActive = true;

    const setupShortcut = async () => {
      const bind = gammaBind && typeof gammaBind === 'string' ? gammaBind.trim() : gammaBind;
      if (bind) {
        await registerGlobalShortcut(bind, () => {
          if (isActive) toggleGamma();
        });
      } else {
        await unregisterGlobalShortcut();
      }
    };

    setupShortcut();

    return () => {
      isActive = false;
      unregisterGlobalShortcut();
    };
  }, [gammaBind, toggleGamma]);

  const handleSetGammaBind = useCallback((bind) => {
    userModifiedBindRef.current = true;
    const value = typeof bind === 'string' ? bind : '';
    setGammaBind(value);
    setConfigKey('gammaBind', value);
  }, []);

  const handleSetSelectedDisplay = useCallback(async (disp) => {
    if (!disp || disp === selectedDisplayRef.current) return;
    const oldDisp = selectedDisplayRef.current;

    userModifiedDisplayRef.current = true;
    selectedDisplayRef.current = disp;
    setSelectedDisplay(disp);
    setConfigKey('selectedGammaDisplay', disp);

    // If night vision is currently active, transition sequentially so reset never races apply
    if (isNightVisionRef.current) {
      if (oldDisp === 'all' && disp !== 'all') {
        await resetDisplayGamma('all');
      } else if (oldDisp && oldDisp !== 'all' && disp !== 'all') {
        await resetDisplayGamma(oldDisp);
      }
      if (selectedDisplayRef.current === disp && isNightVisionRef.current) {
        const res = await applyGammaLevel(100, disp);
        if (res && res.ok === false) {
          setIsNightVision(false);
        }
      }
    } else if (oldDisp) {
      await resetDisplayGamma(oldDisp);
      setGammaError(null);
    }
  }, [applyGammaLevel]);

  const enableGamma = useCallback(async () => {
    const disp = selectedDisplayRef.current || selectedDisplay;
    const res = await applyGammaLevel(100, disp);
    if (res && res.ok === false) {
      setIsNightVision(false);
      return;
    }
    setIsNightVision(true);
  }, [selectedDisplay, applyGammaLevel]);

  const disableGamma = useCallback(async () => {
    const disp = selectedDisplayRef.current || selectedDisplay;
    await applyGammaLevel(0, disp);
    setIsNightVision(false);
  }, [selectedDisplay, applyGammaLevel]);

  const value = {
    gammaBind,
    setGammaBind: handleSetGammaBind,
    isNightVision,
    enableGamma,
    disableGamma,
    displays,
    displayDetails,
    isRefreshingDisplays,
    refreshDisplays,
    selectedDisplay,
    setSelectedDisplay: handleSetSelectedDisplay,
    gammaError,
    nightVisionLevel
  };

  return (
    <GammaContext.Provider value={value}>
      {children}
    </GammaContext.Provider>
  );
}
