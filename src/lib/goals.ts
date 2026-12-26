import { and, count, eq, gte, ne, notInArray, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { donations, influenceEvents, streamGoals, type StreamGoalRow } from "@/db/schema";
import { GOAL_METRICS, type GoalDTO, type GoalMetric } from "./game";

// ===========================================================================
// goals.ts — эфирные цели с честным прогрессом.
//
// Никаких счётчиков-снапшотов: значение всегда считается агрегатом по журналу
// influence_events и таблице donations с момента started_at. Поэтому цель
// переживает перезапуск, импорт бэкапа и удаление событий без рассинхрона.
// ===========================================================================

const PASSIVE_CODES = ["chat", "help", "cooldowns"];

export function isGoalMetric(value: unknown): value is GoalMetric {
  return typeof value === "string" && value in GOAL_METRICS;
}

/** Сколько уже набрано по метрике с момента старта цели. */
export async function goalValue(metric: GoalMetric, since: Date): Promise<number> {
  switch (metric) {
    case "donations_sum": {
      const [row] = await db
        .select({ total: sum(donations.amount) })
        .from(donations)
        .where(gte(donations.createdAt, since));
      return Math.round(Number(row?.total ?? 0));
    }
    case "donations_count": {
      const [row] = await db.select({ n: count() }).from(donations).where(gte(donations.createdAt, since));
      return Number(row?.n ?? 0);
    }
    case "commands": {
      // Команд чата больше нет: метрика считает награды, выкупленные за баллы.
      const [row] = await db
        .select({ n: count() })
        .from(influenceEvents)
        .where(
          and(
            gte(influenceEvents.createdAt, since),
            eq(influenceEvents.source, "channel_points"),
            notInArray(influenceEvents.effectCode, PASSIVE_CODES),
          ),
        );
      return Number(row?.n ?? 0);
    }
    case "effects": {
      const [row] = await db
        .select({ n: count() })
        .from(influenceEvents)
        .where(and(gte(influenceEvents.createdAt, since), notInArray(influenceEvents.effectCode, PASSIVE_CODES)));
      return Number(row?.n ?? 0);
    }
    case "mutations": {
      const [row] = await db
        .select({ n: count() })
        .from(influenceEvents)
        .where(
          and(
            gte(influenceEvents.createdAt, since),
            sql`${influenceEvents.effectCode} in ('mythic_mutate', 'mutate')`,
          ),
        );
      return Number(row?.n ?? 0);
    }
    case "actors": {
      const [row] = await db
        .select({ n: sql<number>`count(distinct ${influenceEvents.actorName})` })
        .from(influenceEvents)
        .where(and(gte(influenceEvents.createdAt, since), ne(influenceEvents.effectCode, "chat")));
      return Number(row?.n ?? 0);
    }
    default:
      return 0;
  }
}

function toDTO(row: StreamGoalRow, value: number): GoalDTO {
  const target = Math.max(1, row.target);
  return {
    id: row.id,
    title: row.title,
    metric: (isGoalMetric(row.metric) ? row.metric : "commands") as GoalMetric,
    target: row.target,
    rewardText: row.rewardText,
    status: (row.status as GoalDTO["status"]) ?? "active",
    startedAt: new Date(row.startedAt).toISOString(),
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    value,
    percent: Math.min(100, Math.round((value / target) * 1000) / 10),
  };
}

/**
 * Цели с прогрессом. Активные, у которых прогресс догнал цель, закрываются
 * здесь же: в журнал падает системное событие, чтобы это увидел и чат, и OBS.
 */
export async function listGoals(opts?: { includeArchived?: boolean }): Promise<GoalDTO[]> {
  await ensureSchema();
  const rows = await db.query.streamGoals.findMany({ orderBy: (t, { desc }) => [desc(t.createdAt)] });
  const visible = opts?.includeArchived ? rows : rows.filter((r) => r.status !== "archived");

  const result: GoalDTO[] = [];
  for (const row of visible) {
    const value = await goalValue(isGoalMetric(row.metric) ? row.metric : "commands", new Date(row.startedAt));
    if (row.status === "active" && value >= row.target) {
      const [updated] = await db
        .update(streamGoals)
        .set({ status: "done", completedAt: new Date(), updatedAt: new Date() })
        .where(eq(streamGoals.id, row.id))
        .returning();
      const finished = updated ?? row;
      await announceGoal(finished);
      result.push(toDTO(finished, value));
      continue;
    }
    result.push(toDTO(row, value));
  }
  return result;
}

/** Активные цели — для баннера в оверлее и пульта. */
export async function activeGoals(): Promise<GoalDTO[]> {
  const goals = await listGoals();
  return goals.filter((g) => g.status === "active");
}

async function announceGoal(row: StreamGoalRow): Promise<void> {
  try {
    const mushroom = await db.query.mushrooms.findFirst({ where: (m, { eq: e }) => e(m.isActive, true) });
    if (!mushroom) return;
    const reward = row.rewardText ? ` Награда: ${row.rewardText}.` : "";
    await db.insert(influenceEvents).values({
      mushroomId: mushroom.id,
      source: "system",
      actorName: "Цель эфира",
      effectCode: "goal",
      effectLabel: "Цель достигнута",
      message: row.title,
      deltas: { happiness: 5 },
      reaction: `🎯 Цель «${row.title}» выполнена!${reward}`,
    });
  } catch {
    /* журнал не критичен для самой цели */
  }
}

export async function refreshGoals(): Promise<void> {
  try {
    await listGoals();
  } catch {
    /* не мешаем основному действию, если цели временно недоступны */
  }
}

export async function createGoal(input: {
  title: string;
  metric: GoalMetric;
  target: number;
  rewardText?: string;
}): Promise<GoalDTO> {
  await ensureSchema();
  const [row] = await db
    .insert(streamGoals)
    .values({
      title: input.title.slice(0, 120),
      metric: input.metric,
      target: Math.max(1, Math.round(input.target)),
      rewardText: (input.rewardText ?? "").slice(0, 160),
      status: "active",
      startedAt: new Date(),
    })
    .returning();
  return toDTO(row, 0);
}

export async function setGoalStatus(id: string, status: "active" | "done" | "archived"): Promise<GoalDTO | null> {
  await ensureSchema();
  const [row] = await db
    .update(streamGoals)
    .set({
      status,
      completedAt: status === "done" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(streamGoals.id, id))
    .returning();
  if (!row) return null;
  const value = await goalValue(isGoalMetric(row.metric) ? row.metric : "commands", new Date(row.startedAt));
  return toDTO(row, value);
}

export async function deleteGoal(id: string): Promise<boolean> {
  await ensureSchema();
  const rows = await db.delete(streamGoals).where(eq(streamGoals.id, id)).returning({ id: streamGoals.id });
  return rows.length > 0;
}
