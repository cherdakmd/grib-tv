import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { appSettings, channelRewards, type ChannelRewardRow } from "@/db/schema";
import { getTwitchAccessToken } from "./integrations/twitch";
import { applyInfluence } from "./server";

// ===========================================================================
// Channel Points rewards — Гриб.TV as a native Twitch reward.
//
// The streamer picks which effects are sold for channel points. We create the
// rewards through Helix with `channel:manage:redemptions`, then poll
// /redemptions?status=UNFULFILLED every few seconds. Each redemption is routed
// through applyInfluence() with its redemption id as external id (so a repeat
// poll never pokes the mushroom twice) and then marked FULFILLED.
// ===========================================================================

const HELIX = "https://api.twitch.tv/helix";

export const REQUIRED_REWARD_SCOPE = "channel:manage:redemptions";

export type RewardEffectPreset = {
  effectCode: string;
  title: string;
  cost: number;
  prompt: string;
};

/** Sensible defaults shown in /integrations before the streamer edits them. */
export const REWARD_PRESETS: RewardEffectPreset[] = [
  {
    effectCode: "donation_boost",
    title: "Гриб.TV: подкормить гриб",
    cost: 300,
    prompt: "Зритель подкидывает грибу немного чая и сахара.",
  },
  {
    effectCode: "big_feed",
    title: "Гриб.TV: большой обед",
    cost: 700,
    prompt: "Большая порция сахара и чая — гриб растёт на глазах.",
  },
  {
    effectCode: "wash",
    title: "Гриб.TV: промыть SCOBY",
    cost: 500,
    prompt: "Смыть налёт и токсичную закваску.",
  },
  {
    effectCode: "toxin",
    title: "Гриб.TV: подкислить (пранк)",
    cost: 1000,
    prompt: "Пранк для стримера: гриб киснет и начинает язвить.",
  },
];

export type ChannelRewardView = {
  id: string;
  effectCode: string;
  title: string;
  cost: number;
  enabled: boolean;
  managed: boolean;
  twitchRewardId: string;
  lastSyncedAt: string | null;
};

export type RewardsStatus = {
  connected: boolean;
  canManage: boolean;
  broadcasterId: string | null;
  login: string | null;
  missingScope: boolean;
  error: string | null;
  rewards: ChannelRewardView[];
  lastSyncAt: string | null;
  pendingHint: string;
};

type HelixCtx = { token: string; clientId: string; broadcasterId: string };

export function toRewardView(r: ChannelRewardRow): ChannelRewardView {
  return {
    id: r.id,
    effectCode: r.effectCode,
    title: r.title,
    cost: r.cost,
    enabled: r.enabled,
    managed: r.managed,
    twitchRewardId: r.twitchRewardId,
    lastSyncedAt: r.lastSyncedAt ? new Date(r.lastSyncedAt).toISOString() : null,
  };
}

async function helixCtx(): Promise<{ ok: true; ctx: HelixCtx } | { ok: false; error: string; missingScope?: boolean }> {
  const info = await getTwitchAccessToken();
  if (!info) return { ok: false, error: "Twitch не подключён — вставьте токен в /integrations." };
  if (!info.scopes.includes(REQUIRED_REWARD_SCOPE)) {
    return {
      ok: false,
      error: `В токене нет права ${REQUIRED_REWARD_SCOPE}. Переподключите Twitch с этим правом (twitch token -u -s "chat:read ${REQUIRED_REWARD_SCOPE}").`,
      missingScope: true,
    };
  }
  if (!info.userId) return { ok: false, error: "Twitch не вернул id канала — переподключите токен." };
  if (!info.clientId) return { ok: false, error: "Не найден Client ID Twitch — заполните приложение в /integrations." };
  return {
    ok: true,
    ctx: { token: info.accessToken, clientId: info.clientId, broadcasterId: info.userId },
  };
}

