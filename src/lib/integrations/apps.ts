import { eq } from "drizzle-orm";
import { db } from "@/db";
import { providerApps, type ProviderAppRow } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";

// ===========================================================================
// integrations/apps.ts — OAuth application credentials (Client ID / Secret)
// entered right in the interface.
//
// Before: a streamer had to edit .env (TWITCH_CLIENT_ID, DONATIONALERTS_CLIENT_SECRET…)
// and rebuild the app. Now they create an application in the provider console,
// paste two values into /integrations (or the setup wizard) and press Connect.
// Environment variables still work as a fallback for server deployments and CI.
// ===========================================================================

export type ProviderId = "twitch" | "donationalerts";

export type ProviderMeta = {
  id: ProviderId;
  label: string;
  short: string;
  consoleUrl: string;
  consoleLabel: string;
  callbackPath: string;
  docsSlug: string;
  envClientId: string;
  envClientSecret: string;
  envRedirect: string;
  scopes: string[];
  hints: string[];
};

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  twitch: {
    id: "twitch",
    label: "Twitch",
    short: "twitch",
    consoleUrl: "https://dev.twitch.tv/console/apps",
    consoleLabel: "dev.twitch.tv/console/apps",
    callbackPath: "/api/integrations/twitch/oauth/callback",
    docsSlug: "twitch",
    envClientId: "TWITCH_CLIENT_ID",
    envClientSecret: "TWITCH_CLIENT_SECRET",
    envRedirect: "TWITCH_REDIRECT_URI",
    // IRC-релею достаточно первых двух прав; третье нужно только для
    // автосоздания наград за баллы канала (Channel Points).
    scopes: ["chat:read", "chat:edit", "channel:manage:redemptions"],
    hints: [
      "Откройте консоль разработчика и нажмите «Register Your Application».",
      "OAuth Redirect URL — адрес ниже. Twitch принимает только HTTPS, а для локального ПК — строго http://localhost (адрес 127.0.0.1 консоль отклоняет).",
      "Category — любая (Application Integration / Chat Bot), тип клиента — «Конфиденциально». Нажмите «Добавить», затем «Создать».",
      "Скопируйте Client ID и New Secret сюда. Альтернатива без redirect — кнопка «Вставить токен» в карточке чата.",
    ],
  },
  donationalerts: {
    id: "donationalerts",
    label: "DonationAlerts",
    short: "donationalerts",
    consoleUrl: "https://www.donationalerts.com/application/clients",
    consoleLabel: "donationalerts.com/application/clients",
    callbackPath: "/api/integrations/donationalerts/oauth/callback",
    docsSlug: "donationalerts",
    envClientId: "DONATIONALERTS_CLIENT_ID",
    envClientSecret: "DONATIONALERTS_CLIENT_SECRET",
    envRedirect: "DONATIONALERTS_REDIRECT_URI",
    scopes: ["oauth-user-show", "oauth-donation-index", "oauth-donation-subscribe"],
    hints: [
      "Откройте кабинет приложений DonationAlerts и создайте клиент.",
      "Redirect URI — адрес ниже (тот же, что в кабинете).",
      "Скопируйте Client ID и Client Secret в поля слева.",
    ],
  },
};

export function isProviderId(value: unknown): value is ProviderId {
  return value === "twitch" || value === "donationalerts";
}

// Twitch (and some other providers) reject loopback redirects on 127.0.0.1:
// the console only allows HTTPS or exactly `http://localhost`. The desktop app
// therefore talks to the same server as `localhost`, and any origin we build or
// display goes through this normalizer so the registered URI always matches.
const LOOPBACK = /^(https?:\/\/)(127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?=[:/]|$)/i;

export function normalizeOrigin(value: string): string {
  return String(value ?? "").trim().replace(LOOPBACK, (_m, proto: string) => `${proto}localhost`);
}

