import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { petMemory } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { memoryTone, type MemoryTone } from "./game";

// ===========================================================================
// memory.ts — долгая память питомца.
//
// Гриб помнит не «чат вообще», а конкретных зрителей: кто его кормил и лечил,
// кто травил и тряс. Память хранится отдельно от журнала и не чистится вместе
// с событиями, поэтому «ты меня обижал неделю назад» работает и после
// перезапуска, и после бэкапа.
// ===========================================================================

export type { MemoryTone };

export type MemoryEntry = {
  actorName: string;
  kindness: number;
  harm: number;
  lastEventAt: string;
  tone: MemoryTone;
};

export type MemoryBoard = {
  friends: MemoryEntry[];
  enemies: MemoryEntry[];
  totals: { tracked: number; kindness: number; harm: number };
};

export function actorKeyOf(name: string): string {
  return name.trim().toLowerCase().slice(0, 60);
}

/** Записать в память хорошее или плохое дело зрителя. */
export async function rememberActor(
  mushroomId: string,
  actorName: string,
  delta: { kindness?: number; harm?: number },
): Promise<void> {
  const actorKey = actorKeyOf(actorName);
  if (!actorKey || actorKey === "гриб") return;
  const kindness = Math.max(0, Math.round(delta.kindness ?? 0));
  const harm = Math.max(0, Math.round(delta.harm ?? 0));
  if (kindness === 0 && harm === 0) return;

  await ensureSchema();
  await db
    .insert(petMemory)
    .values({
      mushroomId,
      actorKey,
      actorName: actorName.trim().slice(0, 60) || "Зритель",
      kindness,
      harm,
      lastEventAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [petMemory.mushroomId, petMemory.actorKey],
      set: {
        kindness: sql`${petMemory.kindness} + ${kindness}`,
        harm: sql`${petMemory.harm} + ${harm}`,
        actorName: actorName.trim().slice(0, 60) || "Зритель",
        lastEventAt: new Date(),
        updatedAt: new Date(),
      },
    });
}

/** Что питомец помнит об этом зрителе. */
export async function memoryOf(
  mushroomId: string,
  actorName: string,
): Promise<{ kindness: number; harm: number } | null> {
  const actorKey = actorKeyOf(actorName);
  if (!actorKey) return null;
  await ensureSchema();
  const row = await db.query.petMemory.findFirst({
    where: and(eq(petMemory.mushroomId, mushroomId), eq(petMemory.actorKey, actorKey)),
  });
  return row ? { kindness: row.kindness, harm: row.harm } : null;
}

/** Друзья и обидчики для витрины. */
export async function memoryBoard(mushroomId: string, limit = 5): Promise<MemoryBoard> {
  await ensureSchema();
  const rows = await db.select().from(petMemory).where(eq(petMemory.mushroomId, mushroomId));
  const mapped: MemoryEntry[] = rows.map((r) => ({
    actorName: r.actorName,
    kindness: r.kindness,
    harm: r.harm,
    lastEventAt: new Date(r.lastEventAt).toISOString(),
    tone: memoryTone(r),
  }));

  const friends = [...mapped]
    .filter((r) => r.kindness > 0)
    .sort((a, b) => b.kindness - a.kindness || a.harm - b.harm)
    .slice(0, limit);
  const enemies = [...mapped]
    .filter((r) => r.harm > 0)
    .sort((a, b) => b.harm - a.harm || a.kindness - b.kindness)
    .slice(0, limit);

  return {
    friends,
    enemies,
    totals: {
      tracked: rows.length,
      kindness: rows.reduce((acc, r) => acc + r.kindness, 0),
      harm: rows.reduce((acc, r) => acc + r.harm, 0),
    },
  };
}

/** Последние «обидчики» — для реакции на свежую пакость. */
export async function lastHarmAt(mushroomId: string, actorName: string): Promise<string | null> {
  const actorKey = actorKeyOf(actorName);
  if (!actorKey) return null;
  await ensureSchema();
  const row = await db.query.petMemory.findFirst({
    where: and(eq(petMemory.mushroomId, mushroomId), eq(petMemory.actorKey, actorKey)),
    orderBy: desc(petMemory.lastEventAt),
  });
  return row ? new Date(row.lastEventAt).toISOString() : null;
}
