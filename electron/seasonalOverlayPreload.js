const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('seasonalOverlayAPI', {
  onState: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on('seasonal:state', wrapped);
    return () => ipcRenderer.removeListener('seasonal:state', wrapped);
  },
  onWindows: (callback) => {
    const wrapped = (_event, windows) => callback(windows);
    ipcRenderer.on('seasonal:windows', wrapped);
    return () => ipcRenderer.removeListener('seasonal:windows', wrapped);
  },
  onAction: (callback) => {
    const wrapped = (_event, action) => callback(action);
    ipcRenderer.on('seasonal:action', wrapped);
    return () => ipcRenderer.removeListener('seasonal:action', wrapped);
  }
});