/** Absolute origin of the current request (proxy-aware). */
export function requestOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto =
    h.get("x-forwarded-proto") ??
    (host && (host.startsWith("localhost") || host.startsWith("127.") || host.startsWith("[::1]")) ? "http" : "https");
  if (host) return normalizeOrigin(`${proto}://${host}`);
  return normalizeOrigin(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Public origin used for redirects when no request is at hand. */
export function appOrigin(origin?: string): string {
  return normalizeOrigin(origin ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function defaultRedirectUri(provider: ProviderId, origin?: string): string {
  return `${appOrigin(origin)}${PROVIDERS[provider].callbackPath}`;
}

export type Credentials = {
  provider: ProviderId;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
  source: "db" | "env" | "mixed" | "none";
  savedAt: string | null;
};

async function readRow(provider: ProviderId): Promise<ProviderAppRow | null> {
  await ensureSchema();
  return (await db.query.providerApps.findFirst({ where: eq(providerApps.provider, provider) })) ?? null;
}

/**
 * Effective credentials: database values first, env variables as a fallback.
 * A missing secret can be mixed with an env secret, which keeps CI/deploy
 * setups working while the UI still shows what is configured where.
 */
export async function getCredentials(provider: ProviderId, origin?: string): Promise<Credentials> {
  const meta = PROVIDERS[provider];
  const row = await readRow(provider);
  const envId = (process.env[meta.envClientId] ?? "").trim();
  const envSecret = (process.env[meta.envClientSecret] ?? "").trim();
  const envRedirect = (process.env[meta.envRedirect] ?? "").trim();

  const dbId = (row?.clientId ?? "").trim();
  const dbSecret = (row?.clientSecret ?? "").trim();
  const dbRedirect = (row?.redirectUri ?? "").trim();

  const clientId = dbId || envId;
  const clientSecret = dbSecret || envSecret;
  const redirectUri = normalizeOrigin(dbRedirect || envRedirect || defaultRedirectUri(provider, origin));

  let source: Credentials["source"] = "none";
  if (dbId && dbSecret) source = "db";
  else if (!dbId && !dbSecret && (envId || envSecret)) source = "env";
  else if (clientId || clientSecret) source = dbId || dbSecret ? (envId || envSecret ? "mixed" : "db") : "env";

  return {
    provider,
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
    source,
    savedAt: row?.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function saveCredentials(
  provider: ProviderId,
  input: { clientId: string; clientSecret?: string | null; redirectUri?: string | null; origin?: string },
): Promise<Credentials> {
  await ensureSchema();
  const row = await readRow(provider);
  const clientId = String(input.clientId ?? "").trim().slice(0, 200);
  const incomingSecret = String(input.clientSecret ?? "").trim().slice(0, 300);
  const clientSecret = incomingSecret || (row?.clientSecret ?? "");
  const redirectUri = String(input.redirectUri ?? "").trim().slice(0, 400) || row?.redirectUri || defaultRedirectUri(provider, input.origin);

  if (row) {
    await db
      .update(providerApps)
      .set({ clientId, clientSecret, redirectUri, enabled: true, lastCheckedAt: new Date(), updatedAt: new Date() })
      .where(eq(providerApps.id, row.id));
  } else {
    await db.insert(providerApps).values({ provider, clientId, clientSecret, redirectUri });
  }

  return getCredentials(provider, input.origin);
}

export async function clearCredentials(provider: ProviderId): Promise<void> {
  await ensureSchema();
  await db.delete(providerApps).where(eq(providerApps.provider, provider));
}

/** Secret never leaves the server: the UI only sees a tail and a flag. */
export function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 4) return "••••";
  return `••••••${secret.slice(-3)}`;
}

export function maskClientId(id: string): string {
  if (!id) return "";
  if (id.length <= 8) return id;
  return `${id.slice(0, 5)}…${id.slice(-3)}`;
}

/** Serializable view for the settings UI / setup wizard. */
export type ProviderAppView = {
  provider: ProviderId;
  label: string;
  short: string;
  consoleUrl: string;
  consoleLabel: string;
  callbackPath: string;
  scopes: string[];
  hints: string[];
  configured: boolean;
  source: Credentials["source"];
  clientId: string;
  clientIdMasked: string;
  secretMasked: string;
  hasSecret: boolean;
  redirectUri: string;
  savedAt: string | null;
  envFallback: { clientId: string; hasSecret: boolean };
};

export async function providerAppView(provider: ProviderId, origin?: string): Promise<ProviderAppView> {
  const meta = PROVIDERS[provider];
  const creds = await getCredentials(provider, origin);
  const envId = (process.env[meta.envClientId] ?? "").trim();
  const envSecret = (process.env[meta.envClientSecret] ?? "").trim();
  return {
    provider,
    label: meta.label,
    short: meta.short,
    consoleUrl: meta.consoleUrl,
    consoleLabel: meta.consoleLabel,
    callbackPath: meta.callbackPath,
    scopes: meta.scopes,
    hints: meta.hints,
    configured: creds.configured,
    source: creds.source,
    clientId: creds.clientId,
    clientIdMasked: maskClientId(creds.clientId),
    secretMasked: maskSecret(creds.clientSecret),
    hasSecret: Boolean(creds.clientSecret),
    redirectUri: creds.redirectUri,
    savedAt: creds.savedAt,
    envFallback: { clientId: envId ? maskClientId(envId) : "", hasSecret: Boolean(envSecret) },
  };
}

export async function providerAppViews(origin?: string): Promise<ProviderAppView[]> {
  return Promise.all([providerAppView("twitch", origin), providerAppView("donationalerts", origin)]);
}
