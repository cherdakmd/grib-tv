"use client";

import { useState } from "react";
import { Archive, Check, Loader2, Plus, Target, Trash2 } from "lucide-react";
import { cn, GOAL_METRICS, GOAL_PRESETS, type GoalDTO, type GoalMetric } from "@/lib/game";
import GoalBar from "./GoalBar";

/**
 * /goals — менеджер эфирных целей. Прогресс приходит с сервера и всегда
 * считается по журналу, поэтому обновляем список после каждого действия.
 */
export default function GoalManager({ initial, authed }: { initial: GoalDTO[]; authed: boolean }) {
  const [goals, setGoals] = useState<GoalDTO[]>(initial);
  const [title, setTitle] = useState("");
  const [metric, setMetric] = useState<GoalMetric>("commands");
  const [target, setTarget] = useState(100);
  const [rewardText, setRewardText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const call = async (init: RequestInit, key: string, url = "/api/goals") => {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      if (j.goals) setGoals(j.goals as GoalDTO[]);
      return j;
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Ошибка запроса" });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (clean.length < 3) {
      setNotice({ tone: "err", text: "Название цели — минимум 3 символа." });
      return;
    }
    const j = await call(
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: clean, metric, target, rewardText }),
      },
      "create",
    );
    if (j) {
      setTitle("");
      setRewardText("");
      setNotice({ tone: "ok", text: "Цель добавлена — прогресс пошёл с этой секунды." });
    }
  };

  const setStatus = (goal: GoalDTO, status: GoalDTO["status"]) =>
    void call(
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: goal.id, status }),
      },
      `${status}-${goal.id}`,
    );

  const remove = (goal: GoalDTO) =>
    void call({ method: "DELETE" }, `del-${goal.id}`, `/api/goals?id=${encodeURIComponent(goal.id)}`).then((j) => {
      if (j) setNotice({ tone: "ok", text: "Цель удалена." });
    });

  const active = goals.filter((g) => g.status === "active");
  const finished = goals.filter((g) => g.status !== "active");

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <div className="flex flex-col gap-3">
        {active.length === 0 && (
          <p className="grib-card px-4 py-6 text-center text-[0.82rem] font-bold text-tea-800/55">
            Активных целей нет. Добавьте цель справа — она сразу появится в пульте и в оверлее.
          </p>
        )}
        {active.map((goal) => (
          <div key={goal.id} className="grib-card p-4">
            <GoalBar goal={goal} />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-tea-500/12 px-2.5 py-1 text-[0.64rem] font-black uppercase tracking-wide text-tea-700">
                {GOAL_METRICS[goal.metric].label}
              </span>
              <span className="text-[0.68rem] font-bold text-tea-800/50">
                с {new Date(goal.startedAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </span>
              <button
                type="button"
                onClick={() => setStatus(goal, "done")}
                disabled={!authed || busy !== null}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-leaf/30 bg-leaf/10 px-2.5 py-1.5 text-[0.7rem] font-extrabold text-[#3f6b28] transition hover:bg-leaf hover:text-white disabled:opacity-50"
              >
                {busy === `done-${goal.id}` ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                Закрыть
              </button>
              <button
                type="button"
                onClick={() => setStatus(goal, "archived")}
                disabled={!authed || busy !== null}
                className="inline-flex items-center gap-1 rounded-lg border border-tea-700/20 bg-cream-50 px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-50"
              >
                <Archive size={12} /> В архив
              </button>
              <button
                type="button"
                onClick={() => remove(goal)}
                disabled={!authed || busy !== null}
                className="inline-flex items-center gap-1 rounded-lg border border-berry/20 bg-berry/[0.06] px-2.5 py-1.5 text-[0.7rem] font-extrabold text-berry transition hover:bg-berry hover:text-white disabled:opacity-50"
              >
                <Trash2 size={12} /> Удалить
              </button>
            </div>
          </div>
        ))}

        {finished.length > 0 && (
          <div className="mt-2">
            <p className="field-label !text-[0.66rem]">Завершённые и архив</p>
            <div className="mt-1.5 flex flex-col gap-2">
              {finished.map((goal) => (
                <div key={goal.id} className="rounded-xl border border-tea-700/12 bg-white/60 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[0.58rem] font-black uppercase",
                        goal.status === "done" ? "bg-leaf/15 text-[#3f6b28]" : "bg-black/8 text-tea-800/60",
                      )}
                    >
                      {goal.status === "done" ? "выполнена" : "архив"}
                    </span>
                    <p className="truncate text-[0.78rem] font-extrabold text-tea-950">{goal.title}</p>
                    <span className="ml-auto shrink-0 text-[0.7rem] font-bold tabular-nums text-tea-800/55">
                      {goal.value} / {goal.target} {GOAL_METRICS[goal.metric].unit}
                    </span>
                  </div>
                  {authed && (
                    <div className="mt-1.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setStatus(goal, "active")}
                        disabled={busy !== null}
                        className="text-[0.66rem] font-extrabold text-tea-700 underline decoration-tea-400/50 underline-offset-2 disabled:opacity-50"
                      >
                        Вернуть в работу
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(goal)}
                        disabled={busy !== null}
                        className="text-[0.66rem] font-extrabold text-berry underline decoration-berry/40 underline-offset-2 disabled:opacity-50"
                      >
                        Удалить
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="grib-card h-fit p-4 sm:p-5">
        <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
          <Target size={16} className="text-tea-600" /> Новая цель
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <label className="field-label" htmlFor="goal-title">Название</label>
            <input
              id="goal-title"
              className="field-input"
              maxLength={120}
              placeholder="Например: 100 команд до полуночи"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="goal-metric">Что считаем</label>
              <select
                id="goal-metric"
                className="field-input"
                value={metric}
                onChange={(e) => setMetric(e.target.value as GoalMetric)}
              >
                {Object.entries(GOAL_METRICS).map(([key, meta]) => (
                  <option key={key} value={key}>{meta.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="goal-target">Цель, {GOAL_METRICS[metric].unit}</label>
              <input
                id="goal-target"
                type="number"
                min={1}
                className="field-input"
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
              />
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="goal-reward">Награда (необязательно)</label>
            <input
              id="goal-reward"
              className="field-input"
              maxLength={160}
              placeholder="Что будет, когда цель закроется"
              value={rewardText}
              onChange={(e) => setRewardText(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={!authed || busy !== null}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-5 py-3 font-display text-[0.8rem] font-black uppercase tracking-wide text-white shadow-[0_16px_36px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {busy === "create" ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Добавить цель
          </button>
          {!authed && (
            <p className="text-[0.72rem] font-bold text-berry">Войдите в аккаунт стримера, чтобы менять цели.</p>
          )}
          {notice && (
            <p className={cn("rounded-xl px-3 py-2 text-[0.76rem] font-bold", notice.tone === "ok" ? "bg-leaf/12 text-[#3f6b28]" : "bg-berry/10 text-berry")}>
              {notice.text}
            </p>
          )}
        </div>

        <div className="mt-4 border-t border-tea-700/10 pt-3">
          <p className="field-label !text-[0.62rem]">Быстрые пресеты</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => {
                  setTitle(preset.title);
                  setMetric(preset.metric);
                  setTarget(preset.target);
                  setRewardText(preset.rewardText);
                }}
                className="rounded-full border border-tea-700/20 bg-cream-50 px-2.5 py-1 text-[0.66rem] font-extrabold text-tea-800 transition hover:border-tea-400 hover:text-tea-700"
              >
                {preset.title}
              </button>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
