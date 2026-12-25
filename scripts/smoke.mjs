#!/usr/bin/env node
/**
 * smoke.mjs — дымовой тест собранного сервера (без браузера).
 *
 * Поднимает standalone-сервер (desktop/runtime или .next/standalone) на свободном
 * порту и проверяет health, страницы, API, применение команды чата, прозрачность
 * оверлея и защиту /api/download.
 *
 * Запуск: npm run smoke   (сначала нужен npm run build; DATABASE_URL — из .env или окружения)
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// env
// ---------------------------------------------------------------------------
function readDotEnv() {
  try {
    const raw = readFileSync(join(root, ".env"), "utf8");
    const out = {};
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    return out;
  } catch {
    return {};
  }
}

const dotenv = readDotEnv();
// SMOKE_EMBEDDED=1 (или отсутствие DATABASE_URL) — проверяем встроенную базу
// PGlite во временной папке: ровно так стартует десктоп-приложение.
const EMBEDDED = process.env.SMOKE_EMBEDDED === "1" || !(process.env.DATABASE_URL || dotenv.DATABASE_URL);
const DATABASE_URL = EMBEDDED ? "" : process.env.DATABASE_URL || dotenv.DATABASE_URL;
const { mkdtempSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const GRIB_DATA_DIR = EMBEDDED ? mkdtempSync(join(tmpdir(), "grib-smoke-")) : "";

// ---------------------------------------------------------------------------
// server location
// ---------------------------------------------------------------------------
function resolveServerDir() {
  const candidates = [join(root, "desktop", "runtime"), join(root, ".next", "standalone")];
  // Каталог годится только если в нём есть настоящая сборка (.next/BUILD_ID),
  // иначе server.js упадёт с «Could not find a production build».
  for (const dir of candidates) {
    if (existsSync(join(dir, "server.js")) && existsSync(join(dir, ".next", "BUILD_ID"))) return dir;
  }
  return null;
}

const serverDir = resolveServerDir();
if (!serverDir) {
  console.error("✗ Собранный сервер не найден (нужен .next/BUILD_ID). Выполните: npm run build");
  console.error("  и, если тестируете десктопный runtime: npm run desktop:prepare");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHealth(base, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(4000) });
      if (res.ok) return true;
    } catch {
      /* сервер ещё поднимается */
    }
    await sleep(700);
  }
  return false;
}

let failures = 0;
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failures += 1;
  const mark = ok ? "✓" : "✗";
  console.log(`  ${mark} ${name}${detail ? ` — ${detail}` : ""}`);
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------
const port = Number(process.env.SMOKE_PORT || (await freePort()));
const base = `http://127.0.0.1:${port}`;
const logLines = [];

console.log(`▶ Дымовой тест: ${serverDir.replace(root + "/", "")} на ${base}`);
console.log(`  база: ${EMBEDDED ? `встроенная PGlite (${GRIB_DATA_DIR})` : "внешняя PostgreSQL"}`);

const child = spawn(process.execPath, [join(serverDir, "server.js")], {
  cwd: serverDir,
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    DATABASE_URL,
    ...(EMBEDDED ? { GRIB_DATA_DIR } : {}),
    APP_URL: base,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => logLines.push(d.toString()));
child.stderr.on("data", (d) => logLines.push(d.toString()));

const cleanup = () => {
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 2000).unref();
  }
};
process.on("exit", cleanup);
process.on("SIGINT", () => {
  cleanup();
  process.exit(130);
});

try {
  const up = await waitForHealth(base);
  if (!up) {
    console.error("✗ Сервер не ответил на /api/health за 60 секунд.");
    console.error(logLines.slice(-15).join(""));
    process.exit(1);
  }

  // 1. health + bootstrap
  const health = await (await fetch(`${base}/api/health`)).json();
  check("/api/health → ok", health.ok === true && health.status === "ok");

  // 2. страницы
  const pages = ["/", "/download", "/mushrooms", "/effects", "/history", "/integrations", "/login", "/register"];
  const codes = [];
  for (const path of pages) {
    const res = await fetch(`${base}${path}`, { redirect: "manual" });
    codes.push(`${path}=${res.status}`);
    check(`страница ${path}`, res.status === 200, `HTTP ${res.status}`);
  }

  // 3. бандл симулятора (значит БД и сид живы)
  const bundleRes = await fetch(`${base}/api/mushrooms/active`);
  const bundle = await bundleRes.json().catch(() => ({}));
  check(
    "/api/mushrooms/active → гриб + эффекты",
    bundleRes.status === 200 && Boolean(bundle?.mushroom?.name) && (bundle?.effects?.length ?? 0) > 0,
    bundle?.mushroom?.name ? `гриб «${bundle.mushroom.name}», эффектов ${bundle.effects.length}` : "нет данных",
  );

  // 4. влияние через чат (команда !help — без побочных эффектов на характеристики)
  const actionRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "twitch_chat", actorName: "smoke_test", message: "!help" }),
  });
  const action = await actionRes.json().catch(() => ({}));
  check(
    "POST /api/actions → команда чата",
    actionRes.status === 200 && action?.event?.effectCode === "help" && Boolean(action?.event?.reaction),
    action?.event?.effectCode ?? `HTTP ${actionRes.status}`,
  );

  // 5. оверлей: прозрачный фон и виджет
  const overlayRes = await fetch(`${base}/overlay?jar=0&alerts=1`);
  const overlayHtml = await overlayRes.text();
  check(
    "GET /overlay → прозрачный фон",
    overlayRes.status === 200 && overlayHtml.includes("background: transparent"),
  );

  // 6. безопасность: чужие файлы в /api/download не отдаются
  const badDownload = await fetch(`${base}/api/download/evil.exe`);
  check("/api/download/evil.exe → 404", badDownload.status === 404, `HTTP ${badDownload.status}`);

  // 7. 404-страница
  const notFound = await fetch(`${base}/definitely-not-a-page`);
  check("несуществующая страница → 404", notFound.status === 404, `HTTP ${notFound.status}`);

  // 8. в логах сервера не должно быть ошибок внешних модулей (ловит поломки standalone)
  const serverLog = logLines.join("");
  check("в логе сервера нет ошибок внешних модулей", !serverLog.includes("Failed to load external module"));
} catch (err) {
  console.error("✗ Исключение в дымовом тесте:", err instanceof Error ? err.message : err);
  failures += 1;
} finally {
  cleanup();
}

await sleep(300);

const failed = results.filter((r) => !r.ok);
console.log("");
if (failed.length === 0) {
  console.log(`✓ Дымовой тест пройден: ${results.length} проверок.`);
  process.exit(0);
}
console.error(`✗ Дымовой тест провален: ${failed.length} из ${results.length} проверок.`);
for (const f of failed) console.error(`   - ${f.name}${f.detail ? ` (${f.detail})` : ""}`);
console.error("\nПоследние строки лога сервера:\n" + logLines.slice(-10).join(""));
process.exit(1);
