import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  CalendarDays,
  Coins,
  Crown,
  Dna,
  Heart,
  MessageSquareText,
  Moon,
  Target,
  TriangleAlert,
  Users,
} from "lucide-react";
import {
  MOOD_META,
  TOXIC_AT,
  cn,
  formatAmount,
  formatNumber,
  growthDaily,
  growthDelta,
  growthWeekSummary,
  isLiveNow,
  nextStage,
  parseGrowthLog,
} from "@/lib/game";
import { getStats, normalizeRange } from "@/lib/stats";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { influenceEvents, mushrooms } from "@/db/schema";
import { memoryBoard } from "@/lib/memory";
import ToxicityMeter from "@/components/ToxicityMeter";
import GrowthChart from "@/components/GrowthChart";
import GrowthWeek from "@/components/GrowthWeek";

export const metadata: Metadata = { title: "Статистика эфира" };
export const dynamic = "force-dynamic";

const RANGES = [
  { days: 1, label: "Сутки" },
  { days: 7, label: "Неделя" },
  { days: 30, label: "Месяц" },
  { days: 90, label: "3 месяца" },
] as const;

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams;
  const range = normalizeRange(sp.days);
  const stats = await getStats(range);
  const activeMushroom = await db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) });
  const memory = activeMushroom ? await memoryBoard(activeMushroom.id, 4) : null;
  const maxCommands = Math.max(1, ...stats.daily.map((d) => d.commands));
  const maxMoney = Math.max(1, ...stats.daily.map((d) => d.donationSum));
  const mood = MOOD_META[stats.mood.mood];
  const growthLog = parseGrowthLog(activeMushroom?.growthLog);
  const pageNow = stats.now;
  const growth24 = growthLog.length >= 2 ? growthDelta(growthLog, 24) : null;
  const growthWeek = growthLog.length >= 2 ? growthDelta(growthLog, 24 * 7) : null;
  const deltaLabel = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${v}%`);
  // «Эфир» — та же логика, что в тикере: свежее влияние в банке за 10 минут.
  const lastInfluence = activeMushroom
    ? await db
        .select({ createdAt: influenceEvents.createdAt })
        .from(influenceEvents)
        .where(eq(influenceEvents.mushroomId, activeMushroom.id))
        .orderBy(desc(influenceEvents.createdAt))
        .limit(1)
    : [];
  const liveNow = isLiveNow(lastInfluence[0]?.createdAt ?? null);
  const weekDays = growthDaily(growthLog, 7, stats.now);
  const week = growthWeekSummary(weekDays);
  const nextStep = activeMushroom ? nextStage(activeMushroom.growth) : null;

  const cards = [
    {
      icon: <Coins size={16} />,
      label: "Донаты",
      value: formatAmount(stats.totals.donationSum),
      hint: `${stats.totals.donations} шт · в среднем ${formatAmount(stats.totals.avgDonation)}`,
    },
    {
      icon: <MessageSquareText size={16} />,
      label: "Награды за баллы",
      value: formatNumber(stats.totals.commands),
      hint: `всего влияний: ${formatNumber(stats.totals.events)}`,
    },
    {
      icon: <Users size={16} />,
      label: "Активные зрители",
      value: formatNumber(stats.totals.actors),
      hint: "уникальных участников",
    },
    { icon: <Dna size={16} />, label: "Мутации", value: String(stats.totals.mutations), hint: "за выбранный период" },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <span className="field-label !text-[0.7rem]">Аналитика</span>
          <h1 className="font-display text-3xl font-black text-tea-950 sm:text-4xl">
            Что происходило <span className="text-gradient-tea">в банке</span>
          </h1>
          <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/65">
            Цифры считаются из журнала влияний и донатов, без внешних сервисов. Период — с{" "}
            {new Date(stats.since).toLocaleDateString("ru-RU")}.
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {RANGES.map((r) => (
            <Link
              key={r.days}
              href={`/stats?days=${r.days}`}
              className={cn(
                "rounded-xl px-3 py-2 text-[0.72rem] font-extrabold transition",
                range === r.days
                  ? "bg-tea-950 text-cream-50 shadow-soft"
                  : "border border-tea-700/15 bg-cream-50 text-tea-800 hover:border-tea-400",
              )}
            >
              {r.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="grib-card p-4">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-tea-500/12 text-tea-700">{c.icon}</span>
            <p className="mt-2 font-display text-xl font-black text-tea-950">{c.value}</p>
            <p className="text-[0.68rem] font-black uppercase tracking-wide text-tea-800/55">{c.label}</p>
            <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/50">{c.hint}</p>
          </div>
        ))}
      </div>

      {activeMushroom && (
        <div className="grib-card mt-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
                <Dna size={16} className="text-tea-600" /> История роста · {activeMushroom.name}
              </p>
              <p className="mt-1 text-[0.78rem] font-semibold text-tea-900/55">
                Точка раз в 15 минут. Рост идёт сам, пока в банке порядок:{" "}
                {liveNow ? "в эфире — на полной скорости" : "вне эфира — медленнее"}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.72rem] font-extrabold ring-1",
                  liveNow
                    ? "bg-leaf/15 text-[#3f6b28] ring-leaf/30"
                    : "bg-tea-950/[0.06] text-tea-800/60 ring-tea-700/15",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", liveNow ? "bg-leaf" : "bg-tea-700/40")} />
                {liveNow ? "в эфире" : "вне эфира"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                сейчас {Math.round((activeMushroom.growth ?? 0) * 10) / 10}%
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                за сутки {deltaLabel(growth24)}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                за неделю {deltaLabel(growthWeek)}
              </span>
            </div>
          </div>
          <GrowthChart
            className="mt-3"
            points={growthLog}
            days={range}
            current={activeMushroom.growth ?? 0}
            now={pageNow}
          />
          {nextStep && (
            <p className="mt-2 text-[0.76rem] font-semibold text-tea-900/55">
              До стадии «{nextStep.label}» осталось {Math.round(nextStep.left * 10) / 10}% роста.
            </p>
          )}

          <div className="mt-5 border-t border-tea-700/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-display text-[0.95rem] font-black text-tea-950">
                <CalendarDays size={15} className="text-tea-600" /> Недельная сводка
              </p>
              {week.best && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf/15 px-3 py-1 text-[0.7rem] font-extrabold text-[#3f6b28] ring-1 ring-leaf/30">
                  лучший день — {week.best.weekday}, +{week.best.delta}%
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                за 7 дней {week.total > 0 ? `+${week.total}` : "0"}%
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                в среднем за день {week.fullDays > 0 ? `+${week.average}` : "—"}%
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1.5 text-[0.72rem] font-extrabold text-tea-800 ring-1 ring-tea-700/15">
                {week.idleDays === 0 ? "рос каждый день" : `дней без роста: ${week.idleDays}`}
              </span>
            </div>
            <GrowthWeek className="mt-4" days={weekDays} />
          </div>
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div className="grib-card p-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <Activity size={16} className="text-tea-600" /> Активность по дням
            </p>
            <div className="ml-auto flex items-center gap-3 text-[0.66rem] font-extrabold text-tea-800/60">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-tea-500" /> награды
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-donate" /> донаты
              </span>
            </div>
          </div>

          <div className="mt-4 flex h-44 items-end gap-1.5 overflow-hidden">
            {stats.daily.map((d) => (
              <div key={d.date} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <div className="flex w-full items-end justify-center gap-[2px]" style={{ height: "150px" }}>
                  <div
                    className="w-1/2 rounded-t-md bg-gradient-to-t from-tea-700 to-tea-300 transition-all"
                    style={{ height: `${Math.max(2, (d.commands / maxCommands) * 100)}%` }}
                    title={`${d.label}: ${d.commands} наград`}
                  />
                  <div
                    className="w-1/2 rounded-t-md bg-gradient-to-t from-donate-deep to-donate/70 transition-all"
                    style={{ height: `${Math.max(1, (d.donationSum / maxMoney) * 100)}%` }}
                    title={`${d.label}: ${formatAmount(d.donationSum)}`}
                  />
                </div>
                <span className="truncate text-[0.56rem] font-bold text-tea-800/45">{range > 30 ? "" : d.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[0.7rem] font-semibold text-tea-800/50">
            Наведите на столбик, чтобы увидеть точное значение. Донаты — по сумме за день.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grib-card p-5">
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <Moon size={16} className="text-tea-600" /> Настроение эфира
            </p>
            <div className="mt-3">
              <ToxicityMeter value={stats.mood.toxicity} mood={stats.mood.mood} />
            </div>
            <p className="mt-2 text-[0.72rem] font-semibold leading-relaxed text-tea-800/60">
              {mood.emoji} {mood.label}: {mood.hint} Доля «токсичных» событий за период —{" "}
              <b className={stats.mood.toxicity >= TOXIC_AT ? "text-berry" : "text-tea-950"}>
                {stats.mood.toxicShare}%
              </b>
              .
            </p>
          </div>

          <div className="grib-card p-5">
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <Crown size={16} className="text-[#d8a53b]" /> Топ донатеров
            </p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {stats.topDonors.length === 0 && (
                <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.72rem] font-bold text-tea-800/50">
                  За период донатов не было.
                </li>
              )}
              {stats.topDonors.map((d, i) => (
                <li
                  key={`${d.name}-${i}`}
                  className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 place-items-center rounded-full text-[0.6rem] font-black",
                      i === 0 ? "bg-[#d8a53b] text-white" : "bg-tea-700/12 text-tea-800",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{d.name}</span>
                  <span className="ml-auto shrink-0 font-display text-[0.76rem] font-black text-donate-deep">
                    {formatAmount(d.total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="grib-card p-5">
          <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
            <Users size={16} className="text-tea-600" /> Самые активные зрители
          </p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {stats.topActors.length === 0 && (
              <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.72rem] font-bold text-tea-800/50">
                Тишина в чате — самое время позвать зрителей.
              </li>
            )}
            {stats.topActors.map((a, i) => (
              <li
                key={`${a.name}-${i}`}
                className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
              >
                <span className="w-4 shrink-0 text-center text-[0.64rem] font-black text-tea-800/45">{i + 1}</span>
                <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{a.name}</span>
                <span className="ml-auto shrink-0 rounded-full bg-tea-500/12 px-2 py-0.5 text-[0.64rem] font-black text-tea-700">
                  {formatNumber(a.actions)}
                </span>
                {a.donationSum > 0 && (
                  <span className="shrink-0 font-display text-[0.72rem] font-black text-donate-deep">
                    {formatAmount(a.donationSum)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="grib-card p-5">
          <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
            <Heart size={16} className="text-rose-500" /> Топ нянек питомца
          </p>
          <p className="mt-1 text-[0.72rem] font-semibold text-tea-900/55">
            Забота — это чай, сахар, поглаживания, игры, мытьё, сон и лечение. Уровень растёт с числом дел.
          </p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {stats.topNannies.length === 0 && (
              <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.72rem] font-bold text-tea-800/50">
                Пока никто не ухаживал — отправьте донат или выкупите награду за баллы.
              </li>
            )}
            {stats.topNannies.map((n, i) => (
              <li
                key={`${n.name}-${i}`}
                className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
              >
                <span
                  className={cn(
                    "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[0.6rem] font-black",
                    i === 0 ? "bg-rose-400 text-white" : "bg-tea-700/12 text-tea-800",
                  )}
                >
                  {i + 1}
                </span>
                <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{n.name}</span>
                <span className="ml-auto shrink-0 rounded-full bg-rose-400/15 px-2 py-0.5 text-[0.62rem] font-black text-[#a13a5b]">
                  {n.level}
                </span>
                <span className="shrink-0 text-[0.68rem] font-black tabular-nums text-tea-800/60">
                  {formatNumber(n.care)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {memory && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="grib-card p-5">
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <Heart size={16} className="text-leaf" /> Память питомца: друзья
            </p>
            <p className="mt-1 text-[0.72rem] font-semibold text-tea-900/55">
              Гриб помнит каждого, кто его кормил и лечил — и говорит с ними по-доброму.
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {memory.friends.length === 0 && (
                <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.72rem] font-bold text-tea-800/50">
                  Пока никого не запомнил.
                </li>
              )}
              {memory.friends.map((f) => (
                <li
                  key={f.actorName}
                  className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
                >
                  <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{f.actorName}</span>
                  <span className="ml-auto shrink-0 rounded-full bg-leaf/15 px-2 py-0.5 text-[0.64rem] font-black text-[#3f6b28]">
                    забота ×{f.kindness}
                  </span>
                  {f.harm > 0 && <span className="shrink-0 text-[0.64rem] font-black text-berry">обид ×{f.harm}</span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="grib-card p-5">
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <TriangleAlert size={16} className="text-berry" /> Память питомца: обидчики
            </p>
            <p className="mt-1 text-[0.72rem] font-semibold text-tea-900/55">
              Этих зрителей гриб встречает колкостью — проверено журналом.
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {memory.enemies.length === 0 && (
                <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.72rem] font-bold text-tea-800/50">
                  Обидчиков нет — гриб в безопасности.
                </li>
              )}
              {memory.enemies.map((f) => (
                <li
                  key={f.actorName}
                  className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
                >
                  <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{f.actorName}</span>
                  <span className="ml-auto shrink-0 rounded-full bg-berry/12 px-2 py-0.5 text-[0.64rem] font-black text-berry">
                    обид ×{f.harm}
                  </span>
                  {f.kindness > 0 && (
                    <span className="shrink-0 text-[0.64rem] font-black text-[#3f6b28]">забота ×{f.kindness}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="mt-5">
        <div className="grib-card flex flex-col justify-between p-5">
          <div>
            <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
              <Target size={16} className="text-tea-600" /> Что дальше
            </p>
            <p className="mt-2 text-[0.8rem] font-semibold leading-relaxed text-tea-900/70">
              Поставьте цель на эфир — она появится в пульте и в оверлее, а прогресс будет считаться из этих же цифр.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/goals"
              className="rounded-xl bg-tea-950 px-4 py-2.5 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
            >
              Цели эфира →
            </Link>
            <Link
              href="/history"
              className="rounded-xl border border-tea-700/20 bg-cream-50 px-4 py-2.5 text-[0.76rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              Журнал событий
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
