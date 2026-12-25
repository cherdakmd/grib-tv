import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeed } from "@/lib/seed";
import { relayStatus } from "@/lib/twitch-relay";

export const dynamic = "force-dynamic";

// Healthcheck + lazy boot: seeding, schema bootstrap and (if enabled) the
// Twitch chat relay start here, so a freshly installed desktop app comes up
// in a working state after the first ping.
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    await ensureSeed();

    try {
      const { getSettingsRow } = await import("@/lib/server");
      const settings = await getSettingsRow();
      if (settings.twitchRelayEnabled && settings.twitchBotEnabled) {
        const { connectTwitchRelay } = await import("@/lib/twitch-relay");
        const status = relayStatus();
        if (status.status === "idle" || status.status === "stopped") {
          await connectTwitchRelay(settings.twitchChannel);
        }
      }
    } catch (err) {
      console.warn("[health] relay autostart skipped:", err instanceof Error ? err.message : err);
    }

    return NextResponse.json({
      status: "ok",
      ok: true,
      service: "grib-tv-kombucha-simulator",
      twitchRelay: relayStatus(),
      time: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { status: "error", ok: false, error: error instanceof Error ? error.message : "db unavailable" },
      { status: 503 },
    );
  }
}
