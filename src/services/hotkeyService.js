let activeUnsubscribe = null;
let registrationSeq = 0;

export const registerGlobalShortcut = async (shortcut, callback) => {
  const seq = ++registrationSeq;
  if (activeUnsubscribe) {
    activeUnsubscribe();
    activeUnsubscribe = null;
  }

  if (!window.electronAPI || !window.electronAPI.gamma) return false;
  const registerFn = window.electronAPI.gamma.registerShortcut;
  if (!registerFn) return false;

  const success = await registerFn(shortcut);
  if (seq !== registrationSeq) {
    return false;
  }
  if (success && callback) {
    if (activeUnsubscribe) {
      activeUnsubscribe();
    }
    activeUnsubscribe = window.electronAPI.gamma.onHotkey(callback);
  }
  return success;
};

export const unregisterGlobalShortcut = async () => {
  registrationSeq += 1;
  if (activeUnsubscribe) {
    activeUnsubscribe();
    activeUnsubscribe = null;
  }
  if (!window.electronAPI || !window.electronAPI.gamma) return false;
  const unregisterFn = window.electronAPI.gamma.unregisterShortcut;
  if (!unregisterFn) return false;
  return await unregisterFn();
};

// Aliases for compatibility
export const registerGlobalHook = registerGlobalShortcut;
export const unregisterGlobalHook = unregisterGlobalShortcut;
