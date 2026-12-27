// ===========================================================================
// voice/net.ts — скачивание моделей голосов по сети.
//
// Зачем свой клиент, а не обычный `fetch`:
//   • у Hugging Face и его зеркал бывает заблокирован DNS (провайдер отдаёт
//     пустой адрес) — тогда `fetch` говорит просто «fetch failed», и человек
//     не понимает, что случилось. Здесь при ошибке системного DNS имя
//     дорешивается через публичные DNS-серверы;
//   • нужен честный прогресс в байтах и жёсткий таймаут на попытку;
//   • нужно уважать прокси (`GRIB_HTTP_PROXY` / `HTTPS_PROXY`) — в РФ это
//     частый способ дотянуться до заблокированного сайта;
//   • ошибка должна объяснять причину по-русски, а не «fetch failed».
// ===========================================================================

import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import dns from "node:dns";
import { URL } from "node:url";

/** Ошибка загрузки: короткий код + человеческая подсказка. */
export class NetFailure extends Error {
  code: string;
  hint: string;

  constructor(code: string, message: string, hint = "") {
    super(message);
    this.name = "NetFailure";
    this.code = code;
    this.hint = hint;
  }
}

const PUBLIC_DNS = ["1.1.1.1", "8.8.8.8", "77.88.8.8", "9.9.9.9"];

/** Резолвер на публичных DNS: обходит подмену ответов у провайдера. */
async function lookupPublic(host: string): Promise<string | null> {
  if (net.isIP(host)) return host;
  const system = await new Promise<string | null>((resolve) => {
    dns.lookup(host, { family: 4 }, (error, address) => resolve(error ? null : address));
  });
  if (system) return system;

  for (const server of PUBLIC_DNS) {
    const address = await new Promise<string | null>((resolve) => {
      const resolver = new dns.promises.Resolver({ timeout: 3000, tries: 1 });
      resolver.setServers([server]);
      resolver
        .resolve4(host)
        .then((list) => resolve(list[0] ?? null))
        .catch(() => resolve(null));
    });
    if (address) return address;
  }
  return null;
}

/** Прокси из окружения: `GRIB_HTTP_PROXY`, `HTTPS_PROXY`, `HTTP_PROXY`. */
export function proxyUrl(): string {
  const raw =
    process.env.GRIB_HTTP_PROXY || process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || "";
  const value = raw.trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) return "";
  return value;
}

/** Подсказка по коду системной ошибки — чтобы человек знал, что делать. */
function hintOf(code: string): string {
  switch (code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "Имя сайта не разрешается: похоже, провайдер блокирует DNS. Включите VPN или укажите прокси в настройках.";
    case "ECONNREFUSED":
      return "Сайт отклонил соединение — возможно, доступ закрыт провайдером.";
    case "ECONNRESET":
      return "Соединение оборвалось на середине — попробуйте ещё раз или другой источник.";
    case "ETIMEDOUT":
    case "TIMEOUT":
      return "Сайт не ответил вовремя — соединение блокируется или очень медленное.";
    case "CERT":
      return "Не удалось проверить сертификат сайта: вмешивается фильтрация трафика или прокси.";
    case "PROXY":
      return "Прокси не отвечает — проверьте адрес прокси в настройках.";
    default:
      return "";
  }
}

/** Короткое описание ошибки по-русски — то, что видит человек в интерфейсе. */
export function describeNetError(error: unknown): string {
  if (error instanceof NetFailure) {
    switch (error.code) {
      case "ENOTFOUND":
      case "EAI_AGAIN":
        return "домен не находится (блокировка DNS)";
      case "ECONNRESET":
        return "соединение оборвалось — доступ закрыт";
      case "ECONNREFUSED":
        return "соединение отклонено";
      case "ETIMEDOUT":
      case "TIMEOUT":
        return "не ответил вовремя";
      case "CERT":
      case "NET":
        return "не удалось установить защищённое соединение";
      case "PROXY":
        return "прокси не отвечает";
      case "HTML":
        return "страница вместо файла";
      case "EMPTY":
        return "пустой файл";
      case "TOO_BIG":
        return "файл больше ожидаемого";
      default:
        return error.message;
    }
  }
  if (error instanceof Error) return error.message;
  return "ошибка сети";
}

