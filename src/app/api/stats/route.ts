import { json } from "@/lib/server";
import { getStats, normalizeRange } from "@/lib/stats";

export const dynamic = "force-dynamic";

// GET /api/stats?days=7|30|90|1 — агрегаты эфира из журнала и донатов.
export async function GET(req: Request) {
  const days = normalizeRange(new URL(req.url).searchParams.get("days"));
  return json(await getStats(days));
}
