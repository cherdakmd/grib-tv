import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { overlayPresets } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { DEFAULT_OVERLAY, normalizeOverlayConfig, overlayQuery } from "@/lib/overlay";
import { apiError, isUuid, json, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

type PresetView = { id: string; name: string; config: ReturnType<typeof normalizeOverlayConfig>; query: string; updatedAt: string };

async function list(): Promise<PresetView[]> {
  const rows = await db.select().from(overlayPresets).orderBy(desc(overlayPresets.updatedAt));
  return rows.map((r) => {
    const config = normalizeOverlayConfig(r.config);
    return {
      id: r.id,
      name: r.name,
      config,
      query: overlayQuery(config),
      updatedAt: new Date(r.updatedAt).toISOString(),
    };
  });
}

export async function GET() {
  return json({ presets: await list(), defaults: DEFAULT_OVERLAY });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы сохранять пресеты оверлея.");

  const body = await readBody(req);
  const name = str(body.name, "Мой оверлей").trim().slice(0, 60) || "Мой оверлей";
  const config = normalizeOverlayConfig(body.config);

  if (body.id) {
    const id = str(body.id);
    if (!isUuid(id)) return apiError(404, "Пресет не найден.");
    const existing = await db.query.overlayPresets.findFirst({ where: eq(overlayPresets.id, id) });
    if (!existing) return apiError(404, "Пресет не найден.");
    await db.update(overlayPresets).set({ name, config, updatedAt: new Date() }).where(eq(overlayPresets.id, id));
  } else {
    await db.insert(overlayPresets).values({ name, config });
  }

  return json({ presets: await list() });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы удалять пресеты оверлея.");

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return apiError(400, "Не указан id пресета.");
  if (!isUuid(id)) return apiError(404, "Пресет не найден.");
  await db.delete(overlayPresets).where(eq(overlayPresets.id, id));
  return json({ presets: await list() });
}
