import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationTokens } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { PROVIDERS, defaultRedirectUri, getCredentials, providerAppView, type ProviderAppView } from "./apps";

// ===========================================================================
// integrations/twitch.ts — OAuth 2.0 for Twitch, simplified.
//
// Two connection modes, both from the UI:
//   1. «Приложение»: paste Client ID + Secret → «Подключить Twitch» → OAuth
//      redirect → refresh token stored in DB (auto-refreshed afterwards).
//   2. «Токен»: paste any OAuth access token with chat scopes — handy when the
//      streamer already has an app or just wants to try things quickly.
//
// The IRC relay upgrades to an authenticated connection when a token exists
// (real nickname, reliable join, no anonymous rate limits).
// ===========================================================================

const PROVIDER = "twitch";
const AUTHORIZE_URL = "https://id.twitch.tv/oauth2/authorize";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const VALIDATE_URL = "https://id.twitch.tv/oauth2/validate";

export const TWITCH_SCOPES = PROVIDERS.twitch.scopes;

type TwitchMeta = {
  login?: string;
  displayName?: string;
  userId?: string;
  mode?: "oauth" | "manual";
  scopes?: string[];
  clientId?: string;
};

export type TwitchTokenInfo = {
  accessToken: string;
  userId: string | null;
  clientId: string | null;
  login: string | null;
  displayName: string | null;
  mode: "oauth" | "manual" | null;
  scopes: string[];
  expiresAt: string | null;
  hasRefresh: boolean;
};

export type TwitchStatus = {
  configured: boolean;
  connected: boolean;
  login: string | null;
  displayName: string | null;
  mode: "oauth" | "manual" | null;
  scopes: string[];
  expiresAt: string | null;
  expired: boolean;
  app: ProviderAppView;
  webhookUrlHint: string;
  manualHelp: string;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string[] | string;
  token_type?: string;
  status?: number;
  message?: string;
  error?: string;
  error_description?: string;
};

type ValidateResponse = {
  client_id?: string;
  login?: string;
  scopes?: string[];
  user_id?: string;
  expires_in?: number;
  message?: string;
};

function scopeList(scope: TokenResponse["scope"] | TwitchMeta["scopes"]): string[] {
  if (!scope) return [];
  return Array.isArray(scope) ? scope : String(scope).split(/[\s,]+/).filter(Boolean);
}

async function readTokenRow() {
  await ensureSchema();
  return (await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) })) ?? null;
}

async function writeTokenRow(patch: {
  accessToken: string;
  refreshToken?: string | null;
  scope?: string | null;
  expiresAt?: Date | null;
  meta?: TwitchMeta;
}): Promise<void> {
  await ensureSchema();
  const existing = await readTokenRow();
  const values = {
    accessToken: patch.accessToken,
    refreshToken: patch.refreshToken === undefined ? (existing?.refreshToken ?? null) : patch.refreshToken,
    scope: patch.scope ?? existing?.scope ?? null,
    expiresAt: patch.expiresAt === undefined ? (existing?.expiresAt ?? null) : patch.expiresAt,
    meta: { ...(existing?.meta ?? {}), ...(patch.meta ?? {}) },
    updatedAt: new Date(),
  };
  if (existing) {
    await db.update(integrationTokens).set(values).where(eq(integrationTokens.id, existing.id));
  } else {
    await db.insert(integrationTokens).values({ provider: PROVIDER, ...values });
  }
}

