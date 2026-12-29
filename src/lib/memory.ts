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

/** Насколько заботливым должен быть зритель, чтобы стать «главной нянькой». */
export const TOP_FRIEND_MIN_KINDNESS = 3;

/**
 * Всё, что гриб знает о зрителе прямо сейчас: для приветствий, реакций и
 * подсказок нейросети. Считается до записи текущего события, поэтому `isNew`
 * честно означает «ты у меня впервые».
 */
export type ViewerMemory = {
  actorName: string;
  known: boolean;
  kindness: number;
  harm: number;
  lastEventAt: string | null;
  isNew: boolean;
  isReturning: boolean;
  /** Сколько часов зрителя не было (null — он новый). */
  hoursAway: number | null;
  /** Главный любимчик: первый в топе нянек и заботился хотя бы 3 раза. */
  isTopFriend: boolean;
  /** Место в топе нянек (1 — самый заботливый), null — не в топе. */
  friendRank: number | null;
};

export function emptyViewerMemory(actorName: string): ViewerMemory {
  return {
    actorName,
    known: false,
    kindness: 0,
    harm: 0,
    lastEventAt: null,
    isNew: true,
    isReturning: false,
    hoursAway: null,
    isTopFriend: false,
    friendRank: null,
  };
}

/** Снимок памяти о зрителе: нянька, вернувшийся, новичок или обидчик. */
export async function viewerMemoryOf(
  mushroomId: string,
  actorName: string,
  opts: { returningHours?: number; topLimit?: number; now?: number } = {},
): Promise<ViewerMemory> {
  const name = actorName.trim().slice(0, 60);
  const actorKey = actorKeyOf(name);
  if (!actorKey || actorKey === "гриб") return emptyViewerMemory(name);
  const returningHours = Math.max(1, Math.min(168, Number(opts.returningHours) || 6));
  const topLimit = Math.max(1, Math.min(20, Number(opts.topLimit) || 3));
  const now = opts.now ?? Date.now();

  await ensureSchema();
  const rows = await db
    .select({
      actorKey: petMemory.actorKey,
      actorName: petMemory.actorName,
      kindness: petMemory.kindness,
      harm: petMemory.harm,
      lastEventAt: petMemory.lastEventAt,
    })
    .from(petMemory)
    .where(eq(petMemory.mushroomId, mushroomId));

  const mine = rows.find((r) => r.actorKey === actorKey) ?? null;
  if (!mine) return emptyViewerMemory(name);

  const lastMs = new Date(mine.lastEventAt).getTime();
  const hoursAway = Number.isFinite(lastMs) ? Math.max(0, (now - lastMs) / 3_600_000) : null;

  // Топ нянек: те, у кого добра больше, чем вреда; при равенстве — кто заботился позже.
  const friends = rows
    .filter((r) => r.kindness > 0 && r.kindness >= r.harm)
    .sort((a, b) => b.kindness - a.kindness || new Date(b.lastEventAt).getTime() - new Date(a.lastEventAt).getTime());
  const idx = friends.findIndex((r) => r.actorKey === actorKey);
  const friendRank = idx >= 0 && idx < topLimit ? idx + 1 : null;

  return {
    actorName: mine.actorName,
    known: true,
    kindness: mine.kindness,
    harm: mine.harm,
    lastEventAt: new Date(mine.lastEventAt).toISOString(),
    isNew: false,
    isReturning: hoursAway !== null && hoursAway >= returningHours,
    hoursAway: hoursAway === null ? null : Math.round(hoursAway * 10) / 10,
    isTopFriend: friendRank === 1 && mine.kindness >= TOP_FRIEND_MIN_KINDNESS && mine.kindness >= mine.harm,
    friendRank,
  };
}

/** Топ нянек питомца: кто чаще всех заботился (для ИИ, настроек и витрины). */
export async function topFriends(mushroomId: string, limit = 3): Promise<MemoryEntry[]> {
  const board = await memoryBoard(mushroomId, Math.max(1, Math.min(20, limit)));
  return board.friends;
}

/** Забыть одного зрителя (например, после смены ника или по просьбе). */
export async function forgetActor(mushroomId: string, actorName: string): Promise<boolean> {
  const actorKey = actorKeyOf(actorName);
  if (!actorKey) return false;
  await ensureSchema();
  const removed = await db
    .delete(petMemory)
    .where(and(eq(petMemory.mushroomId, mushroomId), eq(petMemory.actorKey, actorKey)))
    .returning({ id: petMemory.id });
  return removed.length > 0;
}

/** Полностью очистить память питомца о зрителях. */
export async function forgetAll(mushroomId: string): Promise<number> {
  await ensureSchema();
  const removed = await db.delete(petMemory).where(eq(petMemory.mushroomId, mushroomId)).returning({ id: petMemory.id });
  return removed.length;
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
