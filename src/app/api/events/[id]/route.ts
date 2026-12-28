import { eq } from "drizzle-orm";
import { db } from "@/db";
import { influenceEvents } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, isUuid, json } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы удалить запись.");

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(404, "Событие не найдено.");
  const existing = await db.query.influenceEvents.findFirst({ where: eq(influenceEvents.id, id) });
  if (!existing) return apiError(404, "Событие не найдено.");

  await db.delete(influenceEvents).where(eq(influenceEvents.id, id));
  return json({ ok: true, id });
}
