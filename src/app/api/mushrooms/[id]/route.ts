import { JAR_CAPACITY_ML } from "@/lib/jar";
import { cosmeticById, isUnlocked, unlockText } from "@/lib/cosmetics";
import { planOf } from "@/lib/plans";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { effects, mushrooms, users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { listGoals } from "@/lib/goals";
import { ensureDonationPoller } from "@/lib/donation-poller";
import { ensureRewardPoller } from "@/lib/reward-poller";
import { ageDays, normalizeLook, stageForGrowth, TEA_TYPES } from "@/lib/game";
import { ensureSeed } from "@/lib/seed";
import {
  donationStats,
  apiError,
  getActiveMushroomRow,
  getSettingsRow,
  intClamp,
  isUuid,
  json,
  listEventRows,
  readBody,
  str,
  tickAndPersist,
  toEffectDTO,
  toEventDTO,
  toMushroomDTO,
  toSettingsDTO,
} from "@/lib/server";

export const dynamic = "force-dynamic";

// GET /api/mushrooms/active — live simulator bundle.
// GET /api/mushrooms/:id — one mushroom with recent events.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    return await bundleResponse(ctx);
  } catch (error) {
    // Раньше здесь был «голый» 500 без текста, и человек видел только
    // «Не удалось загрузить гриб (500)». Теперь причина видна и в интерфейсе,
    // и в журнале — по ней можно что-то починить.
    console.error("[bundle] не удалось собрать бандл:", error);
    return apiError(
      500,
      `Не удалось загрузить гриб: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function bundleResponse(ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // «/api/mushrooms/zzz» — это не гриб, а мусор: Postgres на таком id падает,
  // поэтому отвечаем 404 ещё до запроса в базу. «active» — служебный id живого
  // бандла, он не UUID и обрабатывается ниже.
  if (id !== "active" && !isUuid(id)) return apiError(404, "Гриб не найден.");
  await ensureSeed();
  // Живые донаты: пока пульт или оверлей опрашивает бандл, тикер уже работает.
  ensureDonationPoller();
  ensureRewardPoller();

  if (id === "active") {
    const m = await getActiveMushroomRow();
    if (!m) return apiError(404, "Гриб ещё не выращен. Создайте первого гриба в лаборатории.");
    await tickAndPersist(m);
    const [eventRows, effectRows, settings] = await Promise.all([
      listEventRows(m.id, 30),
      db.select().from(effects).orderBy(effects.sortOrder),
      getSettingsRow(),
    ]);
    const [stats, goals] = await Promise.all([donationStats(settings), listGoals()]);
    return json({
      mushroom: toMushroomDTO(m),
      events: eventRows.map(toEventDTO),
      effects: effectRows.map(toEffectDTO),
      settings: toSettingsDTO(settings),
      stats,
      goals,
    });
  }

  const m = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  if (!m) return apiError(404, "Гриб не найден.");
  await tickAndPersist(m);
  const eventRows = await listEventRows(m.id, 40);
  return json({ mushroom: toMushroomDTO(m), events: eventRows.map(toEventDTO) });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы изменить гриба.");

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(404, "Гриб не найден.");
  const existing = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  if (!existing) return apiError(404, "Гриб не найден.");

  const body = await readBody(req);
  const patch: Partial<typeof mushrooms.$inferInsert> = { updatedAt: new Date() };

  // Коллекция: надеть можно только открытый предмет — прогресс питомца и тариф
  // проверяются здесь, а не только в интерфейсе гардероба.
  const owner = await db.query.users.findFirst({ where: eq(users.id, session.id) });
  const progress = {
    growth: existing.growth,
    stage: existing.stage,
    mutation: existing.mutation,
    ageDays: ageDays(existing.createdAt),
    plan: planOf(owner?.plan).id,
  };
  for (const key of ["hat", "clothes", "jarSkin", "replica"] as const) {
    if (body[key] === undefined) continue;
    const item = cosmeticById(str(body[key]));
    if (!item) return apiError(400, `Неизвестный предмет коллекции: «${str(body[key])}».`);
    if (!isUnlocked(item, progress)) {
      return apiError(403, `«${item.label}» ещё закрыт: ${unlockText(item.unlock)}.`);
    }
  }

  if (body.name !== undefined) {
    const name = str(body.name).trim();
    if (name.length < 2) return apiError(400, "Имя должно быть не короче 2 символов.");
    patch.name = name.slice(0, 60);
  }
  if (body.teaType !== undefined) {
    const teaType = str(body.teaType);
    patch.teaType = TEA_TYPES[teaType] ? teaType : existing.teaType;
  }
  if (body.liquidColor !== undefined) {
    const color = str(body.liquidColor);
    if (/^#[0-9a-fA-F]{6}$/.test(color)) patch.liquidColor = color;
  }
  if (body.volumeMl !== undefined) patch.volumeMl = intClamp(body.volumeMl, 200, JAR_CAPACITY_ML, existing.volumeMl);
  if (body.sugarGrams !== undefined) patch.sugarGrams = intClamp(body.sugarGrams, 0, 500, existing.sugarGrams);
  if (body.ageDays !== undefined) patch.ageDays = intClamp(body.ageDays, 0, 3650, existing.ageDays);
  if (body.health !== undefined) patch.health = intClamp(body.health, 0, 100, existing.health);
  if (body.happiness !== undefined) patch.happiness = intClamp(body.happiness, 0, 100, existing.happiness);
  if (body.fermentation !== undefined) patch.fermentation = intClamp(body.fermentation, 0, 100, existing.fermentation);
  if (body.growth !== undefined) {
    patch.growth = intClamp(body.growth, 0, 100, existing.growth);
    patch.stage = stageForGrowth(patch.growth);
  }
  if (body.isPublic !== undefined) patch.isPublic = Boolean(body.isPublic);
  if (
    body.tagline !== undefined ||
    body.art !== undefined ||
    body.jarShape !== undefined ||
    body.scobyTone !== undefined ||
    body.eyeStyle !== undefined ||
    body.accessory !== undefined ||
    body.pattern !== undefined ||
    body.fizz !== undefined ||
    body.neonAccent !== undefined ||
    body.neonScan !== undefined ||
    body.pixelPalette !== undefined ||
    body.hat !== undefined ||
    body.clothes !== undefined ||
    body.jarSkin !== undefined ||
    body.replica !== undefined
  ) {
    const look = normalizeLook({
      tagline: body.tagline === undefined ? existing.tagline : str(body.tagline),
      art: body.art === undefined ? existing.art : str(body.art),
      jarShape: body.jarShape === undefined ? existing.jarShape : str(body.jarShape),
      scobyTone: body.scobyTone === undefined ? existing.scobyTone : str(body.scobyTone),
      eyeStyle: body.eyeStyle === undefined ? existing.eyeStyle : str(body.eyeStyle),
      accessory: body.accessory === undefined ? existing.accessory : str(body.accessory),
      pattern: body.pattern === undefined ? existing.pattern : str(body.pattern),
      fizz: body.fizz === undefined ? existing.fizz : Number(body.fizz),
      neonAccent: body.neonAccent === undefined ? existing.neonAccent : str(body.neonAccent),
      neonScan: body.neonScan === undefined ? existing.neonScan : Boolean(body.neonScan),
      pixelPalette: body.pixelPalette === undefined ? existing.pixelPalette : str(body.pixelPalette),
      hat: body.hat === undefined ? existing.hat : str(body.hat),
      clothes: body.clothes === undefined ? existing.clothes : str(body.clothes),
      jarSkin: body.jarSkin === undefined ? existing.jarSkin : str(body.jarSkin),
      replica: body.replica === undefined ? existing.replica : str(body.replica),
    });
    patch.tagline = look.tagline;
    patch.art = look.art;
    patch.jarShape = look.jarShape;
    patch.scobyTone = look.scobyTone;
    patch.eyeStyle = look.eyeStyle;
    patch.accessory = look.accessory;
    patch.pattern = look.pattern;
    patch.fizz = look.fizz;
    patch.neonAccent = look.neonAccent;
    patch.neonScan = look.neonScan;
    patch.pixelPalette = look.pixelPalette;
    patch.hat = look.hat;
    patch.clothes = look.clothes;
    patch.jarSkin = look.jarSkin;
    patch.replica = look.replica;
  }
  if (body.notes !== undefined) patch.notes = body.notes === null ? null : str(body.notes).slice(0, 500);
  if (body.isActive !== undefined) {
    patch.isActive = Boolean(body.isActive);
    if (patch.isActive) await db.update(mushrooms).set({ isActive: false });
  }

  const [updated] = await db.update(mushrooms).set(patch).where(eq(mushrooms.id, id)).returning();
  return json({ mushroom: toMushroomDTO(updated) });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы удалить гриба.");

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(404, "Гриб не найден.");
  const existing = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  if (!existing) return apiError(404, "Гриб не найден.");

  await db.delete(mushrooms).where(eq(mushrooms.id, id));
  return json({ ok: true, id });
}