/** Check an access token against id.twitch.tv/oauth2/validate. */
export async function validateTwitchToken(token: string): Promise<{
  ok: boolean;
  error?: string;
  login?: string;
  userId?: string;
  scopes?: string[];
  expiresIn?: number;
  clientId?: string;
}> {
  try {
    const res = await fetch(VALIDATE_URL, {
      headers: { Authorization: `OAuth ${token}`, Accept: "application/json" },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as ValidateResponse;
    if (!res.ok) {
      return { ok: false, error: json.message ?? `Twitch отклонил токен (HTTP ${res.status})` };
    }
    return {
      ok: true,
      login: json.login,
      userId: json.user_id,
      scopes: json.scopes ?? [],
      expiresIn: json.expires_in,
      clientId: json.client_id,
    };
  } catch {
    // fetch throws a bare "fetch failed" when the machine is offline or a
    // proxy blocks id.twitch.tv — translate it into something actionable.
    return { ok: false, error: "Нет связи с Twitch (id.twitch.tv). Проверьте интернет или VPN и повторите." };
  }
}

/** Build the OAuth authorize URL from the credentials stored in the UI. */
export async function buildTwitchAuthorizeUrl(state: string, origin?: string): Promise<string | null> {
  const cfg = await getCredentials(PROVIDER, origin);
  if (!cfg.configured) return null;
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri || defaultRedirectUri(PROVIDER, origin),
    response_type: "code",
    scope: TWITCH_SCOPES.join(" "),
    state,
    force_verify: "true",
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function requestToken(body: URLSearchParams, redirectUri?: string): Promise<{ ok: boolean; error?: string; data?: TokenResponse }> {
  const cfg = await getCredentials(PROVIDER);
  body.set("client_id", cfg.clientId);
  // Public clients (Device Code Flow) have no secret at all.
  if (cfg.clientSecret) body.set("client_secret", cfg.clientSecret);
  if (redirectUri) body.set("redirect_uri", redirectUri);
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !json.access_token) {
      return {
        ok: false,
        error: json.message ?? json.error_description ?? json.error ?? `Twitch ответил HTTP ${res.status}`,
      };
    }
    return { ok: true, data: json };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Сеть недоступна" };
  }
}

export async function persistTwitchToken(
  data: TokenResponse,
  mode: "oauth" | "manual",
  extra?: TwitchMeta,
): Promise<{ ok: boolean; error?: string; login?: string | null }> {
  const accessToken = data.access_token as string;
  const check = await validateTwitchToken(accessToken);
  if (!check.ok) return { ok: false, error: check.error };

  const expiresAt =
    typeof data.expires_in === "number" && data.expires_in > 0
      ? new Date(Date.now() + data.expires_in * 1000)
      : check.expiresIn
        ? new Date(Date.now() + check.expiresIn * 1000)
        : null;

  await writeTokenRow({
    accessToken,
    refreshToken: data.refresh_token ?? null,
    scope: scopeList(data.scope).length ? scopeList(data.scope).join(" ") : (check.scopes ?? []).join(" "),
    expiresAt,
    meta: {
      mode,
      login: check.login,
      userId: check.userId,
      scopes: check.scopes ?? scopeList(data.scope),
      clientId: check.clientId,
      ...extra,
    },
  });
  return { ok: true, login: check.login ?? null };
}

/** Step 2 of the OAuth flow: exchange the code and persist the token. */
export async function exchangeTwitchCode(code: string, origin?: string): Promise<{ ok: boolean; error?: string; login?: string | null }> {
  const cfg = await getCredentials(PROVIDER, origin);
  if (!cfg.configured) return { ok: false, error: "Приложение Twitch не настроено: укажите Client ID и Client Secret." };
  const body = new URLSearchParams({ grant_type: "authorization_code", code });
  const result = await requestToken(body, cfg.redirectUri || defaultRedirectUri(PROVIDER, origin));
  if (!result.ok || !result.data) return { ok: false, error: result.error };
  const saved = await persistTwitchToken(result.data, "oauth");
  if (!saved.ok) return { ok: false, error: saved.error };
  const row = await readTokenRow();
  return { ok: true, login: ((row?.meta ?? {}) as TwitchMeta).login ?? null };
}

/** Paste-a-token flow: no app required, validated against Twitch. */
export async function connectTwitchWithToken(rawToken: string): Promise<{ ok: boolean; error?: string; login?: string | null }> {
  const token = String(rawToken ?? "").trim().replace(/^oauth:/i, "");
  if (token.length < 16) return { ok: false, error: "Токен выглядит слишком коротким — скопируйте его целиком." };

  const check = await validateTwitchToken(token);
  if (!check.ok) return { ok: false, error: check.error };

  // The relay only reads chat, so `chat:read` is enough. `chat:edit` is asked
  // for in the OAuth flow (future bot replies) but is not required from a
  // pasted token — read-only tokens from Twitch CLI work as well.
  const required = ["chat:read"];
  const missing = required.filter((s) => !(check.scopes ?? []).includes(s));
  if (missing.length) {
    return {
      ok: false,
      error: `В токене нет права ${missing.join(", ")}. Выпустите токен с правом chat:read (например, twitch token -u -s "chat:read chat:edit"), а для наград за баллы добавьте channel:manage:redemptions.`,
    };
  }

  const expiresAt = check.expiresIn ? new Date(Date.now() + check.expiresIn * 1000) : null;
  await writeTokenRow({
    accessToken: token,
    refreshToken: null,
    scope: (check.scopes ?? []).join(" "),
    expiresAt,
    meta: { mode: "manual", login: check.login, userId: check.userId, scopes: check.scopes, clientId: check.clientId },
  });
  return { ok: true, login: check.login ?? null };
}

/** Refresh with the stored refresh_token (Twitch rotates it on every call). */
export async function refreshTwitchToken(): Promise<{ ok: boolean; error?: string; token?: string }> {
  const row = await readTokenRow();
  if (!row?.refreshToken) return { ok: false, error: "Нет refresh-токена — подключите Twitch заново." };
  const cfg = await getCredentials(PROVIDER);
  if (!cfg.clientId) return { ok: false, error: "Приложение Twitch не настроено — укажите Client ID." };

  const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: row.refreshToken });
  const result = await requestToken(body);
  if (!result.ok || !result.data) return { ok: false, error: result.error };

  const accessToken = result.data.access_token as string;
  const check = await validateTwitchToken(accessToken);
  const meta: TwitchMeta = {
    ...(row.meta as TwitchMeta | null),
    login: check.login,
    userId: check.userId ?? (row.meta as TwitchMeta | null)?.userId,
    clientId: check.clientId ?? (row.meta as TwitchMeta | null)?.clientId,
    scopes: check.scopes,
    mode: "oauth",
  };
  const expiresAt =
    typeof result.data.expires_in === "number" ? new Date(Date.now() + result.data.expires_in * 1000) : null;

  await db
    .update(integrationTokens)
    .set({
      accessToken,
      refreshToken: result.data.refresh_token ?? row.refreshToken,
      scope: (check.scopes ?? scopeList(result.data.scope)).join(" "),
      expiresAt,
      meta,
      updatedAt: new Date(),
    })
    .where(eq(integrationTokens.id, row.id));

  return { ok: true, token: accessToken };
}

