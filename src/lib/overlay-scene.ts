// ===========================================================================
// overlay-scene.ts — сцены оверлея в базе.
//
// Зачем: раньше все настройки ехали в query-строке (`/overlay?jar=1&...`),
// поэтому любое изменение давало новый адрес, и его приходилось заново
// вставлять в OBS. Теперь OBS смотрит на `/overlay`, а настройки живут в базе:
// правишь сцену — источник в OBS не меняется.
// ===========================================================================

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { overlayScenes } from "@/db/schema";
import { cloneConfig, DEFAULT_OVERLAY, normalizeOverlayConfig, type OverlayConfig } from "./overlay";
import { publishOverlayUpdate } from "./overlay-bus";

export type OverlaySceneDTO = {
  id: string;
  name: string;
  /** Формат сцены — чтобы список в редакторе показывал «16:9» / «9:16» без разбора конфига. */
  aspect: string;
  /** Полный конфиг: редактор переключает сцены без лишнего запроса. */
  config: OverlayConfig;
  active: boolean;
  updatedAt: string;
};

export type ActiveScene = { id: string | null; name: string; config: OverlayConfig };

/** Активная сцена; если её ещё нет — встроенная по умолчанию. */
export async function getActiveScene(): Promise<ActiveScene> {
  try {
    const rows = await db.select().from(overlayScenes).where(eq(overlayScenes.active, true)).limit(1);
    const row = rows[0];
    if (row) {
      return { id: row.id, name: row.name, config: normalizeOverlayConfig(row.config) };
    }
  } catch {
    /* база может быть не готова — оверлей всё равно должен рисоваться */
  }
  return { id: null, name: "Основная сцена", config: cloneConfig(DEFAULT_OVERLAY) };
}

/** Все сцены для списка в редакторе. */
export async function listScenes(): Promise<OverlaySceneDTO[]> {
  const rows = await db.select().from(overlayScenes).orderBy(asc(overlayScenes.createdAt));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    aspect: typeof (row.config as Record<string, unknown>)?.aspect === "string" ? String((row.config as Record<string, unknown>).aspect) : "16:9",
    config: normalizeOverlayConfig(row.config),
    active: row.active,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/**
 * Сохранить сцену. `id` нет — создаём новую и делаем активной (человек начал
 * новую сцену — значит, хочет её видеть в эфире).
 */
export async function saveScene(input: { id?: string | null; name?: string; config: OverlayConfig }): Promise<OverlaySceneDTO> {
  const name = (input.name ?? "").trim().slice(0, 60) || "Без названия";
  const payload = cloneConfig(input.config);

  if (input.id) {
    const [updated] = await db
      .update(overlayScenes)
      .set({ name, config: payload as unknown as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(overlayScenes.id, input.id))
      .returning();
    if (updated) {
      // Мгновенно сообщаем OBS-оверлеям: сцена изменена (SSE, см. overlay-bus.ts).
      publishOverlayUpdate("scene");
      return toDTO(updated);
    }
  }

  await db.update(overlayScenes).set({ active: false }).where(eq(overlayScenes.active, true));
  const [created] = await db
    .insert(overlayScenes)
    .values({ name, config: payload as unknown as Record<string, unknown>, active: true })
    .returning();
  publishOverlayUpdate("scene");
  return toDTO(created);
}

/** Сделать сцену активной: в эфире ровно одна. */
export async function activateScene(id: string): Promise<boolean> {
  await db.update(overlayScenes).set({ active: false }).where(eq(overlayScenes.active, true));
  const [row] = await db.update(overlayScenes).set({ active: true, updatedAt: new Date() }).where(eq(overlayScenes.id, id)).returning();
  if (row) publishOverlayUpdate("scene");
  return Boolean(row);
}

export async function renameScene(id: string, name: string): Promise<boolean> {
  const clean = name.trim().slice(0, 60) || "Без названия";
  const [row] = await db.update(overlayScenes).set({ name: clean, updatedAt: new Date() }).where(eq(overlayScenes.id, id)).returning();
  if (row) publishOverlayUpdate("scene");
  return Boolean(row);
}

/** Удалить сцену. Последнюю не удаляем: оверлею нужна хоть какая-то сцена. */
export async function deleteScene(id: string): Promise<{ ok: boolean; reason?: string }> {
  const all = await db.select().from(overlayScenes);
  if (all.length <= 1) return { ok: false, reason: "Последнюю сцену удалить нельзя — создайте другую." };
  const target = all.find((row) => row.id === id);
  await db.delete(overlayScenes).where(eq(overlayScenes.id, id));
  if (target?.active) {
    const rest = all.filter((row) => row.id !== id);
    const next = rest[rest.length - 1];
    if (next) await activateScene(next.id);
  }
  publishOverlayUpdate("scene");
  return { ok: true };
}

function toDTO(row: typeof overlayScenes.$inferSelect): OverlaySceneDTO {
  const cfg = row.config as Record<string, unknown>;
  return {
    id: row.id,
    name: row.name,
    aspect: typeof cfg?.aspect === "string" ? String(cfg.aspect) : "16:9",
    config: normalizeOverlayConfig(row.config),
    active: row.active,
    updatedAt: row.updatedAt.toISOString(),
  };
}
