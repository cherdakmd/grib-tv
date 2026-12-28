import { getSession } from "@/lib/auth";
import { apiError, isUuid, json, readBody, str } from "@/lib/server";
import { createGoal, deleteGoal, isGoalMetric, listGoals, setGoalStatus } from "@/lib/goals";

export const dynamic = "force-dynamic";

// GET /api/goals → цели с прогрессом (включая завершённые за последнее время).
export async function GET() {
  return json({ goals: await listGoals() });
}

// POST { title, metric, target, rewardText } → новая цель; { id, status } → смена статуса.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы управлять целями эфира.");

  const body = await readBody(req);
  const metric = str(body.metric, "commands");
  if (!isGoalMetric(metric)) return apiError(400, "Неизвестная метрика цели.");
  const title = str(body.title).trim();
  if (title.length < 3) return apiError(400, "Название цели — минимум 3 символа.");
  const target = Number(body.target);
  if (!Number.isFinite(target) || target < 1) return apiError(400, "Цель должна быть больше нуля.");

  const goal = await createGoal({ title, metric, target, rewardText: str(body.rewardText) });
  return json({ goal, goals: await listGoals() }, { status: 201 });
}

// PATCH { id, status } — завершить/архивировать/вернуть в работу.
export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы менять цели эфира.");

  const body = await readBody(req);
  const id = str(body.id);
  const status = str(body.status);
  if (!id || !["active", "done", "archived"].includes(status)) {
    return apiError(400, "Укажите id и status (active | done | archived).");
  }
  if (!isUuid(id)) return apiError(404, "Цель не найдена.");
  const goal = await setGoalStatus(id, status as "active" | "done" | "archived");
  if (!goal) return apiError(404, "Цель не найдена.");
  return json({ goal, goals: await listGoals() });
}

// DELETE ?id=… — удалить цель навсегда.
export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы удалить цель.");

  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!id) return apiError(400, "Укажите ?id=…");
  if (!isUuid(id)) return apiError(404, "Цель не найдена.");
  const ok = await deleteGoal(id);
  if (!ok) return apiError(404, "Цель не найдена.");
  return json({ ok: true, goals: await listGoals() });
}
