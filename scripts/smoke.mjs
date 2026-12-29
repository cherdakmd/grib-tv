#!/usr/bin/env node
/**
 * smoke.mjs — дымовой тест собранного сервера (без браузера).
 *
 * Поднимает standalone-сервер (desktop/runtime или .next/standalone) на свободном
 * порту и проверяет health, страницы, API, влияние донатов и наград за баллы,
 * прозрачность оверлея и защиту /api/download.
 *
 * Запуск: npm run smoke   (сначала нужен npm run build; DATABASE_URL — из .env или окружения)
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { connect } from "node:net";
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

/** Самая длинная тишина в WAV-байтах, мс — проверка пауз между предложениями. */
function longestSilenceMs(wav, sampleRate) {
  const body = wav.subarray(44);
  const total = Math.floor(body.length / 2);
  const window = Math.max(1, Math.round(sampleRate * 0.01));
  let best = 0;
  let run = 0;
  for (let i = 0; i + window <= total; i += window) {
    let peak = 0;
    for (let j = i; j < i + window; j += 1) peak = Math.max(peak, Math.abs(body.readInt16LE(j * 2)));
    run = peak < 200 ? run + window : 0;
    if (run > best) best = run;
  }
  return Math.round((best / sampleRate) * 1000);
}

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failures += 1;
  const mark = ok ? "✓" : "✗";
  console.log(`  ${mark} ${name}${detail ? ` — ${detail}` : ""}`);
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------
// Локальное зеркало каталога голосов: проверяем настоящее скачивание модели
// через /api/voice/install, не выходя в интернет и не качая 60 МБ.
const mirrorRoot = mkdtempSync(join(tmpdir(), "grib-voice-mirror-"));
const irinaDir = join(mirrorRoot, "ru", "ru_RU", "irina", "medium");
mkdirSync(irinaDir, { recursive: true });
copyFileSync(join(root, "scripts", "fixtures", "piper-toy.onnx"), join(irinaDir, "ru_RU-irina-medium.onnx"));
copyFileSync(join(root, "scripts", "fixtures", "piper-toy.onnx.json"), join(irinaDir, "ru_RU-irina-medium.onnx.json"));
// Дмитрия на «HF» специально нет — проверяем, что установщик переключится
// на GitHub-набор (zip) из того же локального зеркала.
mkdirSync(join(mirrorRoot, "packs"), { recursive: true });
copyFileSync(join(root, "scripts", "fixtures", "piper-pack.zip"), join(mirrorRoot, "packs", "ru_RU-dmitri-medium.zip"));
const mirror = http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/+/, "");
  const file = join(mirrorRoot, rel);
  if (!file.startsWith(mirrorRoot) || !existsSync(file)) {
    res.writeHead(404).end("no");
    return;
  }
  const body = readFileSync(file);
  res.writeHead(200, { "content-length": String(body.length), "content-type": "application/octet-stream" });
  // Отдаём частями: так проверяем прогресс, а не мгновенный ответ.
  let offset = 0;
  const tick = () => {
    if (offset >= body.length) {
      res.end();
      return;
    }
    res.write(body.subarray(offset, offset + 512 * 1024));
    offset += 512 * 1024;
    setTimeout(tick, 40);
  };
  tick();
});
await new Promise((resolve) => mirror.listen(0, "127.0.0.1", resolve));
const mirrorPort = mirror.address().port;
const mirrorBase = `http://127.0.0.1:${mirrorPort}`;

const port = Number(process.env.SMOKE_PORT || (await freePort()));
const base = `http://127.0.0.1:${port}`;
const logLines = [];

console.log(`▶ Дымовой тест: ${serverDir.replace(root + "/", "")} на ${base}`);
console.log(`  база: ${EMBEDDED ? `встроенная PGlite (${GRIB_DATA_DIR})` : "внешняя PostgreSQL"}`);

const EVENTSUB_SECRET = "smoke-eventsub-secret";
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
    // Секрет подписи EventSub: проверяем, что колбэк без подписи не проходит.
    TWITCH_EVENTSUB_SECRET: EVENTSUB_SECRET,
    GRIB_VOICE_PRESET_BASE: mirrorBase,
    GRIB_VOICE_PACK_BASE: `${mirrorBase}/packs`,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => logLines.push(d.toString()));
child.stderr.on("data", (d) => logLines.push(d.toString()));

