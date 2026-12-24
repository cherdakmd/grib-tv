import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    await ensureSeed();
    return NextResponse.json({
      status: "ok",
      ok: true,
      service: "grib-tv-kombucha-simulator",
      time: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { status: "error", ok: false, error: error instanceof Error ? error.message : "db unavailable" },
      { status: 503 },
    );
  }
}
