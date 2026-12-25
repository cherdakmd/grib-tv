import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationTokens } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { applyInfluence, getSettingsRow } from "./server";
import { PROVIDERS, defaultRedirectUri, getCredentials, providerAppView, type ProviderAppView } from "./integrations/apps";

// ===========================================================================
// donationalerts.ts — DonationAlerts without .env gymnastics.
//
//   * OAuth application credentials now live in the database (provider_apps)
//     and are entered on /integrations or in the setup wizard;
//   * the access token is refreshed automatically with refresh_token before
//     it expires — a long stream keeps pulling donations;
//   * polling /api/v1/alerts/donations feeds alerts into the game engine;
//   * webhook delivery stays available at /api/webhooks/donationalerts, and
//     the universal /api/webhooks/donations accepts any service (token-based).
// ===========================================================================

const AUTHORIZE_URL = "https://www.donationalerts.com/oauth/authorize";
const TOKEN_URL = "https://www.donationalerts.com/oauth/token";
const API_BASE = "https://www.donationalerts.com/api/v1";
const USER_URL = "https://www.donationalerts.com/api/v1/user";

const PROVIDER = "donationalerts";
export const DA_SCOPES = PROVIDERS.donationalerts.scopes;

type DaMeta = {
  userName?: string;
  userId?: string | number;
  mode?: "oauth";
};

export type DaConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
};

export async function daConfig(origin?: string): Promise<DaConfig> {
  const cfg = await getCredentials(PROVIDER, origin);
  return {
    clientId: cfg.clientId,
    clientSecret: cfg.clientSecret,
    redirectUri: cfg.redirectUri || defaultRedirectUri(PROVIDER, origin),
    configured: cfg.configured,
  };
}

export async function buildAuthorizeUrl(state: string, redirectUri: string): Promise<string> {
  const cfg = await daConfig();
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DA_SCOPES.join(" "),
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
  message?: string;
};

async function readTokenRow() {
  await ensureSchema();
  return (await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) })) ?? null;
}

async function saveToken(json: TokenResponse): Promise<void> {
  const expiresAt = json.expires_in ? new Date(Date.now() + json.expires_in * 1000) : null;
  const existing = await readTokenRow();
  if (existing) {
    await db
      .update(integrationTokens)
      .set({
        accessToken: json.access_token as string,
        refreshToken: json.refresh_token ?? existing.refreshToken,
        scope: json.scope ?? existing.scope ?? DA_SCOPES.join(" "),
        expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(integrationTokens.id, existing.id));
  } else {
    await db.insert(integrationTokens).values({
      provider: PROVIDER,
      accessToken: json.access_token as string,
      refreshToken: json.refresh_token ?? null,
      scope: json.scope ?? DA_SCOPES.join(" "),
      expiresAt,
      meta: { mode: "oauth" },
    });
  }
}

/** Fetch the DonationAlerts profile — shown as "подключено как …" in the UI. */
async function fetchDaUserName(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch(USER_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => ({}))) as { data?: { name?: string; id?: number }; name?: string; id?: number };
    const data = json.data ?? json;
    return data?.name ? String(data.name) : null;
  } catch {
    return null;
  }
}

export async function exchangeCode(code: string, redirectUri: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = await daConfig();
  if (!cfg.configured) return { ok: false, error: "DonationAlerts приложение не настроено (нет Client ID/Secret)." };

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    code,
  });

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !json.access_token) {
      return { ok: false, error: json.error_description ?? json.message ?? json.error ?? `DonationAlerts отклонил код (HTTP ${res.status})` };
    }
    await saveToken(json);

    const userName = await fetchDaUserName(json.access_token);
    if (userName) {
      const row = await readTokenRow();
      if (row) {
        await db
          .update(integrationTokens)
          .set({ meta: { ...(row.meta ?? {}), mode: "oauth", userName }, updatedAt: new Date() })
          .where(eq(integrationTokens.id, row.id));
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Сеть недоступна" };
  }
}

async function refreshDaToken(): Promise<{ ok: boolean; error?: string; token?: string }> {
  const row = await readTokenRow();
  if (!row?.refreshToken) return { ok: false, error: "Нет refresh-токена — подключите DonationAlerts заново." };
  const cfg = await daConfig();
  if (!cfg.configured) return { ok: false, error: "Нет Client ID/Secret приложения DonationAlerts." };

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: row.refreshToken,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        scope: DA_SCOPES.join(" "),
      }).toString(),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !json.access_token) {
      return { ok: false, error: json.error_description ?? json.message ?? `HTTP ${res.status}` };
    }
    await saveToken(json);
    return { ok: true, token: json.access_token };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Сеть недоступна" };
  }
}

/** Valid access token, refreshed when it is close to expiration. */
export async function getDaAccessToken(): Promise<{ token: string; rowId: string } | null> {
  let row = await readTokenRow();
  if (!row?.accessToken) return null;

  const expiresAt = row.expiresAt ? new Date(row.expiresAt).getTime() : null;
  if (expiresAt !== null && expiresAt - Date.now() < 5 * 60 * 1000) {
    const refreshed = await refreshDaToken();
    if (refreshed.ok) {
      const fresh = await readTokenRow();
      if (fresh) return { token: fresh.accessToken, rowId: fresh.id };
    } else if (expiresAt <= Date.now()) {
      return null;
    }
  }
  const current = await readTokenRow();
  return current ? { token: current.accessToken, rowId: current.id } : null;
}

