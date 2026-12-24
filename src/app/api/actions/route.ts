import { getSession } from "@/lib/auth";
import { apiError, applyInfluence, json, num, readBody, str, type InfluenceSource } from "@/lib/server";

export const dynamic = "force-dynamic";

const SOURCES: InfluenceSource[] = ["web", "twitch_chat", "donation_alerts", "twitch_pubsub", "system"];

// Single entry point for every interaction: chat commands, panel buttons,
// simulated donations and internal callers (webhooks / EventSub).
export async function POST(req: Request) {
  const body = await readBody(req);
  const session = await getSession();

  const rawSource = str(body.source, "web");
  const source: InfluenceSource = (SOURCES as string[]).includes(rawSource) ? (rawSource as InfluenceSource) : "web";

  if (source === "donation_alerts" && body.amount !== undefined && body.amount !== null && num(body.amount) <= 0) {
    return apiError(400, "Сумма доната должна быть больше нуля.");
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
