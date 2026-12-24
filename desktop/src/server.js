// server.js — local HTTP server for the desktop app.
// Serves the JSON API used by the control panel and the OBS overlay pages
// (http://127.0.0.1:8765). Works standalone: `node src/server.js`.
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { Store } = require("./store");
const { applyInfluence, tickAndPersist } = require("./influence");
const { TwitchBot } = require("./twitch-bot");
const da = require("./donationalerts");

const ROOT = path.join(__dirname, "..");
const OVERLAY_DIR = path.join(ROOT, "overlay");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(body);
}

function sendText(res, status, text, contentType) {
  res.writeHead(status, { "Content-Type": contentType || "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function serveFile(res, filePath) {
  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(data);
  } catch {
    sendText(res, 404, "File not found");
  }
}

function clampNum(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function createServer({ port, dataFile } = {}) {
  const store = new Store(dataFile);
  const bot = new TwitchBot({ store, applyInfluence });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
      const pathname = url.pathname;
      const method = req.method || "GET";

      if (method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        res.end();
        return;
      }

      // ---- health / landing ------------------------------------------------
      if (pathname === "/health") {
        sendJson(res, 200, { status: "ok", app: "gribtv-desktop", version: require("../package.json").version || "1.0.0", time: new Date().toISOString() });
        return;
      }
      // ---- control panel (the Electron window loads this) ------------------
      if ((pathname === "/app" || pathname === "/app/") && method === "GET") {
        serveFile(res, path.join(ROOT, "renderer", "index.html"));
        return;
      }

      // ---- DonationAlerts OAuth redirect target: shows the code to copy ----
      if (pathname === "/da-callback" && method === "GET") {
        const code = url.searchParams.get("code") || "";
        const error = url.searchParams.get("error") || "";
        sendText(
          res,
          200,
          `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>DonationAlerts</title>
           <style>body{font-family:system-ui,sans-serif;background:#fcf8f0;color:#3a1e0d;display:grid;place-items:center;min-height:100vh;margin:0}
           .c{max-width:520px;padding:28px;border-radius:20px;background:#fff;box-shadow:0 10px 34px -16px rgba(58,30,13,.3)}
           code{display:block;word-break:break-all;background:#241206;color:#f1e3c6;padding:12px;border-radius:12px;margin:12px 0;user-select:all}</style></head>
           <body><div class="c">${
             code
               ? `<h2>Авторизация пройдена</h2><p>Скопируйте код и вставьте его в поле «Код из callback» в приложении ГРИБ.TV:</p><code>${code.replace(/[<>&"]/g, "")}</code>`
               : `<h2>Не удалось авторизоваться</h2><p>${error ? "DonationAlerts вернул ошибку: " + error.replace(/[<>&"]/g, "") : "Код не получен. Повторите попытку из приложения."}</p>`
           }</div></body></html>`,
          "text/html; charset=utf-8",
        );
        return;
      }

      if (pathname === "/" && method === "GET") {
        sendText(
          res,
          200,
          `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>ГРИБ.TV — локальный сервер</title>
           <style>body{font-family:system-ui,sans-serif;background:#241206;color:#f8f0df;display:grid;place-items:center;min-height:100vh;margin:0}
           a{display:block;background:#c9852f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;margin:8px 0;font-weight:700}</style></head>
           <body><div><h1>🍄 ГРИБ.TV — локальный сервер</h1>
           <p>Управление — в окне приложения. Оверлеи для OBS:</p>
           <a href="/overlay">Полный оверлей</a><a href="/overlay/alert">Донат-алерт</a>
           <a href="/overlay/chat">Чат</a><a href="/overlay/widget">Виджет</a>
           <p>API: <code>/api/state</code> · <code>/api/actions</code></p></div></body></html>`,
          "text/html; charset=utf-8",
        );
        return;
      }

      // ---- overlays (static) ----------------------------------------------
      if (pathname === "/overlay" || pathname === "/overlay/") {
        serveFile(res, path.join(OVERLAY_DIR, "full.html"));
        return;
      }
      if (pathname === "/overlay/alert") { serveFile(res, path.join(OVERLAY_DIR, "alert.html")); return; }
      if (pathname === "/overlay/chat") { serveFile(res, path.join(OVERLAY_DIR, "chat.html")); return; }
      if (pathname === "/overlay/widget") { serveFile(res, path.join(OVERLAY_DIR, "widget.html")); return; }
      if (pathname.startsWith("/overlay/assets/")) {
        const rel = pathname.slice("/overlay/assets/".length);
        if (!rel.includes("..")) serveFile(res, path.join(OVERLAY_DIR, "assets", rel));
        else sendText(res, 403, "Forbidden");
        return;
      }

      // ---- state ------------------------------------------------------------
      if (pathname === "/api/state" && method === "GET") {
        const mushroom = store.getActiveMushroom();
        if (mushroom) tickAndPersist(store, mushroom);
        sendJson(res, 200, {
          mushroom: mushroom || null,
          mushrooms: store.listMushrooms(),
          events: mushroom ? store.listEvents(mushroom.id, 30) : [],
          effects: store.listEffects(),
          settings: store.getSettings(),
          twitch: bot.status(),
        });
        return;
      }

      // ---- actions ----------------------------------------------------------
      if (pathname === "/api/actions" && method === "POST") {
        const body = await readBody(req);
        const result = applyInfluence(store, {
          mushroomId: body.mushroomId || null,
          source: ["web", "twitch_chat", "donation_alerts", "twitch_pubsub", "system"].includes(body.source) ? body.source : "web",
          actorName: body.actorName || null,
          message: body.message || null,
          effectCode: body.effectCode || null,
          amount: body.amount === undefined || body.amount === null ? null : Number(body.amount),
          currency: body.currency || null,
          externalId: body.externalId || null,
        });
        sendJson(res, result.status, result.body);
        return;
      }

      // ---- mushrooms ---------------------------------------------------------
      if (pathname === "/api/mushrooms" && method === "GET") {
        sendJson(res, 200, { mushrooms: store.listMushrooms() });
        return;
      }
      if (pathname === "/api/mushrooms" && method === "POST") {
        const body = await readBody(req);
        if (!body.name || String(body.name).trim().length < 2) {
          sendJson(res, 400, { error: "Имя гриба должно быть не короче 2 символов." });
          return;
        }
        const created = store.createMushroom({
          ...body,
          volumeMl: clampNum(body.volumeMl, 100, 5000, 1200),
          sugarGrams: clampNum(body.sugarGrams, 0, 500, 90),
          ageDays: clampNum(body.ageDays, 0, 3650, 10),
          health: clampNum(body.health, 0, 100, 82),
          growth: clampNum(body.growth, 0, 100, 35),
          happiness: clampNum(body.happiness, 0, 100, 70),
          fermentation: clampNum(body.fermentation, 0, 100, 45),
        });
        sendJson(res, 201, { mushroom: created });
        return;
      }

      const mushroomMatch = pathname.match(/^\/api\/mushrooms\/([^/]+)$/);
      if (mushroomMatch) {
        const id = mushroomMatch[1];
        if (method === "GET") {
          const m = store.getMushroom(id);
          if (!m) { sendJson(res, 404, { error: "Гриб не найден." }); return; }
          tickAndPersist(store, m);
          sendJson(res, 200, { mushroom: m, events: store.listEvents(id, 40) });
          return;
        }
        if (method === "PATCH") {
          const body = await readBody(req);
          const updated = store.updateMushroom(id, body);
          if (!updated) { sendJson(res, 404, { error: "Гриб не найден." }); return; }
          sendJson(res, 200, { mushroom: updated });
          return;
        }
        if (method === "DELETE") {
          const ok = store.deleteMushroom(id);
          sendJson(res, ok ? 200 : 404, ok ? { ok: true, id } : { error: "Гриб не найден." });
          return;
        }
      }

      // ---- effects -----------------------------------------------------------
      if (pathname === "/api/effects" && method === "GET") {
        sendJson(res, 200, { effects: store.listEffects() });
        return;
      }
      if (pathname === "/api/effects" && method === "POST") {
        const body = await readBody(req);
        if (!/^[a-z0-9_]{3,40}$/.test(String(body.code || "").toLowerCase())) {
          sendJson(res, 400, { error: "Код: 3–40 символов латиницы, цифр или underscore." });
          return;
        }
        if (!body.label || String(body.label).trim().length < 2) {
          sendJson(res, 400, { error: "Название эффекта должно быть не короче 2 символов." });
          return;
        }
        const created = store.createEffect(body);
        if (!created) { sendJson(res, 409, { error: "Эффект с таким кодом уже существует." }); return; }
        sendJson(res, 201, { effect: created });
        return;
      }
      const effectMatch = pathname.match(/^\/api\/effects\/([^/]+)$/);
      if (effectMatch) {
        const id = effectMatch[1];
        if (method === "GET") {
          const e = store.getEffect(id);
          if (!e) { sendJson(res, 404, { error: "Эффект не найден." }); return; }
          sendJson(res, 200, { effect: e });
          return;
        }
        if (method === "PATCH") {
          const body = await readBody(req);
          const updated = store.updateEffect(id, body);
          if (!updated) { sendJson(res, 404, { error: "Эффект не найден." }); return; }
          sendJson(res, 200, { effect: updated });
          return;
        }
        if (method === "DELETE") {
          const ok = store.deleteEffect(id);
          sendJson(res, ok ? 200 : 404, ok ? { ok: true, id } : { error: "Эффект не найден." });
          return;
        }
      }

      // ---- events ------------------------------------------------------------
      if (pathname === "/api/events" && method === "GET") {
        sendJson(res, 200, { events: store.listEvents(url.searchParams.get("mushroom") || null, Number(url.searchParams.get("limit")) || 100) });
        return;
      }
      const eventMatch = pathname.match(/^\/api\/events\/([^/]+)$/);
      if (eventMatch && method === "DELETE") {
        const ok = store.deleteEvent(eventMatch[1]);
        sendJson(res, ok ? 200 : 404, ok ? { ok: true } : { error: "Событие не найдено." });
        return;
      }

      // ---- settings ----------------------------------------------------------
      if (pathname === "/api/settings" && method === "PATCH") {
        const body = await readBody(req);
        const settings = store.updateSettings({
          ...(body.twitchChannel !== undefined ? { twitchChannel: String(body.twitchChannel).replace(/^@/, "").slice(0, 40) } : {}),
          ...(body.twitchBotEnabled !== undefined ? { twitchBotEnabled: Boolean(body.twitchBotEnabled) } : {}),
          ...(body.daCurrency !== undefined ? { daCurrency: String(body.daCurrency).slice(0, 8) } : {}),
          ...(body.mutateThreshold !== undefined ? { mutateThreshold: clampNum(body.mutateThreshold, 1, 10000000, 1000) } : {}),
          ...(body.superFeedThreshold !== undefined ? { superFeedThreshold: clampNum(body.superFeedThreshold, 1, 10000000, 300) } : {}),
          ...(body.daAccessToken ? { daAccessToken: String(body.daAccessToken) } : {}),
          ...(body.daUserId ? { daUserId: String(body.daUserId) } : {}),
          ...(body.daClientId !== undefined ? { daClientId: String(body.daClientId) } : {}),
        });
        sendJson(res, 200, { ok: true, settings });
        return;
      }

      // ---- twitch bot ---------------------------------------------------------
      if (pathname === "/api/twitch/status" && method === "GET") {
        sendJson(res, 200, bot.status());
        return;
      }
      if (pathname === "/api/twitch/connect" && method === "POST") {
        const body = await readBody(req);
        const result = await bot.connect(body.channel);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }
      if (pathname === "/api/twitch/disconnect" && method === "POST") {
        sendJson(res, 200, bot.disconnect());
        return;
      }

      // ---- donationalerts ----------------------------------------------------
      if (pathname === "/api/donationalerts/authorize-url" && method === "GET") {
        const settings = store.getSettings();
        const clientId = url.searchParams.get("client_id") || settings.daClientId;
        const redirectUri = url.searchParams.get("redirect_uri") || "";
        if (!clientId || !redirectUri) {
          sendJson(res, 400, { error: "Нужны client_id и redirect_uri для OAuth." });
          return;
        }
        sendJson(res, 200, { url: da.authorizeUrl(clientId, redirectUri) });
        return;
      }
      if (pathname === "/api/donationalerts/exchange" && method === "POST") {
        const body = await readBody(req);
        try {
          const tokens = await da.exchangeCode({
            code: body.code,
            clientId: body.clientId,
            clientSecret: body.clientSecret,
            redirectUri: body.redirectUri,
          });
          let userId = null;
          try {
            const me = await da.fetchUser(tokens.access_token);
            userId = me ? String(me.id) : null;
          } catch { /* token stored; user fetch is best-effort */ }
          const settings = store.updateSettings({ daAccessToken: tokens.access_token, daUserId: userId });
          sendJson(res, 200, { ok: true, settings });
        } catch (err) {
          sendJson(res, 502, { ok: false, error: err instanceof Error ? err.message : "Ошибка обмена кода" });
        }
        return;
      }
      if (pathname === "/api/donationalerts/sync" && method === "POST") {
        const result = await da.syncDonations(store, applyInfluence, Number(url.searchParams.get("page")) || 1);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error("[gribtv-desktop]", err);
      sendJson(res, 500, { error: "Internal server error" });
    }
  });

  return { server, store, bot };
}

function startServer(options) {
  const { server } = createServer(options);
  const port = options && options.port ? options.port : Number(process.env.PORT || 8765);
  server.listen(port, "127.0.0.1", () => {
    console.log(`🍄 ГРИБ.TV local server: http://127.0.0.1:${port}`);
    console.log(`   Overlays: http://127.0.0.1:${port}/overlay`);
  });
  server.on("error", (err) => {
    if (err && err.code === "EADDRINUSE") {
      console.error(`Port ${port} is busy — is another GribTV instance running?`);
    } else {
      console.error("Server error:", err);
    }
  });
  return server;
}

if (require.main === module) {
  startServer({});
}

module.exports = { createServer, startServer };