async function helix<T>(
  ctx: HelixCtx,
  path: string,
  init?: { method?: string; body?: unknown; query?: Record<string, string | string[]> },
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const url = new URL(`${HELIX}${path}`);
  for (const [key, value] of Object.entries(init?.query ?? {})) {
    if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, v));
    else url.searchParams.set(key, value);
  }
  try {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${ctx.token}`,
        "Client-Id": ctx.clientId,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok) {
      let message = `Helix ${res.status}`;
      try {
        const parsed = JSON.parse(text) as { message?: string };
        if (parsed.message) message = `${res.status}: ${parsed.message}`;
      } catch {
        /* keep status text */
      }
      return { ok: false, error: message };
    }
    return { ok: true, data: (text ? JSON.parse(text) : {}) as T };
  } catch {
    return { ok: false, error: "Нет связи с Twitch (api.twitch.tv). Проверьте интернет и токен." };
  }
}

type HelixReward = {
  id: string;
  title: string;
  cost: number;
  prompt?: string;
  is_enabled?: boolean;
  is_paused?: boolean;
};

type HelixRedemption = {
  id: string;
  user_name?: string;
  user_login?: string;
  reward?: { id: string; title?: string };
  status?: string;
};

/** Push the local reward list to Twitch (create what is missing, refresh costs). */
export async function syncChannelRewards(): Promise<{ ok: boolean; created: number; updated: number; error?: string }> {
  await ensureSchema();
  const auth = await helixCtx();
  if (!auth.ok) return { ok: false, created: 0, updated: 0, error: auth.error };
  const { ctx } = auth;

  const rows = await db.query.channelRewards.findMany();
  let created = 0;
  let updated = 0;

  for (const row of rows) {
    const body = {
      title: row.title.slice(0, 45),
      cost: Math.max(1, Math.round(row.cost)),
      prompt: `Гриб.TV: эффект «${row.effectCode}»`,
      is_enabled: row.enabled,
    };

    if (!row.twitchRewardId) {
      const res = await helix<{ data?: HelixReward[] }>(ctx, "/channel_points/custom_rewards", {
        method: "POST",
        query: { broadcaster_id: ctx.broadcasterId },
        body,
      });
      if (!res.ok) return { ok: false, created, updated, error: res.error };
      const rewardId = res.data.data?.[0]?.id;
      if (rewardId) {
        await db
          .update(channelRewards)
          .set({ twitchRewardId: rewardId, lastSyncedAt: new Date(), updatedAt: new Date() })
          .where(eq(channelRewards.id, row.id));
        created += 1;
      }
      continue;
    }

    const res = await helix<{ data?: HelixReward[] }>(ctx, `/channel_points/custom_rewards`, {
      method: "PATCH",
      query: { broadcaster_id: ctx.broadcasterId, id: row.twitchRewardId },
      body,
    });
    if (!res.ok) {
      // Reward deleted on Twitch: forget the id so a later sync recreates it.
      if (res.error.includes("404") || /NOT_FOUND/i.test(res.error)) {
        await db.update(channelRewards).set({ twitchRewardId: "" }).where(eq(channelRewards.id, row.id));
      } else {
        return { ok: false, created, updated, error: res.error };
      }
      continue;
    }
    await db.update(channelRewards).set({ lastSyncedAt: new Date(), updatedAt: new Date() }).where(eq(channelRewards.id, row.id));
    updated += 1;
  }

  await db
    .update(appSettings)
    .set({ channelRewardsLastSyncAt: new Date(), channelRewardsEnabled: true, updatedAt: new Date() })
    .where(eq(appSettings.id, (await ensureSettings()).id));

  return { ok: true, created, updated };
}

async function ensureSettings() {
  let row = await db.query.appSettings.findFirst();
  if (!row) {
    const inserted = await db.insert(appSettings).values({}).returning();
    row = inserted[0];
  }
  return row;
}

/**
 * One polling pass: turn every UNFULFILLED redemption into a mushroom effect.
 * Safe to call on an interval — external ids dedupe repeated deliveries.
 */
export async function pollRewardRedemptions(): Promise<{
  ok: boolean;
  processed: number;
  skipped: number;
  error?: string;
}> {
  await ensureSchema();
  const auth = await helixCtx();
  if (!auth.ok) return { ok: false, processed: 0, skipped: 0, error: auth.error };
  const { ctx } = auth;

  const rows = await db
    .select()
    .from(channelRewards)
    .where(and(eq(channelRewards.enabled, true), eq(channelRewards.managed, true)));
  const withId = rows.filter((r) => r.twitchRewardId);
  if (withId.length === 0) return { ok: true, processed: 0, skipped: 0 };

  // Helix wants exactly one reward_id per call, so poll each reward separately.
  let processed = 0;
  let skipped = 0;
  let firstError: string | undefined;

  for (const row of withId) {
    const res = await helix<{ data?: HelixRedemption[] }>(ctx, "/channel_points/custom_rewards/redemptions", {
      query: {
        broadcaster_id: ctx.broadcasterId,
        reward_id: row.twitchRewardId,
        status: "UNFULFILLED",
        first: "50",
      },
    });
    if (!res.ok) {
      firstError ??= res.error;
      continue;
    }
    const result = await handleRedemptions(ctx, res.data.data ?? [], row);
    processed += result.processed;
    skipped += result.skipped;
  }

  return { ok: processed > 0 || !firstError, processed, skipped, error: firstError };
}

async function handleRedemptions(
  ctx: HelixCtx,
  redemptions: HelixRedemption[],
  row: ChannelRewardRow,
): Promise<{ processed: number; skipped: number }> {
  let processed = 0;
  let skipped = 0;
  for (const redemption of redemptions) {
    const result = await applyInfluence({
      source: "channel_points",
      effectCode: row.effectCode,
      actorName: redemption.user_name ?? redemption.user_login ?? "Зритель с баллами",
      message: `Награда за баллы канала: ${row.title}`,
      externalId: `twitch-redemption:${redemption.id}`,
    });
    if (result.status >= 400) {
      skipped += 1;
      continue;
    }
    const mark = await helix<unknown>(ctx, "/channel_points/custom_rewards/redemptions", {
      method: "PATCH",
      query: {
        broadcaster_id: ctx.broadcasterId,
        reward_id: row.twitchRewardId,
        id: redemption.id,
      },
      body: { status: "FULFILLED" },
    });
    if (mark.ok) processed += 1;
    else skipped += 1;
  }
  return { processed, skipped };
}

export async function rewardsStatus(): Promise<RewardsStatus> {
  await ensureSchema();
  const info = await getTwitchAccessToken();
  const settings = await ensureSettings();
  const rows = await db.query.channelRewards.findMany();

  const auth = await helixCtx();
  return {
    connected: Boolean(info),
    canManage: auth.ok,
    broadcasterId: info?.userId ?? null,
    login: info?.login ?? null,
    missingScope: !auth.ok && Boolean(auth.missingScope),
    error: auth.ok ? null : auth.error,
    rewards: rows.map(toRewardView),
    lastSyncAt: settings.channelRewardsLastSyncAt ? new Date(settings.channelRewardsLastSyncAt).toISOString() : null,
    pendingHint:
      "Награды опрашиваются каждые 10 секунд, пока приложение открыто на стриме. Пока стрим идёт, держите вкладку /integrations или overlay открытой.",
  };
}

/** Replace the local reward list with the supplied presets/edits. */
export async function saveRewardPlan(
  plan: Array<{ effectCode: string; title?: string; cost?: number; enabled?: boolean }>,
): Promise<ChannelRewardView[]> {
  await ensureSchema();
  const existing = await db.query.channelRewards.findMany();
  const byCode = new Map(existing.map((r) => [r.effectCode, r]));

  for (const item of plan) {
    const code = item.effectCode.trim();
    if (!code) continue;
    const current = byCode.get(code);
    const title = (item.title ?? current?.title ?? `Гриб.TV: ${code}`).slice(0, 45);
    const cost = Math.min(100_000, Math.max(1, Math.round(item.cost ?? current?.cost ?? 500)));
    const enabled = item.enabled ?? current?.enabled ?? true;
    if (current) {
      await db
        .update(channelRewards)
        .set({ title, cost, enabled, updatedAt: new Date() })
        .where(eq(channelRewards.id, current.id));
    } else {
      await db.insert(channelRewards).values({ effectCode: code, title, cost, enabled, managed: true });
    }
  }

  const rows = await db.query.channelRewards.findMany();
  return rows.map(toRewardView);
}
