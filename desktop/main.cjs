"use strict";

/**
 * Гриб.TV — десктоп-приложение для ПК стримера.
 *
 * Возможности main-процесса:
 *  - конфиг в userData/config.json (строка подключения к PostgreSQL, порт, размеры окна);
 *  - встроенный Next.js standalone-сервер на свободном порту (по умолчанию 3789);
 *  - проверка подключения к БД до первого запуска сервера;
 *  - окно пульта, иконка в трее, меню с горячими клавишами;
 *  - мастер настройки (/setup): при первом запуске приложение сразу открывает
 *    пошаговый установщик — гриб, Twitch, донаты, OBS;
 *  - прозрачный OBS-оверлей поверх всех окон (click-through) + копирование OBS-ссылки;
 *  - восстановление после падения сервера и корректное завершение.
 */

const { app, BrowserWindow, Tray, Menu, dialog, clipboard, nativeImage, ipcMain, shell, session } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const { spawn } = require("node:child_process");

app.setName("GribTV");

const DEFAULT_DB = "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
const DEFAULT_PORT = 3789;
const DEFAULT_OVERLAY_QUERY = "jar=1&name=1&badge=1&stats=1&chat=1&alerts=1&pos=br&scale=100";
const SETUP_ROUTE = "/setup";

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

// ---------------------------------------------------------------------------
// Database selection
//   embedded (default) — PGlite inside the app, data in userData/database
//   external           — PostgreSQL connection string chosen by the user
// ---------------------------------------------------------------------------
function dataDir() {
  return path.join(app.getPath("userData"), "database");
}

function currentDbMode() {
  if (process.env.DATABASE_URL) return "external";
  const cfg = readConfig();
  if (cfg.dbMode === "external" && cfg.dbUrl) return "external";
  if (cfg.dbMode === undefined && cfg.dbUrl) return "external"; // legacy configs (<1.1)
  return "embedded";
}

/** Connection string passed to the server: "" means embedded PGlite. */
function resolveDbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  return currentDbMode() === "external" ? readConfig().dbUrl : "";
}

// Small splash while the embedded database initializes on first launch.
let splashWindow = null;
function showSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) return;
  splashWindow = new BrowserWindow({
    width: 420,
    height: 260,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: "#241206",
    icon: iconPath() || undefined,
    show: true,
  });
  const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(400px 260px at 30% 0%,rgba(201,133,47,.35),transparent 60%),#241206;color:#fdf3e0;font-family:Segoe UI,system-ui,sans-serif;text-align:center">
  <div><div style="font-size:46px">🫧</div><div style="font-size:20px;font-weight:800;margin-top:8px">Гриб.TV</div>
  <div style="font-size:13px;color:#e7cfa8;margin-top:10px">Запускаю встроенный сервер и базу данных…</div>
  <div style="font-size:11px;color:#cbb392;margin-top:6px;opacity:.8">Первый запуск может занять до 20 секунд</div></div></body></html>`;
  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}
function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
  splashWindow = null;
}

async function switchToEmbedded() {
  writeConfig({ dbMode: "embedded" });
  await stopServer();
  showSplash();
  try {
    await startServer(resolveDbUrl());
    restartAttempts = 0;
    if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    else mainWindow.loadURL(serverOrigin);
    if (!tray) buildTray();
    buildAppMenu();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  } finally {
    closeSplash();
  }
}

// Chromium may resolve `localhost` to ::1 while the server listens on 127.0.0.1.
// Pin the name to IPv4 so the localhost origin always reaches the embedded server.
try {
  app.commandLine.appendSwitch("host-resolver-rules", "MAP localhost 127.0.0.1");
} catch {
  /* older Electron builds ignore unknown switches */
}

/**
 * Прокси из системы: VPN-клиенты и корпоративные сети часто прописывают его в ОС.
 * Сервер (он же качает голоса) про системный прокси не знает — передаём адрес
 * переменной GRIB_HTTP_PROXY, иначе загрузка моделей уходит напрямую и упирается
 * в блокировку провайдера.
 */
async function systemProxyUrl() {
  try {
    const chain = await session.defaultSession.resolveProxy("https://huggingface.co");
    const entry = String(chain || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => /^PROXY\s+\S+$/i.test(part));
    if (!entry) return "";
    const address = entry.replace(/^PROXY\s+/i, "");
    return address ? `http://${address}` : "";
  } catch {
    return "";
  }
}