export type DaStatus = {
  configured: boolean;
  connected: boolean;
  scope: string | null;
  expiresAt: string | null;
  expired: boolean;
  lastSyncAt: string | null;
  accountName: string | null;
  redirectUri: string;
  webhookUrlHint: string;
  app: ProviderAppView;
};

export async function daStatus(origin?: string): Promise<DaStatus> {
  const app = await providerAppView(PROVIDER, origin);
  const token = await readTokenRow();
  const meta = (token?.meta ?? {}) as DaMeta;
  const expiresAt = token?.expiresAt ? new Date(token.expiresAt).toISOString() : null;
  const expired = expiresAt ? new Date(expiresAt).getTime() <= Date.now() : false;
  return {
    configured: app.configured,
    connected: Boolean(token?.accessToken) && !expired,
    scope: token?.scope ?? null,
    expiresAt,
    expired,
    lastSyncAt: token?.lastSyncAt ? new Date(token.lastSyncAt).toISOString() : null,
    accountName: meta.userName ?? null,
    redirectUri: app.redirectUri,
    webhookUrlHint: "/api/webhooks/donationalerts",
    app,
  };
}

export async function disconnectDonationAlerts(): Promise<void> {
  await ensureSchema();
  await db.delete(integrationTokens).where(eq(integrationTokens.provider, PROVIDER));
}

type DaDonation = {
  id?: number | string;
  name?: string;
  username?: string | null;
  message?: string | null;
  message_type?: string;
  amount?: number;
  currency?: string;
  is_shown?: number;
  created_at?: string;
};

export type SyncResult = {
  ok: boolean;
  error?: string;
  fetched: number;
  applied: number;
  duplicates: number;
  skipped: number;
};

/** Pull the newest page of DonationAlerts alerts and feed unseen ones in. */
export async function syncDonationAlerts(): Promise<SyncResult> {
  const auth = await getDaAccessToken();
  if (!auth) {
    return { ok: false, error: "DonationAlerts не подключён — авторизуйтесь через OAuth.", fetched: 0, applied: 0, duplicates: 0, skipped: 0 };
  }

  let donations: DaDonation[] = [];
  try {
    const res = await fetch(`${API_BASE}/alerts/donations?page=1`, {
      headers: { Authorization: `Bearer ${auth.token}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 401) {
      return { ok: false, error: "Токен DonationAlerts истёк — переподключите интеграцию.", fetched: 0, applied: 0, duplicates: 0, skipped: 0 };
    }
    if (!res.ok) {
      return { ok: false, error: `DonationAlerts API ответил HTTP ${res.status}`, fetched: 0, applied: 0, duplicates: 0, skipped: 0 };
    }
    const json = (await res.json()) as { data?: DaDonation[] } | DaDonation[];
    donations = Array.isArray(json) ? json : (json.data ?? []);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Сеть недоступна", fetched: 0, applied: 0, duplicates: 0, skipped: 0 };
  }

  const settings = await getSettingsRow();
  let applied = 0;
  let duplicates = 0;
  let skipped = 0;

  // Oldest first so the journal reads naturally.
  const ordered = [...donations].reverse();

  for (const d of ordered) {
    const amount = Number(d.amount ?? 0);
    if (!amount || amount <= 0) {
      skipped += 1;
      continue;
    }
    const externalId = d.id !== undefined && d.id !== null ? `da-${d.id}` : null;
    const actorName = (d.username || d.name || "Анонимный донатер").toString();
    const result = await applyInfluence({
      source: "donation_alerts",
      actorName,
      message: d.message ?? "",
      amount,
      currency: d.currency ?? settings.daCurrency,
      externalId,
    });
    const body = result.body as { duplicate?: boolean };
    if (result.status === 200 && body.duplicate) duplicates += 1;
    else if (result.status === 200) applied += 1;
    else skipped += 1;
  }

  await db
    .update(integrationTokens)
    .set({ lastSyncAt: new Date(), updatedAt: new Date() })
    .where(eq(integrationTokens.id, auth.rowId));

  return { ok: true, fetched: donations.length, applied, duplicates, skipped };
}

// ---------------------------------------------------------------------------
// peekDonationAlerts — «а видит ли вообще API мои донаты?».
// Ничего не применяет: только последняя страница алертов для диагностики.
// ---------------------------------------------------------------------------
export type DaPeek = {
  ok: boolean;
  error?: string;
  count: number;
  newest: { amount: number; currency: string; username: string | null; createdAt: string | null } | null;
};

export async function peekDonationAlerts(): Promise<DaPeek> {
  const auth = await getDaAccessToken();
  if (!auth) {
    return { ok: false, error: "DonationAlerts не подключён — авторизуйтесь через OAuth.", count: 0, newest: null };
  }
  try {
    const res = await fetch(`${API_BASE}/alerts/donations?page=1`, {
      headers: { Authorization: `Bearer ${auth.token}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 401) {
      return { ok: false, error: "Токен DonationAlerts истёк — переподключите интеграцию.", count: 0, newest: null };
    }
    if (!res.ok) {
      return { ok: false, error: `DonationAlerts API ответил HTTP ${res.status}`, count: 0, newest: null };
    }
    const json = (await res.json()) as { data?: DaDonation[] } | DaDonation[];
    const list = Array.isArray(json) ? json : (json.data ?? []);
    const first = list[0];
    return {
      ok: true,
      count: list.length,
      newest: first
        ? {
            amount: Number(first.amount ?? 0),
            currency: String(first.currency ?? "RUB"),
            username: first.username ?? first.name ?? null,
            createdAt: first.created_at ?? null,
          }
        : null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Нет связи с donationalerts.com",
      count: 0,
      newest: null,
    };
  }
}
