'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  getState: () => ipcRenderer.invoke('bridge:getState'),
  generate: () => ipcRenderer.invoke('bridge:generate'),
  stop: () => ipcRenderer.invoke('bridge:stop'),
  setMode: (mode) => ipcRenderer.invoke('bridge:setMode', mode),
  startService: () => ipcRenderer.invoke('bridge:startService'),
  enableLan: () => ipcRenderer.invoke('bridge:enableLan'),
  copyLink: () => ipcRenderer.invoke('bridge:copyLink'),
  clearLogs: () => ipcRenderer.invoke('bridge:clearLogs'),
  onState: (cb) => ipcRenderer.on('bridge:state', (_e, s) => cb(s)),
  offState: (cb) => ipcRenderer.removeListener('bridge:state', cb),
});
