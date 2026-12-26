import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, getSettingsRow, intClamp, json, readBody, str, toSettingsDTO } from "@/lib/server";
import { normalizeSoundSettings } from "@/lib/sound";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getSettingsRow();
  const { relayStatus } = await import("@/lib/twitch-relay");
  return json({ settings: toSettingsDTO(settings), relay: relayStatus() });
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы сохранить настройки.");

  const body = await readBody(req);
  const current = await getSettingsRow();
  const patch: Partial<typeof appSettings.$inferInsert> = { updatedAt: new Date() };

  if (body.twitchChannel !== undefined) {
    const channel = str(body.twitchChannel, current.twitchChannel).replace(/^@/, "").trim().slice(0, 40);
    patch.twitchChannel = channel || current.twitchChannel;
  }
  if (body.twitchBotEnabled !== undefined) patch.twitchBotEnabled = Boolean(body.twitchBotEnabled);
  if (body.twitchRelayEnabled !== undefined) patch.twitchRelayEnabled = Boolean(body.twitchRelayEnabled);
  if (body.daCurrency !== undefined) patch.daCurrency = str(body.daCurrency, current.daCurrency).slice(0, 8) || current.daCurrency;
  if (body.mutateThreshold !== undefined) patch.mutateThreshold = intClamp(body.mutateThreshold, 1, 10_000_000, current.mutateThreshold);
  if (body.superFeedThreshold !== undefined) patch.superFeedThreshold = intClamp(body.superFeedThreshold, 1, 10_000_000, current.superFeedThreshold);
  if (body.chatRateLimit !== undefined) patch.chatRateLimit = intClamp(body.chatRateLimit, 0, 120, current.chatRateLimit);
  if (body.donationGoalAmount !== undefined) patch.donationGoalAmount = intClamp(body.donationGoalAmount, 0, 100_000_000, current.donationGoalAmount);
  if (body.donationGoalTitle !== undefined) patch.donationGoalTitle = str(body.donationGoalTitle, current.donationGoalTitle).slice(0, 120);
  if (body.donationGoalStartedAt !== undefined) {
    const started = new Date(str(body.donationGoalStartedAt));
    if (Number.isFinite(started.getTime())) patch.donationGoalStartedAt = started;
  }
  if (body.channelRewardsEnabled !== undefined) patch.channelRewardsEnabled = Boolean(body.channelRewardsEnabled);
  if (body.sound !== undefined) {
    // Настройки звука приходят целиком: тембр, громкость и группы событий.
    patch.sound = normalizeSoundSettings(body.sound) as never;
  }
  if (body.daWebhookSecret !== undefined) {
    const secret = str(body.daWebhookSecret);
    if (secret.trim()) patch.daWebhookSecret = secret.trim().slice(0, 120);
  }

  await db.update(appSettings).set(patch).where(eq(appSettings.id, 1));

  // Remember the channel on the signed-in streamer profile too.
  await db
    .update(users)
    .set({ twitchChannel: patch.twitchChannel ?? current.twitchChannel, twitchConnected: true })
    .where(eq(users.id, session.id));

  const fresh = await getSettingsRow();

  // Bring the live Twitch relay in sync with the saved preferences.
  let relay = null;
  try {
    const { connectTwitchRelay, disconnectTwitchRelay, relayStatus } = await import("@/lib/twitch-relay");
    if (fresh.twitchRelayEnabled && fresh.twitchBotEnabled) {
      relay = await connectTwitchRelay(fresh.twitchChannel);
    } else {
      relay = disconnectTwitchRelay();
    }
    relay = relay ?? relayStatus();
  } catch (err) {
    console.warn("[settings] relay sync skipped:", err instanceof Error ? err.message : err);
  }

  return json({ ok: true, settings: toSettingsDTO(fresh), relay });
}
