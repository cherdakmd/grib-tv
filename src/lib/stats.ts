import { gte } from "drizzle-orm";
import { db } from "@/db";
import { donations, influenceEvents, mushrooms } from "@/db/schema";
import { CARE_CODES, moodOf, type Mood } from "./game";

// ===========================================================================
// stats.ts — статистика эфира без внешней аналитики.
//
// Всё считается из двух таблиц (журнал влияний + донаты) за выбранный период.
// Никаких снапшотов и фоновых агрегаторов: цифры всегда можно пересчитать.
// ===========================================================================

export type StatsRange = 1 | 7 | 30 | 90;

export type StatsDTO = {
  days: number;
  since: string;
  /** Время расчёта (мс) — чтобы графики рисовались без Date.now() в рендере. */
  now: number;
  totals: {
    events: number;
    commands: number;
    actors: number;
    mutations: number;
    donations: number;
    donationSum: number;
    avgDonation: number;
  };
  daily: Array<{ date: string; label: string; commands: number; donations: number; donationSum: number }>;
  topActors: Array<{ name: string; actions: number; donations: number; donationSum: number }>;
  topDonors: Array<{ name: string; total: number; count: number }>;
  /** Топ нянек: кто больше всех заботился о питомце (CARE_CODES). */
  topNannies: Array<{ name: string; care: number; actions: number; level: string }>;
  mood: { toxicity: number; mood: Mood; toxicShare: number };
};

const PASSIVE = new Set(["chat", "help", "cooldowns"]);
const CARE = new Set(CARE_CODES as string[]);

/** Уровень няньки по количеству дел заботы за период. */
export function nannyLevel(care: number): string {
  if (care >= 40) return "Легенда заботы";
  if (care >= 20) return "Хранитель";
  if (care >= 10) return "Няня";
  if (care >= 4) return "Помощник";
  return "Зритель";
}
const DAY = 86_400_000;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function normalizeRange(value: unknown): StatsRange {
  const n = Number(value);
  return n === 1 || n === 7 || n === 30 || n === 90 ? (n as StatsRange) : 7;
}

export async function getStats(days: StatsRange = 7): Promise<StatsDTO> {
  const nowMs = Date.now();
  const since = new Date(nowMs - days * DAY);

  const [events, donationRows, mushroom] = await Promise.all([
    db
      .select({
        actorName: influenceEvents.actorName,
        effectCode: influenceEvents.effectCode,
        source: influenceEvents.source,
        createdAt: influenceEvents.createdAt,
      })
      .from(influenceEvents)
      .where(gte(influenceEvents.createdAt, since))
      .limit(50_000),
    db
      .select({
        donorName: donations.donorName,
        amount: donations.amount,
        createdAt: donations.createdAt,
      })
      .from(donations)
      .where(gte(donations.createdAt, since))
      .limit(20_000),
    db.query.mushrooms.findFirst({ where: (m, { eq }) => eq(m.isActive, true) }),
  ]);

  const buckets = new Map<string, { commands: number; donations: number; donationSum: number }>();
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = dayKey(new Date(Date.now() - i * DAY));
    buckets.set(key, { commands: 0, donations: 0, donationSum: 0 });
  }

  const actorMap = new Map<string, { name: string; actions: number; donations: number; donationSum: number }>();
  const careMap = new Map<string, { name: string; care: number; actions: number }>();
  let commands = 0;
  let mutations = 0;
  let toxicEvents = 0;

  for (const event of events) {
    const key = dayKey(new Date(event.createdAt));
    const bucket = buckets.get(key);
    // «commands» в DTO — это награды за баллы канала: чат-команд в проекте нет.
    const isCommand = event.source === "channel_points" && !PASSIVE.has(event.effectCode);
    if (isCommand) commands += 1;
    if (bucket && isCommand) bucket.commands += 1;
    if (event.effectCode === "mythic_mutate" || event.effectCode === "mutate") mutations += 1;

    const name = (event.actorName || "Аноним").trim().slice(0, 40);
    const actor = actorMap.get(name.toLowerCase()) ?? { name, actions: 0, donations: 0, donationSum: 0 };
    actor.actions += 1;
    actorMap.set(name.toLowerCase(), actor);

    if (CARE.has(event.effectCode)) {
      const nanny = careMap.get(name.toLowerCase()) ?? { name, care: 0, actions: 0 };
      nanny.care += 1;
      nanny.actions += 1;
      careMap.set(name.toLowerCase(), nanny);
    }
  }

  const donorMap = new Map<string, { name: string; total: number; count: number }>();
  let donationSum = 0;
  for (const row of donationRows) {
    const amount = Number(row.amount ?? 0);
    donationSum += amount;
    const key = dayKey(new Date(row.createdAt));
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.donations += 1;
      bucket.donationSum += amount;
    }
    const name = (row.donorName || "Аноним").trim().slice(0, 40);
    const donor = donorMap.get(name.toLowerCase()) ?? { name, total: 0, count: 0 };
    donor.total += amount;
    donor.count += 1;
    donorMap.set(name.toLowerCase(), donor);
    const actor = actorMap.get(name.toLowerCase()) ?? { name, actions: 0, donations: 0, donationSum: 0 };
    actor.donations += 1;
    actor.donationSum += amount;
    actorMap.set(name.toLowerCase(), actor);
  }

  // Доля «токсичных» событий — грубый, но наглядный индикатор настроения эфира.
  const allDeltas = await db
    .select({ deltas: influenceEvents.deltas, createdAt: influenceEvents.createdAt })
    .from(influenceEvents)
    .where(gte(influenceEvents.createdAt, since))
    .limit(50_000);
  for (const row of allDeltas) {
    if (Number((row.deltas as Record<string, number>)?.toxicity ?? 0) > 0) toxicEvents += 1;
  }

  const daily = Array.from(buckets.entries()).map(([date, v]) => ({
    date,
    label: new Date(`${date}T12:00:00Z`).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }),
    ...v,
  }));

  const topActors = Array.from(actorMap.values())
    .sort((a, b) => b.actions - a.actions || b.donationSum - a.donationSum)
    .slice(0, 8)
    .map((a) => ({ ...a, donationSum: Math.round(a.donationSum) }));

  const topDonors = Array.from(donorMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map((d) => ({ ...d, total: Math.round(d.total) }));

  const topNannies = Array.from(careMap.values())
    .sort((a, b) => b.care - a.care || b.actions - a.actions)
    .slice(0, 5)
    .map((n) => ({ ...n, level: nannyLevel(n.care) }));

  const uniqueActors = new Set(events.filter((e) => !PASSIVE.has(e.effectCode)).map((e) => e.actorName.toLowerCase())).size;

  return {
    days,
    since: since.toISOString(),
    now: nowMs,
    totals: {
      events: events.length,
      commands,
      actors: uniqueActors,
      mutations,
      donations: donationRows.length,
      donationSum: Math.round(donationSum),
      avgDonation: donationRows.length ? Math.round(donationSum / donationRows.length) : 0,
    },
    daily,
    topActors,
    topDonors,
    topNannies,
    mood: {
      toxicity: mushroom?.toxicity ?? 0,
      mood: moodOf(mushroom ?? {}),
      toxicShare: events.length ? Math.round((toxicEvents / events.length) * 100) : 0,
    },
  };
}
