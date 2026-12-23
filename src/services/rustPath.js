export const autoDetectRustPath = async () => {
  if (window.electronAPI && window.electronAPI.autoDetectRustPath) {
    return await window.electronAPI.autoDetectRustPath();
  }
  return null;
};

export const browseForRustPath = async () => {
  if (window.electronAPI && window.electronAPI.browseForRustPath) {
    return await window.electronAPI.browseForRustPath();
  }
  return null;
};

export const setValidatedRustPath = async (manualPath) => {
  if (window.electronAPI && window.electronAPI.setValidatedRustPath) {
    return await window.electronAPI.setValidatedRustPath(manualPath);
  }
  if (window.electronAPI?.ipcRenderer) {
    return await window.electronAPI.ipcRenderer.invoke('rustPath:setValidated', manualPath);
  }
  return { success: true, path: typeof manualPath === 'string' ? manualPath.trim() : '' };
};
