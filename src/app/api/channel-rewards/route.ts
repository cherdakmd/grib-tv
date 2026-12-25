import { getSession } from "@/lib/auth";
import { apiError, json, readBody } from "@/lib/server";
import {
  REWARD_PRESETS,
  pollRewardRedemptions,
  rewardsStatus,
  saveRewardPlan,
  syncChannelRewards,
} from "@/lib/twitch-rewards";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await rewardsStatus();
  return json({ ...status, presets: REWARD_PRESETS });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы менять награды за баллы.");

  const body = await readBody(req);
  const action = String(body.action ?? "sync");

  if (action === "save") {
    const plan = Array.isArray(body.plan)
      ? (body.plan as Array<{ effectCode?: unknown; title?: unknown; cost?: unknown; enabled?: unknown }>)
          .filter((p) => typeof p.effectCode === "string" && p.effectCode.trim())
          .map((p) => ({
            effectCode: String(p.effectCode),
            title: typeof p.title === "string" ? p.title : undefined,
            cost: Number.isFinite(Number(p.cost)) ? Number(p.cost) : undefined,
            enabled: typeof p.enabled === "boolean" ? p.enabled : undefined,
          }))
      : [];
    const rewards = await saveRewardPlan(plan);
    return json({ ok: true, rewards });
  }

  if (action === "sync") {
    const result = await syncChannelRewards();
    const status = await rewardsStatus();
    return json({ ...result, status }, { status: result.ok ? 200 : 502 });
  }

  if (action === "poll") {
    const result = await pollRewardRedemptions();
    return json(result, { status: result.ok ? 200 : 502 });
  }

  return apiError(400, "Неизвестное действие. Доступны: save, sync, poll.");
}
