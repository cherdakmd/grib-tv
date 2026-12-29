import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, getSettingsRow, intClamp, json, readBody, str, toSettingsDTO } from "@/lib/server";
import { normalizeSoundSettings } from "@/lib/sound";
import { normalizeSpeechSettings } from "@/lib/speech";
import { publishOverlayUpdate } from "@/lib/overlay-bus";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getSettingsRow();
  return json({ settings: toSettingsDTO(settings) });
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
    // Настройки звука складываются с текущими: клиент может прислать только
    // то, что менял (например, один реверб), и остальное не обнулится.
    const incoming = body.sound && typeof body.sound === "object" ? (body.sound as Record<string, unknown>) : {};
    const stored = current.sound && typeof current.sound === "object" ? (current.sound as Record<string, unknown>) : {};
    patch.sound = normalizeSoundSettings({ ...stored, ...incoming }) as never;
  }
  if (body.speech !== undefined) {
    // Голос гриба: тембр, темп и громкость — общие для пульта и OBS.
    const incoming = body.speech && typeof body.speech === "object" ? (body.speech as Record<string, unknown>) : {};
    const stored = current.speech && typeof current.speech === "object" ? (current.speech as Record<string, unknown>) : {};
    const merged: Record<string, unknown> = { ...stored, ...incoming };
    // Ключ ИИ-реплик: браузер его не получает, поэтому пустое поле означает
    // «оставь прежний», а не «сотри». Стереть можно явно — clearKey.
    const aiIncoming = incoming.ai && typeof incoming.ai === "object" ? (incoming.ai as Record<string, unknown>) : null;
    if (aiIncoming) {
      const storedAi = stored.ai && typeof stored.ai === "object" ? (stored.ai as Record<string, unknown>) : {};
      const ai: Record<string, unknown> = { ...storedAi, ...aiIncoming };
      if (aiIncoming.clearKey === true || !String(aiIncoming.key ?? "").trim()) ai.key = String(storedAi.key ?? "");
      delete ai.clearKey;
      delete ai.hasKey;
      merged.ai = ai;
    }
    patch.speech = normalizeSpeechSettings(merged) as never;
  }
  if (body.daWebhookSecret !== undefined) {
    const secret = str(body.daWebhookSecret);
    if (secret.trim()) patch.daWebhookSecret = secret.trim().slice(0, 120);
  }

  await db.update(appSettings).set(patch).where(eq(appSettings.id, 1));

  // Звук и голос поменялись — OBS-оверлей должен услышать это сразу, без
  // перезагрузки источника (SSE-поток /api/overlay/stream).
  if (patch.sound !== undefined || patch.speech !== undefined) publishOverlayUpdate("settings");

  // Remember the channel on the signed-in streamer profile too.
  await db
    .update(users)
    .set({ twitchChannel: patch.twitchChannel ?? current.twitchChannel, twitchConnected: true })
    .where(eq(users.id, session.id));

  const fresh = await getSettingsRow();
  return json({ ok: true, settings: toSettingsDTO(fresh) });
}
