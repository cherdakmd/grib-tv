// preload.js — safe bridge between the renderer and the Electron main process.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("gribAPI", {
  getInfo: () => ipcRenderer.invoke("app:info"),
  openExternal: (url) => ipcRenderer.send("open-external", url),
});
