"use strict";

/**
 * Гриб.TV — десктоп-приложение для ПК стримера.
 *
 * Возможности main-процесса:
 *  - конфиг в userData/config.json (строка подключения к PostgreSQL, порт, размеры окна);
 *  - встроенный Next.js standalone-сервер на свободном порту (по умолчанию 3789);
 *  - проверка подключения к БД до первого запуска сервера;
 *  - окно пульта, иконка в трее, меню с горячими клавишами;
 *  - прозрачный OBS-оверлей поверх всех окон (click-through) + копирование OBS-ссылки;
 *  - восстановление после падения сервера и корректное завершение.
 */

const { app, BrowserWindow, Tray, Menu, dialog, clipboard, nativeImage, ipcMain, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const { spawn } = require("node:child_process");

app.setName("GribTV");

const DEFAULT_DB = "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
const DEFAULT_PORT = 3789;
const DEFAULT_OVERLAY_QUERY = "jar=1&name=1&badge=1&stats=1&chat=1&alerts=1&pos=br&scale=100";

let mainWindow = null;
let overlayWindow = null;
let setupWindow = null;
let tray = null;
let serverProcess = null;
let serverPort = DEFAULT_PORT;
let serverOrigin = "";
let isQuitting = false;
let intentionalStop = false;
let restartAttempts = 0;
let serverLog = [];

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
function configPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    return {};
  }
}

function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), "utf8");
  } catch (err) {
    console.error("[config] write failed:", err);
  }
  return next;
}

function resolveServerDir() {
  const candidates = [
    path.join(process.resourcesPath || "", "runtime"),
    path.join(__dirname, "runtime"),
    path.join(__dirname, "..", ".next", "standalone"),
  ];
  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, "server.js"))) return dir;
  }
  return null;
}

function iconPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "icon.png"),
    path.join(__dirname, "icon.png"),
    path.join(__dirname, "build", "icon.png"),
  ];
  for (const p of candidates) if (p && fs.existsSync(p)) return p;
  return null;
}

// ---------------------------------------------------------------------------
// PostgreSQL test (uses pg bundled inside the embedded server)
// ---------------------------------------------------------------------------
function loadPg() {
  const dir = resolveServerDir();
  const candidates = [];
  if (dir) candidates.push(path.join(dir, "node_modules", "pg"));
  candidates.push("pg");
  for (const p of candidates) {
    try {
      return require(p);
    } catch {
      /* try next */
    }
  }
  return null;
}

