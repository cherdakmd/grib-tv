import { getSession } from "@/lib/auth";
import { apiError, applyInfluence, json, num, readBody, str, type InfluenceSource } from "@/lib/server";

export const dynamic = "force-dynamic";

const SOURCES: InfluenceSource[] = ["web", "donation_alerts", "twitch_pubsub", "channel_points", "system"];

// Single entry point for every interaction: panel buttons, тестовые донаты и
// внутренние вызовы (вебхуки DonationAlerts, биты, награды за баллы).
// Команд чата здесь нет — без effectCode и без суммы запрос отклоняется.
export async function POST(req: Request) {
  const body = await readBody(req);
  const session = await getSession();

  const rawSource = str(body.source, "web");
  const source: InfluenceSource = (SOURCES as string[]).includes(rawSource) ? (rawSource as InfluenceSource) : "web";

  if (source === "donation_alerts" && body.amount !== undefined && body.amount !== null && num(body.amount) <= 0) {
    return apiError(400, "Сумма доната должна быть больше нуля.");
  }
  if (!str(body.effectCode) && !(source === "donation_alerts" && num(body.amount) > 0)) {
    return apiError(400, "commands_disabled", {
      message: "Гриб реагирует только на донаты и награды за баллы канала: укажите effectCode или сумму доната.",
    });
  }

  const result = await applyInfluence({
    mushroomId: str(body.mushroomId) || null,
    source,
    actorName: str(body.actorName) || null,
    message: str(body.message) || null,
    effectCode: str(body.effectCode) || null,
    amount: body.amount === undefined || body.amount === null ? null : num(body.amount),
    currency: str(body.currency) || null,
    externalId: str(body.externalId) || null,
    userId: session?.id ?? null,
  });

  return json(result.body, { status: result.status });
}