type HeaderMap = Record<string, string | string[] | undefined>;

type StreamResult = {
  status: number;
  headers: HeaderMap;
  stream: NodeJS.ReadableStream;
  finalUrl: string;
};

export type RequestOptions = {
  /** Сколько ждём ответа на запрос. */
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Сколько разрешено редиректов. */
  redirects?: number;
  signal?: AbortSignal;
};

function connectThroughProxy(proxy: URL, host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const isTls = proxy.protocol === "https:";
    const transport = isTls ? https : http;
    const auth =
      proxy.username || proxy.password
        ? `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}`
        : "";
    const req = transport.request({
      host: proxy.hostname,
      port: Number(proxy.port || (isTls ? 443 : 80)),
      method: "CONNECT",
      path: `${host}:${port}`,
      headers: { host: `${host}:${port}`, ...(auth ? { "proxy-authorization": auth } : {}) },
      timeout: timeoutMs,
    });
    req.once("connect", (res, socket) => {
      if (res.statusCode === 200) {
        resolve(socket);
        return;
      }
      socket.destroy();
      reject(new NetFailure("PROXY", `прокси ответил HTTP ${res.statusCode ?? "?"}`, hintOf("PROXY")));
    });
    req.once("timeout", () => {
      req.destroy();
      reject(new NetFailure("PROXY", "прокси не ответил вовремя", hintOf("PROXY")));
    });
    req.once("error", (error) => reject(new NetFailure("PROXY", error.message, hintOf("PROXY"))));
    req.end();
  });
}

/**
 * Открыть поток по адресу: системный DNS → публичный DNS, прокси, редиректы.
 * Возвращает ответ как есть — вызывающий сам решает, качать его или нет.
 */
export async function openStream(rawUrl: string, options: RequestOptions = {}): Promise<StreamResult> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const redirects = options.redirects ?? 5;
  const url = new URL(rawUrl);
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  const host = url.hostname;

  const address = await lookupPublic(host);
  if (!address) {
    throw new NetFailure("ENOTFOUND", `не удалось найти адрес ${host}`, hintOf("ENOTFOUND"));
  }

  const proxy = proxyUrl();
  let socket: net.Socket | undefined;
  if (proxy) {
    socket = await connectThroughProxy(new URL(proxy), host, port, Math.min(timeoutMs, 15_000));
  }

  const result = await new Promise<StreamResult>((resolve, reject) => {
    const isTls = url.protocol === "https:";
    const requestOptions: https.RequestOptions = {
      method: "GET",
      host: address,
      port,
      path: `${url.pathname}${url.search}`,
      headers: {
        host: url.host,
        "user-agent": "GribTV/1.22 (piper voice installer)",
        accept: "*/*",
        connection: "close",
        ...options.headers,
      },
      timeout: timeoutMs,
      ...(socket ? { createConnection: () => (isTls ? tls.connect({ socket, servername: host }) : socket!) } : {}),
      ...(isTls
        ? { servername: host }
        : {}),
    };

    const req = (isTls ? https : http).request(requestOptions);
    const onAbort = () => {
      req.destroy(new NetFailure("ABORT", "загрузка отменена"));
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    req.once("response", (res) => {
      resolve({ status: res.statusCode ?? 0, headers: res.headers as HeaderMap, stream: res, finalUrl: rawUrl });
    });
    req.once("timeout", () => {
      req.destroy(new NetFailure("TIMEOUT", `нет ответа от ${host} за ${Math.round(timeoutMs / 1000)} с`, hintOf("TIMEOUT")));
    });
    req.once("error", (error: NodeJS.ErrnoException) => {
      const code = String(error.code ?? "");
      if (error instanceof NetFailure) {
        reject(error);
        return;
      }
      const mapped = code === "ERR_TLS_CERT_ALTNAME_INVALID" || code.startsWith("ERR_TLS") ? "CERT" : code || "NET";
      reject(new NetFailure(mapped, error.message, hintOf(mapped)));
    });
    req.end();
  });

  // Редирект (Hugging Face и GitHub отдают файлы через CDN).
  if ([301, 302, 303, 307, 308].includes(result.status)) {
    (result.stream as http.IncomingMessage).resume();
    const location = String(result.headers.location ?? "");
    if (!location) throw new NetFailure("REDIRECT", "сервер отдал редирект без адреса");
    if (redirects <= 0) throw new NetFailure("REDIRECT", "слишком много редиректов");
    return openStream(new URL(location, rawUrl).toString(), { ...options, redirects: redirects - 1 });
  }

  return result;
}

