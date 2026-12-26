const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('networkops', { platform: process.platform, saveBackup: json => ipcRenderer.invoke('backup:save', json), listBackups: () => ipcRenderer.invoke('backup:list'), readBackup: name => ipcRenderer.invoke('backup:read', name) })
