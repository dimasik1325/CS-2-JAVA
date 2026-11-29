const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('native', {
  isElectron: true,
  setFullscreen: (v) => ipcRenderer.invoke('set-fullscreen', v),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
  quit: () => ipcRenderer.invoke('quit'),
  externalModels: () => ipcRenderer.invoke('external-models'),
});
