"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// Safe bridge between the Electron shell and the web UI / setup page.
contextBridge.exposeInMainWorld("gribDesktop", {
  version: () => ipcRenderer.invoke("app:version"),
  info: () => ipcRenderer.invoke("app:info"),
  testConfig: (payload) => ipcRenderer.invoke("app:test-config", payload),
  saveConfig: (payload) => ipcRenderer.invoke("app:save-config", payload),
  useEmbedded: () => ipcRenderer.invoke("app:use-embedded"),
  copyObsUrl: (query) => ipcRenderer.invoke("app:copy-obs", query),
  openOverlayPreview: (query) => ipcRenderer.invoke("app:overlay-preview", query),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  openRoute: (route) => ipcRenderer.invoke("app:open-route", route),
});