async function startServer(dbUrl) {
  const dir = resolveServerDir();
  if (!dir) {
    throw new Error("Встроенный сервер не найден (runtime/server.js). Соберите приложение: npm run build && npm run desktop:prepare");
  }

  const wanted = Number(readConfig().port) || DEFAULT_PORT;
  serverPort = await freePort(wanted);
  // Always talk to the embedded server as `localhost`, never 127.0.0.1:
  // Twitch OAuth only accepts HTTPS or exactly `http://localhost` as a redirect,
  // so the origin (and the redirect URI we show) must be localhost.
  serverOrigin = `http://localhost:${serverPort}`;
  serverLog = [];

  // Свой прокси (если задан вручную) важнее системного.
  const envProxy = process.env.GRIB_HTTP_PROXY || process.env.HTTPS_PROXY || process.env.https_proxy || "";
  const proxy = envProxy || (await systemProxyUrl());

  serverProcess = spawn(process.execPath, [path.join(dir, "server.js")], {
    cwd: dir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(serverPort),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: dbUrl || "",
      GRIB_DATA_DIR: dataDir(),
      APP_URL: serverOrigin,
      ...(proxy ? { GRIB_HTTP_PROXY: proxy } : {}),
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

  const ok = await waitForHealth(serverPort, 90000);
  if (!ok) {
    throw new Error(
      dbUrl
        ? "Сервер не ответил на /api/health. Проверьте строку подключения к PostgreSQL."
        : "Встроенный сервер не запустился. Попробуйте перезапустить приложение.",
    );
  }
  return serverPort;
}

/** Stops the embedded server and resolves once the process has exited
 *  (important for the embedded DB: its data folder must be released). */
function stopServer() {
  const proc = serverProcess;
  serverProcess = null;
  if (!proc || proc.exitCode !== null) return Promise.resolve();
  intentionalStop = true;
  return new Promise((resolve) => {
    const done = () => {
      intentionalStop = false;
      resolve();
    };
    proc.once("exit", done);
    try {
      proc.kill("SIGTERM");
    } catch {
      done();
      return;
    }
    setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {
          /* ignore */
        }
      }
    }, 3000);
  });
}

async function handleServerCrash(code) {
  restartAttempts += 1;
  if (restartAttempts > 3) {
    dialog.showErrorBox(
      "Гриб.TV",
      `Встроенный сервер несколько раз подряд завершился с кодом ${code}.\n\nЗапустите приложение с переменной GRIB_DEBUG=1, чтобы увидеть подробный лог.`,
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
    try {
      await startServer(resolveDbUrl());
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
    title: "Гриб.TV — база данных",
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
      { label: "Мастер настройки", click: () => openInApp(SETUP_ROUTE) },
      { label: "Интеграции и OBS", click: () => openInApp("/integrations") },
      { label: "Открыть в браузере", click: () => shell.openExternal(serverOrigin) },
      { label: "Папка с данными", click: () => shell.openPath(app.getPath("userData")) },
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

/**
 * First launch after install: land on the step-by-step setup wizard instead of
 * an empty simulator. The flag lives in config.json so it opens exactly once.
 */
function maybeOpenSetupWizard() {
  const cfg = readConfig();
  if (cfg.setupWizardShown) return;
  writeConfig({ setupWizardShown: true, setupWizardShownAt: new Date().toISOString() });
  setTimeout(() => openInApp(SETUP_ROUTE), 900);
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
        { label: "Мастер настройки", accelerator: "CmdOrCtrl+6", click: () => openInApp(SETUP_ROUTE) },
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
      label: "База данных",
      submenu: [
        {
          label: "Встроенная база (рекомендуется)",
          type: "radio",
          checked: currentDbMode() === "embedded",
          click: async () => {
            if (currentDbMode() === "embedded") return;
            const res = await switchToEmbedded();
            if (!res.ok) dialog.showErrorBox("Гриб.TV", res.error || "Не удалось переключиться на встроенную базу");
          },
        },
        {
          label: "Внешняя PostgreSQL…",
          type: "radio",
          checked: currentDbMode() === "external",
          click: () => createSetupWindow(""),
        },
        { type: "separator" },
        { label: "Открыть папку с данными", click: () => shell.openPath(dataDir()) },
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
          label: "Мастер настройки",
          accelerator: "F2",
          click: () => openInApp(SETUP_ROUTE),
        },
        {
          label: "Как подключить Twitch и донаты",
          click: () => openInApp("/integrations"),
        },
        { type: "separator" },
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
                `База: ${currentDbMode() === "embedded" ? `встроенная (${dataDir()})` : "внешняя PostgreSQL"}\n` +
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
  // No setup step: by default the app runs on its embedded database, so the
  // streamer just installs it and launches it.
  buildAppMenu();
  showSplash();
  try {
    await startServer(resolveDbUrl());
    restartAttempts = 0;
    createMainWindow();
    buildAppMenu();
    buildTray();
    maybeOpenSetupWizard();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[boot] failed:", message);
    const tail = serverLog.length ? `\n\n${serverLog.slice(-8).join("")}` : "";
    if (currentDbMode() === "external") {
      // External DB unreachable → offer to fix the string or go back to embedded.
      createSetupWindow(`${message}${tail}`);
    } else {
      dialog.showErrorBox("Гриб.TV", `Не удалось запустить встроенный сервер.\n\n${message}${tail}`);
      createSetupWindow(`${message}${tail}`);
    }
  } finally {
    closeSplash();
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
ipcMain.handle("app:use-embedded", () => switchToEmbedded());
ipcMain.handle("app:save-config", async (_e, payload) => {
  const dbUrl = String(payload?.dbUrl || "").trim();
  if (!dbUrl) return { ok: false, error: "Укажите строку подключения к PostgreSQL." };

  const test = await testDatabase(dbUrl);
  if (!test.ok) return { ok: false, error: test.error || "Не удалось подключиться к базе." };

  writeConfig({ dbUrl, dbMode: "external" });
  await stopServer();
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
