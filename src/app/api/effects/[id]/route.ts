import { eq } from "drizzle-orm";
import { db } from "@/db";
import { effects } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, intClamp, isUuid, json, readBody, str, toEffectDTO } from "@/lib/server";
import { sanitizeDeltas } from "../route";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(404, "Эффект не найден.");
  const row = await db.query.effects.findFirst({ where: eq(effects.id, id) });
  if (!row) return apiError(404, "Эффект не найден.");
  return json({ effect: toEffectDTO(row) });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы изменить эффект.");

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(404, "Эффект не найден.");
  const existing = await db.query.effects.findFirst({ where: eq(effects.id, id) });
  if (!existing) return apiError(404, "Эффект не найден.");

  const body = await readBody(req);
  const patch: Partial<typeof effects.$inferInsert> = { updatedAt: new Date() };

  if (body.label !== undefined) {
    const label = str(body.label).trim();
    if (label.length < 2) return apiError(400, "Название должно быть не короче 2 символов.");
    patch.label = label.slice(0, 60);
  }
  if (body.description !== undefined) patch.description = str(body.description).slice(0, 220);
  if (body.icon !== undefined) patch.icon = str(body.icon, existing.icon);
  if (body.source !== undefined) patch.source = str(body.source) === "donation" ? "donation" : "free";
  if (body.minAmount !== undefined) patch.minAmount = intClamp(body.minAmount, 0, 10_000_000, existing.minAmount);
  if (body.cooldownSeconds !== undefined) patch.cooldownSeconds = intClamp(body.cooldownSeconds, 0, 3600, existing.cooldownSeconds);
  if (body.globalCooldownSeconds !== undefined) patch.globalCooldownSeconds = intClamp(body.globalCooldownSeconds, 0, 3600, existing.globalCooldownSeconds);
  if (body.sortOrder !== undefined) patch.sortOrder = intClamp(body.sortOrder, 0, 10000, existing.sortOrder);
  if (body.special !== undefined) patch.special = body.special ? str(body.special).slice(0, 24) : null;
  if (body.enabled !== undefined) patch.enabled = Boolean(body.enabled);
  if (body.deltas !== undefined) patch.deltas = sanitizeDeltas(body.deltas);

  const [updated] = await db.update(effects).set(patch).where(eq(effects.id, id)).returning();
  return json({ effect: toEffectDTO(updated) });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы удалить эффект.");

  const { id } = await ctx.params;
  const existing = await db.query.effects.findFirst({ where: eq(effects.id, id) });
  if (!existing) return apiError(404, "Эффект не найден.");

  await db.delete(effects).where(eq(effects.id, id));
  return json({ ok: true, id });
}
