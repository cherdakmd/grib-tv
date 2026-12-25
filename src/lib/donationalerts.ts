import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationTokens } from "@/db/schema";
import { applyInfluence, getSettingsRow } from "./server";

// ===========================================================================
// donationalerts.ts — real DonationAlerts integration:
//   * OAuth 2.0 authorization-code flow (scopes: user, donation index, subscribe)
//   * token storage in PostgreSQL
//   * polling /api/v1/alerts/donations and feeding alerts into the game engine
// Webhook delivery stays available at /api/webhooks/donationalerts.
// ===========================================================================

const AUTHORIZE_URL = "https://www.donationalerts.com/oauth/authorize";
const TOKEN_URL = "https://www.donationalerts.com/oauth/token";
const API_BASE = "https://www.donationalerts.com/api/v1";
const SCOPES = ["oauth-user-show", "oauth-donation-index", "oauth-donation-subscribe"];

const PROVIDER = "donationalerts";

export type DaConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
};

export function daConfig(origin?: string): DaConfig {
  const clientId = process.env.DONATIONALERTS_CLIENT_ID ?? "";
  const clientSecret = process.env.DONATIONALERTS_CLIENT_SECRET ?? "";
  const base = origin ?? process.env.APP_URL ?? "http://localhost:3000";
  const redirectUri = process.env.DONATIONALERTS_REDIRECT_URI ?? `${base.replace(/\/$/, "")}/api/integrations/donationalerts/oauth/callback`;
  return { clientId, clientSecret, redirectUri, configured: Boolean(clientId && clientSecret) };
}

export function buildAuthorizeUrl(state: string, redirectUri: string): string {
  const cfg = daConfig();
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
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
};

export async function exchangeCode(code: string, redirectUri: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = daConfig();
  if (!cfg.configured) return { ok: false, error: "DonationAlerts приложение не настроено (нет CLIENT_ID/SECRET)." };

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
    });
    const json = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !json.access_token) {
      return { ok: false, error: json.error_description ?? json.error ?? `DonationAlerts отклонил код (HTTP ${res.status})` };
    }

    const expiresAt = json.expires_in ? new Date(Date.now() + json.expires_in * 1000) : null;
    const existing = await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) });

    if (existing) {
      await db
        .update(integrationTokens)
        .set({
          accessToken: json.access_token,
          refreshToken: json.refresh_token ?? existing.refreshToken,
          scope: json.scope ?? SCOPES.join(" "),
          expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(integrationTokens.id, existing.id));
    } else {
      await db.insert(integrationTokens).values({
        provider: PROVIDER,
        accessToken: json.access_token,
        refreshToken: json.refresh_token ?? null,
        scope: json.scope ?? SCOPES.join(" "),
        expiresAt,
      });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Сеть недоступна" };
  }
}

export type DaStatus = {
  configured: boolean;
  connected: boolean;
  scope: string | null;
  expiresAt: string | null;
  lastSyncAt: string | null;
  redirectUri: string;
  webhookUrlHint: string;
};

export async function daStatus(): Promise<DaStatus> {
  const cfg = daConfig();
  const token = await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) });
  return {
    configured: cfg.configured,
    connected: Boolean(token?.accessToken),
    scope: token?.scope ?? null,
    expiresAt: token?.expiresAt ? new Date(token.expiresAt).toISOString() : null,
    lastSyncAt: token?.lastSyncAt ? new Date(token.lastSyncAt).toISOString() : null,
    redirectUri: cfg.redirectUri,
    webhookUrlHint: "/api/webhooks/donationalerts",
  };
}

export async function disconnectDonationAlerts(): Promise<void> {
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
  const token = await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) });
  if (!token?.accessToken) {
    return { ok: false, error: "DonationAlerts не подключён — авторизуйтесь через OAuth.", fetched: 0, applied: 0, duplicates: 0, skipped: 0 };
  }

  let donations: DaDonation[] = [];
  try {
    const res = await fetch(`${API_BASE}/alerts/donations?page=1`, {
      headers: { Authorization: `Bearer ${token.accessToken}`, Accept: "application/json" },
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
    .where(eq(integrationTokens.id, token.id));

  return { ok: true, fetched: donations.length, applied, duplicates, skipped };
}
