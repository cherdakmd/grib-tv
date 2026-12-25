import { randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";

// ===========================================================================
// integrations/donations.ts — the "no app needed" donation path.
//
// Any donation service that can send a custom webhook (StreamElements,
// DonatePay, Donate.Stream, your own bot…) can feed the mushroom through
// POST /api/webhooks/donations?token=<token>. The token is generated on the
// fly and lives in app_settings next to the other stream options.
// ===========================================================================

export function generateWebhookToken(): string {
  return `grib_${randomBytes(18).toString("hex")}`;
}

/** Read (and lazily generate) the universal donation webhook token. */
export async function getDonationWebhookToken(): Promise<string> {
  await ensureSeed();
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.id, 1) });
  if (row?.donationWebhookToken) return row.donationWebhookToken;

  const token = generateWebhookToken();
  await db.update(appSettings).set({ donationWebhookToken: token, updatedAt: new Date() }).where(eq(appSettings.id, 1));
  return token;
}

export async function regenerateDonationWebhookToken(): Promise<string> {
  await ensureSeed();
  const token = generateWebhookToken();
  await db.update(appSettings).set({ donationWebhookToken: token, updatedAt: new Date() }).where(eq(appSettings.id, 1));
  return token;
}

/** Constant-time comparison for tokens arriving from the internet. */
export function tokensMatch(expected: string, provided: string | null): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export type GenericDonation = {
  actorName: string;
  amount: number;
  currency: string;
  message: string;
  externalId: string | null;
};

function firstString(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

/**
 * Accept the shapes used by popular services:
 *   { name|username|donor, amount|sum|value, currency, message|comment, id }
 *   { data: { …same fields… } }
 *   DonationAlerts-like { username, amount, currency, message, id }
 */
export function normalizeGenericDonation(payload: Record<string, unknown>): GenericDonation {
  const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : payload;
  const amount = Number(firstString(data, ["amount", "sum", "value", "amount_in_user_currency"]).replace(",", "."));
  const currency = firstString(data, ["currency", "currency_code"]).toUpperCase().slice(0, 8) || "RUB";
  const actorName = firstString(data, ["username", "name", "donor", "donor_name", "nickname"]).slice(0, 40) || "Анонимный донатер";
  const message = firstString(data, ["message", "comment", "text"]).slice(0, 500);
  const rawId = firstString(data, ["id", "externalId", "external_id", "transaction_id", "hash"]);
  const externalId = rawId ? (rawId.startsWith("gen-") || rawId.startsWith("da-") ? rawId : `gen-${rawId}`) : null;

  return { actorName, amount: Number.isFinite(amount) ? amount : 0, currency, message, externalId };
}
