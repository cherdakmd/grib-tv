import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { schemaIssues } from "@/db/bootstrap";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

// Healthcheck + lazy boot: seeding и bootstrap схемы запускаются здесь, поэтому
// свежеустановленное десктоп-приложение приходит в рабочее состояние с первого
// пинга. Чата-команд больше нет — читать Twitch-чат не нужно.
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    await ensureSeed();

    // Проблемы схемы не ломают запуск, но о них стоит знать: без этого
    // «что-то не работает» приходилось угадывать по 500-м.
    const issues = schemaIssues();
    return NextResponse.json({
      status: "ok",
      ok: true,
      service: "grib-tv-kombucha-simulator",
      influence: ["donation_alerts", "twitch_pubsub", "channel_points"],
      schema: { ok: issues.length === 0, issues },
      time: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { status: "error", ok: false, error: error instanceof Error ? error.message : "db unavailable" },
      { status: 503 },
    );
  }
}