function rowToInfo(row: NonNullable<Awaited<ReturnType<typeof readTokenRow>>>): TwitchTokenInfo {
  const meta = (row.meta ?? {}) as TwitchMeta;
  return {
    accessToken: row.accessToken,
    userId: meta.userId ?? null,
    clientId: meta.clientId ?? null,
    login: meta.login ?? null,
    displayName: meta.displayName ?? meta.login ?? null,
    mode: meta.mode ?? "oauth",
    scopes: meta.scopes ?? (row.scope ? row.scope.split(" ") : []),
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    hasRefresh: Boolean(row.refreshToken),
  };
}

/**
 * Token for the IRC relay. Refreshes transparently when it is about to expire,
 * so a long stream never loses chat because of a 60-minute access token.
 */
export async function getTwitchAccessToken(): Promise<TwitchTokenInfo | null> {
  let row = await readTokenRow();
  if (!row?.accessToken) return null;

  const expiresAt = row.expiresAt ? new Date(row.expiresAt).getTime() : null;
  const soon = expiresAt !== null && expiresAt - Date.now() < 5 * 60 * 1000;

  if (soon && row.refreshToken) {
    const refreshed = await refreshTwitchToken();
    if (refreshed.ok) row = await readTokenRow();
    else if (expiresAt !== null && expiresAt <= Date.now()) return null;
  }
  if (!row?.accessToken) return null;

  const info = rowToInfo(row);
  if (!info.expiresAt || new Date(info.expiresAt).getTime() > Date.now()) return info;

  // Expired manual token: ask the streamer to reconnect instead of using it.
  if (!info.hasRefresh) return null;
  const refreshed = await refreshTwitchToken();
  if (!refreshed.ok) return null;
  const fresh = await readTokenRow();
  return fresh ? rowToInfo(fresh) : null;
}