function headerNumber(headers: HeaderMap, name: string): number {
  const raw = headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function headerString(headers: HeaderMap, name: string): string {
  const raw = headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value ?? "").toLowerCase();
}

export type DownloadResult = { bytes: number; contentType: string };

/**
 * Скачать файл на диск, сообщая прогресс. Бросает NetFailure с понятной
 * причиной — её видно в интерфейсе вместо «fetch failed».
 */
export async function downloadTo(
  url: string,
  dest: string,
  options: {
    limit: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onProgress?: (received: number, total: number) => void;
  },
): Promise<DownloadResult> {
  const res = await openStream(url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });

  if (res.status === 404) throw new NetFailure("NOT_FOUND", "на этом источнике нет такого файла (404)", "Похоже, зеркало устарело — попробуйте другой источник.");
  if (res.status === 401 || res.status === 403) {
    (res.stream as http.IncomingMessage).resume();
    throw new NetFailure("FORBIDDEN", `источник закрыл доступ (HTTP ${res.status})`, "Попробуйте другой источник или скачайте файл в браузере.");
  }
  if (res.status !== 200) {
    (res.stream as http.IncomingMessage).resume();
    throw new NetFailure("HTTP", `источник ответил HTTP ${res.status}`, "");
  }

  const contentType = headerString(res.headers, "content-type");
  if (contentType.includes("text/html")) {
    (res.stream as http.IncomingMessage).resume();
    throw new NetFailure("HTML", "по ссылке страница вместо файла модели", "Это зеркало-заглушка или страница блокировки — попробуйте другой источник.");
  }

  const total = headerNumber(res.headers, "content-length");
  if (total > options.limit) {
    (res.stream as http.IncomingMessage).resume();
    throw new NetFailure("TOO_BIG", "файл больше ожидаемого", "");
  }

  const handle = await fs.open(dest, "w");
  let received = 0;
  try {
    for await (const chunk of res.stream as AsyncIterable<Buffer>) {
      received += chunk.length;
      if (received > options.limit) throw new NetFailure("TOO_BIG", "файл больше ожидаемого", "");
      await handle.write(chunk);
      options.onProgress?.(received, total);
    }
  } finally {
    await handle.close();
  }

  if (received === 0) throw new NetFailure("EMPTY", "источник отдал пустой файл", "Попробуйте другой источник.");
  return { bytes: received, contentType };
}

/** Быстрая проверка источника: отвечает ли он и отдаёт ли файл. */
export type ProbeResult = { ok: boolean; ms: number; status: number; error?: string };

export async function probe(url: string, timeoutMs = 7000): Promise<ProbeResult> {
  const started = Date.now();
  try {
    const res = await openStream(url, {
      timeoutMs,
      headers: { range: "bytes=0-1023" },
    });
    (res.stream as http.IncomingMessage).resume();
    const kind = headerString(res.headers, "content-type");
    if (res.status >= 400) {
      return { ok: false, ms: Date.now() - started, status: res.status, error: `HTTP ${res.status}` };
    }
    if (kind.includes("text/html")) {
      return { ok: false, ms: Date.now() - started, status: res.status, error: "страница вместо файла" };
    }
    return { ok: true, ms: Date.now() - started, status: res.status };
  } catch (error) {
    return { ok: false, ms: Date.now() - started, status: 0, error: describeNetError(error) };
  }
}

/** Человеческое описание адреса источника для интерфейса. */
export function sourceLabel(base: string): string {
  try {
    const host = new URL(base).host.replace(/^www\./, "");
    if (host.includes("huggingface.co")) return "Hugging Face";
    if (host.includes("hf-mirror")) return "hf-mirror";
    if (host.includes("github")) return "GitHub";
    if (host.includes("ghproxy") || host.includes("gh-proxy")) return "прокси GitHub";
    if (host.startsWith("127.0.0.1") || host.startsWith("localhost")) return "локальное зеркало";
    return host;
  } catch {
    return base || "источник";
  }
}
