import { eq } from "drizzle-orm";
import { db } from "@/db";
import { channelRewards } from "@/db/schema";
import { applyInfluence, json, str } from "@/lib/server";
import { verifyEventSub } from "@/lib/integrations/twitch";

export const dynamic = "force-dynamic";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

const REDEMPTION_TYPES = [
  "channel.channel_points_custom_reward_redemption.add",
  "channel_points_custom_reward_redemption.add",
];

export async function GET() {
  return json({
    ok: true,
    endpoint: "twitch-eventsub-callback",
    method: "POST",
    handles: ["webhook_callback_verification", ...REDEMPTION_TYPES],
    commands: "disabled",
    note: "Команды чата отключены: влияют только донаты и награды за баллы канала.",
    docs: "/integrations",
  });
}

// Twitch EventSub callback. Отвечает на challenge, применяет выкупленные
// награды за баллы канала. Сообщения чата НЕ управляют грибом: если на колбэк
// всё ещё приходит channel.chat.message, мы просто подтверждаем приём.
export async function POST(req: Request) {
  // Сначала подпись, потом любые действия: без проверки кто угодно мог
  // прислать «выкуп награды» и подвинуть гриба.
  const raw = await req.text();
  const verdict = verifyEventSub(req.headers, raw);
  if (!verdict.ok) return json({ ok: false, error: verdict.error }, { status: verdict.status });

  let body: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return json({ ok: false, error: "Нужен JSON от Twitch EventSub." }, { status: 400 });
  }

  // 1) EventSub webhook verification challenge.
  if (typeof body.challenge === "string" && (body.subscription || body.subscription_type)) {
    return new Response(body.challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const subscription = asRecord(body.subscription);
  const type = String(subscription?.type ?? body.subscription_type ?? body.type ?? "");
  const event = asRecord(body.event) ?? body;
  const reward = asRecord(event.reward);

  // 2) Награда за баллы канала: ищем эффект по id или названию награды.
  const isRedemption = REDEMPTION_TYPES.some((t) => type.includes(t)) || Boolean(reward && event.user_name);
  if (isRedemption) {
    const rewardId = typeof reward?.id === "string" ? reward.id : "";
    const title = typeof reward?.title === "string" ? reward.title : "";
    const row =
      (rewardId ? await db.query.channelRewards.findFirst({ where: eq(channelRewards.twitchRewardId, rewardId) }) : null) ??
      (title ? await db.query.channelRewards.findFirst({ where: eq(channelRewards.title, title) }) : null);

    if (!row) {
      return json({
        ok: true,
        ignored: true,
        reason: "Награда не найдена в Гриб.TV. Создайте её на /integrations → «Награды за баллы».",
      });
    }

    const redemptionId = typeof event.id === "string" ? event.id : null;
    const result = await applyInfluence({
      source: "channel_points",
      effectCode: row.effectCode,
      actorName: str(event.user_name ?? event.user_login, "Зритель с баллами"),
      message: str(event.user_input, `Награда за баллы канала: ${row.title}`) || `Награда за баллы канала: ${row.title}`,
      amount: Number(reward?.cost ?? row.cost) || null,
      externalId: redemptionId ? `twitch-redemption:${redemptionId}` : null,
    });
    return json({ ok: result.status < 300, effect: row.effectCode, ...result.body }, { status: result.status });
  }

  // 3) Сообщения чата и прочие типы: подтверждаем, но гриба не трогаем.
  return json({ ok: true, received: true });
}
