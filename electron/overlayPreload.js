const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  onShow: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on('overlay:render', wrapped);
    return () => ipcRenderer.removeListener('overlay:render', wrapped);
  },
  onHide: (callback) => {
    const wrapped = () => callback();
    ipcRenderer.on('overlay:hide', wrapped);
    return () => ipcRenderer.removeListener('overlay:hide', wrapped);
  },
  notifyAnimationDone: (id) => {
    ipcRenderer.send('overlay:animation-done', id);
  }
});