async function testDatabase(dbUrl) {
  const value = String(dbUrl || "").trim();
  if (!value) return { ok: false, error: "Укажите строку подключения к PostgreSQL." };
  const pg = loadPg();
  if (!pg) return { ok: true, skipped: true };

  const client = new pg.Client({ connectionString: value, connectionTimeoutMillis: 7000 });
  try {
    await client.connect();
    const res = await client.query("select version() as v");
    await client.end();
    return { ok: true, version: String(res.rows?.[0]?.v ?? "").split(",")[0].slice(0, 64) };
  } catch (err) {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---------------------------------------------------------------------------
// Embedded server
// ---------------------------------------------------------------------------
function freePort(preferred) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => {
      const alt = net.createServer();
      alt.once("error", () => resolve(preferred));
      alt.listen(0, "127.0.0.1", () => {
        const p = alt.address().port;
        alt.close(() => resolve(p));
      });
    });
    srv.listen(preferred, "127.0.0.1", () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function pingHealth(port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/api/health", timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

async function waitForHealth(port, totalMs) {
  const started = Date.now();
  while (Date.now() - started < totalMs) {
    if (await pingHealth(port)) return true;
    if (serverProcess && serverProcess.exitCode !== null) return false;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function startServer(dbUrl) {
  const dir = resolveServerDir();
  if (!dir) {
    throw new Error("Встроенный сервер не найден (runtime/server.js). Соберите приложение: npm run build && npm run desktop:prepare");
  }

  const wanted = Number(readConfig().port) || DEFAULT_PORT;
  serverPort = await freePort(wanted);
  serverOrigin = `http://127.0.0.1:${serverPort}`;
  serverLog = [];

  serverProcess = spawn(process.execPath, [path.join(dir, "server.js")], {
    cwd: dir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(serverPort),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: dbUrl,
      APP_URL: serverOrigin,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const collect = (chunk) => {
    const text = chunk.toString();
    serverLog.push(text);
    if (serverLog.length > 200) serverLog.shift();
    if (process.env.GRIB_DEBUG) process.stdout.write(`[server] ${text}`);
  };
  serverProcess.stdout.on("data", collect);
  serverProcess.stderr.on("data", collect);

  serverProcess.on("exit", (code) => {
    console.log(`[server] exited with code ${code}`);
    if (isQuitting || intentionalStop) return;
    handleServerCrash(code);
  });

  const ok = await waitForHealth(serverPort, 45000);
  if (!ok) throw new Error("Сервер не ответил на /api/health. Проверьте строку подключения к PostgreSQL.");
  return serverPort;
}

function stopServer() {
  intentionalStop = true;
  if (serverProcess && serverProcess.exitCode === null) {
    try {
      serverProcess.kill("SIGTERM");
      setTimeout(() => {
        if (serverProcess && serverProcess.exitCode === null) serverProcess.kill("SIGKILL");
        intentionalStop = false;
      }, 2000);
    } catch {
      intentionalStop = false;
    }
  }
  serverProcess = null;
}

async function handleServerCrash(code) {
  restartAttempts += 1;
  if (restartAttempts > 3) {
    dialog.showErrorBox(
      "Гриб.TV",
      `Встроенный сервер несколько раз подряд завершился с кодом ${code}.\n\nОткройте настройки и проверьте подключение к PostgreSQL.`,
    );
    return;
  }

  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: "Гриб.TV",
    message: "Встроенный сервер неожиданно остановился",
    detail: `Код выхода: ${code}. Перезапустить автоматически?`,
    buttons: ["Перезапустить", "Настройки", "Выход"],
    defaultId: 0,
    cancelId: 2,
  });

  if (response === 0) {
    const cfg = readConfig();
    try {
      await startServer(process.env.DATABASE_URL || cfg.dbUrl);
      restartAttempts = 0;
      if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
      else mainWindow.loadURL(serverOrigin);
    } catch (err) {
      dialog.showErrorBox("Гриб.TV", err instanceof Error ? err.message : String(err));
    }
  } else if (response === 1) {
    createSetupWindow(`Сервер остановился с кодом ${code}.`);
  } else {
    isQuitting = true;
    app.quit();
  }
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
function createMainWindow() {
  const saved = readConfig().windowBounds;
  const options = {
    width: 1480,
    height: 960,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: "#fcf8f0",
    title: "Гриб.TV — пульт стримера",
    icon: iconPath() || undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  };
  if (saved && [saved.x, saved.y, saved.width, saved.height].every((n) => Number.isFinite(n))) {
    options.x = saved.x;
    options.y = saved.y;
    options.width = Math.max(1080, saved.width);
    options.height = Math.max(700, saved.height);
  }

  mainWindow = new BrowserWindow(options);
  if (saved && saved.maximized) mainWindow.maximize();
  mainWindow.loadURL(serverOrigin);

  mainWindow.on("close", () => {
    try {
      writeConfig({ windowBounds: { ...mainWindow.getBounds(), maximized: mainWindow.isMaximized() } });
    } catch {
      /* ignore */
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(serverOrigin)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });
}

function obsUrl(query = DEFAULT_OVERLAY_QUERY) {
  return `${serverOrigin}/overlay?${query}`;
}

function toggleOverlayPreview(query = DEFAULT_OVERLAY_QUERY) {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
    return false;
  }
  overlayWindow = new BrowserWindow({
    width: 900,
    height: 900,
    transparent: true,
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
    },
  });
  overlayWindow.setAlwaysOnTop(true, "screen-saver");
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.loadURL(obsUrl(query));
  overlayWindow.on("closed", () => {
    overlayWindow = null;
  });
  return true;
}

function createSetupWindow(message = "") {
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.focus();
    return;
  }
  setupWindow = new BrowserWindow({
    width: 760,
    height: 700,
    resizable: false,
    backgroundColor: "#241206",
    title: "Гриб.TV — первый запуск",
    icon: iconPath() || undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const html = fs.readFileSync(path.join(__dirname, "setup.html"), "utf8");
  const finalHtml = html
    .replace("{{DEFAULT_DB}}", readConfig().dbUrl || DEFAULT_DB)
    .replace("{{MESSAGE}}", message ? message.replace(/</g, "&lt;") : "");
  setupWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(finalHtml)}`);
  setupWindow.on("closed", () => {
    setupWindow = null;
  });
}

// ---------------------------------------------------------------------------
// Tray + menu
// ---------------------------------------------------------------------------
function buildTray() {
  const icon = iconPath();
  const image = icon ? nativeImage.createFromPath(icon).resize({ width: 20, height: 20 }) : nativeImage.createEmpty();
  try {
    tray = new Tray(image);
  } catch (err) {
    console.warn("[tray] unavailable:", err.message);
    return;
  }
  tray.setToolTip("Гриб.TV — симулятор чайного гриба");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Открыть пульт", click: () => (mainWindow ? mainWindow.show() : createMainWindow()) },
      { label: "Показать / скрыть OBS-оверлей", click: () => toggleOverlayPreview() },
      { label: "Скопировать ссылку для OBS", click: () => clipboard.writeText(obsUrl()) },
      { type: "separator" },
      { label: "Интеграции и OBS", click: () => openInApp("/integrations") },
      { label: "Открыть в браузере", click: () => shell.openExternal(serverOrigin) },
      { label: "Папка настроек", click: () => shell.openPath(app.getPath("userData")) },
      { type: "separator" },
      {
        label: "Выход",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("double-click", () => (mainWindow ? mainWindow.show() : createMainWindow()));
}

function openInApp(route) {
  if (!serverOrigin) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.loadURL(`${serverOrigin}${route}`);
  } else {
    createMainWindow();
  }
}

function buildAppMenu() {
  const template = [
    {
      label: "Гриб.TV",
      submenu: [
        { label: "Открыть пульт", accelerator: "CmdOrCtrl+1", click: () => openInApp("/") },
        { label: "Грибы", accelerator: "CmdOrCtrl+2", click: () => openInApp("/mushrooms") },
        { label: "Эффекты", accelerator: "CmdOrCtrl+3", click: () => openInApp("/effects") },
        { label: "Журнал", accelerator: "CmdOrCtrl+4", click: () => openInApp("/history") },
        { label: "Интеграции и OBS", accelerator: "CmdOrCtrl+5", click: () => openInApp("/integrations") },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { label: "Выход", accelerator: "CmdOrCtrl+Q", click: () => { isQuitting = true; app.quit(); } },
      ],
    },
    {
      label: "Эфир",
      submenu: [
        { label: "Показать / скрыть OBS-оверлей", accelerator: "CmdOrCtrl+Shift+O", click: () => toggleOverlayPreview() },
        { label: "Скопировать ссылку для OBS", accelerator: "CmdOrCtrl+Shift+C", click: () => clipboard.writeText(obsUrl()) },
        { type: "separator" },
        {
          label: "Открыть OBS-источники",
          click: () => {
            if (serverOrigin) shell.openExternal(`${serverOrigin}/overlay?${DEFAULT_OVERLAY_QUERY}`);
          },
        },
      ],
    },
    {
      label: "Вид",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Справка",
      submenu: [
        {
          label: "О приложении",
          click: () => {
            dialog.showMessageBox({
              type: "info",
              title: "Гриб.TV",
              message: `Гриб.TV ${app.getVersion()}`,
              detail:
                `Пульт стримера: ${serverOrigin}\n` +
                `OBS-оверлей: ${obsUrl()}\n` +
                `Настройки: ${configPath()}`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------
async function boot() {
  const config = readConfig();
  const dbUrl = process.env.DATABASE_URL || config.dbUrl;
  if (!dbUrl) {
    createSetupWindow("");
    return;
  }
  try {
    await startServer(dbUrl);
    restartAttempts = 0;
    createMainWindow();
    buildAppMenu();
    buildTray();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[boot] failed:", message);
    createSetupWindow(`${message}${serverLog.length ? `\n\n${serverLog.slice(-8).join("")}` : ""}`);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(boot);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverOrigin) createMainWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && !tray) app.quit();
  });

  app.on("before-quit", () => {
    isQuitting = true;
    stopServer();
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("app:info", () => ({
  version: app.getVersion(),
  origin: serverOrigin,
  port: serverPort,
  packaged: app.isPackaged,
  platform: process.platform,
  configPath: configPath(),
  overlayUrl: serverOrigin ? obsUrl() : null,
}));
ipcMain.handle("app:copy-obs", (_e, query) => {
  const url = obsUrl(typeof query === "string" && query ? query : DEFAULT_OVERLAY_QUERY);
  clipboard.writeText(url);
  return url;
});
ipcMain.handle("app:overlay-preview", (_e, query) => toggleOverlayPreview(typeof query === "string" && query ? query : DEFAULT_OVERLAY_QUERY));
ipcMain.handle("app:open-external", (_e, url) => {
  if (typeof url === "string" && /^https?:\/\//.test(url)) shell.openExternal(url);
  return true;
});
ipcMain.handle("app:open-route", (_e, route) => {
  if (typeof route === "string" && route.startsWith("/")) openInApp(route);
  return true;
});
ipcMain.handle("app:test-config", (_e, payload) => testDatabase(payload?.dbUrl));
ipcMain.handle("app:save-config", async (_e, payload) => {
  const dbUrl = String(payload?.dbUrl || "").trim();
  if (!dbUrl) return { ok: false, error: "Укажите строку подключения к PostgreSQL." };

  const test = await testDatabase(dbUrl);
  if (!test.ok) return { ok: false, error: test.error || "Не удалось подключиться к базе." };

  writeConfig({ dbUrl });
  stopServer();
  try {
    await startServer(dbUrl);
    restartAttempts = 0;
    if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    else mainWindow.loadURL(serverOrigin);
    if (!tray) buildTray();
    buildAppMenu();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    createSetupWindow(message);
    return { ok: false, error: message };
  }
});