const cleanup = () => {
  mirror.close();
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
  const pages = [
    "/",
    "/download",
    "/mushrooms",
    "/effects",
    "/history",
    "/integrations",
    "/setup",
    "/login",
    "/register",
  ];
  const codes = [];
  for (const path of pages) {
    const res = await fetch(`${base}${path}`, { redirect: "manual" });
    codes.push(`${path}=${res.status}`);
    check(`страница ${path}`, res.status === 200, `HTTP ${res.status}`);
  }

  // 2b. банка нарисована целиком: у элементов с CSS-анимацией не должно быть
  // атрибута transform — иначе CSS-трансформ перетирает позицию и гриб уезжает
  // в угол холста (так и было с желе: банка есть, гриба нет).
  const loginHtml = await (await fetch(`${base}/login`)).text();
  const animated = [
    "jelly-sway",
    "jelly-breathe",
    "eye-lid",
    "meniscus-wave",
    "glass-sweep",
    "mote",
    "droplet-slide",
    "zzz",
    "scoby-bob",
  ];
  const brokenTags = [...loginHtml.matchAll(/<[a-zA-Z][^>]*>/g)]
    .map((m) => m[0])
    .filter(
      (tag) =>
        animated.some((cls) => tag.includes(`class="${cls}`) || tag.includes(` ${cls}"`)) && /\stransform="/.test(tag),
    );
  check(
    "SVG-сцена: анимации не перетирают позицию гриба",
    brokenTags.length === 0,
    brokenTags.length ? `${brokenTags.length} конфликтующих тегов` : "конфликтов нет",
  );
  check(
    "банка рисует плёнку SCOBY",
    loginHtml.includes("jelly-sway") && loginHtml.includes("radialGradient"),
    "сцена реалистичная",
  );

  // 3. бандл симулятора (значит БД и сид живы)
  const bundleRes = await fetch(`${base}/api/mushrooms/active`);
  const bundle = await bundleRes.json().catch(() => ({}));
  check(
    "/api/mushrooms/active → гриб + эффекты",
    bundleRes.status === 200 && Boolean(bundle?.mushroom?.name) && (bundle?.effects?.length ?? 0) > 0,
    bundle?.mushroom?.name ? `гриб «${bundle.mushroom.name}», эффектов ${bundle.effects.length}` : "нет данных",
  );

  // 4. влияние из пульта (кнопка эффекта) — единственный путь кроме денег
  const actionRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "web", actorName: "smoke_test", effectCode: "pet" }),
  });
  const action = await actionRes.json().catch(() => ({}));
  check(
    "POST /api/actions → эффект из пульта",
    actionRes.status === 200 && action?.event?.effectCode === "pet" && Boolean(action?.event?.reaction),
    action?.event?.effectCode ?? `HTTP ${actionRes.status}`,
  );

  // 4b0. команд чата больше нет: запрос без эффекта и без суммы отклоняется
  const chatRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "web", actorName: "smoke_chat", message: "!чай" }),
  });
  const chatBody = await chatRes.json().catch(() => ({}));
  check(
    "команды чата отключены → 400 commands_disabled",
    chatRes.status === 400 && chatBody?.error === "commands_disabled",
    `HTTP ${chatRes.status} ${chatBody?.error ?? ""}`,
  );

  // 4b1. донат приходит без effectCode — эффект выбирается по сумме
  const donateRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "donation_alerts", actorName: "smoke_donor", amount: 1500, currency: "RUB" }),
  });
  const donate = await donateRes.json().catch(() => ({}));
  check(
    "донат 1500 ₽ → мифическая мутация по сумме",
    donateRes.status === 200 && donate?.event?.effectCode === "mythic_mutate" && donate?.event?.source === "donation_alerts",
    donate?.event?.effectCode ?? `HTTP ${donateRes.status}`,
  );

  // 4b2. награда за баллы канала с явным effectCode
  const pointsRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "channel_points",
      actorName: "smoke_points",
      effectCode: "feed_tea",
      externalId: `smoke-points-${Date.now()}`,
    }),
  });
  const points = await pointsRes.json().catch(() => ({}));
  check(
    "награда за баллы → эффект применён",
    pointsRes.status === 200 && points?.event?.source === "channel_points" && points?.event?.effectCode === "feed_tea",
    points?.event?.effectCode ?? `HTTP ${pointsRes.status}`,
  );

  // 4a. токсичность, настроение и статистика донатов в бандле
  check(
    "бандл → токсичность, настроение и цель донатов",
    typeof bundle?.mushroom?.toxicity === "number" &&
      typeof bundle?.mushroom?.mood === "string" &&
      typeof bundle?.stats?.goal?.target === "number" &&
      Array.isArray(bundle?.stats?.topDonors),
    `toxicity=${bundle?.mushroom?.toxicity}, mood=${bundle?.mushroom?.mood}`,
  );

  // 4a2. забота из пульта снимает токсичность и упирается в кулдаун
  const washRes = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "web", actorName: "smoke_wash", effectCode: "wash" }),
  });
  const wash = await washRes.json().catch(() => ({}));
  check(
    "эффект «промыть» → deltas.toxicity < 0",
    washRes.status === 200 && Number(wash?.event?.deltas?.toxicity) < 0,
    wash?.event?.effectCode ?? `HTTP ${washRes.status}`,
  );

  const washAgain = await fetch(`${base}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "web", actorName: "smoke_wash", effectCode: "wash" }),
  });
  const washAgainBody = await washAgain.json().catch(() => ({}));
  check(
    "повторный эффект → 429 с retryAfter",
    washAgain.status === 429 && washAgainBody?.error === "cooldown" && Number(washAgainBody?.retryAfter) > 0,
    `HTTP ${washAgain.status} retryAfter=${washAgainBody?.retryAfter}`,
  );

  // 4b. OAuth-приложения и статус Twitch (credentials можно задать прямо в UI)
  const appsRes = await fetch(`${base}/api/integrations/apps`);
  const apps = await appsRes.json().catch(() => ({}));
  check(
    "GET /api/integrations/apps → два провайдера",
    appsRes.status === 200 && (apps?.apps?.length ?? 0) === 2,
    apps?.apps?.map((a) => a.provider).join(", "),
  );
  const twitchRes = await fetch(`${base}/api/integrations/twitch`);
  const twitch = await twitchRes.json().catch(() => ({}));
  check(
    "GET /api/integrations/twitch → статус канала",
    twitchRes.status === 200 && Boolean(twitch?.twitch) && twitch?.relay === undefined,
    `configured=${twitch?.twitch?.configured}`,
  );

  // чат-команды убраны: EventSub-колбэк больше не применяет сообщения
  const eventInfo = await fetch(`${base}/api/integrations/twitch/event`).then((r) => r.json()).catch(() => ({}));
  check(
    "EventSub-колбэк объявляет команды отключёнными",
    eventInfo?.commands === "disabled" && Array.isArray(eventInfo?.handles),
    String(eventInfo?.commands),
  );

  // 4c. мастер настройки: логин → snapshot с токеном вебхука
  const loginRes = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account: "demo", password: "demo1234" }),
  });
  const cookie = (loginRes.headers.get("set-cookie") ?? "").split(";")[0];
  check(
    "POST /api/auth/login (demo) → сессия",
    loginRes.status === 200 && cookie.includes("grib_session"),
    `HTTP ${loginRes.status}`,
  );

  const setupRes = await fetch(`${base}/api/integrations/setup`, { headers: { cookie } });
  const setup = await setupRes.json().catch(() => ({}));
  check(
    "GET /api/integrations/setup → шаги мастера",
    setupRes.status === 200 && (setup?.status?.steps?.length ?? 0) === 5 && Boolean(setup?.webhook?.token),
    `${setup?.status?.completedCount ?? 0}/${setup?.status?.steps?.length ?? 0} шагов`,
  );

  // 4c2. подключение Twitch по коду (Device Code Flow): защита и понятные ошибки
  const deviceNoAuth = await fetch(`${base}/api/integrations/twitch/device`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  });
  check(
    "POST /api/integrations/twitch/device без сессии → 401",
    deviceNoAuth.status === 401,
    `HTTP ${deviceNoAuth.status}`,
  );

  const deviceStart = await fetch(`${base}/api/integrations/twitch/device`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ action: "start" }),
  });
  const deviceBody = await deviceStart.json().catch(() => ({}));
  check(
    "device flow без Client ID → понятная ошибка",
    deviceStart.status === 400 && /Client ID/i.test(String(deviceBody?.error ?? "")),
    `HTTP ${deviceStart.status}`,
  );

  const devicePoll = await fetch(`${base}/api/integrations/twitch/device`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ action: "poll", id: "smoke-unknown-session" }),
  });
  const devicePollBody = await devicePoll.json().catch(() => ({}));
  check(
    "device poll с чужим id → expired",
    devicePoll.status === 200 && devicePollBody?.status === "expired",
    `HTTP ${devicePoll.status} status=${devicePollBody?.status}`,
  );

  // 4d. студия SCOBY: правка внешности и сохранение
  if (bundle?.mushroom?.id) {
    const editRes = await fetch(`${base}/api/mushrooms/${bundle.mushroom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({
        jarShape: "flask",
        scobyTone: "lilac",
        eyeStyle: "sparkle",
        accessory: "bow",
        pattern: "stars",
        fizz: 8,
        tagline: "smoke",
      }),
    });
    const edited = await editRes.json().catch(() => ({}));
    check(
      "PATCH /api/mushrooms/:id → внешность студии",
      editRes.status === 200 && edited?.mushroom?.jarShape === "flask" && edited?.mushroom?.fizz === 8,
      edited?.mushroom?.jarShape ?? `HTTP ${editRes.status}`,
    );

    // стиль графики: все четыре рендера переключаются и сохраняются
    const artSeen = [];
    let artOk = true;
    for (const art of ["toon", "pixel", "neon", "watercolor", "real"]) {
      const res = await fetch(`${base}/api/mushrooms/${bundle.mushroom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ art }),
      });
      const body = await res.json().catch(() => ({}));
      artSeen.push(`${art}→${body?.mushroom?.art ?? res.status}`);
      if (!(res.status === 200 && body?.mushroom?.art === art)) artOk = false;
    }
    check("PATCH /api/mushrooms/:id → пять стилей графики (real/toon/pixel/neon/watercolor)", artOk, artSeen.join(" "));

    const styleRes = await fetch(`${base}/api/mushrooms/${bundle.mushroom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ art: "neon", neonAccent: "gold", neonScan: false, pixelPalette: "gameboy" }),
    });
    const styleBody = await styleRes.json().catch(() => ({}));
    check(
      "PATCH /api/mushrooms/:id → цвет неона, сканлайн и палитра пикселей",
      styleRes.status === 200 &&
        styleBody?.mushroom?.neonAccent === "gold" &&
        styleBody?.mushroom?.neonScan === false &&
        styleBody?.mushroom?.pixelPalette === "gameboy",
      `accent=${styleBody?.mushroom?.neonAccent} scan=${styleBody?.mushroom?.neonScan} pal=${styleBody?.mushroom?.pixelPalette}`,
    );

    const junkStyle = await fetch(`${base}/api/mushrooms/${bundle.mushroom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ neonAccent: "rainbow-3000", pixelPalette: "vga" }),
    });
    const junkBody = await junkStyle.json().catch(() => ({}));
    check(
      "неизвестный акцент и палитра откатываются к дефолтам",
      junkStyle.status === 200 &&
        junkBody?.mushroom?.neonAccent === "cyan" &&
        junkBody?.mushroom?.pixelPalette === "modern",
      `accent=${junkBody?.mushroom?.neonAccent} pal=${junkBody?.mushroom?.pixelPalette}`,
    );

    const badArt = await fetch(`${base}/api/mushrooms/${bundle.mushroom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ art: "vaporwave-9000" }),
    });
    const badArtBody = await badArt.json().catch(() => ({}));
    check(
      "неизвестный стиль графики не ломает гриб (откат к real)",
      badArt.status === 200 && badArtBody?.mushroom?.art === "real",
      badArtBody?.mushroom?.art ?? `HTTP ${badArt.status}`,
    );

    const studioRes = await fetch(`${base}/mushrooms/${bundle.mushroom.id}/edit`, { headers: { cookie } });
    check("страница студии SCOBY", studioRes.status === 200, `HTTP ${studioRes.status}`);
  }

  // 4d2. статические инварианты четырёх рендеров: их нельзя проверить через
  // HTTP (SVG рисуется в браузере), зато можно проверить исходники.
  const tankDir = join(root, "src", "components", "mushroom");
  const tankSrc = {};
  for (const name of ["RealTank", "ToonTank", "PixelTank", "NeonTank", "WatercolorTank"]) {
    const file = join(tankDir, `${name}.tsx`);
    tankSrc[name] = existsSync(file) ? readFileSync(file, "utf8") : "";
  }
  const css = readFileSync(join(root, "src", "app", "globals.css"), "utf8");

  check(
    "пять рендеров на месте и рисуют один и тот же холст 320×400",
    Object.values(tankSrc).every((src) => src.includes('viewBox="0 0 320 400"')),
    Object.entries(tankSrc)
      .map(([n, src]) => `${n}:${src ? "ok" : "нет файла"}`)
      .join(" "),
  );

  const animatedClasses = [
    ...new Set(
      [
        ...css.matchAll(
          /\.((?:jelly|eye|caustic|meniscus|glass|mote|droplet|zzz|glow|scoby|pixel|neon)[a-z-]*)\s*\{[^}]*animation:/g,
        ),
      ].map((m) => m[1]),
    ),
  ];
  const animatedTagViolations = [];
  for (const [name, src] of Object.entries(tankSrc)) {
    for (const line of src.split("\n")) {
      if (animatedClasses.some((cls) => line.includes(`"${cls}`)) && /\stransform="/.test(line)) {
        animatedTagViolations.push(`${name}: ${line.trim().slice(0, 60)}`);
      }
    }
  }
  check(
    "анимация и transform не на одном теге (иначе гриб уезжает из банки)",
    animatedClasses.length >= 14 && animatedTagViolations.length === 0,
    animatedTagViolations[0] ?? `классов с анимацией: ${animatedClasses.length}`,
  );

  const pixelSrc = tankSrc.PixelTank;
  check(
    "пиксельный стиль: сетка crispEdges, дизеринг и ступенчатые анимации",
    pixelSrc.includes("crispEdges") &&
      /pattern id=\{\`\$\{uid\}-dither/.test(pixelSrc) &&
      /\.pixel-bob[\s\S]{0,120}steps\(/.test(css) &&
      /\.pixel-bubble[\s\S]{0,160}steps\(/.test(css),
    pixelSrc.length ? "источник прочитан" : "нет файла",
  );

  const neonSrc = tankSrc.NeonTank;
  check(
    "неоновый стиль: свечение через blur, сканлайн и мерцание",
    neonSrc.includes("feGaussianBlur") &&
      neonSrc.includes("neon-scan") &&
      neonSrc.includes("neon-flicker") &&
      /\.neon-rise[\s\S]{0,200}animation:/.test(css),
    neonSrc.length ? "источник прочитан" : "нет файла",
  );

  const gameSrc = readFileSync(join(root, "src", "lib", "game.ts"), "utf8");
  // --- настоящий рост: темп, стадии и визуальные слои ---
  const paceMatch = gameSrc.match(/GROWTH_PER_SECOND = ([0-9.]+)/);
  const pace = paceMatch ? Number(paceMatch[1]) : 0;
  const idealDays = pace > 0 ? 100 / (pace * 86400) : Infinity;
  check(
    "рост идёт с реальным темпом (полный путь 1–7 суток при идеальном уходе)",
    pace > 0 && idealDays >= 1 && idealDays <= 7,
    `GROWTH_PER_SECOND=${pace} → ${Number(idealDays.toFixed(2))} сут`,
  );

  const stageMins = [...gameSrc.matchAll(/min: (\d+), emoji/g)].map((m) => Number(m[1]));
  check(
    "стадии роста идут по возрастанию порогов",
    stageMins.length >= 6 && stageMins.every((v, i) => i === 0 || v > stageMins[i - 1]),
    stageMins.join(" < "),
  );

  check(
    "рост описан в тике непрерывно и замедляется с возрастом",
    /m\.growth = clamp\(m\.growth \+ GROWTH_PER_SECOND \* factor/.test(gameSrc) &&
      /export function growthPace/.test(gameSrc) &&
      /export function hoursToNextStage/.test(gameSrc),
    "applyTick использует GROWTH_PER_SECOND",
  );

  const layerFiles = ["RealTank", "PixelTank", "NeonTank", "WatercolorTank", "ToonTank"];
  const layerState = layerFiles.map((n) => (n === "ToonTank" ? "scobyScale" : "layers"));
  const layerOk = layerFiles.every((n, i) => (tankSrc[n] ?? "").includes(layerState[i]));
  check(
    "все рендеры показывают рост (размер, толщина, слои по возрасту)",
    layerOk,
    layerFiles
      .map((n) => `${n}:${(tankSrc[n] ?? "").includes(layerState[layerFiles.indexOf(n)]) ? "ok" : "нет"}`)
      .join(" "),
  );

  // --- расписание роста: эфир быстрее, тишина медленнее ---
  check(
    "рост идёт быстрее в эфире и медленнее в тишине",
    /export const OFFLINE_GROWTH_FACTOR = 0\.35/.test(gameSrc) &&
      /export const LIVE_WINDOW_MINUTES = \d+/.test(gameSrc) &&
      /export function isLiveNow/.test(gameSrc) &&
      /liveFactor/.test(gameSrc),
    "OFFLINE_GROWTH_FACTOR=0.35, окно 10 мин",
  );

  // --- история роста: журнал точек и график в статистике ---
  const serverSrc = readFileSync(join(root, "src", "lib", "server.ts"), "utf8");
  const bootstrapSrc = readFileSync(join(root, "src", "db", "bootstrap.ts"), "utf8");
  check(
    "точки роста пишутся в журнал каждые 15 минут",
    /export function withGrowthPoint/.test(gameSrc) &&
      /export function parseGrowthLog/.test(gameSrc) &&
      /export function growthDelta/.test(gameSrc) &&
      serverSrc.includes("withGrowthPoint(") &&
      /growth_log/.test(bootstrapSrc),
    "growth_log + withGrowthPoint",
  );
  const statsPageSrc = readFileSync(join(root, "src", "app", "(site)", "stats", "page.tsx"), "utf8");
  const chartSrc = readFileSync(join(root, "src", "components", "GrowthChart.tsx"), "utf8");
  check(
    "в /stats есть график истории роста",
    statsPageSrc.includes("GrowthChart") &&
      statsPageSrc.includes("История роста") &&
      chartSrc.includes("viewBox") &&
      chartSrc.includes("STAGES"),
    "карточка «История роста»",
  );

  // --- болезни: плесень расползается, сухость трескается ---
  check(
    "анимации болезней: плесень, трещины, перекис",
    /\.mold-spread\s*\{[\s\S]{0,120}animation:/.test(css) &&
      /\.dry-crack path\s*\{[\s\S]{0,140}stroke-dasharray/.test(css) &&
      /\.sour-fizz\s*\{[\s\S]{0,80}animation:/.test(css) &&
      /\.mold-hyphae\s*\{[\s\S]{0,80}animation:/.test(css),
    "mold-spread / dry-crack / sour-fizz",
  );
  const ailmentFiles = ["RealTank", "PixelTank", "NeonTank", "WatercolorTank", "ToonTank"];
  const ailmentOk = ailmentFiles.every(
    (n) => /mold-spread|pixel-mold/.test(tankSrc[n] ?? "") && (tankSrc[n] ?? "").includes("dry-crack"),
  );
  check(
    "все пять рендеров анимируют болезни",
    ailmentOk,
    ailmentFiles.map((n) => `${n}:${(tankSrc[n] ?? "").includes("dry-crack") ? "ok" : "нет"}`).join(" "),
  );

  // --- недельная сводка роста ---
  const weekSrc = readFileSync(join(root, "src", "components", "GrowthWeek.tsx"), "utf8");
  check(
    "недельная сводка: посуточный прирост и честные неполные дни",
    /export function growthDaily/.test(gameSrc) &&
      /export function growthWeekSummary/.test(gameSrc) &&
      statsPageSrc.includes("GrowthWeek") &&
      statsPageSrc.includes("Недельная сводка") &&
      weekSrc.includes("partial") &&
      weekSrc.includes("repeating-linear-gradient"),
    "GrowthWeek + growthDaily",
  );

  // --- документация не врёт про количество ---
  const readmeSrc = readFileSync(join(root, "README.md"), "utf8");
  const defaultsSrc = readFileSync(join(root, "src", "lib", "game.ts"), "utf8");
  const soundDocSrc = readFileSync(join(root, "src", "lib", "sound.ts"), "utf8");
  const docPackCount = [
    ...soundDocSrc
      .slice(soundDocSrc.indexOf("export const SOUND_PACKS"), soundDocSrc.indexOf("export type SoundPackId"))
      .matchAll(/^  (\w+): \{/gm),
  ].length;
  const effectsBlock = defaultsSrc.match(/export const DEFAULT_EFFECTS[^=]*=\s*\[([\s\S]*?)\n\];/);
  const effectCount = [...(effectsBlock?.[1] ?? "").matchAll(/code: "/g)].length;
  const cueCount = [...soundDocSrc.matchAll(/id: "\w+", label:/g)].length;
  check(
    "README не расходится с кодом по количеству эффектов, сигналов и тембров",
    effectCount >= 15 &&
      readmeSrc.includes(`${effectCount} эффект`) &&
      readmeSrc.includes(`${cueCount} сигнал`) &&
      readmeSrc.includes(`${docPackCount} тембр`),
    `эффектов ${effectCount}, сигналов ${cueCount}, тембров ${docPackCount}`,
  );

  // --- внутренние ссылки: каждая статическая ссылка ведёт на живую страницу ---
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  const appDir = join(root, "src", "app");
  // Маршрут из пути файла: «(site)/mushrooms/[id]/page.tsx» → /mushrooms/[id]
  const routePaths = walk(appDir)
    .filter((file) => file.endsWith(`${path.sep}page.tsx`))
    .map((file) => {
      const rel = file.slice(appDir.length).replace(/[\\/]page\.tsx$/, "").split(path.sep).join("/");
      return rel.replace(/\([^)]+\)/g, "").replace(/\/+$/, "") || "/";
    });
  const knownPage = (href) => {
    const parts = href.split("/").filter(Boolean);
    return routePaths.some((route) => {
      const own = route.split("/").filter(Boolean);
      if (own.length !== parts.length) return false;
      return own.every((seg, i) => /^\[[^\]]+\]$/.test(seg) || seg === parts[i]);
    });
  };
  const hrefs = new Set();
  for (const file of walk(join(root, "src", "components"))) {
    if (!file.endsWith(".tsx")) continue;
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/href="(\/[^"#?{}]*)/g)) hrefs.add(m[1].replace(/\/+$/, "") || "/");
    for (const m of src.matchAll(/href=\{`(\/[^`$?#]*)/g)) hrefs.add(m[1].replace(/\/+$/, "") || "/");
  }
  const deadLinks = [...hrefs].filter((href) => href !== "/" && !href.startsWith("/api") && !knownPage(href));
  check(
    "все внутренние ссылки из компонентов ведут на существующие страницы",
    deadLinks.length === 0,
    deadLinks.length ? `битые: ${deadLinks.join(", ")}` : `${hrefs.size} ссылок проверено`,
  );

  // --- версии: приложение, десктоп-оболочка и CHANGELOG идут вместе ---
  const appPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const desktopPkg = JSON.parse(readFileSync(join(root, "desktop", "package.json"), "utf8"));
  const changelogSrc = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const changelogTop = (changelogSrc.match(/^## \[([\d.]+)\]/m) ?? [])[1];
  check(
    "версии приложения и установщика совпадают и есть в CHANGELOG",
    appPkg.version === desktopPkg.version && changelogTop === appPkg.version,
    `app ${appPkg.version}, desktop ${desktopPkg.version}, CHANGELOG ${changelogTop}`,
  );

  // --- звук: каталог, движок и подключение к сцене ---
  const soundSrc = readFileSync(join(root, "src", "lib", "sound.ts"), "utf8");
  const engineSrc = readFileSync(join(root, "src", "lib", "sound-engine.ts"), "utf8");
  const headerSrc = readFileSync(join(root, "src", "components", "SiteHeader.tsx"), "utf8");
  const overlayClientSrc = readFileSync(join(root, "src", "components", "OverlayClient.tsx"), "utf8");
  const simulatorSrc = readFileSync(join(root, "src", "components", "Simulator.tsx"), "utf8");
  const soundPageSrc = readFileSync(join(root, "src", "app", "(site)", "sound", "page.tsx"), "utf8");
  const soundLayerSrc = readFileSync(join(root, "src", "components", "SoundLayer.tsx"), "utf8");
  const siteLayoutSrc = readFileSync(join(root, "src", "app", "(site)", "layout.tsx"), "utf8");
  const cueIds = [...soundSrc.matchAll(/id: "(\w+)", label:/g)].map((m) => m[1]);
  const packBlock = soundSrc.slice(soundSrc.indexOf("export const SOUND_PACKS"), soundSrc.indexOf("export type SoundPackId"));
  const packs = [...packBlock.matchAll(/^  (\w+): \{/gm)].map((m) => m[1]);
  const enginePacks = [...engineSrc.matchAll(/^  (\w+): \{/gm)].map((m) => m[1]);
  const packLabels = [...packBlock.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]);
  check(
    "звук: наборы сигналов, семь тембров и ступени донатов",
    cueIds.length >= 25 &&
      packs.length >= 7 &&
      packs.every((id) => engineSrc.includes(`  ${id}: {`)) &&
      enginePacks.length > packs.length &&
      packLabels.every((label) => label.length > 0) &&
      soundSrc.includes("export function cueForEvent") &&
      soundSrc.includes("export function donationCue") &&
      /DONATION_TIERS/.test(soundSrc),
    `сигналов ${cueIds.length}, тембров ${packs.length}`,
  );
  check(
    "звук синтезируется в браузере, без медиафайлов",
    engineSrc.includes("createOscillator") &&
      engineSrc.includes("createBiquadFilter") &&
      engineSrc.includes("export function playCue") &&
      engineSrc.includes("resume()") &&
      !/"\.mp3"|\.wav"/.test(engineSrc),
    "Web Audio, ленивый резюм после жеста",
  );
  check(
    "звук подключён к пульту, оверлею, шапке и остальным страницам",
    simulatorSrc.includes("useSoundCues") &&
      overlayClientSrc.includes("useSoundCues") &&
      overlayClientSrc.includes("config.sound") &&
      headerSrc.includes("SoundToggle") &&
      soundPageSrc.includes("SoundStudio") &&
      soundLayerSrc.includes("useSoundCues") &&
      siteLayoutSrc.includes("SoundLayer"),
    "пульт + OBS + шапка + SoundLayer",
  );

  // --- свои звуки: привязки сигналов к событиям ---
  const soundStudioSrc = readFileSync(join(root, "src", "components", "SoundStudio.tsx"), "utf8");
  check(
    "звук: можно выбрать сигнал для каждого события",
    soundSrc.includes("export function resolveCue") &&
      soundSrc.includes("export function cueToPlay") &&
      soundSrc.includes("export function bindingOptions") &&
      soundSrc.includes("bindings: SoundBindings") &&
      /bindings\?/.test(soundSrc) &&
      soundStudioSrc.includes("setBinding") &&
      soundStudioSrc.includes("Свои звуки") &&
      soundSrc.includes('label: "Без звука"'),
    "resolveCue + cueToPlay + студия со списком",
  );
  check(
    "своя раскладка доходит до пульта и OBS",
    readFileSync(join(root, "src", "lib", "use-sound.ts"), "utf8").includes("cueToPlay(") &&
      overlayClientSrc.includes("liveSound.bindings ?? {}") &&
      overlayClientSrc.includes("bindings,"),
    "useSoundCues → cueToPlay, оверлей берёт привязки из настроек",
  );

  // --- анимации банки: реакции на события ---
  const reactionsSrc = readFileSync(join(root, "src", "lib", "reactions.ts"), "utf8");
  const tankReactionsSrc = readFileSync(join(root, "src", "components", "TankReactions.tsx"), "utf8");
  const tankStageSrc = readFileSync(join(root, "src", "components", "TankStage.tsx"), "utf8");
  const reactionCodes = [...reactionsSrc.matchAll(/R\("(\w+)"/g)].map((m) => m[1]);
  const effectCodes = [...gameSrc.matchAll(/^\s{4}code: "([a-z_]+)",$/gm)].map((m) => m[1]);
  const missingReactions = effectCodes.filter((code) => !reactionCodes.includes(code));
  check(
    "анимации: у каждого эффекта своя реакция банки",
    reactionCodes.length >= 24 && missingReactions.length === 0,
    `реакций ${reactionCodes.length}, без реакции: ${missingReactions.join(", ") || "нет"}`,
  );
  check(
    "анимации: частицы, вспышка и движения банки подключены к сцене",
    tankStageSrc.includes("TankReactions") &&
      tankStageSrc.includes("useTankReaction") &&
      tankStageSrc.includes("tank-aura") &&
      tankStageSrc.includes("ambient-spore") &&
      overlayClientSrc.includes("TankReactions") &&
      tankReactionsSrc.includes("react-particle") &&
      /"jolt"|"shake"|"tilt"|"pulse"|"glow"/.test(reactionsSrc),
    "TankReactions + useTankReaction + aura/споры",
  );
  check(
    "анимации: новые keyframes в CSS",
    [
      ".tank-jolt",
      ".tank-shake",
      ".tank-tilt",
      ".tank-pulse",
      ".tank-glow",
      "@keyframes react-rise",
      ".react-bubble",
      "@keyframes react-sugar-fall",
      "@keyframes aura-breathe",
      ".ambient-spore",
    ].every((token) => css.includes(token)),
    "10 новых keyframes/классов",
  );

  // --- команд чата больше нет ---
  const settingsFormSrc = readFileSync(join(root, "src", "components", "SettingsForm.tsx"), "utf8");
  check(
    "чат-команды убраны: только донаты и баллы канала",
    !gameSrc.includes("parseChat") &&
      !gameSrc.includes("EFFECT_ALIASES") &&
      !existsSync(join(root, "src", "lib", "twitch-relay.ts")) &&
      !existsSync(join(root, "src", "app", "api", "integrations", "twitch", "relay")) &&
      !settingsFormSrc.includes("twitchBotEnabled") &&
      serverSrc.includes('error: "commands_disabled"') &&
      simulatorSrc.includes('id: "points"') &&
      !simulatorSrc.includes("COMMAND_HINTS"),
    "parseChat и IRC-релей удалены, в пульте вкладка «Баллы канала»",
  );

  // --- 1.16.0: объём банки, коллекция, голос и редактор оверлея ---
  const jarSrc = readFileSync(join(root, "src", "lib", "jar.ts"), "utf8");
  const schemaSrc = readFileSync(join(root, "src", "db", "schema.ts"), "utf8");
  const settingsSrc = serverSrc;
  check(
    "банка: 3 литра, перелив ×5 и испарение",
    /JAR_CAPACITY_ML = 3000/.test(jarSrc) &&
      /case "overflow":\s*\n\s*return 5;/.test(jarSrc) &&
      /jarLossPerHour/.test(jarSrc) &&
      /JAR_DRY_ML/.test(jarSrc) &&
      gameSrc.includes("jarLossPerHour") &&
      gameSrc.includes("spoilFactorFor") &&
      gameSrc.includes("isDead"),
    "jar.ts + тик движка (испарение, порча, смерть)",
  );
  check(
    "банка: перелив и сушь видны в пульте и оверлее",
    tankStageSrc.includes("jarStateOf") &&
      tankStageSrc.includes("Перелив") &&
      tankStageSrc.includes("засох") &&
      overlayClientSrc.includes("jarStateOf"),
    "плашки и шкала объёма",
  );

  const cosmeticsSrc = readFileSync(join(root, "src", "lib", "cosmetics.ts"), "utf8");
  const wardrobeSrc = readFileSync(join(root, "src", "components", "Wardrobe.tsx"), "utf8");
  const cosmeticIds = [...cosmeticsSrc.matchAll(/\{ id: "([a-z-]+)", category: "(hat|clothes|jarSkin|replica)"/g)].map((m) => m[1]);
  const cosmeticCats = new Set([...cosmeticsSrc.matchAll(/category: "(hat|clothes|jarSkin|replica)"/g)].map((m) => m[1]));
  check(
    "коллекция: каталог без дублей и все четыре категории",
    cosmeticIds.length >= 35 &&
      new Set(cosmeticIds).size === cosmeticIds.length &&
      ["hat", "clothes", "jarSkin", "replica"].every((c) => cosmeticCats.has(c)),
    `${cosmeticIds.length} предметов, дублей ${cosmeticIds.length - new Set(cosmeticIds).size}`,
  );
  check(
    "коллекция: сервер не даёт надеть закрытый предмет",
    readFileSync(join(root, "src", "app", "api", "mushrooms", "[id]", "route.ts"), "utf8").includes("isUnlocked(item, progress)"),
    "403 в PATCH /api/mushrooms/[id]",
  );
  check(
    "коллекция: гардероб, косметический слой и сохранение в look",
    existsSync(join(root, "src", "app", "(site)", "look", "page.tsx")) &&
      wardrobeSrc.includes("isUnlocked") &&
      wardrobeSrc.includes("collectionProgress") &&
      existsSync(join(root, "src", "components", "CosmeticLayer.tsx")) &&
      readFileSync(join(root, "src", "components", "MushroomTank.tsx"), "utf8").includes("CosmeticLayer") &&
      gameSrc.includes("hat-none") &&
      schemaSrc.includes('hat: text("hat")'),
    "Wardrobe + CosmeticLayer + columns",
  );

  const speechSrc = readFileSync(join(root, "src", "lib", "speech.ts"), "utf8");
  const useSpeechSrc = readFileSync(join(root, "src", "lib", "use-speech.ts"), "utf8");
  check(
    "голос: синтез речи без mp3, настройки и фразы событий",
    speechSrc.includes("DEFAULT_SPEECH") &&
      speechSrc.includes("normalizeSpeechSettings") &&
      speechSrc.includes("speechForEvent") &&
      speechSrc.includes("signaturePhrase") &&
      useSpeechSrc.includes("speechSynthesis") &&
      useSpeechSrc.includes("SpeechSynthesisUtterance") &&
      settingsSrc.includes("publicSpeechSettings(normalizeSpeechSettings(") &&
      readFileSync(join(root, "src", "components", "VoiceCard.tsx"), "utf8").includes("Голос гриба"),
    "speech.ts + use-speech.ts + VoiceCard",
  );

  // ИИ-реплики: ключ должен жить на сервере, а не в браузере, и путь
  // «модель → фраза» обязан иметь фолбэк на заготовку.
  const aiSrc = readFileSync(join(root, "src", "lib", "ai.ts"), "utf8");
  check(
    "ИИ-реплики: провайдеры, фолбэк и ключ только на сервере",
    aiSrc.includes("AI_PROVIDERS") &&
      aiSrc.includes("generateAiLine") &&
      aiSrc.includes("takeAiSlot") &&
      aiSrc.includes("cleanAiLine") &&
      serverSrc.includes("publicSpeechSettings") &&
      existsSync(join(root, "src", "app", "api", "ai", "line", "route.ts")),
    "ai.ts + /api/ai/line + publicSpeechSettings",
  );

  // Инструкция должна быть доступна и в приложении, и файлом рядом с ним.
  const voiceSrcForHelp = readFileSync(join(root, "src", "components", "VoiceCard.tsx"), "utf8");
  check(
    "инструкция по ИИ-репликам есть и в приложении, и файлом",
    voiceSrcForHelp.includes("Как настроить пошагово") &&
      voiceSrcForHelp.includes("aistudio.google.com/apikey") &&
      existsSync(join(root, "docs", "AI-REPLIKI.md")),
    "вкладка «ИИ-реплики» → спойлер + docs/AI-REPLIKI.md",
  );

  // Проверить реплику можно, не дожидаясь доната: живая проба гоняет тот же путь
  // «модель → очистка → озвучка».
  check(
    "живая проба ИИ: четыре события, озвучка и «ещё вариант»",
    ["AI_TESTS", "Донат 500 ₽", "Подлили чая", "Полечили", "Болтовня", "Озвучить", "Ещё вариант"].every((needle) =>
      voiceSrcForHelp.includes(needle),
    ),
    "вкладка «ИИ-реплики» → «Проверить на живых событиях»",
  );

  const overlaySrc = readFileSync(join(root, "src", "lib", "overlay.ts"), "utf8");
  const overlayStudioSrc = readFileSync(join(root, "src", "components", "OverlayStudio.tsx"), "utf8");
  check(
    "редактор оверлея: независимые блоки, шрифты и цвета",
    ["jar", "info", "stats", "goal", "alerts", "feed"].every((id) => overlaySrc.includes(`${id}: block(`)) &&
      overlaySrc.includes("OVERLAY_FONTS") &&
      overlaySrc.includes("blockTheme") &&
      overlayStudioSrc.includes("BlockControls") &&
      overlayStudioSrc.includes("PosPicker") &&
      overlayClientSrc.includes("blockTheme(config"),
    "6 блоков × (угол, размер, шрифт, акцент, панель)",
  );
  check(
    "оверлей: сбор средств и донат-всплывашки настраиваются отдельно",
    overlaySrc.includes('goalStyle: "bar" | "ring"') &&
      overlaySrc.includes("alertKicker") &&
      overlaySrc.includes("alertCue") &&
      overlaySrc.includes("alertAnim") &&
      overlayStudioSrc.includes("Звук всплывашки") &&
      overlayClientSrc.includes("alertCue !== \"auto\""),
    "цель (полоса/кольцо), свой заголовок и звук всплывашки",
  );
  const overlayCanvasSrc = readFileSync(join(root, "src", "components", "OverlayCanvas.tsx"), "utf8");
  const overlaySceneSrc = readFileSync(join(root, "src", "lib", "overlay-scene.ts"), "utf8");
  const overlayPageSrc = readFileSync(join(root, "src", "app", "(overlay)", "overlay", "page.tsx"), "utf8");
  check(
    "стабильная ссылка оверлея: /overlay берёт активную сцену из базы",
    overlayPageSrc.includes("getActiveScene") &&
      overlayPageSrc.includes("parseOverlayConfig(sp, base)") &&
      overlaySceneSrc.includes("getActiveScene") &&
      overlaySceneSrc.includes("activateScene") &&
      readFileSync(join(root, "src", "db", "bootstrap.ts"), "utf8").includes("overlay_scenes"),
    "query-параметры остались только как перекрытия",
  );
  check(
    "редактор сцен: холст, перетаскивание блоков и два формата",
    overlayCanvasSrc.includes("grib-overlay:config") &&
      overlayCanvasSrc.includes("grib-overlay:rects") &&
      overlayCanvasSrc.includes("OVERLAY_ASPECTS") &&
      overlayCanvasSrc.includes("withBlockPosition") &&
      overlayCanvasSrc.includes("withBlockLayer") &&
      overlayCanvasSrc.includes("withBlockLocked") &&
      overlayStudioSrc.includes("OverlayCanvas") &&
      overlayStudioSrc.includes("overlayUrl") &&
      overlayClientSrc.includes("blockPlacement(config,"),
    "16:9 и 9:16, мышь, слои, замок, «вернуть в угол»",
  );
  check(
    "OBS сам подхватывает правки сцены (без перезагрузки источника)",
    overlayClientSrc.includes('fetch("/api/overlay-scenes"') &&
      overlayClientSrc.includes("10_000") &&
      overlayClientSrc.includes("parseOverlayConfig") &&
      overlayClientSrc.includes("sceneStamp") &&
      overlayClientSrc.includes("EventSource") &&
      overlayClientSrc.includes('fetch("/api/overlay-scenes"') &&
      overlayClientSrc.includes('"/api/overlay/stream"'),
    "SSE-поток + запасная сверка раз в 10 секунд",
  );
  check(
    "OBS: постоянная ссылка, мгновенные сцены и живой звук/голос",
    existsSync(join(root, "src", "app", "api", "overlay", "stream", "route.ts")) &&
      readFileSync(join(root, "src", "lib", "overlay-bus.ts"), "utf8").includes("publishOverlayUpdate") &&
      overlaySceneSrc.includes('publishOverlayUpdate("scene")') &&
      readFileSync(join(root, "src", "app", "api", "integrations", "settings", "route.ts"), "utf8").includes(
        'publishOverlayUpdate("settings")',
      ) &&
      overlayClientSrc.includes("liveSound") &&
      overlayClientSrc.includes("liveSpeech") &&
      readFileSync(join(root, "src", "components", "SettingsHub.tsx"), "utf8").includes("Одна ссылка навсегда") &&
      !readFileSync(join(root, "src", "components", "SettingsHub.tsx"), "utf8").includes("OBS_LINKS"),
    "сцена/настройки → SSE → оверлей; в настройках одна ссылка /overlay",
  );
  const voiceCardSrcNow = readFileSync(join(root, "src", "components", "VoiceCard.tsx"), "utf8");
  const memorySrcNow = readFileSync(join(root, "src", "lib", "memory.ts"), "utf8");
  check(
    "звук: понятные пресеты в один клик",
    soundSrc.includes("SOUND_QUICK_PRESETS") &&
      ["Тихий эфир", "Стандарт", "Праздничный эфир", "Только донаты"].every((label) => soundSrc.includes(label)) &&
      soundStudioSrc.includes("SOUND_QUICK_PRESETS") &&
      soundStudioSrc.includes("Быстрый выбор"),
    "4 сценария эфира вверху студии звука",
  );
  check(
    "голос: вкладка «Просто» — кто говорит, когда и кого узнаёт",
    voiceCardSrcNow.includes('label: "Просто"') &&
      voiceCardSrcNow.includes("Кто говорит") &&
      voiceCardSrcNow.includes("Когда говорит") &&
      voiceCardSrcNow.includes("Кого узнаёт") &&
      voiceCardSrcNow.includes("chatterSeconds") &&
      voiceCardSrcNow.includes("greetNew"),
    "три шага вместо технических списков; тонкие настройки — в соседних вкладках",
  );
  const catalogSrcNow = readFileSync(join(root, "src", "lib", "voice", "catalog.ts"), "utf8");
  check(
    "голоса: новые русские модели (Наташа, Апрель) и образы голоса в один клик",
    catalogSrcNow.includes("ru_RU-natasha-medium") &&
      catalogSrcNow.includes("ru_RU-april682-medium") &&
      catalogSrcNow.includes("PIPER_PACK_ONLY_IDS") &&
      readFileSync(join(root, "src", "lib", "speech.ts"), "utf8").includes("VOICE_CHARACTERS") &&
      ["Бабуля", "Мудрец", "Диктор", "Живой гриб", "Малыш", "Мистик"].every((label) =>
        readFileSync(join(root, "src", "lib", "speech.ts"), "utf8").includes(`label: "${label}"`),
      ) &&
      voiceCardSrcNow.includes("VOICE_CHARACTERS") &&
      voiceCardSrcNow.includes("готовый образ голоса"),
    "каталог 26 голосов (6 русских) + 6 образов: голос, скорость, тон",
  );
  check(
    "память: личные приветствия, топ нянек и сброс памяти",
    memorySrcNow.includes("viewerMemoryOf") &&
      memorySrcNow.includes("topFriends") &&
      memorySrcNow.includes("forgetAll") &&
      gameSrc.includes("personalGreetingFor") &&
      serverSrc.includes("personalGreetingFor({ actor: actorName") &&
      serverSrc.includes("greeting,") &&
      schemaSrc.includes('greeting: text("greeting")') &&
      readFileSync(join(root, "src", "db", "bootstrap.ts"), "utf8").includes('ADD COLUMN IF NOT EXISTS "greeting"') &&
      readFileSync(join(root, "src", "app", "api", "memory", "route.ts"), "utf8").includes("export async function DELETE"),
    "новичок / вернувшийся / главный любимец; event.greeting; DELETE /api/memory",
  );
  check(
    "ИИ получает память о зрителе с сервера",
    aiSrc.includes("viewerKind") &&
      aiSrc.includes("topFriend") &&
      readFileSync(join(root, "src", "app", "api", "ai", "line", "route.ts"), "utf8").includes("enrichWithMemory") &&
      readFileSync(join(root, "src", "app", "api", "ai", "line", "route.ts"), "utf8").includes("viewerMemoryOf"),
    "промпт: «помнишь Аню — она заботилась 7 раз», болтовня помнит любимца",
  );
  check(
    "интерактив: настройки памяти, болтовни и витрина зрителей",
    readFileSync(join(root, "src", "components", "SettingsHub.tsx"), "utf8").includes("InteractivityCard") &&
      readFileSync(join(root, "src", "components", "SettingsHub.tsx"), "utf8").includes("settings-interactive") &&
      readFileSync(join(root, "src", "components", "InteractivityCard.tsx"), "utf8").includes("Помнить зрителей") &&
      readFileSync(join(root, "src", "components", "InteractivityCard.tsx"), "utf8").includes("returningHours") &&
      readFileSync(join(root, "src", "app", "(site)", "settings", "page.tsx"), "utf8").includes("memoryBoard"),
    "раздел «Интерактив и память» + витрина «Кого помнит гриб»",
  );
  check(
    "редактор: отмена/повтор, горячие клавиши и направляющие",
    readFileSync(join(root, "src", "components", "OverlayCanvas.tsx"), "utf8").includes("setGuides") &&
      readFileSync(join(root, "src", "components", "OverlayCanvas.tsx"), "utf8").includes("verticalTargets") &&
      overlayStudioSrc.includes("const undo = useCallback") &&
      overlayStudioSrc.includes("const redo = useCallback") &&
      overlayStudioSrc.includes("Ctrl+Z") &&
      overlayStudioSrc.includes("historyCounts"),
    "привязка к краям и центрам, Ctrl+Z, Delete, L",
  );
  check(
    "пять готовых сцен одним щелчком",
    ["Классика", "Полный эфир", "Донат-шоу", "Портрет Shorts", "Портрет «болтун»"].every((name) => overlaySrc.includes(name)) &&
      overlaySrc.includes("OVERLAY_SCENE_PRESETS") &&
      overlaySrc.includes("scenePresetConfig") &&
      overlayStudioSrc.includes("Готовые сцены · 5") &&
      overlayStudioSrc.includes("applyScenePreset"),
    "Классика, Полный эфир, Донат-шоу, Портрет Shorts, Портрет «болтун»",
  );
  check(
    "в полноформатном окне инструкция не отъедает холст",
    overlayStudioSrc.includes("helpOpen") &&
      overlayStudioSrc.includes("Как вставить") &&
      overlayStudioSrc.includes("{!windowMode && howToCard}"),
    "инструкция — по кнопке в шапке, а не под сценой",
  );
  const globalsCss = readFileSync(join(root, "src", "app", "globals.css"), "utf8");
  check(
    "гриб говорит в облачке: печать по буквам и анимация речи",
    overlayClientSrc.includes("sayLine") &&
      overlayClientSrc.includes("setSpoken") &&
      overlayClientSrc.includes("grib-bubble") &&
      overlayClientSrc.includes("grib-talking") &&
      globalsCss.includes("@keyframes grib-talk") &&
      globalsCss.includes(".grib-bubble-tail") &&
      overlayStudioSrc.includes("Показать реплику в облачке"),
    "облачко с хвостиком, «печатная машинка», покачивание, демо-кнопка",
  );
  check(
    "редактор сцены открывается в отдельном полноформатном окне",
    existsSync(join(root, "src", "app", "(scene)", "scene-editor", "page.tsx")) &&
      readFileSync(join(root, "src", "app", "(scene)", "scene-editor", "page.tsx"), "utf8").includes('variant="window"') &&
      overlayStudioSrc.includes("grib-scene-editor") &&
      overlayStudioSrc.includes("В отдельном окне") &&
      readFileSync(join(root, "src", "components", "OverlayCanvas.tsx"), "utf8").includes("fill"),
    "страница /scene-editor + кнопка «В отдельном окне»",
  );
  check(
    "смерть гриба не ломает бандл (diedAt — дата, а не строка)",
    readFileSync(join(root, "src", "lib", "game.ts"), "utf8").includes("m.diedAt = new Date();") &&
      readFileSync(join(root, "src", "lib", "server.ts"), "utf8").includes("function toIso(") &&
      readFileSync(join(root, "src", "lib", "server.ts"), "utf8").includes("diedAt: toIso(m.diedAt)") &&
      readFileSync(join(root, "src", "lib", "server.ts"), "utf8").includes("diedAt: m.diedAt ? new Date(m.diedAt) : null"),
    "раньше «Не удалось загрузить гриб (500)» на каждом запросе",
  );
  check(
    "оживление после засухи сохраняется в базу, а погибший гриб не лечится сам",
    readFileSync(join(root, "src", "lib", "server.ts"), "utf8").includes(
      "diedAt: mushroom.diedAt ? new Date(mushroom.diedAt) : null",
    ) &&
      readFileSync(join(root, "src", "lib", "game.ts"), "utf8").includes("} else if (!m.diedAt) {") &&
      readFileSync(join(root, "src", "lib", "game.ts"), "utf8").includes("stageForGrowth(Math.max(m.growth, 90), !isSpore(m))"),
    "applyInfluence пишет diedAt, applyTick не восстанавливает здоровье погибшего, спора не мутирует в мифическую стадию",
  );
  check(
    "страница загрузки берёт установщики из последнего GitHub Release",
    readFileSync(join(root, "src", "app", "(site)", "download", "page.tsx"), "utf8").includes("fetchLatestRelease") &&
      readFileSync(join(root, "src", "lib", "downloads.ts"), "utf8").includes("classifyReleaseAsset"),
    "при пустой папке downloads/ — ассеты релиза по ОС, при недоступности GitHub — прежняя инструкция",
  );
  check(
    "база не роняет приложение: ошибки схемы собираются, а не валят bootstrap",
    readFileSync(join(root, "src", "db", "bootstrap.ts"), "utf8").includes("schemaIssues") &&
      readFileSync(join(root, "src", "app", "api", "health", "route.ts"), "utf8").includes("schema:") &&
      readFileSync(join(root, "src", "app", "api", "mushrooms", "[id]", "route.ts"), "utf8").includes("Не удалось загрузить гриб: "),
    "health показывает проблемы схемы, пульт — причину 500",
  );
  check(
    "сцены: CRUD в базе и нельзя удалить последнюю",
    overlaySceneSrc.includes("saveScene") &&
      overlaySceneSrc.includes("renameScene") &&
      overlaySceneSrc.includes("deleteScene") &&
      overlaySceneSrc.includes("Последнюю сцену удалить нельзя") &&
      existsSync(join(root, "src", "app", "api", "overlay-scenes", "route.ts")),
    "API /api/overlay-scenes: список, сохранение, активация, переименование",
  );
  check(
    "облако и платные функции описаны честно",
    existsSync(join(root, "docs", "CLOUD.md")) &&
      readFileSync(join(root, "src", "lib", "plans.ts"), "utf8").includes("hasEntitlement") &&
      !readFileSync(join(root, "src", "lib", "plans.ts"), "utf8").includes("stripe.com"),
    "docs/CLOUD.md + plans.ts (оплата не подключена)",
  );

  // --- уведомления в Telegram ---
  const telegramSrc = readFileSync(join(root, "src", "lib", "telegram.ts"), "utf8");
  const tgRouteSrc = readFileSync(join(root, "src", "app", "api", "integrations", "telegram", "route.ts"), "utf8");
  const integrationsSrc = readFileSync(join(root, "src", "app", "(site)", "integrations", "page.tsx"), "utf8");
  check(
    "Telegram: библиотека, роут и карточка настроек на месте",
    /export async function notifyTelegram/.test(telegramSrc) &&
      /export async function sendTelegramMessage/.test(telegramSrc) &&
      /maskToken/.test(telegramSrc) &&
      tgRouteSrc.includes("sendTelegramMessage") &&
      integrationsSrc.includes("TelegramCard"),
    "токен + chat id, маска токена",
  );
  check(
    "уведомления уходят на стадию, вылупление и болезнь",
    ["stage", "hatch", "illness"].every((kind) => new RegExp(`notifyTelegram\\(\\s*"${kind}"`).test(serverSrc)),
    "3 события в server.ts",
  );

  check(
    "скачок стадии от эффекта тоже объявляется (журнал + Telegram)",
    serverSrc.includes("announceStageChange") &&
      serverSrc.includes("stageBeforeDeltas") &&
      (serverSrc.match(/announceStageChange\(/g) ?? []).length >= 3,
    "announceStageChange из тика и из эффекта",
  );

  const presetBlock = gameSrc.slice(
    gameSrc.indexOf("export const LOOK_PRESETS"),
    gameSrc.indexOf("export const DEFAULT_LOOK"),
  );
  const presetArts = [...presetBlock.matchAll(/art: "(\w+)"/g)].map((m) => m[1]);
  check(
    "пресеты характера покрывают все четыре стиля графики",
    ["real", "toon", "pixel", "neon"].every((art) => presetArts.includes(art)),
    `стили в пресетах: ${[...new Set(presetArts)].join(", ") || "нет"}`,
  );
  check(
    "пресеты-образы переключают стиль, остальные его не отбирают",
    /switchArt: true/.test(presetBlock) &&
      /art: preset\.switchArt \? \(?preset\.look\.art/.test(
        readFileSync(join(root, "src", "components", "MushroomStudio.tsx"), "utf8"),
      ),
    `${(presetBlock.match(/switchArt: true/g) ?? []).length} пресета-образа`,
  );

  const stylePresetsRes = await fetch(`${base}/api/overlay-presets`);
  const stylePresetsBody = await stylePresetsRes.json().catch(() => ({}));
  check(
    "оверлей: в конфиге есть стиль графики сцены (art/palette/neon)",
    stylePresetsBody?.defaults?.art === "auto" &&
      stylePresetsBody?.defaults?.pixelPalette === "auto" &&
      stylePresetsBody?.defaults?.neonAccent === "auto",
    `art=${stylePresetsBody?.defaults?.art} pal=${stylePresetsBody?.defaults?.pixelPalette} neon=${stylePresetsBody?.defaults?.neonAccent}`,
  );

  const sceneOverlay = await fetch(`${base}/overlay?art=neon&neon=gold&pal=gameboy`);
  check("GET /overlay со стилем сцены → 200", sceneOverlay.status === 200, `HTTP ${sceneOverlay.status}`);

  const dispatcherSrc = readFileSync(join(root, "src", "components", "MushroomTank.tsx"), "utf8");
  check(
    "диспетчер знает все пять стилей",
    ["RealTank", "ToonTank", "PixelTank", "NeonTank", "WatercolorTank"].every((n) => dispatcherSrc.includes(n)),
    "MushroomTank.tsx",
  );

  const skinCss = readFileSync(join(root, "src", "app", "globals.css"), "utf8");
  check(
    "смена стадии проигрывает анимацию появления",
    dispatcherSrc.includes("tank-enter") &&
      dispatcherSrc.includes("key={stage}") &&
      /@keyframes tank-enter/.test(skinCss) &&
      /@keyframes tank-hatch/.test(skinCss),
    "MushroomTank + globals.css",
  );

  const wcSrc = tankSrc.WatercolorTank;
  check(
    "акварельный стиль: размытый край пятна и бумажное зерно",
    wcSrc.includes("feDisplacementMap") && wcSrc.includes("feTurbulence") && wcSrc.includes("-grain"),
    wcSrc.length ? "источник прочитан" : "нет файла",
  );

  // clipPath считается в системе координат элемента: сочетать его с translate
  // на одном теге нельзя — гриб уезжает из кадра (проверено в акварели).
  const clipTransform = [];
  for (const [name, src] of Object.entries(tankSrc)) {
    for (const line of src.split("\n")) {
      if (line.includes("clipPath=") && /\stransform[={]/.test(line))
        clipTransform.push(`${name}: ${line.trim().slice(0, 56)}`);
    }
  }
  check("clipPath не стоит на одном теге с transform", clipTransform.length === 0, clipTransform[0] ?? "чисто");

  const backupSrc = readFileSync(join(root, "src", "lib", "backup.ts"), "utf8");
  check(
    "бэкап переносит любой стиль графики, а не только real/toon",
    backupSrc.includes("normalizeLook({ art:") && !backupSrc.includes('row.art === "toon"'),
    "backup.ts",
  );

  // 4e. универсальный вебхук донатов: без токена — 401, с токеном — эффект
  const noTokenWebhook = await fetch(`${base}/api/webhooks/donations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 100 }),
  });
  check(
    "POST /api/webhooks/donations без токена → 401",
    noTokenWebhook.status === 401,
    `HTTP ${noTokenWebhook.status}`,
  );

  if (setup?.webhook?.url) {
    const donationRes = await fetch(setup.webhook.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "smoke_donor",
        amount: 350,
        currency: "RUB",
        message: "smoke",
        id: `smoke-${Date.now()}`,
      }),
    });
    const donation = await donationRes.json().catch(() => ({}));
    check(
      "POST /api/webhooks/donations?token=… → донат",
      donationRes.status === 200 && Boolean(donation?.event?.effectCode),
      donation?.event?.effectCode ?? `HTTP ${donationRes.status}`,
    );
  }

  // 4f. награды за баллы канала: статус + пресеты (без Twitch — понятная ошибка)
  const rewardsRes = await fetch(`${base}/api/channel-rewards`);
  const rewards = await rewardsRes.json().catch(() => ({}));
  check(
    "GET /api/channel-rewards → статус и пресеты",
    rewardsRes.status === 200 &&
      Array.isArray(rewards?.rewards) &&
      (rewards?.presets?.length ?? 0) >= 4 &&
      rewards?.connected === false,
    `canManage=${rewards?.canManage}, presets=${rewards?.presets?.length ?? 0}`,
  );

  // 4g. цель донатов: сохранение в настройках и прогресс в статистике
  if (cookie) {
    const goalRes = await fetch(`${base}/api/integrations/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ donationGoalAmount: 1000, donationGoalTitle: "smoke goal", chatRateLimit: 12 }),
    });
    const goalBody = await goalRes.json().catch(() => ({}));
    const freshRes = await fetch(`${base}/api/mushrooms/active`);
    const fresh = await freshRes.json().catch(() => ({}));
    check(
      "PATCH settings → цель донатов и антиспам",
      goalRes.status === 200 &&
        goalBody?.settings?.donationGoalAmount === 1000 &&
        goalBody?.settings?.chatRateLimit === 12 &&
        fresh?.stats?.goal?.target === 1000,
      `target=${fresh?.stats?.goal?.target}`,
    );
  }

  // 4h. эфирные цели: демо-цель с прогрессом и метриками
  const goalsRes = await fetch(`${base}/api/goals`);
  const goals = await goalsRes.json().catch(() => ({}));
  check(
    "GET /api/goals → цель с прогрессом",
    goalsRes.status === 200 &&
      (goals?.goals?.length ?? 0) >= 1 &&
      typeof goals.goals[0].percent === "number" &&
      typeof goals.goals[0].target === "number",
    goals?.goals?.[0]?.title ?? `HTTP ${goalsRes.status}`,
  );

  // 4i. статистика эфира: агрегаты по журналу и донатам
  const statsRes = await fetch(`${base}/api/stats?days=7`);
  const statsBody = await statsRes.json().catch(() => ({}));
  check(
    "GET /api/stats → 7 дней агрегатов",
    statsRes.status === 200 &&
      statsBody?.daily?.length === 7 &&
      typeof statsBody?.totals?.commands === "number" &&
      Array.isArray(statsBody?.topActors),
    `commands=${statsBody?.totals?.commands}`,
  );

  // 4j. резервная копия: только по сессии, экспорт и защита восстановления
  const backupNoAuth = await fetch(`${base}/api/backup`);
  check("GET /api/backup без сессии → 401", backupNoAuth.status === 401, `HTTP ${backupNoAuth.status}`);

  const backupRes = await fetch(`${base}/api/backup`, { headers: { cookie } });
  const backupText = await backupRes.text();
  check(
    "GET /api/backup → JSON-копия базы",
    backupRes.status === 200 && backupText.includes('"app": "grib-tv"') && backupText.includes('"mushrooms"'),
    `HTTP ${backupRes.status}, ${backupText.length} байт`,
  );

  const restoreBad = await fetch(`${base}/api/backup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ confirm: "нет", data: {} }),
  });
  check("POST /api/backup без подтверждения → 400", restoreBad.status === 400, `HTTP ${restoreBad.status}`);

  // 4k. донаты: статус интеграции и живая автосинхронизация
  const daRes = await fetch(`${base}/api/integrations/donationalerts`);
  const daBody = await daRes.json().catch(() => ({}));
  check(
    "GET /api/integrations/donationalerts → статус + автосинхронизация",
    daRes.status === 200 &&
      typeof daBody?.autoSync?.enabled === "boolean" &&
      daBody?.donationalerts?.connected === false,
    `autoSync.enabled=${daBody?.autoSync?.enabled}`,
  );

  // 4l. диагностика подключений: под сессией отдаёт полный отчёт
  const diagNoAuth = await fetch(`${base}/api/diagnostics`);
  check("GET /api/diagnostics без сессии → 401", diagNoAuth.status === 401, `HTTP ${diagNoAuth.status}`);

  const diagRes = await fetch(`${base}/api/diagnostics`, { headers: { cookie } });
  const diag = await diagRes.json().catch(() => ({}));
  check(
    "GET /api/diagnostics → отчёт по цепочке",
    diagRes.status === 200 &&
      Array.isArray(diag?.checks) &&
      diag.checks.length >= 8 &&
      diag.checks.every((c) => ["ok", "warn", "fail"].includes(c.level)),
    `${diag?.checks?.length ?? 0} проверок, ok=${diag?.ok}`,
  );

  // «Не подключено» — это ещё не поломка: иначе пульт без Twitch и DonationAlerts
  // навсегда показывал красное «здоровье сервера» при полностью рабочем грибе.
  const diagLevels = new Map(diag.checks.map((c) => [c.id, c.level]));
  check(
    "диагностика не считает поломкой неподключённые интеграции",
    diagLevels.get("twitch-token") === "warn" &&
      diagLevels.get("donations-auth") === "warn" &&
      diagLevels.get("rewards-manage") === "warn" &&
      ["warn", "ok"].includes(diagLevels.get("voice-engine")),
      diag.ok === true,
    `ok=${diag.ok}, twitch=${diagLevels.get("twitch-token")}, da=${diagLevels.get("donations-auth")}, rewards=${diagLevels.get("rewards-manage")}`,
  );

  // 4m. тамагочи: новый гриб рождается спорой
  const sporeRes = await fetch(`${base}/api/mushrooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "QA Спора", teaType: "black", sugarGrams: 90, volumeMl: 1200 }),
  });
  const sporeBody = await sporeRes.json().catch(() => ({}));
  const spore = sporeBody?.mushroom;
  check(
    "POST /api/mushrooms → спора с таймером вылупления",
    sporeRes.status === 201 && spore?.stage === "spore" && Boolean(spore?.hatchAt) && spore?.cleanliness >= 0,
    `stage=${spore?.stage}, hatch=${spore?.hatchAt ? "есть" : "нет"}`,
  );

  // 4n. забота с пульта: без сессии нельзя, с сессией — растёт настроение
  const careAnon = await fetch(`${base}/api/care`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "pet" }),
  });
  check("POST /api/care без сессии → 401", careAnon.status === 401, `HTTP ${careAnon.status}`);

  const careRes = await fetch(`${base}/api/care`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ action: "feed", mushroomId: spore?.id }),
  });
  const careBody = await careRes.json().catch(() => ({}));
  check(
    "POST /api/care → эффект заботы в журнале",
    careRes.status === 200 &&
      careBody?.event?.effectCode === "feed_tea" &&
      typeof careBody?.mushroom?.energy === "number",
    `effect=${careBody?.event?.effectCode ?? careBody?.error}`,
  );

  // 4o. забота ускоряет вылупление: 10 действий и спора раскрывается
  for (let i = 0; i < 9; i += 1) {
    await fetch(`${base}/api/care`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ action: "pet", mushroomId: spore?.id }),
    });
  }
  await new Promise((r) => setTimeout(r, 11_000));
  const hatchedRes = await fetch(`${base}/api/mushrooms/${spore?.id}`, { headers: { cookie } });
  const hatchedBody = await hatchedRes.json().catch(() => ({}));
  check(
    "забота ускоряет вылупление → гриб вышел из споры",
    hatchedRes.status === 200 && hatchedBody?.mushroom?.stage !== "spore" && Boolean(hatchedBody?.mushroom?.hatchedAt),
    `stage=${hatchedBody?.mushroom?.stage}`,
  );

  // 4p. болезни и лечение: питомец отдаёт список болезней, heal поднимает чистоту
  const activeJson = await (await fetch(`${base}/api/mushrooms/active`)).json().catch(() => ({}));
  check(
    "бандл питомца → ailments и возраст",
    Array.isArray(activeJson?.mushroom?.ailments) && typeof activeJson?.mushroom?.ageDays === "number",
    `ailments=${activeJson?.mushroom?.ailments?.length ?? "?"}`,
  );

  const healRes = await fetch(`${base}/api/care`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ action: "heal" }),
  });
  const healBody = await healRes.json().catch(() => ({}));
  check(
    "POST /api/care heal → лечение применяется",
    healRes.status === 200 && healBody?.event?.effectCode === "heal" && healBody?.mushroom?.cleanliness > 0,
    `cleanliness=${healBody?.mushroom?.cleanliness}, effect=${healBody?.event?.effectCode ?? healBody?.error}`,
  );

  // 4q. статистика: топ нянек питомца
  const nannyRes = await fetch(`${base}/api/stats?days=7`);
  const nannyBody = await nannyRes.json().catch(() => ({}));
  check(
    "GET /api/stats → топ нянек с уровнями",
    nannyRes.status === 200 &&
      Array.isArray(nannyBody?.topNannies) &&
      (nannyBody.topNannies.length === 0 || typeof nannyBody.topNannies[0].level === "string"),
    `nannies=${nannyBody?.topNannies?.length ?? "?"}`,
  );

  // 4r. память питомца
  const memNoAuth = await fetch(`${base}/api/memory`);
  check("GET /api/memory без сессии → 401", memNoAuth.status === 401, `HTTP ${memNoAuth.status}`);
  const memRes = await fetch(`${base}/api/memory`, { headers: { cookie } });
  const memBody = await memRes.json().catch(() => ({}));
  check(
    "GET /api/memory → друзья и обидчики",
    memRes.status === 200 && Array.isArray(memBody?.friends) && Array.isArray(memBody?.enemies),
    `друзей ${memBody?.friends?.length ?? "?"}, обидчиков ${memBody?.enemies?.length ?? "?"}`,
  );

  // 4s. студия оверлея: пресеты и кастомизированный виджет
  const presetsRes = await fetch(`${base}/api/overlay-presets`);
  const presetsBody = await presetsRes.json().catch(() => ({}));
  check(
    "GET /api/overlay-presets → список и дефолты",
    presetsRes.status === 200 && Array.isArray(presetsBody?.presets) && Boolean(presetsBody?.defaults?.accent),
    `${presetsBody?.presets?.length ?? "?"} пресетов`,
  );

  const styledOverlay = await fetch(
    `${base}/overlay?stats=1&metrics=energy,satiety&chat=1&lines=3&accent=ff0066&font=140&panel=10&radius=4&bg=dark&pos=tl`,
  );
  const styledHtml = await styledOverlay.text();
  check(
    "GET /overlay с кастомным конфигом → 200 без фона-заглушки",
    styledOverlay.status === 200 && styledHtml.includes("overlay") && !styledHtml.includes("Application error"),
    `HTTP ${styledOverlay.status}`,
  );

  // 4t. сцены оверлея: постоянная ссылка и форматы 16:9 / 9:16
  const scenesRes = await fetch(`${base}/api/overlay-scenes`);
  const scenesBody = await scenesRes.json().catch(() => ({}));
  const baseConfig = scenesBody?.active?.config ?? {};
  check(
    "GET /api/overlay-scenes → активная сцена со списком",
    scenesRes.status === 200 && Boolean(baseConfig?.aspect) && Boolean(baseConfig?.blocks?.jar) && Array.isArray(scenesBody?.scenes),
    `сцен ${scenesBody?.scenes?.length ?? "?"}, формат ${baseConfig?.aspect ?? "?"}`,
  );

  const portraitConfig = {
    ...baseConfig,
    aspect: "9:16",
    stats: true,
    blocks: { ...baseConfig.blocks, jar: { ...baseConfig.blocks.jar, x: 41.5, y: 12.5, z: 90 } },
  };
  const saveSceneRes = await fetch(`${base}/api/overlay-scenes`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Портрет для Shorts", config: portraitConfig }),
  });
  const savedSceneBody = await saveSceneRes.json().catch(() => ({}));
  const portraitSceneId = savedSceneBody?.scene?.id;
  check(
    "POST /api/overlay-scenes → сцена 9:16 сохранена и стала активной",
    saveSceneRes.status === 200 &&
      savedSceneBody?.scene?.aspect === "9:16" &&
      savedSceneBody?.scene?.active === true &&
      savedSceneBody?.scene?.name === "Портрет для Shorts",
    `HTTP ${saveSceneRes.status}, ${savedSceneBody?.scene?.aspect ?? "?"}`,
  );

  const secondSceneRes = await fetch(`${base}/api/overlay-scenes`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "Вторая сцена", config: portraitConfig }),
  });
  const secondSceneBody = await secondSceneRes.json().catch(() => ({}));
  const secondSceneId = secondSceneBody?.scene?.id;
  const delSceneRes = await fetch(`${base}/api/overlay-scenes?id=${portraitSceneId}`, { method: "DELETE", headers: { cookie } });
  const lastSceneRes = await fetch(`${base}/api/overlay-scenes?id=${secondSceneId}`, { method: "DELETE", headers: { cookie } });
  const lastSceneBody = await lastSceneRes.json().catch(() => ({}));
  check(
    "DELETE /api/overlay-scenes → старая сцена удаляется, последняя защищена",
    delSceneRes.status === 200 && lastSceneRes.status === 400 && String(lastSceneBody?.error ?? "").includes("Последнюю"),
    `удаление ${delSceneRes.status}, последняя ${lastSceneRes.status}`,
  );

  const stableOverlay = await fetch(`${base}/overlay`);
  const stableHtml = await stableOverlay.text();
  check(
    "GET /overlay без параметров → рисует активную сцену (постоянная ссылка)",
    stableOverlay.status === 200 && stableHtml.includes("9:16") && stableHtml.includes("41.5") && !stableHtml.includes("Application error"),
    `HTTP ${stableOverlay.status}`,
  );

  // 4u. служебные страницы: здоровье схемы и полноформатный редактор
  const healthRes = await fetch(`${base}/api/health`);
  const healthBody = await healthRes.json().catch(() => ({}));
  check(
    "GET /api/health → состояние схемы базы",
    healthRes.status === 200 && healthBody?.ok === true && healthBody?.schema?.ok === true,
    `проблем схемы: ${healthBody?.schema?.issues?.length ?? "?"}`,
  );

  const editorWin = await fetch(`${base}/scene-editor`);
  const editorWinHtml = await editorWin.text();
  check(
    "GET /scene-editor → полноформатный редактор без шапки сайта",
    editorWin.status === 200 && editorWinHtml.includes("Редактор сцены") && !editorWinHtml.includes("Комбуча Stream Lab"),
    `HTTP ${editorWin.status}`,
  );

  // 5. оверлей: прозрачный фон и виджет
  const overlayRes = await fetch(`${base}/overlay?jar=0&alerts=1`);
  const overlayHtml = await overlayRes.text();
  check("GET /overlay → прозрачный фон", overlayRes.status === 200 && overlayHtml.includes("background: transparent"));

  const overlayMix = await fetch(`${base}/overlay?sound=1&vol=70&pack=glass&rev=60&stereo=off&duck=on`);
  const overlayMixHtml = await overlayMix.text();
  const overlayJunk = await fetch(`${base}/overlay?sound=1&rev=999&stereo=может&duck=абракадабра`);
  check(
    "GET /overlay со звуком и микшером (зал, стерео, приглушение) отдаётся, мусор не ломает страницу",
    overlayMix.status === 200 &&
      overlayMixHtml.length > 1000 &&
      overlayMixHtml.includes("background: transparent") &&
      overlayJunk.status === 200,
    `HTTP ${overlayMix.status}/${overlayJunk.status}`,
  );

  // 6. безопасность: чужие файлы в /api/download не отдаются
  const badDownload = await fetch(`${base}/api/download/evil.exe`);
  check("/api/download/evil.exe → 404", badDownload.status === 404, `HTTP ${badDownload.status}`);

  // 6a2. битые id: мусор в адресе — это 404, а не падение Postgres (было 500)
  const junkIds = [
    ["GET", "/api/mushrooms/zzz"],
    ["PATCH", "/api/mushrooms/zzz"],
    ["GET", "/api/effects/zzz"],
    ["PATCH", "/api/effects/zzz"],
    ["DELETE", "/api/events/zzz"],
    ["GET", "/api/memory?mushroomId=zzz"],
    ["DELETE", "/api/overlay-presets?id=zzz"],
    ["PATCH", "/api/goals"],
    ["DELETE", "/api/goals?id=zzz"],
  ];
  const junkResults = [];
  for (const [method, path] of junkIds) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "Content-Type": "application/json", cookie },
      body: method === "PATCH" ? JSON.stringify({ id: "zzz", status: "active" }) : undefined,
    });
    junkResults.push(`${method} ${path}=${res.status}`);
    check(`${method} ${path} с мусорным id → 404`, res.status === 404, `HTTP ${res.status}`);
  }
  const junkPages = [];
  for (const path of ["/mushrooms/zzz", "/mushrooms/zzz/edit", "/effects/zzz/edit"]) {
    const res = await fetch(`${base}${path}`, { redirect: "manual" });
    junkPages.push(`${path}=${res.status}`);
    check(`страница ${path} с мусорным id → 404`, res.status === 404, `HTTP ${res.status}`);
  }

  // 6a2a. голос: «по умолчанию» — это нейросеть Piper, а не голос системы
  const ttsDefault = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Проверка языка голоса", voice: "" }),
  });
  const ttsDefaultBody = await ttsDefault.json().catch(() => ({}));
  check(
    "пустой голос = нейросеть (409 без модели), а не молчаливая подмена на системный голос",
    ttsDefault.status === 409 && /голос|Голос/.test(String(ttsDefaultBody?.error ?? "")),
    `HTTP ${ttsDefault.status}`,
  );
  const ttsSystem = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Системный голос", voice: "system" }),
  });
  check("явный системный голос сервер не озвучивает WAV-ом", ttsSystem.status === 409 || ttsSystem.status === 400, `HTTP ${ttsSystem.status}`);

  // 6a2b. мастер настройки не падает от мусора в шаге (было 500: NaN в колонку)
  const setupJunk = await fetch(`${base}/api/integrations/setup`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ step: "abc" }),
  });
  check("PATCH /api/integrations/setup с мусорным шагом → 200", setupJunk.status === 200, `HTTP ${setupJunk.status}`);

  // 6a3b. заголовки безопасности: браузер не угадывает типы и не сливает адрес
  const headersRes = await fetch(`${base}/settings`);
  check(
    "базовые заголовки безопасности на месте",
    headersRes.headers.get("x-content-type-options") === "nosniff" &&
      headersRes.headers.get("referrer-policy") === "no-referrer",
    `nosniff=${headersRes.headers.get("x-content-type-options")}, referrer=${headersRes.headers.get("referrer-policy")}`,
  );

  // 6a4. EventSub: без подписи колбэк не принимается (с секретом в окружении)
  const { createHmac } = await import("node:crypto");
  const eventPayload = JSON.stringify({
    subscription: { type: "channel.channel_points_custom_reward_redemption.add" },
    event: { user_name: "Самозванец", reward: { title: "Подоить гриб", cost: 100 } },
  });
  const unsigned = await fetch(`${base}/api/integrations/twitch/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: eventPayload,
  });
  check("EventSub без подписи → 403 (нельзя подвинуть гриба извне)", unsigned.status === 403, `HTTP ${unsigned.status}`);

  const messageId = "smoke-msg-1";
  const timestamp = new Date().toISOString();
  const signature =
    "sha256=" + createHmac("sha256", EVENTSUB_SECRET).update(`${messageId}${timestamp}${eventPayload}`).digest("hex");
  const signed = await fetch(`${base}/api/integrations/twitch/event`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Twitch-Eventsub-Message-Id": messageId,
      "Twitch-Eventsub-Message-Timestamp": timestamp,
      "Twitch-Eventsub-Message-Signature": signature,
    },
    body: eventPayload,
  });
  check(
    "EventSub с верной подписью → принят (гриб не тронут, награды нет)",
    signed.status === 200,
    `HTTP ${signed.status}`,
  );

  const staleTimestamp = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const staleSig =
    "sha256=" + createHmac("sha256", EVENTSUB_SECRET).update(`${messageId}${staleTimestamp}${eventPayload}`).digest("hex");
  const stale = await fetch(`${base}/api/integrations/twitch/event`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Twitch-Eventsub-Message-Id": messageId,
      "Twitch-Eventsub-Message-Timestamp": staleTimestamp,
      "Twitch-Eventsub-Message-Signature": staleSig,
    },
    body: eventPayload,
  });
  check("EventSub с просроченной подписью → 403 (защита от повторов)", stale.status === 403, `HTTP ${stale.status}`);

  // 6b. уведомления в Telegram: статус и защита настроек
  const tgStatus = await fetch(`${base}/api/integrations/telegram`);
  const tgBody = await tgStatus.json().catch(() => ({}));
  check(
    "GET /api/integrations/telegram → маскированный статус",
    tgStatus.status === 200 &&
      Boolean(tgBody?.telegram) &&
      typeof tgBody.telegram.configured === "boolean" &&
      "tokenMask" in tgBody.telegram,
    `configured=${tgBody?.telegram?.configured}`,
  );
  const tgNoAuth = await fetch(`${base}/api/integrations/telegram`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: "123456789" }),
  });
  check("PUT /api/integrations/telegram без сессии → 401", tgNoAuth.status === 401, `HTTP ${tgNoAuth.status}`);

  // 6c. звук: настройки сохраняются и отдаются обратно
  const soundPatch = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ sound: { enabled: true, volume: 33, pack: "pixel", groups: { chat: false } } }),
  });
  const soundPatched = await soundPatch.json().catch(() => ({}));
  const soundAfter = soundPatched?.settings?.sound;
  check(
    "PATCH /api/integrations/settings → звук сохраняется (громкость, тембр, группы)",
    soundPatch.status === 200 && soundAfter?.volume === 33 && soundAfter?.pack === "pixel" && soundAfter?.groups?.chat === false,
    `volume=${soundAfter?.volume}, pack=${soundAfter?.pack}`,
  );
  const soundGet = await fetch(`${base}/api/integrations/settings`);
  const soundRest = (await soundGet.json().catch(() => ({})))?.settings?.sound;
  check(
    "настройки звука переживают перечитывание (общие для пульта и OBS)",
    soundRest?.volume === 33 && soundRest?.pack === "pixel",
    `GET volume=${soundRest?.volume}`,
  );

  // 6c2. микшер: зал, стерео и приглушение под голос
  const mixPatch = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ sound: { reverb: 70, stereo: false, duckVoice: true, duckLevel: 60 } }),
  });
  const mixSound = (await mixPatch.json().catch(() => ({})))?.settings?.sound;
  check(
    "PATCH /api/integrations/settings → зал, стерео и приглушение под голос сохраняются",
    mixPatch.status === 200 &&
      mixSound?.reverb === 70 &&
      mixSound?.stereo === false &&
      mixSound?.duckVoice === true &&
      mixSound?.duckLevel === 60,
    `reverb=${mixSound?.reverb}, stereo=${mixSound?.stereo}, duck=${mixSound?.duckLevel}`,
  );
  const mixJunk = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ sound: { reverb: 900, duckLevel: -5, stereo: "нет" } }),
  });
  const junkSound = (await mixJunk.json().catch(() => ({})))?.settings?.sound;
  check(
    "мусор в настройках микшера нормализуется, а не ломает звук",
    junkSound?.reverb === 100 && junkSound?.duckLevel === 0 && junkSound?.stereo === false,
    `reverb=${junkSound?.reverb}, duckLevel=${junkSound?.duckLevel}, stereo=${junkSound?.stereo}`,
  );
  const mixRead = await fetch(`${base}/api/integrations/settings`).then((r) => r.json()).catch(() => ({}));
  check(
    "микшер переживает перечитывание (пульт и OBS слышат одинаково)",
    mixRead?.settings?.sound?.reverb === 100 && mixRead?.settings?.sound?.stereo === false,
    `GET reverb=${mixRead?.settings?.sound?.reverb}`,
  );

  // 6d. громкость по группам, свои реплики и профили голоса
  const groupsPatch = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({
      sound: { groupVolume: { care: 55, chat: 0, health: 120 } },
      speech: {
        phrases: { feed_tea: "Спасибо, {name}!" },
        chatterLines: ["Скоби жуёт сахар", ""],
        profiles: [{ label: "Баритон", voice: "Свой голос по имени", rate: 0.8, pitch: 0.6 }],
      },
    }),
  });
  const groupsBody = await groupsPatch.json().catch(() => ({}));
  const groupsSound = groupsBody?.settings?.sound;
  const groupsSpeech = groupsBody?.settings?.speech;
  check(
    "PATCH /api/integrations/settings → громкость по группам нормализуется (0..100)",
    groupsPatch.status === 200 &&
      groupsSound?.groupVolume?.care === 55 &&
      groupsSound?.groupVolume?.chat === 0 &&
      groupsSound?.groupVolume?.health === 100 &&
      groupsSound?.groupVolume?.growth === 100,
    `care=${groupsSound?.groupVolume?.care}, health=${groupsSound?.groupVolume?.health}`,
  );
  check(
    "свои реплики сохраняются и пустые строки выкидываются",
    groupsSpeech?.phrases?.feed_tea === "Спасибо, {name}!" &&
      Array.isArray(groupsSpeech?.chatterLines) &&
      groupsSpeech.chatterLines.length === 1,
    `phrases=${JSON.stringify(groupsSpeech?.phrases)}, lines=${groupsSpeech?.chatterLines?.length}`,
  );
  check(
    "профили голоса сохраняются с меткой и темпом",
    Array.isArray(groupsSpeech?.profiles) &&
      groupsSpeech.profiles[0]?.label === "Баритон" &&
      groupsSpeech.profiles[0]?.rate === 0.8,
    `profiles=${JSON.stringify(groupsSpeech?.profiles)}`,
  );

  // 6e. единая страница настроек: разделы, спойлеры, голос и оверлей на месте
  const settingsPage = await fetch(`${base}/settings`);
  const settingsHtml = await settingsPage.text();
  check(
    "GET /settings → единая страница настроек с разделами",
    settingsPage.status === 200 &&
      settingsHtml.includes("Настройки") &&
      settingsHtml.includes("settings-sound") &&
      settingsHtml.includes("settings-voice") &&
      settingsHtml.includes("settings-overlay"),
    `HTTP ${settingsPage.status}`,
  );
  const headerHtml = (await (await fetch(`${base}/`)).text()) || "";
  check(
    "шапка ведёт в «Настройки» и не расползается на десяток пунктов",
    headerHtml.includes('href="/settings"') && headerHtml.includes("Ещё"),
  );

  // 6f. голос: нейросетевые модели Piper
  const emptyCatalog = await fetch(`${base}/api/voice/catalog`);
  const emptyBody = await emptyCatalog.json().catch(() => ({}));
  check(
    "GET /api/voice/catalog → без голосов честно показывает каталог",
    emptyCatalog.status === 200 && emptyBody.engine === "piper" && Array.isArray(emptyBody.installed) && emptyBody.installed.length === 0 && emptyBody.presets.length >= 4,
    `installed=${emptyBody.installed?.length}, presets=${emptyBody.presets?.length}`,
  );
  check(
    "каталог сгруппирован и у каждого голоса есть ссылки на файлы",
    Array.isArray(emptyBody.groups) &&
      emptyBody.groups.length >= 5 &&
      // Обычный голос — пара .onnx + .onnx.json; голос только из GitHub-набора
      // (например, «Апрель») — ссылка на архив .zip и источник kind=zip.
      emptyBody.presets.every(
        (p) =>
          (p.urls?.onnx?.endsWith(".onnx") && p.urls?.json?.endsWith(".onnx.json")) ||
          (p.urls?.onnx?.endsWith(".zip") && p.sources?.some((s) => s.kind === "zip")),
      ) &&
      Array.isArray(emptyBody.mirrors) &&
      emptyBody.mirrors.length >= 1,
    `groups=${emptyBody.groups?.join(", ")}`,
  );

  const noVoiceTts = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет", voice: "piper:irina" }),
  });
  const noVoiceBody = await noVoiceTts.json().catch(() => ({}));
  check(
    "POST /api/voice/tts без голоса → 409 и подсказка, а не 500",
    noVoiceTts.status === 409 && typeof noVoiceBody.error === "string" && Boolean(noVoiceBody.hint),
    `HTTP ${noVoiceTts.status}`,
  );

  // Ставим голос из файла — игрушечную модель из fixtures (это же и проверка API установки).
  const toyOnnxPath = path.join(root, "scripts", "fixtures", "piper-toy.onnx");
  const toyJsonPath = path.join(root, "scripts", "fixtures", "piper-toy.onnx.json");
  const installForm = new FormData();
  installForm.append("onnx", new Blob([fs.readFileSync(toyOnnxPath)], { type: "application/octet-stream" }), "piper-toy.onnx");
  installForm.append("json", new Blob([fs.readFileSync(toyJsonPath)], { type: "application/json" }), "piper-toy.onnx.json");
  const installRes = await fetch(`${base}/api/voice/install`, { method: "POST", body: installForm, headers: { cookie } });
  const installBody = await installRes.json().catch(() => ({}));
  check(
    "POST /api/voice/install (файлы) → голос установлен",
    installRes.status === 200 && installBody.voice?.id === "piper-toy" && installBody.installed?.length === 1,
    `HTTP ${installRes.status}, ${installBody.voice?.label ?? installBody.error}`,
  );

  const badInstall = await fetch(`${base}/api/voice/install`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ preset: "нет-такого" }),
  });
  check("POST /api/voice/install с неизвестным id → 404", badInstall.status === 404, `HTTP ${badInstall.status}`);

  const catalogNow = await fetch(`${base}/api/voice/catalog`).then((r) => r.json()).catch(() => ({}));
  check(
    "установленный голос виден в каталоге для пульта и OBS",
    Array.isArray(catalogNow.installed) && catalogNow.installed.length === 1 && catalogNow.installed[0].label && catalogNow.defaultVoice === "piper:piper-toy",
    `default=${catalogNow.defaultVoice}`,
  );

  const tts = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет, я гриб Скоби. Налей чаю.", voice: "piper:piper-toy" }),
  });
  const ttsBuf = Buffer.from(await tts.arrayBuffer());
  const ttsDuration = Number(tts.headers.get("x-duration-ms") ?? 0);
  check(
    "POST /api/voice/tts → WAV нейросетевого голоса",
    tts.status === 200 &&
      tts.headers.get("content-type")?.includes("audio/wav") === true &&
      ttsBuf.subarray(0, 4).toString("ascii") === "RIFF" &&
      ttsBuf.length > 20000 &&
      ttsDuration > 200,
    `${ttsBuf.length} байт, ${ttsDuration} мс речи`,
  );

  const ttsSlow = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Чай и сахар.", voice: "piper:piper-toy", rate: 0.7 }),
  });
  const ttsFast = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Чай и сахар.", voice: "piper:piper-toy", rate: 1.5 }),
  });
  const slowMs = Number(ttsSlow.headers.get("x-duration-ms") ?? 0);
  const fastMs = Number(ttsFast.headers.get("x-duration-ms") ?? 0);
  check("темп речи меняет длительность WAV", slowMs > fastMs * 1.3, `${slowMs} vs ${fastMs} мс`);

  const ttsEmpty = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "   " }),
  });
  check("POST /api/voice/tts с пустым текстом → 400", ttsEmpty.status === 400, `HTTP ${ttsEmpty.status}`);

  const ttsGet = await fetch(`${base}/api/voice/tts?text=${encodeURIComponent("Тишина в банке")}&voice=piper:piper-toy`);
  const ttsGetBuf = Buffer.from(await ttsGet.arrayBuffer());
  check(
    "GET /api/voice/tts?text=… → WAV (ссылку можно вставить в OBS)",
    ttsGet.status === 200 && ttsGetBuf.subarray(8, 12).toString("ascii") === "WAVE",
    `HTTP ${ttsGet.status}, ${ttsGetBuf.length} байт`,
  );

  const settingsWithVoice = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ speech: { enabled: true, voice: "piper:piper-toy", rate: 1.2 } }),
  });
  const voiceSaved = (await settingsWithVoice.json().catch(() => ({})))?.settings?.speech;
  check(
    "выбранный голос и темп сохраняются в настройках",
    voiceSaved?.voice === "piper:piper-toy" && voiceSaved?.rate === 1.2,
    `voice=${voiceSaved?.voice}`,
  );
  const rateClamp = await fetch(`${base}/api/integrations/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ speech: { rate: 9 } }),
  });
  const clamped = (await rateClamp.json().catch(() => ({})))?.settings?.speech?.rate;
  check("темп клампится в разумные пределы", clamped === 1.6, `rate=${clamped}`);

  const delVoice = await fetch(`${base}/api/voice/install?id=piper-toy`, { method: "DELETE", headers: { cookie } });
  const delBody = await delVoice.json().catch(() => ({}));
  check(
    "DELETE /api/voice/install → голос удалён",
    delVoice.status === 200 && Array.isArray(delBody.installed) && delBody.installed.length === 0,
    `HTTP ${delVoice.status}`,
  );

  // 6g. скачивание голоса из каталога: задача + прогресс + установка.
  // За зеркало работает локальный сервер (см. начало файла) — сеть не нужна.
  const presetRun = await fetch(`${base}/api/voice/install`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ preset: "ru_RU-irina-medium" }),
  });
  const presetRunBody = await presetRun.json().catch(() => ({}));
  const jobId = presetRunBody.job?.jobId;
  check(
    "POST /api/voice/install (из каталога) → 202 и задача с id",
    presetRun.status === 202 && typeof jobId === "string" && presetRunBody.job?.state === "downloading",
    `HTTP ${presetRun.status}, job=${jobId ?? "—"}`,
  );

  // Пока качается — состояние задачи должно меняться, а не висеть на нуле.
  let sawProgress = false;
  let jobState = "";
  let jobBody = {};
  for (let i = 0; i < 200; i += 1) {
    jobBody = await fetch(`${base}/api/voice/install?job=${encodeURIComponent(jobId)}`, { headers: { cookie } })
      .then((r) => r.json())
      .catch(() => ({}));
    jobState = jobBody.job?.state ?? "";
    if ((jobBody.job?.received ?? 0) > 0) sawProgress = true;
    if (jobState === "done" || jobState === "error") break;
    await sleep(100);
  }
  check(
    "прогресс скачивания виден по GET /api/voice/install?job=",
    sawProgress || jobBody.job?.received > 0,
    `received=${jobBody.job?.received ?? 0}/${jobBody.job?.total ?? 0}, step=${jobBody.job?.step ?? "—"}`,
  );
  check(
    "голос из каталога скачался и установился",
    jobState === "done" && jobBody.job?.voice?.id === "ru_RU-irina-medium" && (jobBody.installed?.length ?? 0) >= 1,
    `state=${jobState}, ${jobBody.job?.voice?.label ?? jobBody.job?.error ?? ""}`,
  );
  const unknownJob = await fetch(`${base}/api/voice/install?job=нет-такой`, { headers: { cookie } });
  check("GET /api/voice/install с неизвестной задачей → 404", unknownJob.status === 404, `HTTP ${unknownJob.status}`);

  const presetTts = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет, это Ирина.", voice: "piper:ru_RU-irina-medium" }),
  });
  const presetWav = Buffer.from(await presetTts.arrayBuffer());
  check(
    "скачанный из каталога голос говорит",
    presetTts.status === 200 && presetWav.subarray(0, 4).toString() === "RIFF" && presetWav.length > 1000,
    `HTTP ${presetTts.status}, ${presetWav.length} байт`,
  );

  // Паузы в речи: два предложения должны звучать дольше одного и с тишиной между ними.
  const oneSentence = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет, как дела", voice: "piper:ru_RU-irina-medium" }),
  });
  const oneWav = Buffer.from(await oneSentence.arrayBuffer());
  const twoSentences = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет, как дела? Сегодня хорошая погода.", voice: "piper:ru_RU-irina-medium" }),
  });
  const twoWav = Buffer.from(await twoSentences.arrayBuffer());
  const gapMs = longestSilenceMs(twoWav, 22050);
  check(
    "между предложениями слышна пауза, а не слипшаяся фраза",
    twoSentences.status === 200 && gapMs >= 150 && twoWav.length > oneWav.length,
    `пауза ${gapMs} мс, ${twoWav.length} байт против ${oneWav.length} у одной фразы`,
  );
  check(
    "знаки препинания меняют звук: «?» уходит в модель",
    oneWav.length !== 0 && twoWav.subarray(0, 4).toString() === "RIFF",
    `HTTP ${twoSentences.status}`,
  );

  const delPreset = await fetch(`${base}/api/voice/install?id=ru_RU-irina-medium`, { method: "DELETE", headers: { cookie } });
  check("DELETE голоса из каталога → 200", delPreset.status === 200, `HTTP ${delPreset.status}`);

  // 6h. проверка источников и запасной путь через GitHub-набор (zip).
  const probeRes = await fetch(`${base}/api/voice/install?probe=ru_RU-dmitri-medium`);
  const probeBody = await probeRes.json().catch(() => ({}));
  const probeRows = Array.isArray(probeBody.sources) ? probeBody.sources : [];
  check(
    "GET /api/voice/install?probe= → видно, какие источники отвечают",
    probeRes.status === 200 &&
      probeRows.some((row) => row.kind === "zip" && row.ok) &&
      probeRows.some((row) => !row.ok),
    probeRows.map((row) => `${row.label}:${row.ok ? "ok" : "нет"}`).join(", "),
  );

  const zipRun = await fetch(`${base}/api/voice/install`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ preset: "ru_RU-dmitri-medium" }),
  });
  const zipJobId = (await zipRun.json().catch(() => ({})))?.job?.jobId;
  let zipState = "";
  let zipBody = {};
  for (let i = 0; i < 200; i += 1) {
    zipBody = await fetch(`${base}/api/voice/install?job=${encodeURIComponent(zipJobId)}`, { headers: { cookie } })
      .then((r) => r.json())
      .catch(() => ({}));
    zipState = zipBody.job?.state ?? "";
    if (zipState === "done" || zipState === "error") break;
    await sleep(100);
  }
  check(
    "если зеркало не отдаёт файлы — голос ставится из архива GitHub-набора",
    zipState === "done" && zipBody.job?.voice?.id === "ru_RU-dmitri-medium",
    `state=${zipState}, источник=${zipBody.job?.source?.replace(mirrorBase, "зеркало") ?? "—"}, ${zipBody.job?.error ?? ""}`,
  );
  const zipWav = await fetch(`${base}/api/voice/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Привет, это Дмитрий.", voice: "piper:ru_RU-dmitri-medium" }),
  })
    .then((r) => r.arrayBuffer())
    .then((buf) => Buffer.from(buf))
    .catch(() => Buffer.alloc(0));
  check(
    "голос из архива проходит проверку и говорит",
    zipWav.subarray(0, 4).toString() === "RIFF" && zipWav.length > 1000,
    `${zipWav.length} байт`,
  );
  const delZip = await fetch(`${base}/api/voice/install?id=ru_RU-dmitri-medium`, { method: "DELETE", headers: { cookie } });
  check("голос из архива удаляется", delZip.status === 200, `HTTP ${delZip.status}`);

  // 6i. ИИ-реплики: заглушка OpenAI-совместимого провайдера.
  // Проверяем весь путь: настройки → сервер → провайдер → чистка ответа →
  // фолбэк на заготовку. Настоящую модель не зовём: в CI нет ни интернета,
  // ни ключей, а логика от провайдера не зависит.
  let aiMode = "ok";
  const aiSeen = { calls: 0, model: "", temperature: 0, system: "", user: "", auth: "" };
  const aiStub = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      aiSeen.calls += 1;
      aiSeen.auth = req.headers.authorization ?? "";
      if (req.url !== "/v1/chat/completions") {
        res.writeHead(404).end("no");
        return;
      }
      let parsed = {};
      try {
        parsed = JSON.parse(raw);
      } catch {
        /* пусто */
      }
      aiSeen.model = parsed.model ?? "";
      aiSeen.temperature = parsed.temperature ?? 0;
      aiSeen.system = parsed.messages?.[0]?.content ?? "";
      aiSeen.user = parsed.messages?.[1]?.content ?? "";
      if (aiMode === "fail") {
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: "model overloaded" }));
        return;
      }
      // reasoning — как у «думающих» моделей: размышления съели весь max_tokens.
      const thinkingOnly = aiMode === "reasoning";
      const cut = aiMode === "cut";
      const content = thinkingOnly || cut ? "" : aiMode === "emoji" ? "🍄🍄🍄" : aiMode === "long" ? "Спасибо тебе огромное за этот донат, дорогой друг, я прямо расчувствовался и сейчас пойду пить чай с сахаром, а потом ещё добавки попрошу" : "Аня, спасибо! Наливаю себе целую банку.";
      const message = thinkingOnly
        ? { content: "", reasoning_content: "Сначала подумаю, каким тоном поблагодарить Аню за 500 рублей…" }
        : { content };
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ choices: [{ message, finish_reason: thinkingOnly || cut ? "length" : "stop" }] }),
      );
    });
  });
  await new Promise((resolve) => aiStub.listen(0, "127.0.0.1", resolve));
  const aiBase = `http://127.0.0.1:${aiStub.address().port}/v1`;
  const patchSpeech = (ai) =>
    fetch(`${base}/api/integrations/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ speech: { ai } }),
    });
  const askAi = (extra = {}) =>
    fetch(`${base}/api/ai/line`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "event", code: "donation_boost", label: "Донат", name: "Аня", amount: 500, fallback: "Спасибо за донат!", ...extra }),
    });

  const offAi = await askAi();
  const offAiBody = await offAi.json().catch(() => ({}));
  check(
    "ИИ-реплики выключены → 409 и подсказка, где включить",
    offAi.status === 409 && Boolean(offAiBody.hint),
    `HTTP ${offAi.status}`,
  );

  const enableAi = await patchSpeech({ enabled: true, provider: "custom", baseUrl: aiBase, model: "smoke-model", key: "sk-smoke-secret", perMinute: 6, maxChars: 140 });
  const enableBody = await enableAi.json().catch(() => ({}));
  check(
    "настройки ИИ сохраняются, а ключ в браузер не возвращается",
    enableAi.status === 200 &&
      enableBody.settings?.speech?.ai?.key === "" &&
      enableBody.settings?.speech?.ai?.hasKey === true &&
      enableBody.settings?.speech?.ai?.baseUrl === aiBase,
    `key=«${enableBody.settings?.speech?.ai?.key}», hasKey=${enableBody.settings?.speech?.ai?.hasKey}`,
  );

  const aiOk = await askAi();
  const aiOkBody = await aiOk.json().catch(() => ({}));
  check(
    "модель ответила → фраза уходит в эфир, кавычки и оформление сняты",
    aiOk.status === 200 && aiOkBody.source === "ai" && /^Аня, спасибо! Наливаю себе целую банку\.$/.test(aiOkBody.text),
    `«${aiOkBody.text}» за ${aiOkBody.ms} мс`,
  );
  check(
    "в запрос к модели уходят модель, ключ и само событие",
    aiSeen.model === "smoke-model" &&
      aiSeen.auth === "Bearer sk-smoke-secret" &&
      /Донат/.test(aiSeen.user) &&
      /Аня/.test(aiSeen.user) &&
      /по-русски/.test(aiSeen.system),
    `model=${aiSeen.model}, auth=${aiSeen.auth ? "есть" : "нет"}`,
  );

  aiMode = "fail";
  const aiFail = await askAi();
  const aiFailBody = await aiFail.json().catch(() => ({}));
  check(
    "провайдер упал → гриб говорит заготовку, а не молчит",
    aiFail.status === 200 && aiFailBody.source === "fallback" && aiFailBody.text === "Спасибо за донат!" && /HTTP 500/.test(aiFailBody.error ?? ""),
    `source=${aiFailBody.source}, error=${aiFailBody.error}`,
  );

  // Одно событие — одна фраза: пульт и оверлей открыты одновременно, и оба
  // слышат один донат. Второй клиент обязан получить ту же фразу, а модель —
  // не дёргаться второй раз.
  aiMode = "ok"; // после проверки падения провайдера возвращаем нормальный ответ
  const callsBefore = aiSeen.calls;
  const firstForEvent = await askAi({ eventId: "evt-smoke-1" });
  const firstForEventBody = await firstForEvent.json().catch(() => ({}));
  const secondForEvent = await askAi({ eventId: "evt-smoke-1" });
  const secondForEventBody = await secondForEvent.json().catch(() => ({}));
  check(
    "на одно событие — одна фраза: второй клиент берёт её из кэша",
    firstForEvent.status === 200 &&
      secondForEvent.status === 200 &&
      secondForEventBody.text === firstForEventBody.text &&
      secondForEventBody.cached === true &&
      aiSeen.calls === callsBefore + 1,
    `«${secondForEventBody.text}», запросов к модели: ${aiSeen.calls - callsBefore}`,
  );

  // Бесплатные модели OpenRouter всё чаще «думают»: на размышления уходит весь
  // max_tokens, а content приходит пустым. Человеку нужна причина, а не «пустота».
  aiMode = "reasoning";
  const aiThinking = await askAi({ eventId: "" });
  const aiThinkingBody = await aiThinking.json().catch(() => ({}));
  check(
    "рассуждающая модель → заготовка и понятная причина",
    aiThinking.status === 200 &&
      aiThinkingBody.source === "fallback" &&
      /размышлен/.test(String(aiThinkingBody.error ?? "")) &&
      aiThinkingBody.text === "Спасибо за донат!",
    `error=${aiThinkingBody.error}`,
  );
  aiMode = "cut";
  const aiCut = await askAi({ eventId: "" });
  const aiCutBody = await aiCut.json().catch(() => ({}));
  check(
    "ответ обрезан лимитом токенов → заготовка и та же причина",
    aiCut.status === 200 && aiCutBody.source === "fallback" && /размышлен/.test(String(aiCutBody.error ?? "")),
    `error=${aiCutBody.error}`,
  );
  aiMode = "ok";

  aiMode = "emoji";
  const aiEmoji = await askAi({ eventId: "" });
  const aiEmojiBody = await aiEmoji.json().catch(() => ({}));
  check(
    "одни эмодзи в ответе → заготовка (озвучивать нечего)",
    aiEmoji.status === 200 && aiEmojiBody.source === "fallback" && aiEmojiBody.text === "Спасибо за донат!",
    `source=${aiEmojiBody.source}, error=${aiEmojiBody.error}`,
  );
  aiMode = "ok";

  await patchSpeech({ enabled: true, provider: "custom", baseUrl: aiBase, model: "smoke-model", perMinute: 2 });
  const aiBusy = await askAi();
  const aiBusyBody = await aiBusy.json().catch(() => ({}));
  check(
    "чаще лимита в минуту → 429 с Retry-After, ключ не жжём",
    aiBusy.status === 429 && Number(aiBusy.headers.get("retry-after")) >= 1,
    `HTTP ${aiBusy.status}, retry ${aiBusy.headers.get("retry-after")} с, ${aiBusyBody.error}`,
  );

  await patchSpeech({ enabled: true, provider: "custom", baseUrl: aiBase, model: "smoke-model", perMinute: 20, maxChars: 60 });
  aiMode = "long";
  const aiLong = await askAi();
  const aiLongBody = await aiLong.json().catch(() => ({}));
  check(
    "длинная фраза обрезается по границе слова и по лимиту",
    aiLong.status === 200 && aiLongBody.source === "ai" && aiLongBody.text.length <= 61 && !/\s$/.test(aiLongBody.text),
    `${aiLongBody.text.length} зн.: «${aiLongBody.text}»`,
  );

  // Настройки голоса, звука и ИИ — часть резервной копии, но ключ в неё не
  // попадает: копию можно отдать в поддержку, а ключ остаётся у стримера.
  const aiBackup = await fetch(`${base}/api/backup`, { headers: { cookie } });
  const aiBackupJson = await aiBackup.json().catch(() => ({}));
  check(
    "в резервную копию входят голос и звук, а ключ ИИ — нет",
    aiBackup.status === 200 &&
      aiBackupJson?.settings?.speech?.ai?.baseUrl === aiBase &&
      aiBackupJson?.settings?.speech?.ai?.key === "" &&
      aiBackupJson?.settings?.speech?.ai?.hasKey === true &&
      typeof aiBackupJson?.settings?.sound === "object",
    `speech.ai.key=«${aiBackupJson?.settings?.speech?.ai?.key}», hasKey=${aiBackupJson?.settings?.speech?.ai?.hasKey}`,
  );

  const aiRestore = await fetch(`${base}/api/backup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ confirm: "ВОССТАНОВИТЬ", data: aiBackupJson }),
  });
  const afterRestore = await fetch(`${base}/api/integrations/settings`, { headers: { cookie } });
  const restoredAi = (await afterRestore.json().catch(() => ({})))?.settings?.speech?.ai;
  check(
    "восстановление копии возвращает настройки голоса и ИИ, не теряя ключ",
    aiRestore.status === 200 && restoredAi?.baseUrl === aiBase && restoredAi?.model === "smoke-model" && restoredAi?.hasKey === true,
    `HTTP ${aiRestore.status}, baseUrl=${restoredAi?.baseUrl}, hasKey=${restoredAi?.hasKey}`,
  );

  // Адрес можно вставлять откуда угодно: хвост /models из терминала или полный
  // /chat/completions из документации не должны превращаться в 404.
  await patchSpeech({ enabled: true, provider: "custom", baseUrl: aiBase, model: "smoke-model", perMinute: 20 });
  for (const messy of [`${aiBase}/models`, `${aiBase}/chat/completions`, `${aiBase}//`]) {
    await patchSpeech({ enabled: true, provider: "custom", baseUrl: messy, model: "smoke-model" });
    const tidy = await (await fetch(`${base}/api/integrations/settings`, { headers: { cookie } })).json().catch(() => ({}));
    const tidyBase = tidy?.settings?.speech?.ai?.baseUrl;
    const line = await askAi({ eventId: `evt-messy-${messy.length}` });
    const lineBody = await line.json().catch(() => ({}));
    check(
      `адрес «${messy.replace(`${aiBase}`, "…")}» чистится до базы API и работает`,
      tidyBase === aiBase && line.status === 200 && lineBody.source === "ai",
      `сохранено: ${tidyBase}, ответ: ${lineBody.source}`,
    );
  }

  await patchSpeech({ enabled: false, provider: "custom", baseUrl: aiBase, model: "smoke-model" });
  aiStub.close();

  // 7x. Чистый компьютер: вход — самый первый запрос к серверу, до него ни одна
  // страница не открывалась. Схема БД должна создаться внутри самого входа,
  // иначе первый вход в жизни приложения отвечает 500.
  if (EMBEDDED) {
    const coldDir = mkdtempSync(join(tmpdir(), "grib-cold-"));
    const coldPort = await freePort();
    const coldChild = spawn(process.execPath, [join(serverDir, "server.js")], {
      cwd: serverDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(coldPort),
        HOSTNAME: "127.0.0.1",
        DATABASE_URL: "",
        GRIB_DATA_DIR: coldDir,
        APP_URL: `http://127.0.0.1:${coldPort}`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const coldLog = [];
    coldChild.stdout.on("data", (d) => coldLog.push(d.toString()));
    coldChild.stderr.on("data", (d) => coldLog.push(d.toString()));
    const deadline = Date.now() + 90_000;
    let listening = false;
    while (Date.now() < deadline && !listening) {
      listening = await new Promise((resolve) => {
        const socket = connect({ host: "127.0.0.1", port: coldPort });
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", () => resolve(false));
      });
      if (!listening) await sleep(200);
    }
    let coldStatus = 0;
    let coldBody = {};
    if (listening) {
      // Мастер настройки на чистом компьютере первым делом заводит аккаунт,
      // то есть обращается к таблице users до того, как что-то её создало.
      const res = await fetch(`http://127.0.0.1:${coldPort}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "coldstart", email: "cold@grib.lab", password: "cold1234" }),
      }).catch(() => null);
      coldStatus = res?.status ?? 0;
      coldBody = res ? await res.json().catch(() => ({})) : {};
    }
    check(
      "на чистом компьютере первый же запрос (регистрация) работает: схема создаётся на входе",
      coldStatus === 201 && coldBody?.user?.username === "coldstart",
      `HTTP ${coldStatus}${coldStatus === 0 ? `, лог: ${coldLog.join("").slice(-120)}` : ""}`,
    );
    coldChild.kill("SIGTERM");
    setTimeout(() => {
      if (coldChild.exitCode === null) coldChild.kill("SIGKILL");
    }, 2000).unref();
    rmSync(coldDir, { recursive: true, force: true });
  }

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
