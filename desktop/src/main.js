// main.js — Electron entry point. Boots the local HTTP server (API + OBS
// overlays + control panel), opens the window, adds a tray icon and menu.
"use strict";

const { app, BrowserWindow, Menu, Tray, ipcMain, shell, nativeImage, dialog } = require("electron");
const path = require("path");
const { startServer } = require("./server");

const PORT = Number(process.env.GRIBTV_PORT || 8765);
const APP_URL = `http://127.0.0.1:${PORT}/app`;
const OVERLAY_URL = `http://127.0.0.1:${PORT}/overlay`;

let mainWindow = null;
let tray = null;
let localServer = null;
let quitting = false;

// One running copy only: a second launch just focuses the existing window.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function iconPath() {
  return path.join(__dirname, "..", "assets", "icon.png");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    title: "ГРИБ.TV — лаборатория чайного гриба",
    backgroundColor: "#fcf8f0",
    icon: iconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  // Load the panel from the local server so URLs match the OBS overlays.
  mainWindow.loadURL(APP_URL).catch(() => {
    dialog.showErrorBox(
      "ГРИБ.TV не запустился",
      `Не удалось открыть локальный сервер на порту ${PORT}. Закройте другую программу, занявшую порт, и перезапустите приложение.`,
    );
  });

  // External links (Twitch, DonationAlerts, docs) open in the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`http://127.0.0.1:${PORT}`)) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });

  // Closing the window hides the app to the tray instead of quitting, so the
  // OBS overlays keep working during the stream.
  mainWindow.on("close", (event) => {
    if (!quitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: "Файл",
      submenu: [
        { label: "Открыть оверлей в браузере", accelerator: "CmdOrCtrl+O", click: () => shell.openExternal(OVERLAY_URL) },
        { type: "separator" },
        { label: "Выйти", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
    { label: "Вид", submenu: [{ role: "reload" }, { role: "toggledevtools" }, { type: "separator" }, { role: "resetzoom" }, { role: "zoomin" }, { role: "zoomout" }] },
    {
      label: "Справка",
      submenu: [
        { label: "Инструкция по OBS", click: () => shell.openExternal(`http://127.0.0.1:${PORT}/app#obs`) },
        { label: `Версия ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try {
    const icon = nativeImage.createFromPath(iconPath());
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 32, height: 32 }));
    tray.setToolTip("ГРИБ.TV — лаборатория чайного гриба");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: "Показать окно",
          click: () => {
            if (!mainWindow) createWindow();
            mainWindow.show();
            mainWindow.focus();
          },
        },
        { label: "Открыть оверлей в браузере", click: () => shell.openExternal(OVERLAY_URL) },
        { type: "separator" },
        { label: "Выйти", click: () => app.quit() },
      ]),
    );
    tray.on("click", () => {
      if (!mainWindow) return createWindow();
      if (mainWindow.isVisible()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {
    tray = null; // tray is a nicety — the app works without it
  }
}

function setupAutoUpdate() {
  if (!app.isPackaged) return; // only for installed builds
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.on("error", () => {});
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  } catch {
    /* electron-updater unavailable — skip */
  }
}

if (gotLock) {
  app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId("tv.grib.desktop");

    // Data lives in the per-user profile folder: the install dir is read-only.
    const dataFile = path.join(app.getPath("userData"), "gribtv-data.json");
    localServer = startServer({ port: PORT, dataFile });

    ipcMain.handle("app:info", () => ({
      name: "ГРИБ.TV",
      version: app.getVersion(),
      port: PORT,
      platform: process.platform,
      baseUrl: `http://127.0.0.1:${PORT}`,
      dataFile,
    }));
    ipcMain.on("open-external", (_event, url) => {
      if (typeof url === "string" && /^https?:\/\//.test(url)) shell.openExternal(url);
    });

    buildMenu();
    createWindow();
    createTray();
    setupAutoUpdate();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else if (mainWindow) mainWindow.show();
    });
  });

  app.on("before-quit", () => {
    quitting = true;
    try {
      if (localServer) localServer.close();
    } catch {
      /* ignore */
    }
  });

  app.on("window-all-closed", () => {
    // Keep running in the tray; quit only via the tray / menu.
    if (!tray && process.platform !== "darwin") app.quit();
  });
}
