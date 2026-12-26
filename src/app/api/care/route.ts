import { getSession } from "@/lib/auth";
import { apiError, applyInfluence, json, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

// Забота стримера с пульта: та же труба, что и команды чата, но без кулдаунов
// и антиспама — владелец канала ухаживает за питомцем вручную.
const ACTIONS: Record<string, string> = {
  feed: "feed_tea",
  sugar: "add_sugar",
  pet: "pet",
  talk: "talk",
  play: "play",
  wash: "wash",
  sleep: "sleep",
  wake: "wake",
  soothe: "soothe",
  heal: "heal",
  // Слить лишний чай из переполненной банки (объём — 3 литра).
  drain: "drain",
};

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы ухаживать за грибом.");

  const body = await readBody(req);
  const action = str(body.action).toLowerCase();
  const effectCode = ACTIONS[action];
  if (!effectCode) {
    return apiError(400, `Неизвестное действие «${action}». Доступны: ${Object.keys(ACTIONS).join(", ")}.`);
  }

  const result = await applyInfluence({
    mushroomId: str(body.mushroomId) || null,
    source: "web",
    actorName: `${session.displayName} (пульт)`,
    effectCode,
    userId: session.id,
    ownerControl: true,
  });

  return json(result.body, { status: result.status });
}