export async function twitchStatus(origin?: string): Promise<TwitchStatus> {
  const app = await providerAppView(PROVIDER, origin);
  const row = await readTokenRow();
  const info = row ? rowToInfo(row) : null;
  const expired = info?.expiresAt ? new Date(info.expiresAt).getTime() <= Date.now() : false;
  return {
    configured: app.configured,
    connected: Boolean(info) && !expired,
    login: info?.login ?? null,
    displayName: info?.displayName ?? null,
    mode: info?.mode ?? null,
    scopes: info?.scopes ?? [],
    expiresAt: info?.expiresAt ?? null,
    expired,
    app,
    webhookUrlHint: "/api/integrations/twitch/event",
    manualHelp:
      "Можно без своего приложения: вставьте OAuth-токен с правом chat:read (например, из Twitch CLI: twitch token -u -s \"chat:read chat:edit\"). Приложение только читает чат, поэтому chat:edit не обязательно.",
  };
}

export async function disconnectTwitch(): Promise<void> {
  await ensureSchema();
  await db.delete(integrationTokens).where(eq(integrationTokens.provider, PROVIDER));
}

// ===========================================================================
// EventSub: проверка подписи колбэка.
//
// Twitch подписывает каждый вебхук секретом подписки:
//   Twitch-Eventsub-Message-Signature = "sha256=" + HMAC(secret, id + timestamp + тело)
// Без проверки кто угодно, кто дотянется до приложения, мог прислать «выкуп
// награды» и подвинуть гриба. Секрет берём из окружения TWITCH_EVENTSUB_SECRET:
// локальному приложению он не нужен (Twitch до localhost не достучится), а для
// деплоя с публичным адресом — обязателен.
// ===========================================================================

export function eventSubSecret(): string {
  return (process.env.TWITCH_EVENTSUB_SECRET ?? "").trim();
}

export type EventSubVerdict =
  | { ok: true; signed: boolean }
  | { ok: false; status: 403; error: string };

/** Проверка подписи и свежести сообщения EventSub. Секрета нет — пропускаем. */
export function verifyEventSub(headers: Headers, rawBody: string): EventSubVerdict {
  const secret = eventSubSecret();
  const signature = headers.get("twitch-eventsub-message-signature") ?? "";
  const messageId = headers.get("twitch-eventsub-message-id") ?? "";
  const timestamp = headers.get("twitch-eventsub-message-timestamp") ?? "";

  if (!secret) {
    // Не отказываем: иначе сломаются уже настроенные подписки без секрета.
    // Но не советуем так жить на публичном адресе.
    return { ok: true, signed: false };
  }

  if (!signature || !messageId || !timestamp) {
    return {
      ok: false,
      status: 403,
      error: "Нет подписи EventSub. Проверьте, что подписка создана с тем же секретом, что в TWITCH_EVENTSUB_SECRET.",
    };
  }

  // Защита от повторов: Twitch шлёт свежие timestamp, старое сообщение — чужое.
  const sentAt = Date.parse(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > 10 * 60_000) {
    return { ok: false, status: 403, error: "Сообщение EventSub просрочено (больше 10 минут) — повторы не принимаем." };
  }

  const expected =
    "sha256=" +
    createHmac("sha256", secret).update(`${messageId}${timestamp}${rawBody}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  const valid = a.length === b.length && timingSafeEqual(a, b);
  return valid ? { ok: true, signed: true } : { ok: false, status: 403, error: "Подпись EventSub не сошлась." };
}
