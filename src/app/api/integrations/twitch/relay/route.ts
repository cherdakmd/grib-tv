import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, getSettingsRow, json, readBody, str } from "@/lib/server";
import { connectTwitchRelay, disconnectTwitchRelay, relayStatus } from "@/lib/twitch-relay";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getSettingsRow();
  return json({ relay: relayStatus(), channel: settings.twitchChannel });
}

// POST { action: "start" | "stop", channel?: string }
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы управлять Twitch-релеем.");

  const body = await readBody(req);
  const action = str(body.action, "start");
  const settings = await getSettingsRow();
  const channel = str(body.channel, settings.twitchChannel).replace(/^@/, "").trim().slice(0, 40) || settings.twitchChannel;

  if (action === "stop") {
    const relay = disconnectTwitchRelay();
    await db.update(appSettings).set({ twitchRelayEnabled: false, updatedAt: new Date() }).where(eq(appSettings.id, 1));
    return json({ ok: true, relay, channel: settings.twitchChannel });
  }

  const relay = await connectTwitchRelay(channel);
  await db
    .update(appSettings)
    .set({ twitchRelayEnabled: true, twitchChannel: channel, updatedAt: new Date() })
    .where(eq(appSettings.id, 1));
  return json({ ok: true, relay, channel });
}
