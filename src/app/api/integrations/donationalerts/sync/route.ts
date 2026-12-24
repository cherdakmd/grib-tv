import { eq } from "drizzle-orm";
import { db } from "@/db";
import { donations, users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, applyInfluence, json, num, str } from "@/lib/server";

export const dynamic = "force-dynamic";

type DaDonation = {
  id: number;
  name?: string;
  username?: string;
  message?: string;
  message_type?: string;
  amount?: number;
  currency?: string;
};

// Pull the newest DonationAlerts donations with the stored OAuth token and
// ingest any that have not been seen yet (idempotent on `da-<id>`).
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт для синхронизации DonationAlerts.");

  const user = await db.query.users.findFirst({ where: eq(users.id, session.id) });
  if (!user?.daAccessToken) {
    return apiError(400, "DonationAlerts не подключён. Сначала выполните OAuth-авторизацию на странице Интеграции.");
  }

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);

  const res = await fetch(`https://www.donationalerts.com/api/v1/alerts/donations?page=${page}`, {
    headers: { Authorization: `Bearer ${user.daAccessToken}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    return apiError(res.status >= 500 ? 502 : 401, `DonationAlerts API вернул ${res.status}. Токен мог протухнуть — переподключите аккаунт.`);
  }

  const payload = (await res.json()) as { data?: DaDonation[] };
  const items = Array.isArray(payload.data) ? [...payload.data].reverse() : [];

  let ingested = 0;
  let skipped = 0;
  for (const item of items) {
    const externalId = `da-${item.id}`;
    const already = await db.query.donations.findFirst({ where: eq(donations.externalId, externalId) });
    if (already) {
      skipped += 1;
      continue;
    }
    const result = await applyInfluence({
      source: "donation_alerts",
      actorName: str(item.username ?? item.name, "Анонимный донатер"),
      message: str(item.message, "") || null,
      amount: num(item.amount, 0),
      currency: str(item.currency, "RUB"),
      externalId,
    });
    if (result.status < 300 && !(result.body as { duplicate?: boolean }).duplicate) ingested += 1;
    else skipped += 1;
  }

  return json({ ok: true, page, seen: items.length, ingested, skipped });
}
