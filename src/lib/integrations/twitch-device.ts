import { PROVIDERS, getCredentials } from "./apps";
import { persistTwitchToken, TWITCH_SCOPES } from "./twitch";

// ===========================================================================
// twitch-device.ts — Twitch Device Code Grant Flow.
//
// The streamer clicks «Подключить по коду», gets a short code and types it at
// twitch.tv/activate. No redirect URI, no localhost/https gymnastics: this is
// the flow Twitch designed for devices and desktop apps.
//
// Requirements on the Twitch side: any client type (Public or Confidential) — its
// Client ID is needed, the secret is not used here.
//
// The device_code never leaves the server: the browser only receives a session
// id it can poll, so a leaked page cannot steal the pending authorization.
// ===========================================================================

const DEVICE_URL = "https://id.twitch.tv/oauth2/device";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const SESSION_TTL_MS = 30 * 60 * 1000;

type DeviceStatus = "pending" | "connected" | "expired" | "denied" | "error";

type DeviceSession = {
  id: string;
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  createdAt: number;
  expiresAt: number;
  intervalMs: number;
  lastPollAt: number;
  status: DeviceStatus;
  error: string | null;
  login: string | null;
};

const globalForDevice = globalThis as typeof globalThis & {
  __gribTwitchDevice?: Map<string, DeviceSession>;
};

function store(): Map<string, DeviceSession> {
  if (!globalForDevice.__gribTwitchDevice) globalForDevice.__gribTwitchDevice = new Map();
  return globalForDevice.__gribTwitchDevice;
}

function prune() {
  const now = Date.now();
  for (const [id, session] of store()) {
    if (now - session.createdAt > SESSION_TTL_MS && session.status !== "connected") store().delete(id);
  }
}

export type DeviceStartResult =
  | { ok: true; id: string; userCode: string; verificationUri: string; expiresIn: number; interval: number }
  | { ok: false; error: string };

export type DevicePollResult = {
  status: DeviceStatus;
  login?: string | null;
  error?: string;
  interval?: number;
};

/** Ask Twitch for a device code. Uses only the Client ID of the saved app. */
export async function startTwitchDeviceFlow(): Promise<DeviceStartResult> {
  const cfg = await getCredentials("twitch");
  if (!cfg.clientId) {
    return {
      ok: false,
      error: "Сначала сохраните Client ID приложения Twitch в карточке выше. Secret для подключения по коду не нужен.",
    };
  }

  prune();

  const body = new URLSearchParams({
    client_id: cfg.clientId,
    scopes: TWITCH_SCOPES.join(" "),
  });

  let res: Response;
  try {
    res = await fetch(DEVICE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "Нет связи с Twitch (id.twitch.tv). Проверьте интернет или VPN и повторите." };
  }

  const json = (await res.json().catch(() => ({}))) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
    message?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.device_code || !json.user_code) {
    const raw = json.message ?? json.error_description ?? json.error ?? `HTTP ${res.status}`;
    const hint = /public|client type/i.test(raw)
      ? " Проверьте Client ID и права приложения в консоли Twitch. Если тип клиента «Confidential» — это допустимо для кода; секрет в этом потоке не нужен."
      : "";
    return { ok: false, error: `Twitch не выдал код: ${raw}.${hint}` };
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const expiresIn = Number(json.expires_in ?? 1800);
  const interval = Math.max(2, Number(json.interval ?? 5));
  const verificationUri =
    json.verification_uri ?? `https://www.twitch.tv/activate?public=true&device-code=${json.user_code}`;

  store().set(id, {
    id,
    deviceCode: json.device_code,
    userCode: json.user_code,
    verificationUri,
    createdAt: now,
    expiresAt: now + expiresIn * 1000,
    intervalMs: interval * 1000,
    lastPollAt: 0,
    status: "pending",
    error: null,
    login: null,
  });

  return { ok: true, id, userCode: json.user_code, verificationUri, expiresIn, interval };
}

/** One poll pass. Safe to call every second — Twitch's interval is respected. */
export async function pollTwitchDeviceFlow(id: string): Promise<DevicePollResult> {
  const session = store().get(id);
  if (!session) return { status: "expired", error: "Сессия истекла — начните подключение заново." };
  if (session.status === "connected") return { status: "connected", login: session.login };
  if (session.status === "denied" || session.status === "error") {
    return { status: session.status, error: session.error ?? undefined };
  }

  const now = Date.now();
  if (now > session.expiresAt) {
    session.status = "expired";
    return { status: "expired", error: "Код истёк. Нажмите «Подключить по коду» ещё раз." };
  }
  if (now - session.lastPollAt < session.intervalMs) {
    return { status: "pending", interval: Math.round(session.intervalMs / 1000) };
  }
  session.lastPollAt = now;

  const cfg = await getCredentials("twitch");
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    scopes: TWITCH_SCOPES.join(" "),
    device_code: session.deviceCode,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  });

  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      cache: "no-store",
    });
  } catch {
    return { status: "pending", error: "Нет связи с Twitch — повторяю…" };
  }

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string[] | string;
    message?: string;
    status?: number;
  };

  if (res.ok && json.access_token) {
    const saved = await persistTwitchToken(
      { access_token: json.access_token, refresh_token: json.refresh_token, expires_in: json.expires_in, scope: json.scope },
      "oauth",
    );
    if (!saved.ok) {
      session.status = "error";
      session.error = saved.error ?? "Twitch выдал токен, но проверка не прошла.";
      return { status: "error", error: session.error };
    }
    session.status = "connected";
    session.login = saved.login ?? null;

    // Switch the live relay from anonymous to authenticated right away.
    try {
      const { connectTwitchRelay, relayStatus } = await import("../twitch-relay");
      const relay = relayStatus();
      if (relay.channel && (relay.status === "connected" || relay.status === "connecting")) {
        await connectTwitchRelay(relay.channel);
      }
    } catch {
      /* relay will pick the token up on its next start */
    }

    return { status: "connected", login: session.login };
  }

  const message = String(json.message ?? "").toLowerCase();
  if (message.includes("authorization_pending")) {
    return { status: "pending", interval: Math.round(session.intervalMs / 1000) };
  }
  if (message.includes("slow_down")) {
    session.intervalMs += 5000;
    return { status: "pending", interval: Math.round(session.intervalMs / 1000) };
  }
  if (message.includes("expired") || message.includes("invalid device code")) {
    session.status = "expired";
    return { status: "expired", error: "Код истёк или уже использован — начните заново." };
  }
  if (message.includes("access_denied")) {
    session.status = "denied";
    session.error = "Доступ отклонён на Twitch. Нажмите «Подключить по коду» и разрешите доступ.";
    return { status: "denied", error: session.error };
  }

  session.status = "error";
  session.error = message || `Twitch ответил HTTP ${res.status}`;
  return { status: "error", error: session.error };
}

export const DEVICE_FLOW_HELP =
  "Подключение по коду не использует redirect URI: приложение показывает код, вы вводите его на twitch.tv/activate. Подходит приложение любого типа (Public или Confidential) — из ключей нужен только Client ID.";
