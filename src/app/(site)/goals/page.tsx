import type { Metadata } from "next";
import Link from "next/link";
import { Flag, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth";
import { listGoals } from "@/lib/goals";
import GoalManager from "@/components/GoalManager";

export const metadata: Metadata = { title: "Цели эфира" };
export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const [session, goals] = await Promise.all([getSession(), listGoals({ includeArchived: true })]);
  const active = goals.filter((g) => g.status === "active").length;
  const done = goals.filter((g) => g.status === "done").length;

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <span className="field-label !text-[0.7rem]">Эфирные цели</span>
          <h1 className="font-display text-3xl font-black text-tea-950 sm:text-4xl">
            Задачи, которые <span className="text-gradient-tea">двигают чат</span>
          </h1>
          <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/65">
            Цель живёт в пульте и в OBS-оверлее, прогресс считается по журналу событий и донатов — его нельзя
            «накрутить» перезапуском. Когда цель закрывается, в ленте появляется событие с наградой.
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <span className="rounded-2xl bg-tea-500/12 px-4 py-2 text-center">
            <span className="block font-display text-lg font-black text-tea-950">{active}</span>
            <span className="text-[0.6rem] font-black uppercase tracking-wide text-tea-800/55">активных</span>
          </span>
          <span className="rounded-2xl bg-[#d8a53b]/15 px-4 py-2 text-center">
            <span className="block font-display text-lg font-black text-tea-950">{done}</span>
            <span className="text-[0.6rem] font-black uppercase tracking-wide text-tea-800/55">выполнено</span>
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="grib-card flex items-start gap-3 p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tea-500/12 text-tea-700">
            <Sparkles size={16} />
          </span>
          <p className="text-[0.78rem] font-semibold leading-relaxed text-tea-900/70">
            Добавьте виджет цели в OBS: <span className="font-mono text-tea-950">/overlay?jar=0&goals=1</span>
          </p>
        </div>
        <div className="grib-card flex items-start gap-3 p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-donate/12 text-donate-deep">
            <Flag size={16} />
          </span>
          <p className="text-[0.78rem] font-semibold leading-relaxed text-tea-900/70">
            Награду за цель видит чат: событие «Цель достигнута» падает в журнал и в ленту оверлея.
          </p>
        </div>
        <div className="grib-card flex items-start gap-3 p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-twitch/12 text-twitch-deep">
            <Flag size={16} />
          </span>
          <p className="text-[0.78rem] font-semibold leading-relaxed text-tea-900/70">
            Метрики: донаты, награды за баллы, эффекты, мутации и уникальные зрители — считаются с момента старта цели.
            {" "}
            <Link href="/stats" className="font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-2">
              Статистика эфира →
            </Link>
          </p>
        </div>
      </div>

      <div className="mt-6">
        <GoalManager initial={goals} authed={Boolean(session)} />
      </div>
    </section>
  );
}
