export const getDisplays = async () => {
  if (!window.electronAPI || !window.electronAPI.gamma) return [];
  return await window.electronAPI.gamma.getDisplays();
};

export const setDisplayGamma = async (brightnessLevel, deviceName) => {
  if (!window.electronAPI || !window.electronAPI.gamma) return { ok: false, error: 'unavailable' };
  const res = await window.electronAPI.gamma.setDisplayGamma(brightnessLevel, deviceName);
  if (typeof res === 'boolean') return { ok: res };
  return res && typeof res === 'object' ? res : { ok: Boolean(res) };
};

export const resetDisplayGamma = async (deviceName) => {
  return await setDisplayGamma(0, deviceName);
};

export const onDisplaysChanged = (callback) => {
  if (!window.electronAPI || !window.electronAPI.gamma || typeof window.electronAPI.gamma.onDisplaysChanged !== 'function') {
    return () => {};
  }
  return window.electronAPI.gamma.onDisplaysChanged(callback);
};
