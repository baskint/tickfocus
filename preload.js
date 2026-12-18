'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoro', {
  // Synchronous so the row is written before the app is allowed to quit.
  logSession: (session) => ipcRenderer.sendSync('log-session', session),
  flushed: () => ipcRenderer.send('flushed'),
  dbCheck: () => ipcRenderer.invoke('db-check'),
  dbImport: () => ipcRenderer.invoke('db-import'),
  sendStatus: (status) => ipcRenderer.send('status', status),
  onCommand: (fn) => ipcRenderer.on('command', (_e, cmd) => fn(cmd)),
});
